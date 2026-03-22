export type VaultMode = "unsafe" | "protected";
export type IntegrationMode = "standalone" | "api";
export type ActionName = "deploy" | "access_logs" | "export_data";
export type LogStatus = "allowed" | "blocked" | "system";
export type ActionAdapterType =
  | "simulated"
  | "webhook"
  | "github_actions"
  | "datadog_logs"
  | "slack_webhook";

export interface PolicyConfig {
  allowed: ActionName[];
  blocked: ActionName[];
  limit: number | null;
}

export interface LogEntry {
  id: string;
  action: string;
  service: string;
  status: LogStatus;
  message: string;
  externalUrl?: string;
  trustDelta: number;
  trustScore: number;
  timestamp: string;
}

export interface ConfigurePayload {
  mode: VaultMode;
  integrationMode: IntegrationMode;
  policy: PolicyConfig;
}

export interface ActionIntegrationConfig {
  adapter: ActionAdapterType;
  webhookUrl: string;
  githubOwner: string;
  githubRepo: string;
  githubWorkflowId: string;
  githubRef: string;
  datadogBaseUrl: string;
  datadogQuery: string;
  datadogFrom: string;
  datadogTo: string;
  slackWebhookUrl: string;
  slackMessagePrefix: string;
}

export interface IntegrationSettings {
  actions: Record<ActionName, ActionIntegrationConfig>;
}

export interface ClientSnapshot {
  secretSealed: boolean;
  trustScore: number;
  revoked: boolean;
  mode: VaultMode;
  integrationMode: IntegrationMode;
  policy: PolicyConfig;
  logs: LogEntry[];
  integrationSettings: IntegrationSettings;
}
