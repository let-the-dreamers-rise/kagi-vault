import type { NextApiRequest, NextApiResponse } from "next";

import { sealSecret } from "@/lib/server/store";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const secret = typeof req.body?.secret === "string" ? req.body.secret.trim() : "";

  if (!secret) {
    return res.status(400).json({ error: "Secret is required" });
  }

  await sealSecret(secret);

  return res.status(200).json({
    ok: true,
    sealed: true,
    message: "Secret stored in the simulated TEE layer."
  });
}
