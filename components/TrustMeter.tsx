"use client";

import { TRUST_AUTO_REVOKE_THRESHOLD, TRUST_MAX_DISPLAY } from "@/lib/trustEngine";

interface TrustMeterProps {
  score: number;
  revoked: boolean;
}

export default function TrustMeter({ score, revoked }: TrustMeterProps) {
  const clamped = Math.max(0, Math.min(TRUST_MAX_DISPLAY, score));
  const width = `${(clamped / TRUST_MAX_DISPLAY) * 100}%`;
  const danger = score < TRUST_AUTO_REVOKE_THRESHOLD;

  return (
    <section className="panel rounded-3xl p-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.32em] text-cyan-300/80">Trust Engine</p>
          <h2 className="mt-2 text-xl font-semibold text-white">Dynamic Trust Score</h2>
        </div>
        <div className="text-right">
          <p className="text-3xl font-semibold text-white">{score}</p>
          <p className="text-xs uppercase tracking-[0.2em] text-slate-400">
            Auto revoke below {TRUST_AUTO_REVOKE_THRESHOLD}
          </p>
        </div>
      </div>

      <div className="mt-5 overflow-hidden rounded-full border border-white/10 bg-slate-950/90">
        <div
          className={`h-4 rounded-full transition-all duration-500 ${
            revoked ? "bg-rose-400" : danger ? "bg-amber-400" : "bg-emerald-400"
          }`}
          style={{ width }}
        />
      </div>

      <div className="mt-4 flex items-center justify-between text-sm">
        <span className="text-slate-300">
          {revoked ? "Authority revoked" : danger ? "Risk is rising" : "Authority stable"}
        </span>
        <span className="text-slate-400">Allowed +5 / Blocked -10</span>
      </div>
    </section>
  );
}

