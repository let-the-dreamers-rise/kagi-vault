import { ACTION_CATALOG } from "@/lib/agentSimulator";
import { ActionAdapterType, ActionIntegrationConfig, ActionName, IntegrationSettings } from "@/lib/types";

interface SecretCapabilitySummary {
  isStructured: boolean;
  hasGithubToken: boolean;
  hasDatadogApiKey: boolean;
  hasDatadogAppKey: boolean;
  hasSlackWebhookUrl: boolean;
}

export interface ActionReadinessSummary {
  action: ActionName;
  label: string;
  adapter: ActionAdapterType;
  configured: boolean;
  live: boolean;
  missing: string[];
}

export interface IntegrationReadinessSummary {
  secret: SecretCapabilitySummary;
  actions: Record<ActionName, ActionReadinessSummary>;
  liveReadyCount: number;
}

function fallbackConfig(): ActionIntegrationConfig {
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

function summarizeSealedSecret(secret: string | null): SecretCapabilitySummary {
  const emptySummary: SecretCapabilitySummary = {
    isStructured: false,
    hasGithubToken: false,
    hasDatadogApiKey: false,
    hasDatadogAppKey: false,
    hasSlackWebhookUrl: false
  };

  if (!secret) {
    return emptySummary;
  }

  try {
    const parsed = JSON.parse(secret) as Record<string, unknown>;

    return {
      isStructured: true,
      hasGithubToken:
        typeof parsed.github_token === "string" || typeof parsed.githubToken === "string",
      hasDatadogApiKey: typeof parsed.datadog_api_key === "string" || typeof parsed.datadogApiKey === "string",
      hasDatadogAppKey: typeof parsed.datadog_app_key === "string" || typeof parsed.datadogAppKey === "string",
      hasSlackWebhookUrl:
        typeof parsed.slack_webhook_url === "string" || typeof parsed.slackWebhookUrl === "string"
    };
  } catch {
    return {
      ...emptySummary,
      hasGithubToken: secret.trim().length > 0
    };
  }
}

function getMissingRequirements(
  action: ActionName,
  config: ActionIntegrationConfig,
  secret: SecretCapabilitySummary
) {
  const missing: string[] = [];

  switch (config.adapter) {
    case "webhook":
      if (!config.webhookUrl.trim()) {
        missing.push("webhook URL");
      }
      break;
    case "github_actions":
      if (!config.githubOwner.trim()) {
        missing.push("GitHub owner");
      }
      if (!config.githubRepo.trim()) {
        missing.push("GitHub repo");
      }
      if (!config.githubWorkflowId.trim()) {
        missing.push("GitHub workflow id");
      }
      if (!secret.hasGithubToken) {
        missing.push("github_token in sealed secret");
      }
      break;
    case "datadog_logs":
      if (!config.datadogBaseUrl.trim()) {
        missing.push("Datadog base URL");
      }
      if (!config.datadogQuery.trim()) {
        missing.push("Datadog query");
      }
      if (!secret.hasDatadogApiKey) {
        missing.push("datadog_api_key in sealed secret");
      }
      if (!secret.hasDatadogAppKey) {
        missing.push("datadog_app_key in sealed secret");
      }
      break;
    case "slack_webhook":
      if (!config.slackWebhookUrl.trim() && !secret.hasSlackWebhookUrl) {
        missing.push("Slack webhook URL");
      }
      break;
    default:
      break;
  }
  return missing;
}

function buildActionReadiness(
  action: ActionName,
  config: ActionIntegrationConfig,
  secret: SecretCapabilitySummary
): ActionReadinessSummary {
  const missing = getMissingRequirements(action, config, secret);
  const configured = missing.length === 0;

  return {
    action,
    label: ACTION_CATALOG[action].label,
    adapter: config.adapter,
    configured,
    live: configured && config.adapter !== "simulated",
    missing
  };
}

export function getIntegrationReadiness(
  settings: IntegrationSettings,
  sealedSecret: string | null
): IntegrationReadinessSummary {
  const secret = summarizeSealedSecret(sealedSecret);

  const actions = (Object.keys(ACTION_CATALOG) as ActionName[]).reduce<
    Record<ActionName, ActionReadinessSummary>
  >((accumulator, action) => {
    const config = settings.actions?.[action] ?? fallbackConfig();
    accumulator[action] = buildActionReadiness(action, config, secret);
    return accumulator;
  }, {} as Record<ActionName, ActionReadinessSummary>);

  const liveReadyCount = (Object.values(actions) as ActionReadinessSummary[]).filter((item) => item.live).length;

  return {
    secret,
    actions,
    liveReadyCount
  };
}
