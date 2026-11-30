CREATE TABLE "MemberCardiovascularProfile" (
    "userId" UUID NOT NULL,
    "smoking" BOOLEAN,
    "diabetes" BOOLEAN,
    "treated" BOOLEAN,
    "priorCvd" BOOLEAN,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MemberCardiovascularProfile_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "MemberCardiovascularProfile_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

ALTER TABLE "MemberHealthAnalysis"
    ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'GENERAL',
    ADD COLUMN "cardiovascularSnapshot" JSONB;
