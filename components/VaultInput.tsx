"use client";

interface VaultInputProps {
  value: string;
  onChange: (value: string) => void;
  onSeal: () => Promise<void>;
  isBusy: boolean;
  isSealed: boolean;
}

export default function VaultInput({
  value,
  onChange,
  onSeal,
  isBusy,
  isSealed
}: VaultInputProps) {
  return (
    <section className="panel rounded-3xl p-6">
      <div className="mb-5 flex items-center justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.32em] text-cyan-300/80">Setup Panel</p>
          <h2 className="mt-2 text-xl font-semibold text-white">Secret Vault</h2>
        </div>
        <span className="rounded-full border border-cyan-400/20 bg-cyan-400/10 px-3 py-1 text-xs font-medium text-cyan-200">
          TEE Simulation Layer
        </span>
      </div>

      <label className="block text-sm font-medium text-slate-200" htmlFor="secret-input">
        API Key Or Secret Bundle
      </label>

      <div className="mt-3 flex flex-col gap-3">
        <input
          id="secret-input"
          type="password"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder='{"github_token":"...","datadog_api_key":"..."}'
          className="w-full rounded-2xl border border-white/10 bg-slate-950/80 px-4 py-3 text-sm text-white outline-none transition focus:border-cyan-300/50"
        />

        <button
          type="button"
          onClick={onSeal}
          disabled={isBusy || value.trim().length === 0}
          className="rounded-2xl bg-white px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-cyan-100 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isBusy ? "Sealing..." : isSealed ? "Rotate Secret" : "Seal Secret"}
        </button>
      </div>

      <p className="mt-4 text-sm leading-6 text-slate-300">
        Seal either a single secret or a JSON bundle for GitHub, Datadog, and Slack. It stays server-side and is
        never returned to the client.
      </p>

      <div className="mt-5 rounded-2xl border border-white/8 bg-slate-950/70 px-4 py-3">
        <p className="text-xs uppercase tracking-[0.26em] text-slate-400">Vault Status</p>
        <p className="mt-2 text-sm text-white">
          {isSealed
            ? "Secret sealed successfully. Agents can request actions without ever seeing raw credentials."
            : "No secret sealed yet. Seal one to activate the gateway."}
        </p>
      </div>
    </section>
  );
}
