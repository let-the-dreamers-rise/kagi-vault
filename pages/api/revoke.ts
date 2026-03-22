import type { NextApiRequest, NextApiResponse } from "next";

import { appendLog, getVaultStore, revokeAuthority } from "@/lib/server/store";

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const store = getVaultStore();

  if (store.revoked) {
    return res.status(200).json({
      ok: true,
      revoked: true,
      trustScore: store.trustScore,
      systemLog: null
    });
  }

  const systemLog = revokeAuthority("Authority revoked by operator. Execution loop halted.");
  appendLog(systemLog);

  return res.status(200).json({
    ok: true,
    revoked: true,
    trustScore: store.trustScore,
    systemLog
  });
}
