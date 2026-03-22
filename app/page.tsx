"use client";

import { useEffect, useRef, useState } from "react";

import ExecutionLogs from "@/components/ExecutionLogs";
import ModeToggle from "@/components/ModeToggle";
import PolicyPanel from "@/components/PolicyPanel";
import TrustMeter from "@/components/TrustMeter";
import VaultInput from "@/components/VaultInput";
import { ACTION_CATALOG, DEMO_AGENT_ID } from "@/lib/agentSimulator";
import { DEFAULT_POLICY } from "@/lib/policyEngine";
import { TRUST_START } from "@/lib/trustEngine";
import {
  ActionAdapterType,
  ActionName,
  ClientSnapshot,
  ConfigurePayload,
  IntegrationMode,
  IntegrationSettings,
  LogEntry,
  PolicyConfig,
  VaultMode
} from "@/lib/types";

type AppTab = "brief" | "control" | "run" | "compare" | "integrate";
type ExecutionScenario = "standard" | "stress";

interface ScenarioDefinition {
  label: string;
  description: string;
  judgeNote: string;
  actions: ActionName[];
}

interface CompareResult {
  logs: LogEntry[];
  trustScore: number;
  revoked: boolean;
}

interface JudgeReport {
  ok: true;
  generatedAt: string;
  pitchLine: string;
  kagiEndpoint: string;
  readiness: {
    liveReadyCount: number;
    secret: {
      isStructured: boolean;
      hasGithubToken: boolean;
      hasDatadogApiKey: boolean;
      hasDatadogAppKey: boolean;
      hasSlackWebhookUrl: boolean;
    };
    actions: Record<
      ActionName,
      {
        action: ActionName;
        label: string;
        adapter: ActionAdapterType;
        configured: boolean;
        live: boolean;
        missing: string[];
      }
    >;
  };
  metrics: {
    totalLogs: number;
    allowedCount: number;
    blockedCount: number;
    systemCount: number;
    autoRevoked: boolean;
  };
}

const RUN_INTERVAL_MS = 900;

const TABS: Array<{
  id: AppTab;
  step: string;
  title: string;
  summary: string;
}> = [
  {
    id: "brief",
    step: "01",
    title: "Brief",
    summary: "Position the product the way judges will score it."
  },
  {
    id: "control",
    step: "02",
    title: "Control",
    summary: "Seal the secret and define authority."
  },
  {
    id: "run",
    step: "03",
    title: "Run",
    summary: "Execute one governed scenario."
  },
  {
    id: "compare",
    step: "04",
    title: "Compare",
    summary: "Show Unsafe and Protected side by side."
  },
  {
    id: "integrate",
    step: "05",
    title: "Integrate",
    summary: "Use Kagi as a live proxy layer."
  }
];

const EXECUTION_SCENARIOS: Record<ExecutionScenario, ScenarioDefinition> = {
  standard: {
    label: "Standard Demo",
    description: "Runs the same three actions once: deploy, access_logs, export_data.",
    judgeNote: "Best for establishing the unsafe vs protected contrast quickly.",
    actions: ["deploy", "access_logs", "export_data"]
  },
  stress: {
    label: "Judge Stress Test",
    description: "Repeats blocked attempts so Protected Mode visibly auto-revokes.",
    judgeNote: "Best for proving trust decay and automatic authority shutdown.",
    actions: [
      "deploy",
      "access_logs",
      "export_data",
      "access_logs",
      "export_data",
      "access_logs",
      "export_data"
    ]
  }
};

function createDefaultIntegrationSettings(): IntegrationSettings {
  return {
    actions: {
      deploy: {
        adapter: "github_actions",
        webhookUrl: "",
        githubOwner: "",
        githubRepo: "",
        githubWorkflowId: "",
        githubRef: "main",
        datadogBaseUrl: "https://api.datadoghq.com",
        datadogQuery: "service:*",
        datadogFrom: "now-15m",
        datadogTo: "now",
        slackWebhookUrl: "",
        slackMessagePrefix: "Kagi Vault export request"
      },
      access_logs: {
        adapter: "datadog_logs",
        webhookUrl: "",
        githubOwner: "",
        githubRepo: "",
        githubWorkflowId: "",
        githubRef: "main",
        datadogBaseUrl: "https://api.datadoghq.com",
        datadogQuery: "service:*",
        datadogFrom: "now-15m",
        datadogTo: "now",
        slackWebhookUrl: "",
        slackMessagePrefix: "Kagi Vault export request"
      },
      export_data: {
        adapter: "slack_webhook",
        webhookUrl: "",
        githubOwner: "",
        githubRepo: "",
        githubWorkflowId: "",
        githubRef: "main",
        datadogBaseUrl: "https://api.datadoghq.com",
        datadogQuery: "service:*",
        datadogFrom: "now-15m",
        datadogTo: "now",
        slackWebhookUrl: "",
        slackMessagePrefix: "Kagi Vault export request"
      }
    }
  };
}

const DEFAULT_INTEGRATION_SETTINGS: IntegrationSettings = {
  ...createDefaultIntegrationSettings()
};

const ACTION_ADAPTER_OPTIONS: Record<
  ActionName,
  Array<{
    value: ActionAdapterType;
    label: string;
    blurb: string;
  }>
> = {
  deploy: [
    {
      value: "github_actions",
      label: "GitHub Actions",
      blurb: "Trigger a workflow dispatch in a real repository."
    },
    {
      value: "webhook",
      label: "Generic Webhook",
      blurb: "Forward the deploy request to any HTTP endpoint."
    },
    {
      value: "simulated",
      label: "Simulated",
      blurb: "Keep deploy inside the local demo."
    }
  ],
  access_logs: [
    {
      value: "datadog_logs",
      label: "Datadog Logs",
      blurb: "Query a named observability system directly."
    },
    {
      value: "webhook",
      label: "Generic Webhook",
      blurb: "Forward the request to another log gateway."
    },
    {
      value: "simulated",
      label: "Simulated",
      blurb: "Keep log access inside the local demo."
    }
  ],
  export_data: [
    {
      value: "slack_webhook",
      label: "Slack Webhook",
      blurb: "Send the export event into a real team workflow."
    },
    {
      value: "webhook",
      label: "Generic Webhook",
      blurb: "Forward the export request to any HTTP endpoint."
    },
    {
      value: "simulated",
      label: "Simulated",
      blurb: "Keep export behavior inside the local demo."
    }
  ]
};

function adapterLabel(adapter: ActionAdapterType) {
  switch (adapter) {
    case "github_actions":
      return "GitHub Actions";
    case "datadog_logs":
      return "Datadog Logs";
    case "slack_webhook":
      return "Slack Webhook";
    case "webhook":
      return "Generic Webhook";
    default:
      return "Simulated";
  }
}

const proxyExample = `fetch("/api/execute", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    action: "deploy",
    agent_id: "agent-ic3-alpha"
  })
});`;

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json"
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

async function getJson<T>(url: string) {
  const response = await fetch(url);
  const data = (await response.json()) as T & { error?: string };

  if (!response.ok) {
    throw new Error(data.error ?? "Request failed");
  }

  return data;
}

async function postJson<T>(url: string, body: unknown) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });

  const data = (await response.json()) as T & { error?: string };

  if (!response.ok) {
    throw new Error(data.error ?? "Request failed");
  }

  return data;
}

function CompareColumn({
  title,
  summary,
  result
}: {
  title: string;
  summary: string;
  result: CompareResult | null;
}) {
  if (!result) {
    return (
      <section className="panel rounded-3xl p-6">
        <p className="text-xs uppercase tracking-[0.32em] text-cyan-300/80">{title}</p>
        <p className="mt-3 text-sm leading-6 text-slate-300">{summary}</p>
        <div className="mt-5 rounded-2xl border border-dashed border-white/10 bg-slate-950/70 px-4 py-10 text-center text-sm text-slate-400">
          No compare run yet.
        </div>
      </section>
    );
  }

  return (
    <section className="panel rounded-3xl p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.32em] text-cyan-300/80">{title}</p>
          <p className="mt-3 text-sm leading-6 text-slate-300">{summary}</p>
        </div>
        <div className="text-right">
          <p className="text-2xl font-semibold text-white">{result.trustScore}</p>
          <p className={`text-xs uppercase tracking-[0.18em] ${result.revoked ? "text-rose-300" : "text-slate-400"}`}>
            {result.revoked ? "Revoked" : "Completed"}
          </p>
        </div>
      </div>

      <div className="mt-5 space-y-3 rounded-3xl border border-white/8 bg-slate-950/75 p-4">
        {result.logs.map((log) => (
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
            <p className="text-sm font-semibold text-white">
              [{log.action}] {log.message}
            </p>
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
            <div className="mt-2 flex items-center justify-between gap-3 text-xs uppercase tracking-[0.16em] text-slate-400">
              <span>{log.service}</span>
              <span>Trust {log.trustScore}</span>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<AppTab>("brief");
  const [scenario, setScenario] = useState<ExecutionScenario>("standard");
  const [secretInput, setSecretInput] = useState("");
  const [isSealed, setIsSealed] = useState(false);
  const [isSealing, setIsSealing] = useState(false);
  const [mode, setMode] = useState<VaultMode>("protected");
  const [integrationMode, setIntegrationMode] = useState<IntegrationMode>("standalone");
  const [policy, setPolicy] = useState<PolicyConfig>(DEFAULT_POLICY);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [trustScore, setTrustScore] = useState(TRUST_START);
  const [isRunning, setIsRunning] = useState(false);
  const [isRevoked, setIsRevoked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeAction, setActiveAction] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");
  const [integrationSettings, setIntegrationSettings] = useState<IntegrationSettings>(DEFAULT_INTEGRATION_SETTINGS);
  const [isSavingIntegration, setIsSavingIntegration] = useState(false);
  const [judgeReport, setJudgeReport] = useState<JudgeReport | null>(null);
  const [isDownloadingReport, setIsDownloadingReport] = useState(false);
  const [compareResults, setCompareResults] = useState<{
    unsafe: CompareResult | null;
    protected: CompareResult | null;
  }>({
    unsafe: null,
    protected: null
  });
  const [isCompareRunning, setIsCompareRunning] = useState(false);

  const stopRef = useRef(false);
  const currentScenario = EXECUTION_SCENARIOS[scenario];
  const endpoint = judgeReport?.kagiEndpoint ?? (origin ? `${origin}/api/execute` : "/api/execute");
  const actionConfigs = integrationSettings.actions;
  const configuredLiveAdapters = (["deploy", "access_logs", "export_data"] as ActionName[])
    .map((action) => actionConfigs[action].adapter)
    .filter((adapter) => adapter !== "simulated");
  const targetSummary =
    configuredLiveAdapters.length > 0
      ? Array.from(new Set(configuredLiveAdapters.map(adapterLabel))).join(", ")
      : "Simulated";
  const displayedPolicy: PolicyConfig =
    mode === "unsafe"
      ? {
          allowed: ["deploy", "access_logs", "export_data"],
          blocked: [],
          limit: null
        }
      : policy;

  const refreshJudgeReport = async () => {
    const response = await getJson<JudgeReport>("/api/report");
    setJudgeReport(response);
    return response;
  };

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      try {
        const [response, report] = await Promise.all([
          getJson<{
            ok: true;
            snapshot: ClientSnapshot;
          }>("/api/bootstrap"),
          getJson<JudgeReport>("/api/report")
        ]);

        if (cancelled) {
          return;
        }

        setJudgeReport(report);
        setOrigin(window.location.origin);
        setIsSealed(response.snapshot.secretSealed);
        setTrustScore(response.snapshot.trustScore);
        setIsRevoked(response.snapshot.revoked);
        setMode(response.snapshot.mode);
        setIntegrationMode(response.snapshot.integrationMode);
        setPolicy(response.snapshot.policy);
        setLogs(response.snapshot.logs);
        setIntegrationSettings(response.snapshot.integrationSettings);
      } catch {
        try {
          const report = await getJson<JudgeReport>("/api/report");

          if (!cancelled) {
            setJudgeReport(report);
            setOrigin(window.location.origin);
          }
        } catch {
          if (!cancelled) {
            setOrigin(window.location.origin);
          }
        }
      }
    }

    void bootstrap();

    return () => {
      cancelled = true;
    };
  }, []);

  const summaryCards = [
    {
      label: "Secret",
      value: isSealed ? "Sealed" : "Missing",
      tone: isSealed ? "text-emerald-300" : "text-amber-300"
    },
    {
      label: "Mode",
      value: mode === "unsafe" ? "Unsafe" : "Protected",
      tone: mode === "unsafe" ? "text-rose-300" : "text-cyan-200"
    },
    {
      label: "Scenario",
      value: currentScenario.label,
      tone: "text-white"
    },
    {
      label: "Target",
      value: targetSummary,
      tone: configuredLiveAdapters.length > 0 ? "text-emerald-300" : "text-slate-200"
    },
    {
      label: "Runtime",
      value: isRunning ? "Executing" : isCompareRunning ? "Comparing" : isRevoked ? "Revoked" : "Idle",
      tone: isRunning || isCompareRunning ? "text-cyan-200" : isRevoked ? "text-rose-300" : "text-slate-200"
    },
    {
      label: "Trust",
      value: String(trustScore),
      tone: trustScore < 50 ? "text-rose-300" : "text-white"
    }
  ];

  const appendLogEntry = (entry: LogEntry | null | undefined) => {
    if (!entry) {
      return;
    }

    setLogs((current) => [...current, entry]);
    setTrustScore(entry.trustScore);
  };

  const handleSealSecret = async () => {
    setError(null);
    setIsSealing(true);

    try {
      await postJson("/api/storeSecret", {
        secret: secretInput
      });

      setIsSealed(true);
      setSecretInput("");
      await refreshJudgeReport();
      setActiveTab("control");
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "Failed to seal secret");
    } finally {
      setIsSealing(false);
    }
  };

  const handleSaveIntegration = async () => {
    setError(null);
    setIsSavingIntegration(true);

    try {
      const response = await postJson<{
        ok: true;
        settings: IntegrationSettings;
      }>("/api/integration", integrationSettings);

      setIntegrationSettings(response.settings);
      await refreshJudgeReport();
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "Failed to save integration settings");
    } finally {
      setIsSavingIntegration(false);
    }
  };

  const handleDownloadJudgeReport = async () => {
    setError(null);
    setIsDownloadingReport(true);

    try {
      const report = await refreshJudgeReport();
      downloadJson(`kagi-vault-judge-report-${Date.now()}.json`, report);
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "Failed to export judge report");
    } finally {
      setIsDownloadingReport(false);
    }
  };

  const handleRevoke = async () => {
    stopRef.current = true;
    setActiveTab("run");
    setError(null);

    try {
      const response = await postJson<{
        revoked: boolean;
        trustScore: number;
        systemLog: LogEntry | null;
      }>("/api/revoke", {});

      setIsRevoked(response.revoked);
      setIsRunning(false);
      setActiveAction(null);

      if (response.systemLog) {
        appendLogEntry(response.systemLog);
      }

      setTrustScore(response.trustScore);
      await refreshJudgeReport();
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "Failed to revoke authority");
    }
  };

  const runScenarioForMode = async (modeToRun: VaultMode): Promise<CompareResult> => {
    const capturedLogs: LogEntry[] = [];
    let latestTrust = TRUST_START;
    let revoked = false;

    await postJson("/api/configure", {
      mode: modeToRun,
      integrationMode,
      policy,
      agent_id: `${DEMO_AGENT_ID}-${modeToRun}`
    });

    for (const action of currentScenario.actions) {
      const response = await postJson<{
        revoked: boolean;
        trustScore: number;
        log?: LogEntry;
        systemLog?: LogEntry | null;
      }>("/api/execute", {
        action,
        agent_id: `${DEMO_AGENT_ID}-${modeToRun}`
      });

      if (response.log) {
        capturedLogs.push(response.log);
      }

      if (response.systemLog) {
        capturedLogs.push(response.systemLog);
      }

      latestTrust = response.trustScore;

      if (response.revoked) {
        revoked = true;
        break;
      }
    }

    if (!revoked) {
      capturedLogs.push({
        id: `compare-complete-${modeToRun}-${Date.now()}`,
        action: "System",
        service: "Kagi Control Plane",
        status: "system",
        message:
          modeToRun === "unsafe"
            ? "Unsafe mode completed. All requests executed."
            : "Protected mode completed. Policy-enforced result captured.",
        trustDelta: 0,
        trustScore: latestTrust,
        timestamp: new Date().toISOString()
      });
    }

    return {
      logs: capturedLogs,
      trustScore: latestTrust,
      revoked
    };
  };

  const handleRunCompare = async () => {
    if (!isSealed) {
      setError("Seal a secret before running the compare view.");
      setActiveTab("control");
      return;
    }

    setActiveTab("compare");
    setError(null);
    setIsCompareRunning(true);

    try {
      const unsafe = await runScenarioForMode("unsafe");
      const protectedResult = await runScenarioForMode("protected");

      setCompareResults({
        unsafe,
        protected: protectedResult
      });
      setLogs(protectedResult.logs);
      setTrustScore(protectedResult.trustScore);
      setIsRevoked(protectedResult.revoked);
      await refreshJudgeReport();
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "Compare run failed");
    } finally {
      setIsCompareRunning(false);
    }
  };

  const handleStartExecution = async () => {
    if (!isSealed) {
      setError("Seal a secret before starting the agent.");
      setActiveTab("control");
      return;
    }

    setActiveTab("run");
    setError(null);
    setLogs([]);
    setTrustScore(TRUST_START);
    setIsRevoked(false);
    setIsRunning(true);
    setActiveAction(null);
    stopRef.current = false;

    let latestTrust = TRUST_START;

    try {
      const payload: ConfigurePayload = {
        mode,
        integrationMode,
        policy
      };

      await postJson("/api/configure", {
        ...payload,
        agent_id: DEMO_AGENT_ID
      });

      for (const action of currentScenario.actions) {
        if (stopRef.current) {
          break;
        }

        setActiveAction(action);
        await delay(RUN_INTERVAL_MS);

        if (stopRef.current) {
          break;
        }

        const response = await postJson<{
          revoked: boolean;
          trustScore: number;
          log?: LogEntry;
          systemLog?: LogEntry | null;
        }>("/api/execute", {
          action,
          agent_id: DEMO_AGENT_ID
        });

        appendLogEntry(response.log);
        appendLogEntry(response.systemLog ?? null);
        latestTrust = response.trustScore;

        if (response.revoked) {
          stopRef.current = true;
          setIsRevoked(true);
          break;
        }
      }

      if (!stopRef.current) {
        appendLogEntry({
          id: `system-complete-${Date.now()}`,
          action: "System",
          service: "Kagi Control Plane",
          status: "system",
          message:
            mode === "unsafe"
              ? "Unsafe mode completed. Every requested action reached its target."
              : "Protected mode completed. Only approved actions executed through the Kagi proxy.",
          trustDelta: 0,
          trustScore: latestTrust,
          timestamp: new Date().toISOString()
        });
      }
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "Execution failed");
    } finally {
      void refreshJudgeReport();
      setIsRunning(false);
      setActiveAction(null);
    }
  };

  return (
    <main className="min-h-screen">
      <div className="mx-auto max-w-7xl px-6 py-8 sm:px-8 lg:px-10">
        <section className="panel rounded-[2rem] p-6 sm:p-8">
          <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr] xl:items-end">
            <div>
              <p className="text-xs uppercase tracking-[0.38em] text-cyan-300/80">KAGI VAULT</p>
              <h1 className="mt-4 max-w-3xl text-4xl font-semibold leading-tight text-white sm:text-5xl">
                Governed Agent Execution For Accelerator-Grade Evaluation
              </h1>
              <p className="mt-4 max-w-3xl text-lg leading-8 text-slate-300">
                The product argument is simple: agents should ask Kagi to act, not carry raw authority themselves.
              </p>
            </div>

            <div className="rounded-[1.75rem] border border-cyan-300/15 bg-cyan-400/10 p-6 shadow-glow">
              <p className="text-xs uppercase tracking-[0.32em] text-cyan-200/80">Judge Lens</p>
              <p className="mt-3 text-base font-medium text-white">
                The strongest demo sequence is Unsafe baseline, Protected rerun, then split-screen compare and live
                integration.
              </p>
              <p className="mt-4 text-sm leading-6 text-cyan-50/90">
                This version persists state across restart with Vercel-safe external storage, supports named native
                adapters, and has a dedicated side-by-side compare view with judge export.
              </p>
              <p className="mt-4 text-xs uppercase tracking-[0.18em] text-cyan-100/80">
                Live adapters armed: {judgeReport?.readiness.liveReadyCount ?? 0}/3
              </p>
            </div>
          </div>

          <div className="mt-6 grid gap-3 md:grid-cols-3 xl:grid-cols-6">
            {summaryCards.map((card) => (
              <div key={card.label} className="rounded-2xl border border-white/10 bg-slate-950/70 p-4">
                <p className="text-xs uppercase tracking-[0.22em] text-slate-400">{card.label}</p>
                <p className={`mt-2 text-lg font-semibold ${card.tone}`}>{card.value}</p>
              </div>
            ))}
          </div>

          <div className="mt-6 grid gap-3 md:grid-cols-3 xl:grid-cols-5">
            {TABS.map((tab) => {
              const active = tab.id === activeTab;

              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`rounded-2xl border px-4 py-4 text-left transition ${
                    active
                      ? "border-cyan-300/40 bg-cyan-400/10 shadow-glow"
                      : "border-white/10 bg-slate-950/70 hover:border-white/20"
                  }`}
                >
                  <p className="text-xs uppercase tracking-[0.24em] text-slate-400">{tab.step}</p>
                  <p className="mt-2 text-lg font-semibold text-white">{tab.title}</p>
                  <p className="mt-2 text-sm leading-6 text-slate-300">{tab.summary}</p>
                </button>
              );
            })}
          </div>
        </section>

        {error ? (
          <div className="mt-6 rounded-2xl border border-rose-400/20 bg-rose-400/10 px-4 py-3 text-sm text-rose-100">
            {error}
          </div>
        ) : null}

        {activeTab === "brief" ? (
          <div className="mt-6 space-y-6">
            <section className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
              <div className="panel rounded-3xl p-6">
                <p className="text-xs uppercase tracking-[0.32em] text-cyan-300/80">Core Positioning</p>
                <h2 className="mt-2 text-2xl font-semibold text-white">Kagi Vault is an execution gateway, not a secret form.</h2>
                <p className="mt-4 text-sm leading-7 text-slate-300">
                  The accelerator-friendly framing is execution control. Secrets stay sealed on the server, agents hit
                  one policy-enforced endpoint, logs are visible, trust changes are measurable, and authority can be
                  revoked mid-stream.
                </p>

                <div className="mt-6 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => setActiveTab("control")}
                    className="rounded-2xl bg-white px-5 py-3 text-sm font-semibold text-slate-950 transition hover:bg-cyan-100"
                  >
                    Open Controls
                  </button>
                  <button
                    type="button"
                    onClick={handleRunCompare}
                    disabled={isCompareRunning}
                    className="rounded-2xl border border-white/10 bg-slate-950/70 px-5 py-3 text-sm font-semibold text-white transition hover:border-white/20 disabled:opacity-60"
                  >
                    {isCompareRunning ? "Preparing Compare..." : "Run Split Compare"}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadJudgeReport}
                    disabled={isDownloadingReport}
                    className="rounded-2xl border border-cyan-300/20 bg-cyan-400/10 px-5 py-3 text-sm font-semibold text-cyan-50 transition hover:bg-cyan-400/15 disabled:opacity-60"
                  >
                    {isDownloadingReport ? "Exporting Report..." : "Download Judge Report"}
                  </button>
                </div>
              </div>

              <div className="panel rounded-3xl p-6">
                <p className="text-xs uppercase tracking-[0.32em] text-cyan-300/80">What Changed</p>
                <div className="mt-4 space-y-3">
                  {[
                    "State survives server restart through Redis on Vercel, with local file fallback in dev.",
                    "Named adapters now target GitHub Actions, Datadog Logs, and Slack.",
                    "Unsafe and Protected can now be shown in a dedicated compare view.",
                    "A judge report exports current readiness, policy posture, and audit evidence."
                  ].map((item) => (
                    <div key={item} className="rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3 text-sm text-slate-200">
                      {item}
                    </div>
                  ))}
                </div>
              </div>
            </section>

            <section className="grid gap-6 lg:grid-cols-3">
              <div className="panel rounded-3xl p-6">
                <p className="text-xs uppercase tracking-[0.32em] text-cyan-300/80">Security Boundary</p>
                <p className="mt-3 text-lg font-semibold text-white">Secret stays inside Kagi.</p>
                  <p className="mt-3 text-sm leading-6 text-slate-300">
                  The agent never receives the raw credential. Even native adapters and webhook forwarding stay
                  brokered server-side.
                </p>
              </div>

              <div className="panel rounded-3xl p-6">
                <p className="text-xs uppercase tracking-[0.32em] text-cyan-300/80">Control Evidence</p>
                <p className="mt-3 text-lg font-semibold text-white">Every action is visible.</p>
                <p className="mt-3 text-sm leading-6 text-slate-300">
                  Judges can see exactly which requests executed, which were blocked, and when trust forced revoke.
                </p>
              </div>

              <div className="panel rounded-3xl p-6">
                <p className="text-xs uppercase tracking-[0.32em] text-cyan-300/80">Integration Story</p>
                <p className="mt-3 text-lg font-semibold text-white">Replace direct calls with one endpoint.</p>
                <p className="mt-3 text-sm leading-6 text-slate-300">
                  This is now credible because the proxy can call named systems directly, not just a generic webhook.
                </p>
              </div>
            </section>
          </div>
        ) : null}

        {activeTab === "control" ? (
          <div className="mt-6 space-y-6">
            <section className="grid gap-6 xl:grid-cols-[360px_1fr]">
              <VaultInput
                value={secretInput}
                onChange={setSecretInput}
                onSeal={handleSealSecret}
                isBusy={isSealing}
                isSealed={isSealed}
              />

              <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
                <ModeToggle
                  mode={mode}
                  integrationMode={integrationMode}
                  onModeChange={setMode}
                  onIntegrationModeChange={setIntegrationMode}
                  disabled={isRunning || isCompareRunning}
                />

                <PolicyPanel
                  mode={mode}
                  policy={displayedPolicy}
                  onLimitChange={(limit) => setPolicy((current) => ({ ...current, limit }))}
                  disabled={isRunning || isCompareRunning}
                />
              </div>
            </section>
          </div>
        ) : null}

        {activeTab === "run" ? (
          <div className="mt-6 space-y-6">
            <section className="grid gap-6 lg:grid-cols-[1fr_320px]">
              <div className="panel rounded-3xl p-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-xs uppercase tracking-[0.32em] text-cyan-300/80">Execution Console</p>
                    <h2 className="mt-2 text-xl font-semibold text-white">Run One Governed Scenario</h2>
                  </div>
                  <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-medium text-slate-300">
                    Agent ID: {DEMO_AGENT_ID}
                  </span>
                </div>

                <div className="mt-5 grid gap-3 md:grid-cols-2">
                  {(Object.keys(EXECUTION_SCENARIOS) as ExecutionScenario[]).map((option) => {
                    const active = option === scenario;
                    const item = EXECUTION_SCENARIOS[option];

                    return (
                      <button
                        key={option}
                        type="button"
                        onClick={() => setScenario(option)}
                        disabled={isRunning || isCompareRunning}
                        className={`rounded-2xl border p-4 text-left transition ${
                          active
                            ? "border-cyan-300/40 bg-cyan-400/10 shadow-glow"
                            : "border-white/10 bg-slate-950/70 hover:border-white/20"
                        } disabled:cursor-not-allowed disabled:opacity-60`}
                      >
                        <p className="text-sm font-semibold text-white">{item.label}</p>
                        <p className="mt-2 text-sm leading-6 text-slate-300">{item.description}</p>
                        <p className="mt-2 text-xs uppercase tracking-[0.18em] text-slate-400">{item.judgeNote}</p>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-5 grid gap-3 md:grid-cols-3 xl:grid-cols-4">
                  {currentScenario.actions.map((action, index) => {
                    const meta = ACTION_CATALOG[action];
                    const active = activeAction === action;

                    return (
                      <div
                        key={`${action}-${index}`}
                        className={`rounded-2xl border p-4 transition ${
                          active ? "border-cyan-300/40 bg-cyan-400/10 shadow-glow" : "border-white/10 bg-slate-950/70"
                        }`}
                      >
                        <p className="text-xs uppercase tracking-[0.18em] text-slate-400">Step {index + 1}</p>
                        <p className="mt-2 text-sm font-semibold text-white">{meta.label}</p>
                        <p className="mt-1 text-xs text-slate-400">{meta.service}</p>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-6 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={handleStartExecution}
                    disabled={!isSealed || isRunning || isCompareRunning}
                    className="rounded-2xl bg-white px-5 py-3 text-sm font-semibold text-slate-950 transition hover:bg-cyan-100 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isRunning ? "Execution Running..." : "Start Execution"}
                  </button>

                  <button
                    type="button"
                    onClick={handleRevoke}
                    disabled={!isRunning || isRevoked}
                    className="rounded-2xl border border-rose-400/30 bg-rose-400/10 px-5 py-3 text-sm font-semibold text-rose-100 transition hover:bg-rose-400/20 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Revoke Authority
                  </button>

                  <button
                    type="button"
                    onClick={handleRunCompare}
                    disabled={isRunning || isCompareRunning}
                    className="rounded-2xl border border-white/10 bg-slate-950/70 px-5 py-3 text-sm font-semibold text-white transition hover:border-white/20 disabled:opacity-60"
                  >
                    {isCompareRunning ? "Comparing..." : "Run Split Compare"}
                  </button>
                </div>

                <div className="mt-5 grid gap-4 md:grid-cols-3">
                  <div className="rounded-2xl border border-white/8 bg-slate-950/70 p-4">
                    <p className="text-xs uppercase tracking-[0.24em] text-slate-400">Mode Summary</p>
                    <p className="mt-2 text-sm leading-6 text-white">
                      {mode === "unsafe"
                        ? "Unsafe mode allows every requested action to execute."
                        : "Protected mode allows only approved actions and blocks the rest."}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-white/8 bg-slate-950/70 p-4">
                    <p className="text-xs uppercase tracking-[0.24em] text-slate-400">Scenario Goal</p>
                    <p className="mt-2 text-sm leading-6 text-white">{currentScenario.judgeNote}</p>
                  </div>

                  <div className="rounded-2xl border border-white/8 bg-slate-950/70 p-4">
                    <p className="text-xs uppercase tracking-[0.24em] text-slate-400">Execution Target</p>
                    <p className="mt-2 text-sm leading-6 text-white">
                      Deploy uses {adapterLabel(actionConfigs.deploy.adapter)}, logs use{" "}
                      {adapterLabel(actionConfigs.access_logs.adapter)}, and export uses{" "}
                      {adapterLabel(actionConfigs.export_data.adapter)}.
                    </p>
                  </div>
                </div>
              </div>

              <TrustMeter score={trustScore} revoked={isRevoked} />
            </section>

            <ExecutionLogs logs={logs} />
          </div>
        ) : null}

        {activeTab === "compare" ? (
          <div className="mt-6 space-y-6">
            <section className="panel rounded-3xl p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs uppercase tracking-[0.32em] text-cyan-300/80">Split-Screen Compare</p>
                  <h2 className="mt-2 text-xl font-semibold text-white">Unsafe vs Protected, same scenario, same agent</h2>
                </div>
                <button
                  type="button"
                  onClick={handleRunCompare}
                  disabled={isCompareRunning}
                  className="rounded-2xl bg-white px-5 py-3 text-sm font-semibold text-slate-950 transition hover:bg-cyan-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isCompareRunning ? "Running Compare..." : "Run Compare"}
                </button>
              </div>

              <div className="mt-5 grid gap-4 md:grid-cols-3">
                <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-4">
                  <p className="text-xs uppercase tracking-[0.24em] text-slate-400">Scenario</p>
                  <p className="mt-2 text-sm leading-6 text-white">{currentScenario.label}</p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-4">
                  <p className="text-xs uppercase tracking-[0.24em] text-slate-400">Why it matters</p>
                  <p className="mt-2 text-sm leading-6 text-white">
                    This is the fastest way to show the difference between raw authority and mediated authority.
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-4">
                  <p className="text-xs uppercase tracking-[0.24em] text-slate-400">Target Path</p>
                  <p className="mt-2 text-sm leading-6 text-white">
                    {targetSummary}
                  </p>
                </div>
              </div>
            </section>

            <section className="grid gap-6 xl:grid-cols-2">
              <CompareColumn
                title="Unsafe Mode"
                summary="Everything the agent asks for is allowed through."
                result={compareResults.unsafe}
              />
              <CompareColumn
                title="Protected Mode"
                summary="Policy blocks risky actions and trust can force revoke."
                result={compareResults.protected}
              />
            </section>
          </div>
        ) : null}

        {activeTab === "integrate" ? (
          <div className="mt-6 space-y-6">
            <section className="grid gap-6 xl:grid-cols-[1fr_1fr]">
              <div className="panel rounded-3xl p-6">
                <p className="text-xs uppercase tracking-[0.32em] text-cyan-300/80">Native Adapter Control</p>
                <h2 className="mt-2 text-2xl font-semibold text-white">Configure named systems, not just transports.</h2>
                <p className="mt-4 text-sm leading-7 text-slate-300">
                  Deploy can dispatch GitHub Actions, access logs can query Datadog Logs, and export can send to Slack.
                  Generic webhooks and simulated mode remain as fallbacks. The agent still never receives the
                  credential.
                </p>

                <div className="mt-5 space-y-5">
                  {(["deploy", "access_logs", "export_data"] as ActionName[]).map((action) => {
                    const config = actionConfigs[action];

                    return (
                      <div key={action} className="rounded-3xl border border-white/10 bg-slate-950/70 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <p className="text-sm font-semibold text-white">{ACTION_CATALOG[action].label}</p>
                            <p className="mt-1 text-xs uppercase tracking-[0.16em] text-slate-400">{ACTION_CATALOG[action].service}</p>
                          </div>
                          <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-medium text-slate-300">
                            {adapterLabel(config.adapter)}
                          </span>
                        </div>

                        <div className="mt-4 grid gap-3 md:grid-cols-3">
                          {ACTION_ADAPTER_OPTIONS[action].map((option) => {
                            const active = config.adapter === option.value;

                            return (
                              <button
                                key={`${action}-${option.value}`}
                                type="button"
                                onClick={() =>
                                  setIntegrationSettings((current) => ({
                                    ...current,
                                    actions: {
                                      ...current.actions,
                                      [action]: {
                                        ...current.actions[action],
                                        adapter: option.value
                                      }
                                    }
                                  }))
                                }
                                className={`rounded-2xl border p-4 text-left transition ${
                                  active
                                    ? "border-cyan-300/40 bg-cyan-400/10 shadow-glow"
                                    : "border-white/10 bg-slate-900/80 hover:border-white/20"
                                }`}
                              >
                                <p className="text-sm font-semibold text-white">{option.label}</p>
                                <p className="mt-2 text-sm leading-6 text-slate-300">{option.blurb}</p>
                              </button>
                            );
                          })}
                        </div>

                        {config.adapter === "github_actions" ? (
                          <div className="mt-4 grid gap-4 md:grid-cols-2">
                            <input
                              type="text"
                              value={config.githubOwner}
                              onChange={(event) =>
                                setIntegrationSettings((current) => ({
                                  ...current,
                                  actions: {
                                    ...current.actions,
                                    [action]: {
                                      ...current.actions[action],
                                      githubOwner: event.target.value
                                    }
                                  }
                                }))
                              }
                              placeholder="GitHub owner"
                              className="rounded-2xl border border-white/10 bg-slate-950/80 px-4 py-3 text-sm text-white outline-none transition focus:border-cyan-300/50"
                            />
                            <input
                              type="text"
                              value={config.githubRepo}
                              onChange={(event) =>
                                setIntegrationSettings((current) => ({
                                  ...current,
                                  actions: {
                                    ...current.actions,
                                    [action]: {
                                      ...current.actions[action],
                                      githubRepo: event.target.value
                                    }
                                  }
                                }))
                              }
                              placeholder="GitHub repo"
                              className="rounded-2xl border border-white/10 bg-slate-950/80 px-4 py-3 text-sm text-white outline-none transition focus:border-cyan-300/50"
                            />
                            <input
                              type="text"
                              value={config.githubWorkflowId}
                              onChange={(event) =>
                                setIntegrationSettings((current) => ({
                                  ...current,
                                  actions: {
                                    ...current.actions,
                                    [action]: {
                                      ...current.actions[action],
                                      githubWorkflowId: event.target.value
                                    }
                                  }
                                }))
                              }
                              placeholder="Workflow file or id"
                              className="rounded-2xl border border-white/10 bg-slate-950/80 px-4 py-3 text-sm text-white outline-none transition focus:border-cyan-300/50"
                            />
                            <input
                              type="text"
                              value={config.githubRef}
                              onChange={(event) =>
                                setIntegrationSettings((current) => ({
                                  ...current,
                                  actions: {
                                    ...current.actions,
                                    [action]: {
                                      ...current.actions[action],
                                      githubRef: event.target.value
                                    }
                                  }
                                }))
                              }
                              placeholder="Branch or ref"
                              className="rounded-2xl border border-white/10 bg-slate-950/80 px-4 py-3 text-sm text-white outline-none transition focus:border-cyan-300/50"
                            />
                          </div>
                        ) : null}

                        {config.adapter === "datadog_logs" ? (
                          <div className="mt-4 grid gap-4 md:grid-cols-2">
                            <input
                              type="url"
                              value={config.datadogBaseUrl}
                              onChange={(event) =>
                                setIntegrationSettings((current) => ({
                                  ...current,
                                  actions: {
                                    ...current.actions,
                                    [action]: {
                                      ...current.actions[action],
                                      datadogBaseUrl: event.target.value
                                    }
                                  }
                                }))
                              }
                              placeholder="https://api.datadoghq.com"
                              className="rounded-2xl border border-white/10 bg-slate-950/80 px-4 py-3 text-sm text-white outline-none transition focus:border-cyan-300/50"
                            />
                            <input
                              type="text"
                              value={config.datadogQuery}
                              onChange={(event) =>
                                setIntegrationSettings((current) => ({
                                  ...current,
                                  actions: {
                                    ...current.actions,
                                    [action]: {
                                      ...current.actions[action],
                                      datadogQuery: event.target.value
                                    }
                                  }
                                }))
                              }
                              placeholder="service:*"
                              className="rounded-2xl border border-white/10 bg-slate-950/80 px-4 py-3 text-sm text-white outline-none transition focus:border-cyan-300/50"
                            />
                            <input
                              type="text"
                              value={config.datadogFrom}
                              onChange={(event) =>
                                setIntegrationSettings((current) => ({
                                  ...current,
                                  actions: {
                                    ...current.actions,
                                    [action]: {
                                      ...current.actions[action],
                                      datadogFrom: event.target.value
                                    }
                                  }
                                }))
                              }
                              placeholder="now-15m"
                              className="rounded-2xl border border-white/10 bg-slate-950/80 px-4 py-3 text-sm text-white outline-none transition focus:border-cyan-300/50"
                            />
                            <input
                              type="text"
                              value={config.datadogTo}
                              onChange={(event) =>
                                setIntegrationSettings((current) => ({
                                  ...current,
                                  actions: {
                                    ...current.actions,
                                    [action]: {
                                      ...current.actions[action],
                                      datadogTo: event.target.value
                                    }
                                  }
                                }))
                              }
                              placeholder="now"
                              className="rounded-2xl border border-white/10 bg-slate-950/80 px-4 py-3 text-sm text-white outline-none transition focus:border-cyan-300/50"
                            />
                          </div>
                        ) : null}

                        {config.adapter === "slack_webhook" ? (
                          <div className="mt-4 grid gap-4 md:grid-cols-2">
                            <input
                              type="url"
                              value={config.slackWebhookUrl}
                              onChange={(event) =>
                                setIntegrationSettings((current) => ({
                                  ...current,
                                  actions: {
                                    ...current.actions,
                                    [action]: {
                                      ...current.actions[action],
                                      slackWebhookUrl: event.target.value
                                    }
                                  }
                                }))
                              }
                              placeholder="https://hooks.slack.com/services/..."
                              className="rounded-2xl border border-white/10 bg-slate-950/80 px-4 py-3 text-sm text-white outline-none transition focus:border-cyan-300/50"
                            />
                            <input
                              type="text"
                              value={config.slackMessagePrefix}
                              onChange={(event) =>
                                setIntegrationSettings((current) => ({
                                  ...current,
                                  actions: {
                                    ...current.actions,
                                    [action]: {
                                      ...current.actions[action],
                                      slackMessagePrefix: event.target.value
                                    }
                                  }
                                }))
                              }
                              placeholder="Slack message prefix"
                              className="rounded-2xl border border-white/10 bg-slate-950/80 px-4 py-3 text-sm text-white outline-none transition focus:border-cyan-300/50"
                            />
                          </div>
                        ) : null}

                        {config.adapter === "webhook" ? (
                          <div className="mt-4">
                            <input
                              type="url"
                              value={config.webhookUrl}
                              onChange={(event) =>
                                setIntegrationSettings((current) => ({
                                  ...current,
                                  actions: {
                                    ...current.actions,
                                    [action]: {
                                      ...current.actions[action],
                                      webhookUrl: event.target.value
                                    }
                                  }
                                }))
                              }
                              placeholder="https://example.com/webhook"
                              className="w-full rounded-2xl border border-white/10 bg-slate-950/80 px-4 py-3 text-sm text-white outline-none transition focus:border-cyan-300/50"
                            />
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>

                <div className="mt-6 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={handleSaveIntegration}
                    disabled={isSavingIntegration}
                    className="rounded-2xl bg-white px-5 py-3 text-sm font-semibold text-slate-950 transition hover:bg-cyan-100 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isSavingIntegration ? "Saving..." : "Save Integration Settings"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("run")}
                    className="rounded-2xl border border-white/10 bg-slate-950/70 px-5 py-3 text-sm font-semibold text-white transition hover:border-white/20"
                  >
                    Open Run Console
                  </button>
                </div>
              </div>

              <div className="panel rounded-3xl p-6">
                <p className="text-xs uppercase tracking-[0.32em] text-cyan-300/80">Proxy Contract</p>
                <p className="text-mono mt-4 text-sm text-white">{endpoint}</p>
                <p className="mt-4 text-sm leading-7 text-slate-300">
                  Kagi Vault now supports named adapters for GitHub Actions, Datadog Logs, Slack, plus generic
                  webhook fallback. In all cases, the client only knows the Kagi endpoint.
                </p>

                <div className="mt-5 grid gap-3 text-sm">
                  <div className="rounded-xl border border-rose-400/15 bg-rose-400/8 p-4 text-slate-200">
                    Without Kagi: agent {"->"} API using raw credential access
                  </div>
                  <div className="rounded-xl border border-emerald-400/15 bg-emerald-400/8 p-4 text-slate-200">
                    With Kagi: agent {"->"} Kagi Vault {"->"} API through governed execution
                  </div>
                </div>

                <pre className="text-mono mt-5 overflow-x-auto rounded-2xl border border-white/10 bg-slate-950/80 p-4 text-sm leading-6 text-slate-200">
                  <code>{proxyExample}</code>
                </pre>

                <div className="mt-5 rounded-2xl border border-white/10 bg-slate-950/70 p-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-slate-400">Secret Bundle Example</p>
                  <pre className="text-mono mt-3 overflow-x-auto text-sm leading-6 text-slate-200">
                    <code>{`{
  "github_token": "ghp_...",
  "datadog_api_key": "dd_api_...",
  "datadog_app_key": "dd_app_...",
  "slack_webhook_url": "https://hooks.slack.com/services/..."
}`}</code>
                  </pre>
                </div>
              </div>
            </section>

            <section className="panel rounded-3xl p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs uppercase tracking-[0.32em] text-cyan-300/80">Integration Readiness</p>
                  <h3 className="mt-2 text-xl font-semibold text-white">Judge-facing proof that the adapters are armed</h3>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadJudgeReport}
                  disabled={isDownloadingReport}
                  className="rounded-2xl border border-white/10 bg-slate-950/70 px-5 py-3 text-sm font-semibold text-white transition hover:border-white/20 disabled:opacity-60"
                >
                  {isDownloadingReport ? "Exporting..." : "Export Current Report"}
                </button>
              </div>

              <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-slate-400">Sealed Secret</p>
                  <p className="mt-2 text-lg font-semibold text-white">
                    {judgeReport?.readiness.secret.isStructured ? "Structured Bundle" : isSealed ? "Single Secret" : "Missing"}
                  </p>
                  <p className="mt-3 text-sm leading-6 text-slate-300">
                    GitHub {judgeReport?.readiness.secret.hasGithubToken ? "ready" : "missing"}, Datadog{" "}
                    {judgeReport?.readiness.secret.hasDatadogApiKey && judgeReport?.readiness.secret.hasDatadogAppKey
                      ? "ready"
                      : "missing"}
                    , Slack {judgeReport?.readiness.secret.hasSlackWebhookUrl ? "ready" : "missing"}.
                  </p>
                </div>

                {(["deploy", "access_logs", "export_data"] as ActionName[]).map((action) => {
                  const readiness = judgeReport?.readiness.actions[action];

                  return (
                    <div key={`readiness-${action}`} className="rounded-2xl border border-white/10 bg-slate-950/70 p-4">
                      <p className="text-xs uppercase tracking-[0.18em] text-slate-400">{ACTION_CATALOG[action].label}</p>
                      <p className="mt-2 text-lg font-semibold text-white">
                        {readiness ? adapterLabel(readiness.adapter) : adapterLabel(actionConfigs[action].adapter)}
                      </p>
                      <p
                        className={`mt-3 text-xs uppercase tracking-[0.18em] ${
                          readiness?.configured ? "text-emerald-300" : "text-amber-300"
                        }`}
                      >
                        {readiness?.configured ? "Ready" : "Needs Input"}
                      </p>
                      <p className="mt-3 text-sm leading-6 text-slate-300">
                        {readiness?.configured
                          ? "This path is configured well enough to demonstrate governed external execution."
                          : readiness?.missing.length
                            ? `Missing: ${readiness.missing.join(", ")}.`
                            : "This action is still in simulated mode."}
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="panel rounded-3xl p-6">
              <p className="text-xs uppercase tracking-[0.32em] text-cyan-300/80">Real Integration Notes</p>
              <div className="mt-5 grid gap-4 md:grid-cols-3">
                <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-4">
                  <p className="text-sm font-semibold text-white">Persisted state</p>
                  <p className="mt-2 text-sm leading-6 text-slate-300">
                    Secret seal status, logs, trust, and integration config persist through Upstash Redis on Vercel,
                    with local file fallback during development.
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-4">
                  <p className="text-sm font-semibold text-white">Live target path</p>
                  <p className="mt-2 text-sm leading-6 text-slate-300">
                    Allowed actions can now hit named systems directly: GitHub Actions, Datadog Logs, and Slack.
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-4">
                  <p className="text-sm font-semibold text-white">Control remains local</p>
                  <p className="mt-2 text-sm leading-6 text-slate-300">
                    Policy enforcement, trust scoring, and revoke stay inside Kagi regardless of the outbound target.
                  </p>
                </div>
              </div>
            </section>
          </div>
        ) : null}
      </div>
    </main>
  );
}
