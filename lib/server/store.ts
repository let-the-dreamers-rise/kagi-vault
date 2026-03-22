import { ACTION_CATALOG, DEMO_AGENT_ID } from "@/lib/agentSimulator";
import { DEFAULT_POLICY } from "@/lib/policyEngine";
import { TRUST_START } from "@/lib/trustEngine";
import {
  ActionIntegrationConfig,
  ActionName,
  ClientSnapshot,
  ConfigurePayload,
  IntegrationMode,
  IntegrationSettings,
  LogEntry,
  PolicyConfig,
  VaultMode
} from "@/lib/types";

import { getStorageBackend, readStoredState, writeStoredState } from "@/lib/server/stateStorage";

export interface VaultRuntimeState {
  sealedSecret: string | null;
  secretSealed: boolean;
  trustScore: number;
  revoked: boolean;
  revokeReason: string | null;
  mode: VaultMode;
  integrationMode: IntegrationMode;
  policy: PolicyConfig;
  actionCount: number;
  logs: LogEntry[];
  activeAgentId: string;
  runId: number;
  integrationSettings: IntegrationSettings;
}

const ACTIONS = Object.keys(ACTION_CATALOG) as ActionName[];

function defaultActionIntegrationConfig(): ActionIntegrationConfig {
  return {
    adapter: "simulated",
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
  };
}

function defaultIntegrationSettings(): IntegrationSettings {
  return {
    actions: {
      deploy: {
        ...defaultActionIntegrationConfig(),
        adapter: "github_actions"
      },
      access_logs: {
        ...defaultActionIntegrationConfig(),
        adapter: "datadog_logs"
      },
      export_data: {
        ...defaultActionIntegrationConfig(),
        adapter: "slack_webhook"
      }
    }
  };
}

function createDefaultStore(): VaultRuntimeState {
  return {
    sealedSecret: null,
    secretSealed: false,
    trustScore: TRUST_START,
    revoked: false,
    revokeReason: null,
    mode: "protected",
    integrationMode: "standalone",
    policy: DEFAULT_POLICY,
    actionCount: 0,
    logs: [],
    activeAgentId: DEMO_AGENT_ID,
    runId: 0,
    integrationSettings: defaultIntegrationSettings()
  };
}

function sanitizePolicy(input: unknown): PolicyConfig {
  if (!input || typeof input !== "object") {
    return DEFAULT_POLICY;
  }

  const draft = input as Partial<PolicyConfig>;
  const allowed = Array.isArray(draft.allowed)
    ? draft.allowed.filter((action): action is ActionName => ACTIONS.includes(action as ActionName))
    : DEFAULT_POLICY.allowed;
  const blocked = Array.isArray(draft.blocked)
    ? draft.blocked.filter((action): action is ActionName => ACTIONS.includes(action as ActionName))
    : DEFAULT_POLICY.blocked;
  const limit = typeof draft.limit === "number" && draft.limit > 0 ? draft.limit : null;

  return {
    allowed: allowed.length > 0 ? allowed : DEFAULT_POLICY.allowed,
    blocked,
    limit
  };
}

function sanitizeLogs(input: unknown): LogEntry[] {
  if (!Array.isArray(input)) {
    return [];
  }

  return input
    .filter((entry): entry is LogEntry => {
      return (
        typeof entry === "object" &&
        entry !== null &&
        typeof (entry as LogEntry).id === "string" &&
        typeof (entry as LogEntry).action === "string" &&
        typeof (entry as LogEntry).service === "string" &&
        typeof (entry as LogEntry).status === "string" &&
        typeof (entry as LogEntry).message === "string" &&
        (typeof (entry as LogEntry).externalUrl === "undefined" ||
          typeof (entry as LogEntry).externalUrl === "string") &&
        typeof (entry as LogEntry).trustDelta === "number" &&
        typeof (entry as LogEntry).trustScore === "number" &&
        typeof (entry as LogEntry).timestamp === "string"
      );
    })
    .slice(-200);
}

function sanitizeIntegrationSettings(input: unknown): IntegrationSettings {
  const defaults = defaultIntegrationSettings();

  if (!input || typeof input !== "object") {
    return defaults;
  }

  const draft = input as Partial<IntegrationSettings>;
  const legacyDraft = draft as Partial<{
    executionTarget: unknown;
    endpoints: Partial<Record<ActionName, unknown>>;
  }>;

  if ("executionTarget" in legacyDraft || "endpoints" in legacyDraft) {
    const legacyEndpoints =
      typeof legacyDraft.endpoints === "object" && legacyDraft.endpoints !== null
        ? legacyDraft.endpoints
        : undefined;
    const legacyAdapter = legacyDraft.executionTarget === "webhook" ? "webhook" : "simulated";

    return {
      actions: {
        deploy: {
          ...defaults.actions.deploy,
          adapter: legacyAdapter,
          webhookUrl: typeof legacyEndpoints?.deploy === "string" ? legacyEndpoints.deploy.trim() : ""
        },
        access_logs: {
          ...defaults.actions.access_logs,
          adapter: legacyAdapter,
          webhookUrl: typeof legacyEndpoints?.access_logs === "string" ? legacyEndpoints.access_logs.trim() : ""
        },
        export_data: {
          ...defaults.actions.export_data,
          adapter: legacyAdapter,
          webhookUrl: typeof legacyEndpoints?.export_data === "string" ? legacyEndpoints.export_data.trim() : ""
        }
      }
    };
  }

  const actionDraft =
    typeof draft.actions === "object" && draft.actions !== null
      ? (draft.actions as Partial<Record<ActionName, Partial<ActionIntegrationConfig>>>)
      : {};

  const actions = ACTIONS.reduce<Record<ActionName, ActionIntegrationConfig>>((accumulator, action) => {
    const source = typeof actionDraft[action] === "object" && actionDraft[action] !== null ? actionDraft[action] : {};
    const base = defaults.actions[action];
    const candidate = source as Partial<ActionIntegrationConfig>;

    accumulator[action] = {
      ...base,
      adapter:
        candidate.adapter === "webhook" ||
        candidate.adapter === "github_actions" ||
        candidate.adapter === "datadog_logs" ||
        candidate.adapter === "slack_webhook"
          ? candidate.adapter
          : "simulated",
      webhookUrl: typeof candidate.webhookUrl === "string" ? candidate.webhookUrl.trim() : base.webhookUrl,
      githubOwner: typeof candidate.githubOwner === "string" ? candidate.githubOwner.trim() : base.githubOwner,
      githubRepo: typeof candidate.githubRepo === "string" ? candidate.githubRepo.trim() : base.githubRepo,
      githubWorkflowId:
        typeof candidate.githubWorkflowId === "string" ? candidate.githubWorkflowId.trim() : base.githubWorkflowId,
      githubRef:
        typeof candidate.githubRef === "string" && candidate.githubRef.trim().length > 0
          ? candidate.githubRef.trim()
          : base.githubRef,
      datadogBaseUrl:
        typeof candidate.datadogBaseUrl === "string" && candidate.datadogBaseUrl.trim().length > 0
          ? candidate.datadogBaseUrl.trim()
          : base.datadogBaseUrl,
      datadogQuery:
        typeof candidate.datadogQuery === "string" && candidate.datadogQuery.trim().length > 0
          ? candidate.datadogQuery.trim()
          : base.datadogQuery,
      datadogFrom:
        typeof candidate.datadogFrom === "string" && candidate.datadogFrom.trim().length > 0
          ? candidate.datadogFrom.trim()
          : base.datadogFrom,
      datadogTo:
        typeof candidate.datadogTo === "string" && candidate.datadogTo.trim().length > 0
          ? candidate.datadogTo.trim()
          : base.datadogTo,
      slackWebhookUrl:
        typeof candidate.slackWebhookUrl === "string" ? candidate.slackWebhookUrl.trim() : base.slackWebhookUrl,
      slackMessagePrefix:
        typeof candidate.slackMessagePrefix === "string" && candidate.slackMessagePrefix.trim().length > 0
          ? candidate.slackMessagePrefix.trim()
          : base.slackMessagePrefix
    };

    return accumulator;
  }, {} as Record<ActionName, ActionIntegrationConfig>);

  return {
    actions
  };
}

async function loadStore(): Promise<VaultRuntimeState> {
  const defaults = createDefaultStore();
  const persisted = await readStoredState<Partial<VaultRuntimeState>>();

  if (!persisted) {
    return defaults;
  }

  return {
    ...defaults,
    ...persisted,
    sealedSecret: typeof persisted.sealedSecret === "string" ? persisted.sealedSecret : null,
    secretSealed:
      typeof persisted.sealedSecret === "string"
        ? true
        : typeof persisted.secretSealed === "boolean"
          ? persisted.secretSealed
          : false,
    trustScore: typeof persisted.trustScore === "number" ? persisted.trustScore : TRUST_START,
    revoked: typeof persisted.revoked === "boolean" ? persisted.revoked : false,
    revokeReason: typeof persisted.revokeReason === "string" ? persisted.revokeReason : null,
    mode: persisted.mode === "unsafe" ? "unsafe" : "protected",
    integrationMode: persisted.integrationMode === "api" ? "api" : "standalone",
    policy: sanitizePolicy(persisted.policy),
    actionCount: typeof persisted.actionCount === "number" ? persisted.actionCount : 0,
    logs: sanitizeLogs(persisted.logs),
    activeAgentId: typeof persisted.activeAgentId === "string" ? persisted.activeAgentId : DEMO_AGENT_ID,
    runId: typeof persisted.runId === "number" ? persisted.runId : 0,
    integrationSettings: sanitizeIntegrationSettings(persisted.integrationSettings)
  };
}

export function getStorageMode() {
  return getStorageBackend();
}

export async function getVaultStore() {
  return loadStore();
}

export async function persistStore(store: VaultRuntimeState) {
  await writeStoredState(store);
}

export async function getClientSnapshot(): Promise<ClientSnapshot> {
  const store = await getVaultStore();

  return {
    secretSealed: store.secretSealed,
    trustScore: store.trustScore,
    revoked: store.revoked,
    mode: store.mode,
    integrationMode: store.integrationMode,
    policy: store.policy,
    logs: store.logs,
    integrationSettings: store.integrationSettings
  };
}

export async function sealSecret(secret: string) {
  const store = await getVaultStore();
  store.sealedSecret = secret;
  store.secretSealed = true;
  await persistStore(store);

  return store;
}

export async function updateIntegrationSettings(settings: IntegrationSettings) {
  const store = await getVaultStore();
  store.integrationSettings = sanitizeIntegrationSettings(settings);
  await persistStore(store);

  return store;
}

export async function configureRun(payload: ConfigurePayload & { agentId?: string }) {
  const store = await getVaultStore();
  store.mode = payload.mode;
  store.integrationMode = payload.integrationMode;
  store.policy = sanitizePolicy(payload.policy);
  store.trustScore = TRUST_START;
  store.revoked = false;
  store.revokeReason = null;
  store.actionCount = 0;
  store.logs = [];
  store.runId += 1;
  store.activeAgentId = payload.agentId ?? DEMO_AGENT_ID;
  await persistStore(store);

  return store;
}

export function createActionLog(input: {
  action: ActionName;
  status: "allowed" | "blocked";
  message: string;
  externalUrl?: string;
  trustDelta: number;
  trustScore: number;
  service?: string;
}) {
  const meta = ACTION_CATALOG[input.action];

  return {
    id: `${input.action}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    action: meta.label,
    service: input.service ?? meta.service,
    status: input.status,
    message: input.message,
    externalUrl: input.externalUrl,
    trustDelta: input.trustDelta,
    trustScore: input.trustScore,
    timestamp: new Date().toISOString()
  } satisfies LogEntry;
}

export function createSystemLog(message: string, trustScore: number) {
  return {
    id: `system-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    action: "System",
    service: "Kagi Control Plane",
    status: "system",
    message,
    trustDelta: 0,
    trustScore,
    timestamp: new Date().toISOString()
  } satisfies LogEntry;
}

export function appendLog(store: VaultRuntimeState, log: LogEntry) {
  store.logs = [...store.logs, log].slice(-200);
}

export function incrementActionCount(store: VaultRuntimeState) {
  store.actionCount += 1;
}

export function revokeAuthority(store: VaultRuntimeState, reason: string) {
  if (!store.revoked) {
    store.revoked = true;
    store.revokeReason = reason;
  }

  return createSystemLog(reason, store.trustScore);
}
