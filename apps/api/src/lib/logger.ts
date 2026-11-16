import { pino, type DestinationStream } from "pino";

export function createLogger(level = "info", destination?: DestinationStream) {
  const options = {
    level,
    base: undefined,
    timestamp: pino.stdTimeFunctions.isoTime,
    // Allowlisted log call sites are primary; these are defense in depth.
    redact: {
      paths: ["password", "token", "apiKey", "authorization", "cookie", "headers", "req", "res", "err"],
      censor: "[REDACTED]",
    },
  };
  return destination ? pino(options, destination) : pino(options);
}
