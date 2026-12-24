export interface LoginChallenge {
  id: string;
  tokenHash: string;
  createdAt: Date;
  expiresAt: Date;
  usedAt: Date | null;
}

export interface ManagerSession {
  id: string;
  tokenHash: string;
  csrfToken: string;
  createdAt: Date;
  expiresAt: Date;
}

export interface ManagerAuthRepository {
  insertChallenge(challenge: LoginChallenge): Promise<void>;
  consumeChallenge(tokenHash: string, now: Date): Promise<LoginChallenge | null>;
  insertSession(session: ManagerSession): Promise<void>;
  findSessionByTokenHash(tokenHash: string): Promise<ManagerSession | null>;
  deleteSessionByTokenHash(tokenHash: string): Promise<void>;
}

export interface ManagerAuthClock {
  now(): Date;
}

export interface IdSource {
  next(): string;
}

export interface OneTimeCodeSource {
  next(): string;
}

export interface ManagerAuthenticationDependencies {
  repository: ManagerAuthRepository;
  clock: ManagerAuthClock;
  idSource: IdSource;
  oneTimeCodeSource: OneTimeCodeSource;
  loginChallengeTtlSeconds: number;
  sessionTtlSeconds: number;
}

export interface ManagerAuthentication {
  createChallenge(): Promise<{ rawToken: string; expiresAt: Date }>;
  verifyChallenge(
    rawToken: string,
  ): Promise<{ rawSessionToken: string; csrfToken: string; expiresAt: Date }>;
  authenticate(rawSessionToken: string): Promise<ManagerSession | null>;
  logout(rawSessionToken: string): Promise<void>;
}

export class ManagerAuthError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "ManagerAuthError";
    this.code = code;
  }
}

export function verifyCsrfToken(expected: string, submitted: string | undefined): boolean {
  if (!expected || typeof submitted !== "string") return false;
  const length = Math.max(expected.length, submitted.length);
  let mismatch = expected.length ^ submitted.length;
  for (let index = 0; index < length; index += 1) {
    mismatch |= (expected.charCodeAt(index) || 0) ^ (submitted.charCodeAt(index) || 0);
  }
  return mismatch === 0;
}

export const PRICE_AMOUNT_FIELDS = [
  "professional_base",
  "clinical_base",
  "rush_surcharge",
  "revision_fee",
] as const;

export type PriceAmountField = (typeof PRICE_AMOUNT_FIELDS)[number];

export const PRICE_FIELD_LABELS: Record<PriceAmountField, string> = {
  professional_base: "دکتری حرفه‌ای",
  clinical_base: "دکتری تخصصی بالینی",
  rush_surcharge: "هزینهٔ اضافی سفارش فوری",
  revision_fee: "هزینهٔ بازنگری",
};

export const PRICE_DEGREES = [
  { prefix: "subspecialty", label: "دکتری فوق تخصصی بالینی" },
  { prefix: "clinical", label: "دکتری تخصصی بالینی" },
  { prefix: "professional", label: "دکتری حرفه‌ای" },
  { prefix: "phd", label: "PhD" },
  { prefix: "masters", label: "کارشناسی ارشد" },
] as const;

export type PriceDegreePrefix = (typeof PRICE_DEGREES)[number]["prefix"];

export const PRICE_EDITOR_AMOUNT_FIELDS = [
  ...PRICE_DEGREES.map((entry) => `${entry.prefix}_base`),
  "rush_surcharge",
  "revision_fee",
] as const;

export type PriceEditorAmountField =
  (typeof PRICE_EDITOR_AMOUNT_FIELDS)[number];

export const PRICE_EDITOR_FIELD_LABELS: Record<PriceEditorAmountField, string> = {
  subspecialty_base: "دکتری فوق تخصصی بالینی",
  clinical_base: "دکتری تخصصی بالینی",
  professional_base: "دکتری حرفه‌ای",
  phd_base: "PhD",
  masters_base: "کارشناسی ارشد",
  rush_surcharge: "هزینهٔ اضافی سفارش فوری",
  revision_fee: "هزینهٔ بازنگری",
};

export function normalizeStarAmount(raw: string): number | null {
  if (typeof raw !== "string" || raw.length === 0) return null;
  let ascii = "";
  for (const character of raw) {
    const code = character.codePointAt(0) ?? -1;
    if (code >= 0x30 && code <= 0x39) ascii += character;
    else if (code >= 0x06f0 && code <= 0x06f9) ascii += String(code - 0x06f0);
    else if (code >= 0x0660 && code <= 0x0669) ascii += String(code - 0x0660);
    else return null;
  }
  if (ascii.length === 0) return null;
  const value = Number(ascii);
  return Number.isSafeInteger(value) ? value : null;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function randomToken(): string {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return globalThis
    .btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export function createManagerAuthentication({
  repository,
  clock,
  idSource,
  oneTimeCodeSource,
  loginChallengeTtlSeconds,
  sessionTtlSeconds,
}: ManagerAuthenticationDependencies): ManagerAuthentication {
  return {
    async createChallenge() {
      const now = clock.now();
      const rawToken = oneTimeCodeSource.next();
      const expiresAt = new Date(now.getTime() + loginChallengeTtlSeconds * 1000);
      await repository.insertChallenge({
        id: idSource.next(),
        tokenHash: await sha256Hex(rawToken),
        createdAt: now,
        expiresAt,
        usedAt: null,
      });
      return { rawToken, expiresAt };
    },

    async verifyChallenge(rawToken) {
      const now = clock.now();
      const challenge = await repository.consumeChallenge(await sha256Hex(rawToken), now);
      if (!challenge) {
        throw new ManagerAuthError("AUTH_INVALID", "لینک ورود نامعتبر یا منقضی شده است.");
      }

      const rawSessionToken = randomToken();
      const csrfToken = randomToken();
      const expiresAt = new Date(now.getTime() + sessionTtlSeconds * 1000);
      await repository.insertSession({
        id: idSource.next(),
        tokenHash: await sha256Hex(rawSessionToken),
        csrfToken,
        createdAt: now,
        expiresAt,
      });
      return { rawSessionToken, csrfToken, expiresAt };
    },

    async authenticate(rawSessionToken) {
      const session = await repository.findSessionByTokenHash(
        await sha256Hex(rawSessionToken),
      );
      if (!session) return null;
      if (clock.now().getTime() >= session.expiresAt.getTime()) return null;
      return session;
    },

    async logout(rawSessionToken) {
      await repository.deleteSessionByTokenHash(await sha256Hex(rawSessionToken));
    },
  };
}
