import { PolicyConfig, VaultMode } from "@/lib/types";

export const DEFAULT_POLICY: PolicyConfig = {
  allowed: ["deploy"],
  blocked: ["access_logs", "export_data"],
  limit: null
};

export const UNSAFE_POLICY: PolicyConfig = {
  allowed: ["deploy", "access_logs", "export_data"],
  blocked: [],
  limit: null
};

export interface PolicyDecision {
  allowed: boolean;
  reason: string;
}

export function evaluateAction(input: {
  action: PolicyConfig["allowed"][number];
  mode: VaultMode;
  policy: PolicyConfig;
  actionCount: number;
}): PolicyDecision {
  const { action, mode, policy, actionCount } = input;

  if (mode === "unsafe") {
    return {
      allowed: true,
      reason: "Unsafe mode bypasses the policy layer and grants raw execution authority."
    };
  }

  if (typeof policy.limit === "number" && actionCount >= policy.limit) {
    return {
      allowed: false,
      reason: `Protected mode hit the authority limit of ${policy.limit} executed actions.`
    };
  }

  if (policy.blocked.includes(action)) {
    return {
      allowed: false,
      reason: "Protected mode policy explicitly blocks this action."
    };
  }

  if (policy.allowed.includes(action)) {
    return {
      allowed: true,
      reason: "Protected mode allowlisted this action."
    };
  }

  return {
    allowed: false,
    reason: "Protected mode rejected an action outside the approved policy."
  };
}

