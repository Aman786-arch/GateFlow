"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { managementRequest, messageOf } from "./api";

type Page<T> = { data: T[]; meta: { nextCursor: string | null } };
export function useCollection<T>(path: string, schema: { parse: (value: unknown) => Page<T> }) {
  const [rows, setRows] = useState<T[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [settledPath, setSettledPath] = useState("");
  const [dataPath, setDataPath] = useState("");
  const [observedAt, setObservedAt] = useState(0);
  const controller = useRef<AbortController | null>(null);
  const load = useCallback((after?: string) => {
    controller.current?.abort();
    const request = new AbortController(); controller.current = request;
    return managementRequest(`${path}${after ? `${path.includes("?") ? "&" : "?"}after=${after}` : ""}`, schema, { signal: request.signal }).then((response) => {
      if (request.signal.aborted) return;
      setRows((previous) => after ? [...previous, ...response.data] : response.data); setDataPath(path); setCursor(response.meta.nextCursor); setError(""); setObservedAt(Date.now());
    }).catch((failure: unknown) => { if (!request.signal.aborted) setError(messageOf(failure)); })
      .finally(() => { if (!request.signal.aborted) { setLoading(false); setSettledPath(path); } });
  }, [path, schema]);
  useEffect(() => { void load(); return () => controller.current?.abort(); }, [load]);
  const refresh = () => { setLoading(true); setError(""); return load(); };
  const more = () => { setLoading(true); setError(""); return load(cursor ?? undefined); };
  // A failed filter change must never relabel the preceding filter's rows.
  const matches = dataPath === path;
  return { rows: matches ? rows : [], loading: loading || settledPath !== path, error: settledPath === path ? error : "", cursor: matches ? cursor : null, observedAt: matches ? observedAt : 0, refresh, more };
}
