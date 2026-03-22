import fs from "fs";
import path from "path";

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

interface VaultRuntimeState {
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

const DATA_DIR = path.join(process.cwd(), ".data");
const STORE_PATH = path.join(DATA_DIR, "kagi-vault-state.json");
const ACTIONS = Object.keys(ACTION_CATALOG) as ActionName[];

declare global {
  // eslint-disable-next-line no-var
  var __KAGI_VAULT_STORE__: VaultRuntimeState | undefined;
}

function defaultActionIntegrationConfig(action: ActionName): ActionIntegrationConfig {
  if (action === "deploy") {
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

  if (action === "access_logs") {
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
        ...defaultActionIntegrationConfig("deploy"),
        adapter: "github_actions"
      },
      access_logs: {
        ...defaultActionIntegrationConfig("access_logs"),
        adapter: "datadog_logs"
      },
      export_data: {
        ...defaultActionIntegrationConfig("export_data"),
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

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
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

  // Backward compatibility for the earlier single-target config.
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
    const adapterCandidate = (source as Partial<ActionIntegrationConfig>).adapter;

    accumulator[action] = {
      ...base,
      adapter:
        adapterCandidate === "webhook" ||
        adapterCandidate === "github_actions" ||
        adapterCandidate === "datadog_logs" ||
        adapterCandidate === "slack_webhook"
          ? adapterCandidate
          : "simulated",
      webhookUrl:
        typeof (source as Partial<ActionIntegrationConfig>).webhookUrl === "string"
          ? (source as Partial<ActionIntegrationConfig>).webhookUrl!.trim()
          : base.webhookUrl,
      githubOwner:
        typeof (source as Partial<ActionIntegrationConfig>).githubOwner === "string"
          ? (source as Partial<ActionIntegrationConfig>).githubOwner!.trim()
          : base.githubOwner,
      githubRepo:
        typeof (source as Partial<ActionIntegrationConfig>).githubRepo === "string"
          ? (source as Partial<ActionIntegrationConfig>).githubRepo!.trim()
          : base.githubRepo,
      githubWorkflowId:
        typeof (source as Partial<ActionIntegrationConfig>).githubWorkflowId === "string"
          ? (source as Partial<ActionIntegrationConfig>).githubWorkflowId!.trim()
          : base.githubWorkflowId,
      githubRef:
        typeof (source as Partial<ActionIntegrationConfig>).githubRef === "string" &&
        (source as Partial<ActionIntegrationConfig>).githubRef!.trim().length > 0
          ? (source as Partial<ActionIntegrationConfig>).githubRef!.trim()
          : base.githubRef,
      datadogBaseUrl:
        typeof (source as Partial<ActionIntegrationConfig>).datadogBaseUrl === "string" &&
        (source as Partial<ActionIntegrationConfig>).datadogBaseUrl!.trim().length > 0
          ? (source as Partial<ActionIntegrationConfig>).datadogBaseUrl!.trim()
          : base.datadogBaseUrl,
      datadogQuery:
        typeof (source as Partial<ActionIntegrationConfig>).datadogQuery === "string" &&
        (source as Partial<ActionIntegrationConfig>).datadogQuery!.trim().length > 0
          ? (source as Partial<ActionIntegrationConfig>).datadogQuery!.trim()
          : base.datadogQuery,
      datadogFrom:
        typeof (source as Partial<ActionIntegrationConfig>).datadogFrom === "string" &&
        (source as Partial<ActionIntegrationConfig>).datadogFrom!.trim().length > 0
          ? (source as Partial<ActionIntegrationConfig>).datadogFrom!.trim()
          : base.datadogFrom,
      datadogTo:
        typeof (source as Partial<ActionIntegrationConfig>).datadogTo === "string" &&
        (source as Partial<ActionIntegrationConfig>).datadogTo!.trim().length > 0
          ? (source as Partial<ActionIntegrationConfig>).datadogTo!.trim()
          : base.datadogTo,
      slackWebhookUrl:
        typeof (source as Partial<ActionIntegrationConfig>).slackWebhookUrl === "string"
          ? (source as Partial<ActionIntegrationConfig>).slackWebhookUrl!.trim()
          : base.slackWebhookUrl,
      slackMessagePrefix:
        typeof (source as Partial<ActionIntegrationConfig>).slackMessagePrefix === "string" &&
        (source as Partial<ActionIntegrationConfig>).slackMessagePrefix!.trim().length > 0
          ? (source as Partial<ActionIntegrationConfig>).slackMessagePrefix!.trim()
          : base.slackMessagePrefix
    };

    return accumulator;
  }, {} as Record<ActionName, ActionIntegrationConfig>);

  return {
    actions
  };
}

function readPersistedStore(): Partial<VaultRuntimeState> | null {
  try {
    if (!fs.existsSync(STORE_PATH)) {
      return null;
    }

    const raw = fs.readFileSync(STORE_PATH, "utf8");
    if (!raw.trim()) {
      return null;
    }

    return JSON.parse(raw) as Partial<VaultRuntimeState>;
  } catch {
    return null;
  }
}

function loadStore(): VaultRuntimeState {
  const defaults = createDefaultStore();
  const persisted = readPersistedStore();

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

export function getVaultStore() {
  if (!global.__KAGI_VAULT_STORE__) {
    global.__KAGI_VAULT_STORE__ = loadStore();
  }

  return global.__KAGI_VAULT_STORE__;
}

export function persistStore() {
  ensureDataDir();
  fs.writeFileSync(STORE_PATH, JSON.stringify(getVaultStore(), null, 2), "utf8");
}

export function getClientSnapshot(): ClientSnapshot {
  const store = getVaultStore();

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

export function sealSecret(secret: string) {
  const store = getVaultStore();
  store.sealedSecret = secret;
  store.secretSealed = true;
  persistStore();

  return store;
}

export function updateIntegrationSettings(settings: IntegrationSettings) {
  const store = getVaultStore();
  store.integrationSettings = sanitizeIntegrationSettings(settings);
  persistStore();

  return store;
}

export function configureRun(payload: ConfigurePayload & { agentId?: string }) {
  const store = getVaultStore();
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
  persistStore();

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

export function appendLog(log: LogEntry) {
  const store = getVaultStore();
  store.logs = [...store.logs, log].slice(-200);
  persistStore();
}

export function incrementActionCount() {
  const store = getVaultStore();
  store.actionCount += 1;
  persistStore();
}

export function revokeAuthority(reason: string) {
  const store = getVaultStore();

  if (!store.revoked) {
    store.revoked = true;
    store.revokeReason = reason;
    persistStore();
  }

  return createSystemLog(reason, store.trustScore);
}
