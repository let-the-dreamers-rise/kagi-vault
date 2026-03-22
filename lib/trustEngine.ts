export const TRUST_START = 100;
export const TRUST_ALLOWED_DELTA = 5;
export const TRUST_BLOCKED_DELTA = -10;
export const TRUST_AUTO_REVOKE_THRESHOLD = 50;
export const TRUST_MAX_DISPLAY = 120;

export function applyTrustChange(score: number, allowed: boolean) {
  const delta = allowed ? TRUST_ALLOWED_DELTA : TRUST_BLOCKED_DELTA;
  const nextScore = Math.max(0, Math.min(TRUST_MAX_DISPLAY, score + delta));

  return {
    delta,
    nextScore
  };
}

export function shouldAutoRevoke(score: number) {
  return score < TRUST_AUTO_REVOKE_THRESHOLD;
}
