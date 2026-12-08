import crypto from "node:crypto";

const DEV_FALLBACK_SECRET = "dev-super-secret-change-in-production-min-32-chars";

function isStrictProductionRuntime(): boolean {
  // Next.js runs static build phases with NODE_ENV=production; allow build unless NEXT_PHASE is not build,
  // and enforce strictly whenever serving requests in production.
  return (
    process.env.NODE_ENV === "production" &&
    process.env.NEXT_PHASE !== "phase-production-build"
  );
}

export function getJwtSecretBytes(): Uint8Array {
  const configured = process.env.JWT_SECRET?.trim();
  if (configured && configured.length >= 32) {
    return new TextEncoder().encode(configured);
  }

  if (isStrictProductionRuntime()) {
    throw new Error("JWT_SECRET environment variable must be set (min 32 chars) in production.");
  }

  return new TextEncoder().encode(configured || DEV_FALLBACK_SECRET);
}

export function getTokenEncryptionKeyBytes(): Buffer {
  const configured =
    process.env.TOKEN_ENCRYPTION_KEY?.trim() || process.env.JWT_SECRET?.trim();

  if (configured && configured.length >= 32) {
    return crypto.createHash("sha256").update(configured).digest();
  }

  if (isStrictProductionRuntime()) {
    throw new Error(
      "TOKEN_ENCRYPTION_KEY (or JWT_SECRET) must be set (min 32 chars) in production."
    );
  }

  return crypto.createHash("sha256").update(configured || DEV_FALLBACK_SECRET).digest();
}
