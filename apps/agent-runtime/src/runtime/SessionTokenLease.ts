import { createHash, randomBytes } from "node:crypto";

/** A time-limited bearer token. The previous hash exists only for in-flight HTTP requests. */
export type SessionTokenLease = {
  tokenHash: string;
  expiresAt: string;
  previousTokenHash?: string;
  previousExpiresAt?: string;
};

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function validateLease(record: SessionTokenLease, token: string | undefined, now = Date.now()): "ok" | "unauthorized" | "token_expired" {
  if (!token) return "unauthorized";
  const candidateHash = hashSessionToken(token);
  if (candidateHash === record.tokenHash) {
    return Date.parse(record.expiresAt) > now ? "ok" : "token_expired";
  }
  if (candidateHash === record.previousTokenHash && record.previousExpiresAt && Date.parse(record.previousExpiresAt) > now) {
    return "ok";
  }
  return "unauthorized";
}

/** Only the current unexpired credential can obtain a fresh credential. */
export function renewLease(record: SessionTokenLease, currentToken: string, now = Date.now()) {
  const auth = validateLease(record, currentToken, now);
  if (auth !== "ok") throw new Error(auth);
  if (hashSessionToken(currentToken) !== record.tokenHash) throw new Error("unauthorized");
  const token = `rt_${randomBytes(32).toString("hex")}`;
  const expiresAt = new Date(now + 2 * 60 * 60 * 1000).toISOString();
  return {
    token,
    expiresAt,
    record: {
      tokenHash: hashSessionToken(token),
      expiresAt,
      previousTokenHash: record.tokenHash,
      previousExpiresAt: new Date(Math.min(Date.parse(record.expiresAt), now + 30_000)).toISOString()
    } satisfies SessionTokenLease
  };
}
