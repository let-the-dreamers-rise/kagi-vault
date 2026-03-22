"use client";

import { ACTION_CATALOG } from "@/lib/agentSimulator";
import { ActionName, PolicyConfig, VaultMode } from "@/lib/types";

interface PolicyPanelProps {
  mode: VaultMode;
  policy: PolicyConfig;
  onLimitChange: (value: number | null) => void;
  disabled?: boolean;
}

const limitOptions = [
  { label: "Unlimited", value: "unlimited" },
  { label: "1 action", value: "1" },
  { label: "2 actions", value: "2" }
];

function ActionChip({ action, variant }: { action: ActionName; variant: "allow" | "block" }) {
  const meta = ACTION_CATALOG[action];

  return (
    <div
      className={`rounded-2xl border px-3 py-3 ${
        variant === "allow"
          ? "border-emerald-400/20 bg-emerald-400/10"
          : "border-rose-400/20 bg-rose-400/10"
      }`}
    >
      <p className="text-sm font-semibold text-white">{meta.label}</p>
      <p className="mt-1 text-xs text-slate-300">{meta.service}</p>
    </div>
  );
}

export default function PolicyPanel({
  mode,
  policy,
  onLimitChange,
  disabled
}: PolicyPanelProps) {
  return (
    <section className="panel rounded-3xl p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.32em] text-cyan-300/80">Policy Engine</p>
          <h2 className="mt-2 text-xl font-semibold text-white">Authority Rules</h2>
        </div>
        <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-medium text-slate-300">
          NDAI-style enforcement
        </span>
      </div>

      <p className="mt-4 text-sm leading-6 text-slate-300">
        Protected mode uses a visible allowlist and denylist. Unsafe mode ignores policy entirely to show what happens when agents get direct credentials.
      </p>

      <div className="mt-5 grid gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.24em] text-slate-400">Allowed</p>
          <div className="mt-3 grid gap-3">
            {policy.allowed.length > 0 ? (
              policy.allowed.map((action) => <ActionChip key={action} action={action} variant="allow" />)
            ) : (
              <div className="rounded-2xl border border-white/10 bg-slate-950/70 px-3 py-4 text-sm text-slate-400">
                No actions are currently allowlisted.
              </div>
            )}
          </div>
        </div>

        <div>
          <p className="text-xs uppercase tracking-[0.24em] text-slate-400">Blocked</p>
          <div className="mt-3 grid gap-3">
            {policy.blocked.length > 0 ? (
              policy.blocked.map((action) => <ActionChip key={action} action={action} variant="block" />)
            ) : (
              <div className="rounded-2xl border border-emerald-400/20 bg-emerald-400/10 px-3 py-4 text-sm text-emerald-100">
                Unsafe mode leaves nothing blocked. Every action can execute.
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="mt-5 rounded-2xl border border-white/8 bg-slate-950/70 p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-white">Execution Limit</p>
            <p className="mt-1 text-xs text-slate-400">
              Optional cap on how many actions the policy will allow before blocking additional attempts.
            </p>
          </div>

          <select
            value={policy.limit === null ? "unlimited" : String(policy.limit)}
            onChange={(event) => {
              const nextValue = event.target.value;
              onLimitChange(nextValue === "unlimited" ? null : Number(nextValue));
            }}
            disabled={disabled || mode === "unsafe"}
            className="rounded-xl border border-white/10 bg-slate-900 px-3 py-2 text-sm text-white outline-none disabled:opacity-60"
          >
            {limitOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        {mode === "unsafe" ? (
          <p className="mt-3 text-xs text-amber-300">
            Unsafe mode bypasses the policy engine, so this cap is ignored until you switch back to Protected Mode.
          </p>
        ) : null}
      </div>
    </section>
  );
}
