import type { NextApiRequest, NextApiResponse } from "next";

import { getVaultStore, updateIntegrationSettings } from "@/lib/server/store";
import { ActionIntegrationConfig, ActionName, IntegrationSettings } from "@/lib/types";

const ACTIONS: ActionName[] = ["deploy", "access_logs", "export_data"];

function defaultActionIntegrationConfig(action: ActionName): ActionIntegrationConfig {
  return {
    adapter: action === "deploy" ? "github_actions" : action === "access_logs" ? "datadog_logs" : "slack_webhook",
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

function sanitizeSettings(body: unknown): IntegrationSettings {
  const defaults: IntegrationSettings = {
    actions: {
      deploy: defaultActionIntegrationConfig("deploy"),
      access_logs: defaultActionIntegrationConfig("access_logs"),
      export_data: defaultActionIntegrationConfig("export_data")
    }
  };

  if (!body || typeof body !== "object") {
    return defaults;
  }

  const draft = body as Partial<IntegrationSettings>;
  const actionDraft =
    typeof draft.actions === "object" && draft.actions !== null
      ? (draft.actions as Partial<Record<ActionName, Partial<ActionIntegrationConfig>>>)
      : {};

  return {
    actions: ACTIONS.reduce<Record<ActionName, ActionIntegrationConfig>>((accumulator, action) => {
      const base = defaults.actions[action];
      const source =
        typeof actionDraft[action] === "object" && actionDraft[action] !== null ? actionDraft[action] : {};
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
    }, {} as Record<ActionName, ActionIntegrationConfig>)
  };
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method === "GET") {
    const store = await getVaultStore();

    return res.status(200).json({
      ok: true,
      settings: sanitizeSettings(store.integrationSettings)
    });
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const settings = sanitizeSettings(req.body);
  const store = await updateIntegrationSettings(settings);

  return res.status(200).json({
    ok: true,
    settings: store.integrationSettings
  });
}
