import type { NextApiRequest, NextApiResponse } from "next";

import { appendLog, getVaultStore, persistStore, revokeAuthority } from "@/lib/server/store";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const store = await getVaultStore();

  if (store.revoked) {
    return res.status(200).json({
      ok: true,
      revoked: true,
      trustScore: store.trustScore,
      systemLog: null
    });
  }

  const systemLog = revokeAuthority(store, "Authority revoked by operator. Execution loop halted.");
  appendLog(store, systemLog);
  await persistStore(store);

  return res.status(200).json({
    ok: true,
    revoked: true,
    trustScore: store.trustScore,
    systemLog
  });
}
