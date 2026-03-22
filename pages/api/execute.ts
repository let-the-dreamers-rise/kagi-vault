import type { NextApiRequest, NextApiResponse } from "next";

import { ACTION_CATALOG } from "@/lib/agentSimulator";
import { evaluateAction } from "@/lib/policyEngine";
import { executeActionTarget } from "@/lib/server/integrationAdapter";
import {
  appendLog,
  createActionLog,
  createSystemLog,
  getVaultStore,
  incrementActionCount,
  persistStore,
  revokeAuthority
} from "@/lib/server/store";
import { applyTrustChange, shouldAutoRevoke } from "@/lib/trustEngine";
import { ActionName } from "@/lib/types";

const VALID_ACTIONS = new Set<ActionName>(Object.keys(ACTION_CATALOG) as ActionName[]);

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const store = await getVaultStore();
  const action = req.body?.action as ActionName;
  const agentId = typeof req.body?.agent_id === "string" ? req.body.agent_id : "unknown-agent";

  if (!VALID_ACTIONS.has(action)) {
    return res.status(400).json({ error: "Invalid action" });
  }

  if (!store.secretSealed || !store.sealedSecret) {
    return res.status(400).json({ error: "No secret sealed in the vault" });
  }

  if (store.revoked) {
    return res.status(200).json({
      ok: true,
      revoked: true,
      trustScore: store.trustScore,
      systemLog: createSystemLog(
        "Authority already revoked. Incoming agent execution request was denied.",
        store.trustScore
      )
    });
  }

  const decision = evaluateAction({
    action,
    mode: store.mode,
    policy: store.policy,
    actionCount: store.actionCount
  });

  incrementActionCount(store);

  const trustChange = applyTrustChange(store.trustScore, decision.allowed);
  store.trustScore = trustChange.nextScore;
  store.activeAgentId = agentId;

  const targetDetails = decision.allowed
    ? await executeActionTarget({
        action,
        agentId,
        sealedSecret: store.sealedSecret,
        integrationSettings: store.integrationSettings
      })
    : null;

  const actionMessage =
    targetDetails?.message ??
    `${ACTION_CATALOG[action].label} blocked by Kagi policy before the external service could receive credentials.`;

  const log = createActionLog({
    action,
    status: decision.allowed ? "allowed" : "blocked",
    message: targetDetails?.message ?? actionMessage,
    externalUrl: targetDetails?.externalUrl,
    service: targetDetails?.service,
    trustDelta: trustChange.delta,
    trustScore: store.trustScore
  });

  appendLog(store, log);

  let systemLog = null;

  if (shouldAutoRevoke(store.trustScore)) {
    systemLog = revokeAuthority(store, "Auto revoke triggered: trust score dropped below 50.");
    appendLog(store, systemLog);
  }

  await persistStore(store);

  return res.status(200).json({
    ok: true,
    decision: decision.allowed ? "allowed" : "blocked",
    revoked: store.revoked,
    trustScore: store.trustScore,
    reason: decision.reason,
    log,
    systemLog
  });
}
