CREATE TABLE "MiniappEvaluationEntry" (
    "code" TEXT NOT NULL PRIMARY KEY,
    "taskId" TEXT NOT NULL,
    "teachingClassId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "MiniappEvaluationEntry_taskId_teachingClassId_key" ON "MiniappEvaluationEntry"("taskId", "teachingClassId");

CREATE TABLE "MiniappReminderSettings" (
    "id" TEXT NOT NULL DEFAULT 'global' PRIMARY KEY,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "leadHours" INTEGER NOT NULL DEFAULT 24,
    "templateId" TEXT NOT NULL DEFAULT '',
    "fields" JSONB NOT NULL,
    "envVersion" TEXT NOT NULL DEFAULT 'release',
    "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE TABLE "MiniappSubscription" (
    "bindingId" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "available" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    PRIMARY KEY ("bindingId", "templateId")
);
CREATE TABLE "MiniappReminderDelivery" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "assignmentId" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "bindingId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'CLAIMED',
    "errorCode" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "MiniappReminderDelivery_assignmentId_templateId_endsAt_key" ON "MiniappReminderDelivery"("assignmentId", "templateId", "endsAt");
CREATE INDEX "MiniappReminderDelivery_status_createdAt_idx" ON "MiniappReminderDelivery"("status", "createdAt");
