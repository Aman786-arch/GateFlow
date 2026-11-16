"use client";
import { useEffect, useId, useRef } from "react";
import { Button } from "./button";

// Native modal dialog supplies focus containment and Escape behavior without
// another UI dependency. Mount only while open; restore the trigger on cleanup.
export function Modal({ title, children, onClose, busy = false }: { title: string; children: React.ReactNode; onClose: () => void; busy?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  useEffect(() => {
    const trigger = document.activeElement;
    ref.current?.showModal();
    closeRef.current?.focus();
    return () => { if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus(); };
  }, []);
  return <dialog ref={ref} aria-labelledby={titleId} onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }} className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-xl border border-input bg-card p-6 text-foreground shadow-2xl backdrop:bg-black/80">
    <div className="mb-5 flex items-center justify-between gap-4 border-b border-border pb-4"><h2 id={titleId} className="min-w-0 break-words text-base font-semibold">{title}</h2><Button ref={closeRef} variant="ghost" disabled={busy} onClick={onClose}>Close</Button></div>{children}
  </dialog>;
}
