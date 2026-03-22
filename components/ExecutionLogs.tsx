"use client";

import { useEffect, useRef } from "react";

import { LogEntry } from "@/lib/types";

interface ExecutionLogsProps {
  logs: LogEntry[];
}

function statusIcon(status: LogEntry["status"]) {
  if (status === "allowed") {
    return "✅";
  }

  if (status === "blocked") {
    return "❌";
  }

  return "🔁";
}

function trustDeltaLabel(value: number) {
  if (value > 0) {
    return `+${value}`;
  }

  return `${value}`;
}

export default function ExecutionLogs({ logs }: ExecutionLogsProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [logs]);

  return (
    <section className="panel subtle-grid rounded-3xl p-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.32em] text-cyan-300/80">Execution Panel</p>
          <h2 className="mt-2 text-xl font-semibold text-white">Live Log Stream</h2>
        </div>
        <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-medium text-slate-300">
          All actions routed through Kagi
        </span>
      </div>

      <div
        ref={containerRef}
        className="mt-5 h-[420px] space-y-3 overflow-y-auto rounded-3xl border border-white/8 bg-slate-950/75 p-4"
      >
        {logs.length === 0 ? (
          <div className="flex h-full items-center justify-center rounded-2xl border border-dashed border-white/10 bg-white/[0.02] px-6 text-center">
            <p className="max-w-md text-sm leading-6 text-slate-400">
              Seal a secret, pick a mode, then start execution. The stream will show every action, whether it was allowed or blocked, and how trust changed in real time.
            </p>
          </div>
        ) : (
          logs.map((log) => (
            <article
              key={log.id}
              className={`rounded-2xl border p-4 ${
                log.status === "allowed"
                  ? "border-emerald-400/15 bg-emerald-400/8"
                  : log.status === "blocked"
                    ? "border-rose-400/15 bg-rose-400/8"
                    : "border-cyan-400/15 bg-cyan-400/8"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-white">
                    [{log.action}] {statusIcon(log.status)} {log.message}
                  </p>
                  <p className="mt-1 text-xs uppercase tracking-[0.18em] text-slate-400">{log.service}</p>
                  {log.externalUrl ? (
                    <a
                      href={log.externalUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-2 inline-flex text-xs font-medium text-cyan-200 transition hover:text-cyan-100"
                    >
                      Open external proof
                    </a>
                  ) : null}
                </div>
                <div className="text-right">
                  <p
                    className={`text-sm font-semibold ${
                      log.trustDelta > 0 ? "text-emerald-300" : log.trustDelta < 0 ? "text-rose-300" : "text-slate-300"
                    }`}
                  >
                    {log.trustDelta === 0 ? "0" : trustDeltaLabel(log.trustDelta)}
                  </p>
                  <p className="text-xs text-slate-400">Trust {log.trustScore}</p>
                </div>
              </div>
            </article>
          ))
        )}
      </div>
    </section>
  );
}
