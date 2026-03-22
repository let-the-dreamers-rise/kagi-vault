import type { NextApiRequest, NextApiResponse } from "next";

import { getIntegrationReadiness } from "@/lib/server/integrationReadiness";
import { getStorageMode, getVaultStore } from "@/lib/server/store";

function getOrigin(req: NextApiRequest) {
  const forwardedProto = req.headers["x-forwarded-proto"];
  const protocol = typeof forwardedProto === "string" ? forwardedProto : "http";
  const host = typeof req.headers.host === "string" ? req.headers.host : "localhost:3000";

  return `${protocol}://${host}`;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const store = await getVaultStore();
  const readiness = getIntegrationReadiness(store.integrationSettings, store.sealedSecret);
  const allowedCount = store.logs.filter((entry) => entry.status === "allowed").length;
  const blockedCount = store.logs.filter((entry) => entry.status === "blocked").length;
  const systemCount = store.logs.filter((entry) => entry.status === "system").length;
  const origin = getOrigin(req);

  return res.status(200).json({
    ok: true,
    generatedAt: new Date().toISOString(),
    storageBackend: getStorageMode(),
    pitchLine:
      "Kagi Vault integrates with existing systems as a proxy execution layer, requiring no changes to underlying infrastructure - only routing agent actions through Kagi.",
    kagiEndpoint: `${origin}/api/execute`,
    snapshot: {
      secretSealed: store.secretSealed,
      trustScore: store.trustScore,
      revoked: store.revoked,
      revokeReason: store.revokeReason,
      mode: store.mode,
      integrationMode: store.integrationMode,
      policy: store.policy
    },
    readiness,
    metrics: {
      totalLogs: store.logs.length,
      allowedCount,
      blockedCount,
      systemCount,
      autoRevoked: store.logs.some(
        (entry) => entry.status === "system" && entry.message.toLowerCase().includes("auto revoke")
      )
    },
    integrations: store.integrationSettings.actions,
    logs: store.logs
  });
}
