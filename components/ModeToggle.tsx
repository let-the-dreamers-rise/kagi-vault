"use client";

import { IntegrationMode, VaultMode } from "@/lib/types";

interface ModeToggleProps {
  mode: VaultMode;
  integrationMode: IntegrationMode;
  onModeChange: (mode: VaultMode) => void;
  onIntegrationModeChange: (mode: IntegrationMode) => void;
  disabled?: boolean;
}

const authorityModes: Array<{
  value: VaultMode;
  title: string;
  blurb: string;
}> = [
  {
    value: "unsafe",
    title: "Unsafe Mode",
    blurb: "Raw authority. The agent gets full access and every action executes."
  },
  {
    value: "protected",
    title: "Protected Mode",
    blurb: "Kagi policy mediation. Only explicitly approved actions go through."
  }
];

const integrationModes: Array<{
  value: IntegrationMode;
  title: string;
  blurb: string;
}> = [
  {
    value: "standalone",
    title: "Standalone Demo",
    blurb: "Narrates the behavior as a self-contained hackathon simulation."
  },
  {
    value: "api",
    title: "API Mode",
    blurb: "Frames `/api/execute` as the drop-in proxy endpoint for real systems."
  }
];

export default function ModeToggle({
  mode,
  integrationMode,
  onModeChange,
  onIntegrationModeChange,
  disabled
}: ModeToggleProps) {
  return (
    <section className="panel rounded-3xl p-6">
      <p className="text-xs uppercase tracking-[0.32em] text-cyan-300/80">Control Panel</p>

      <div className="mt-4">
        <h2 className="text-xl font-semibold text-white">Execution Mode</h2>
        <div className="mt-4 grid gap-3">
          {authorityModes.map((option) => {
            const active = option.value === mode;

            return (
              <button
                key={option.value}
                type="button"
                onClick={() => onModeChange(option.value)}
                disabled={disabled}
                className={`rounded-2xl border px-4 py-4 text-left transition ${
                  active
                    ? "border-cyan-300/40 bg-cyan-400/10 shadow-glow"
                    : "border-white/10 bg-slate-950/70 hover:border-white/20"
                } disabled:cursor-not-allowed disabled:opacity-60`}
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold text-white">{option.title}</span>
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                      active ? "bg-cyan-300/15 text-cyan-200" : "bg-white/5 text-slate-400"
                    }`}
                  >
                    {active ? "Active" : "Select"}
                  </span>
                </div>
                <p className="mt-2 text-sm leading-6 text-slate-300">{option.blurb}</p>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-6">
        <h3 className="text-sm font-semibold uppercase tracking-[0.28em] text-slate-400">Integration Mode</h3>
        <div className="mt-3 grid gap-3">
          {integrationModes.map((option) => {
            const active = option.value === integrationMode;

            return (
              <button
                key={option.value}
                type="button"
                onClick={() => onIntegrationModeChange(option.value)}
                disabled={disabled}
                className={`rounded-2xl border px-4 py-4 text-left transition ${
                  active ? "border-blue-300/40 bg-blue-400/10" : "border-white/10 bg-slate-950/70 hover:border-white/20"
                } disabled:cursor-not-allowed disabled:opacity-60`}
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold text-white">{option.title}</span>
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                      active ? "bg-blue-300/15 text-blue-100" : "bg-white/5 text-slate-400"
                    }`}
                  >
                    {active ? "Enabled" : "Available"}
                  </span>
                </div>
                <p className="mt-2 text-sm leading-6 text-slate-300">{option.blurb}</p>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

