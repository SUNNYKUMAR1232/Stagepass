CREATE TABLE refresh_tokens (
  id UUID PRIMARY KEY,
  "userId" UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  digest TEXT NOT NULL UNIQUE,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX "refresh_tokens_userId_idx" ON refresh_tokens ("userId");
CREATE INDEX "refresh_tokens_expiresAt_idx" ON refresh_tokens ("expiresAt");
