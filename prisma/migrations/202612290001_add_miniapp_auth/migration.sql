CREATE TABLE "MiniappWechatBinding" (
    "id" TEXT NOT NULL,
    "appId" TEXT NOT NULL,
    "openId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MiniappWechatBinding_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MiniappWechatBinding_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "MiniappWechatBinding_appId_openId_key" ON "MiniappWechatBinding"("appId", "openId");
CREATE UNIQUE INDEX "MiniappWechatBinding_appId_userId_key" ON "MiniappWechatBinding"("appId", "userId");
CREATE INDEX "MiniappWechatBinding_userId_idx" ON "MiniappWechatBinding"("userId");

CREATE TABLE "MiniappSession" (
    "tokenHash" TEXT NOT NULL,
    "bindingId" TEXT NOT NULL,
    "credentialHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MiniappSession_pkey" PRIMARY KEY ("tokenHash"),
    CONSTRAINT "MiniappSession_bindingId_fkey" FOREIGN KEY ("bindingId") REFERENCES "MiniappWechatBinding"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "MiniappSession_bindingId_expiresAt_idx" ON "MiniappSession"("bindingId", "expiresAt");
