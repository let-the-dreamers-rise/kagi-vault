import type { NextApiRequest, NextApiResponse } from "next";

import { getClientSnapshot } from "@/lib/server/store";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  return res.status(200).json({
    ok: true,
    snapshot: await getClientSnapshot()
  });
}
