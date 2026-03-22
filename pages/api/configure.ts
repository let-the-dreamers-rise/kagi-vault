import type { NextApiRequest, NextApiResponse } from "next";

import { ACTION_CATALOG, DEMO_AGENT_ID } from "@/lib/agentSimulator";
import { DEFAULT_POLICY, UNSAFE_POLICY } from "@/lib/policyEngine";
import { configureRun } from "@/lib/server/store";
import { ActionName, ConfigurePayload, IntegrationMode, PolicyConfig, VaultMode } from "@/lib/types";

const VALID_ACTIONS = new Set<ActionName>(Object.keys(ACTION_CATALOG) as ActionName[]);
const VALID_MODES = new Set<VaultMode>(["unsafe", "protected"]);
const VALID_INTEGRATION_MODES = new Set<IntegrationMode>(["standalone", "api"]);

function sanitizeActions(input: unknown, fallback: ActionName[]) {
  if (!Array.isArray(input)) {
    return fallback;
  }

  const actions = input.filter((action): action is ActionName => VALID_ACTIONS.has(action as ActionName));
  return actions.length > 0 ? actions : fallback;
}

function sanitizePolicy(input: unknown, mode: VaultMode): PolicyConfig {
  if (!input || typeof input !== "object") {
    return mode === "unsafe" ? UNSAFE_POLICY : DEFAULT_POLICY;
  }

  const draft = input as Partial<PolicyConfig>;
  const limit = typeof draft.limit === "number" && draft.limit > 0 ? draft.limit : null;

  return {
    allowed: sanitizeActions(draft.allowed, DEFAULT_POLICY.allowed),
    blocked: sanitizeActions(draft.blocked, DEFAULT_POLICY.blocked),
    limit
  };
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const mode = req.body?.mode as VaultMode;
  const integrationMode = req.body?.integrationMode as IntegrationMode;

  if (!VALID_MODES.has(mode)) {
    return res.status(400).json({ error: "Invalid mode" });
  }

  if (!VALID_INTEGRATION_MODES.has(integrationMode)) {
    return res.status(400).json({ error: "Invalid integration mode" });
  }

  const payload: ConfigurePayload = {
    mode,
    integrationMode,
    policy: mode === "unsafe" ? UNSAFE_POLICY : sanitizePolicy(req.body?.policy, mode)
  };

  const store = await configureRun({
    ...payload,
    agentId: typeof req.body?.agent_id === "string" ? req.body.agent_id : DEMO_AGENT_ID
  });

  return res.status(200).json({
    ok: true,
    mode: store.mode,
    integrationMode: store.integrationMode,
    policy: store.policy,
    trustScore: store.trustScore
  });
}
