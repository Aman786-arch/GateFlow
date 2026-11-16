import type { ErrorRequestHandler } from "express";
import type { Logger } from "pino";
import { ZodError } from "zod";
import type { ApiErrorBody } from "@gateflow/contracts";

export class AppError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string) {
    super(message);
    this.name = "AppError";
  }
}

export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (error: unknown, _req, res, _next) => {
    const requestId = String(res.locals.requestId);
    let status = 500;
    let code = "INTERNAL_ERROR";
    let message = "An unexpected error occurred.";
    if (error instanceof AppError) {
      ({ status, code, message } = error);
    } else if (error instanceof ZodError) {
      status = 400; code = "INVALID_INPUT"; message = "Request input is invalid.";
    } else if (typeof error === "object" && error !== null && "type" in error) {
      if (error.type === "entity.parse.failed") {
        status = 400; code = "INVALID_JSON"; message = "Request body must be valid JSON.";
      } else if (error.type === "entity.too.large") {
        status = 413; code = "PAYLOAD_TOO_LARGE"; message = "Request body exceeds the size limit.";
      } else if (error.type === "encoding.unsupported" || error.type === "charset.unsupported") {
        status = 415; code = "UNSUPPORTED_ENCODING"; message = "Request encoding is unsupported.";
      }
    }
    logger[status >= 500 ? "error" : "warn"]({ event: "request_error", requestId, code, status });
    if (res.headersSent) {
      res.destroy();
      return;
    }
    const body: ApiErrorBody = { error: { code, message, requestId } };
    res.status(status).json(body);
  };
}
