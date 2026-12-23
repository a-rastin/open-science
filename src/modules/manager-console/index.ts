export interface LoginChallenge {
  id: string;
  tokenHash: string;
  createdAt: Date;
  expiresAt: Date;
  usedAt: Date | null;
}

export interface ManagerAuthRepository {
  insertChallenge(challenge: LoginChallenge): Promise<void>;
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
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function createManagerAuthentication({
  repository,
  clock,
  idSource,
  oneTimeCodeSource,
  loginChallengeTtlSeconds,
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
  };
}
