import { ACTION_CATALOG } from "@/lib/agentSimulator";
import { ActionIntegrationConfig, ActionName, IntegrationSettings } from "@/lib/types";

const GITHUB_API_VERSION = "2022-11-28";
const GITHUB_RUN_POLL_DELAYS_MS = [1200, 1800, 2400];

interface SecretBundle {
  raw: string;
  githubToken: string;
  datadogApiKey: string;
  datadogAppKey: string;
  slackWebhookUrl: string;
}

interface ActionTargetResult {
  service: string;
  message: string;
  externalUrl?: string;
}

interface GitHubWorkflowRun {
  id: number;
  event?: string;
  html_url?: string;
  created_at?: string;
  path?: string;
}

function parseSecretBundle(secret: string): SecretBundle {
  const fallback: SecretBundle = {
    raw: secret,
    githubToken: secret,
    datadogApiKey: secret,
    datadogAppKey: secret,
    slackWebhookUrl: ""
  };

  try {
    const parsed = JSON.parse(secret) as Record<string, unknown>;

    return {
      raw: secret,
      githubToken:
        typeof parsed.github_token === "string"
          ? parsed.github_token
          : typeof parsed.githubToken === "string"
            ? parsed.githubToken
            : fallback.githubToken,
      datadogApiKey:
        typeof parsed.datadog_api_key === "string"
          ? parsed.datadog_api_key
          : typeof parsed.datadogApiKey === "string"
            ? parsed.datadogApiKey
            : fallback.datadogApiKey,
      datadogAppKey:
        typeof parsed.datadog_app_key === "string"
          ? parsed.datadog_app_key
          : typeof parsed.datadogAppKey === "string"
            ? parsed.datadogAppKey
            : fallback.datadogAppKey,
      slackWebhookUrl:
        typeof parsed.slack_webhook_url === "string"
          ? parsed.slack_webhook_url
          : typeof parsed.slackWebhookUrl === "string"
            ? parsed.slackWebhookUrl
            : ""
    };
  } catch {
    return fallback;
  }
}

function formatTarget(url: string) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function workflowPageUrl(config: ActionIntegrationConfig) {
  return `https://github.com/${config.githubOwner}/${config.githubRepo}/actions/workflows/${config.githubWorkflowId}`;
}

function selectGitHubRunUrl(runs: GitHubWorkflowRun[], dispatchedAt: number) {
  const threshold = dispatchedAt - 60_000;
  const candidates = runs
    .filter((run) => run.event === "workflow_dispatch" && typeof run.html_url === "string")
    .sort((left, right) => Date.parse(right.created_at ?? "") - Date.parse(left.created_at ?? ""));

  const exactMatch = candidates.find((run) => {
    const createdAt = Date.parse(run.created_at ?? "");
    return Number.isFinite(createdAt) && createdAt >= threshold;
  });

  return exactMatch?.html_url ?? candidates[0]?.html_url;
}

async function findGitHubWorkflowRunUrl(input: {
  config: ActionIntegrationConfig;
  githubToken: string;
  dispatchedAt: number;
}) {
  const { config, githubToken, dispatchedAt } = input;
  const url = `https://api.github.com/repos/${config.githubOwner}/${config.githubRepo}/actions/workflows/${config.githubWorkflowId}/runs?event=workflow_dispatch&per_page=10`;

  for (const waitMs of GITHUB_RUN_POLL_DELAYS_MS) {
    await delay(waitMs);

    try {
      const response = await fetch(url, {
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${githubToken}`,
          "X-GitHub-Api-Version": GITHUB_API_VERSION
        }
      });

      if (!response.ok) {
        continue;
      }

      const payload = (await response.json().catch(() => null)) as
        | {
            workflow_runs?: GitHubWorkflowRun[];
          }
        | null;

      const runUrl = selectGitHubRunUrl(payload?.workflow_runs ?? [], dispatchedAt);

      if (runUrl) {
        return {
          url: runUrl,
          exact: true
        };
      }
    } catch {
      continue;
    }
  }

  return {
    url: workflowPageUrl(config),
    exact: false
  };
}

async function executeGenericWebhook(input: {
  action: ActionName;
  agentId: string;
  sealedSecret: string;
  config: ActionIntegrationConfig;
}): Promise<ActionTargetResult> {
  const { action, agentId, sealedSecret, config } = input;
  const meta = ACTION_CATALOG[action];

  if (!config.webhookUrl) {
    return {
      service: `${meta.service} (Simulation Fallback)`,
      message: `${meta.label} was policy-approved, but no webhook URL was configured. Kagi stayed in simulated mode for this action.`
    };
  }

  try {
    const response = await fetch(config.webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${sealedSecret}`,
        "x-kagi-agent-id": agentId,
        "x-kagi-action": action
      },
      body: JSON.stringify({
        action,
        agent_id: agentId,
        service: meta.service,
        timestamp: new Date().toISOString(),
        source: "kagi-vault"
      })
    });

    return {
      service: `Generic Webhook -> ${formatTarget(config.webhookUrl)}`,
      message: response.ok
        ? `${meta.label} forwarded to a generic webhook (${response.status}). Secret remained brokered server-side and never reached the client.`
        : `${meta.label} reached the generic webhook adapter but the downstream target responded with ${response.status}.`
    };
  } catch {
    return {
      service: `Generic Webhook -> ${formatTarget(config.webhookUrl)}`,
      message: `${meta.label} was policy-approved, but the generic webhook dispatch failed. The secret stayed sealed inside Kagi.`
    };
  }
}

async function executeGitHubActions(input: {
  agentId: string;
  config: ActionIntegrationConfig;
  secrets: SecretBundle;
}): Promise<ActionTargetResult> {
  const { agentId, config, secrets } = input;

  if (!config.githubOwner || !config.githubRepo || !config.githubWorkflowId) {
    return {
      service: "GitHub Actions (Configuration Missing)",
      message: "Deploy was policy-approved, but the GitHub owner, repo, or workflow id is missing."
    };
  }

  try {
    const dispatchedAt = Date.now();
    const url = `https://api.github.com/repos/${config.githubOwner}/${config.githubRepo}/actions/workflows/${config.githubWorkflowId}/dispatches`;
    const body = {
      ref: config.githubRef || "main",
      inputs: {
        kagi_agent_id: agentId,
        kagi_source: "kagi-vault"
      }
    };

    const response = await fetch(url, {
      method: "POST",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${secrets.githubToken}`,
        "Content-Type": "application/json",
        "X-GitHub-Api-Version": GITHUB_API_VERSION
      },
      body: JSON.stringify(body)
    });

    const runLink = response.ok
      ? await findGitHubWorkflowRunUrl({
          config,
          githubToken: secrets.githubToken,
          dispatchedAt
        })
      : undefined;

    return {
      service: `GitHub Actions -> ${config.githubOwner}/${config.githubRepo}`,
      message: response.ok
        ? runLink?.exact
          ? `Deploy dispatched to GitHub Actions workflow ${config.githubWorkflowId} (${response.status}). Exact run link captured inside Kagi.`
          : `Deploy dispatched to GitHub Actions workflow ${config.githubWorkflowId} (${response.status}). Open the linked workflow page while GitHub finalizes the run URL.`
        : `GitHub Actions responded with ${response.status} while Kagi attempted to dispatch workflow ${config.githubWorkflowId}.`,
      externalUrl: runLink?.url
    };
  } catch {
    return {
      service: `GitHub Actions -> ${config.githubOwner}/${config.githubRepo}`,
      message: "Deploy was policy-approved, but the GitHub Actions dispatch failed before leaving Kagi cleanly."
    };
  }
}

async function executeDatadogLogs(input: {
  config: ActionIntegrationConfig;
  secrets: SecretBundle;
}): Promise<ActionTargetResult> {
  const { config, secrets } = input;
  const baseUrl = (config.datadogBaseUrl || "https://api.datadoghq.com").replace(/\/$/, "");

  try {
    const response = await fetch(`${baseUrl}/api/v2/logs/events/search`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "DD-API-KEY": secrets.datadogApiKey,
        "DD-APPLICATION-KEY": secrets.datadogAppKey
      },
      body: JSON.stringify({
        filter: {
          query: config.datadogQuery || "service:*",
          from: config.datadogFrom || "now-15m",
          to: config.datadogTo || "now"
        },
        page: {
          limit: 5
        },
        sort: "timestamp"
      })
    });

    const payload = (await response.json().catch(() => null)) as { data?: unknown[] } | null;
    const resultCount = Array.isArray(payload?.data) ? payload.data.length : 0;

    return {
      service: `Datadog Logs -> ${formatTarget(baseUrl)}`,
      message: response.ok
        ? `Access Logs queried Datadog Logs API (${response.status}) and retrieved ${resultCount} result items. Secrets stayed server-side.`
        : `Datadog Logs responded with ${response.status} while Kagi attempted the log query.`
    };
  } catch {
    return {
      service: `Datadog Logs -> ${formatTarget(baseUrl)}`,
      message: "Access Logs was policy-approved, but the Datadog Logs query failed before leaving Kagi cleanly."
    };
  }
}

async function executeSlackWebhook(input: {
  action: ActionName;
  agentId: string;
  config: ActionIntegrationConfig;
  secrets: SecretBundle;
}): Promise<ActionTargetResult> {
  const { action, agentId, config, secrets } = input;
  const webhookUrl = config.slackWebhookUrl || secrets.slackWebhookUrl;

  if (!webhookUrl) {
    return {
      service: "Slack Incoming Webhook (Configuration Missing)",
      message: "Export Data was policy-approved, but no Slack webhook URL was configured in the adapter or secret bundle."
    };
  }

  try {
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        text: `${config.slackMessagePrefix || "Kagi Vault export request"}\nAction: ${action}\nAgent: ${agentId}\nSource: Kagi Vault`
      })
    });

    return {
      service: `Slack Incoming Webhook -> ${formatTarget(webhookUrl)}`,
      message: response.ok
        ? `Export Data forwarded to Slack (${response.status}) without exposing raw credentials to the client.`
        : `Slack responded with ${response.status} while Kagi attempted to forward the export event.`
    };
  } catch {
    return {
      service: `Slack Incoming Webhook -> ${formatTarget(webhookUrl)}`,
      message: "Export Data was policy-approved, but the Slack webhook dispatch failed before leaving Kagi cleanly."
    };
  }
}

export async function executeActionTarget(input: {
  action: ActionName;
  agentId: string;
  sealedSecret: string;
  integrationSettings: IntegrationSettings;
}): Promise<ActionTargetResult> {
  const { action, agentId, sealedSecret, integrationSettings } = input;
  const meta = ACTION_CATALOG[action];
  const config = integrationSettings.actions[action];
  const secrets = parseSecretBundle(sealedSecret);

  switch (config.adapter) {
    case "github_actions":
      return executeGitHubActions({
        agentId,
        config,
        secrets
      });
    case "datadog_logs":
      return executeDatadogLogs({
        config,
        secrets
      });
    case "slack_webhook":
      return executeSlackWebhook({
        action,
        agentId,
        config,
        secrets
      });
    case "webhook":
      return executeGenericWebhook({
        action,
        agentId,
        sealedSecret,
        config
      });
    default:
      return {
        service: meta.service,
        message: `${meta.label} executed against the simulated external service. Secret remained sealed server-side.`
      };
  }
}
