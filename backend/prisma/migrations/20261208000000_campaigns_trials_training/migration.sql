
-- AlterTable
ALTER TABLE `leads` ADD COLUMN `businessType` VARCHAR(120) NULL,
    ADD COLUMN `callBookedAt` DATETIME(3) NULL,
    ADD COLUMN `campaignId` INTEGER NULL,
    ADD COLUMN `campaignStatus` VARCHAR(40) NULL,
    ADD COLUMN `infoPackSentAt` DATETIME(3) NULL,
    ADD COLUMN `intakeData` JSON NULL,
    ADD COLUMN `introSentAt` DATETIME(3) NULL,
    ADD COLUMN `jobTitle` VARCHAR(120) NULL,
    ADD COLUMN `lastCallAt` DATETIME(3) NULL,
    ADD COLUMN `lastCallOutcome` VARCHAR(40) NULL,
    ADD COLUMN `marketingGoal` TEXT NULL,
    ADD COLUMN `metaLeadId` VARCHAR(80) NULL,
    ADD COLUMN `respondedAt` DATETIME(3) NULL,
    ADD COLUMN `salesTrack` VARCHAR(20) NULL,
    ADD COLUMN `screeningNotes` TEXT NULL,
    ADD COLUMN `statusReason` TEXT NULL;

-- AlterTable
ALTER TABLE `message_templates` ADD COLUMN `active` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `category` VARCHAR(40) NOT NULL DEFAULT 'general',
    ADD COLUMN `updatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    ADD COLUMN `version` INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE `sales_campaigns` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `code` VARCHAR(40) NOT NULL,
    `name` VARCHAR(190) NOT NULL,
    `kind` VARCHAR(20) NOT NULL DEFAULT 'industry',
    `status` VARCHAR(20) NOT NULL DEFAULT 'Draft',
    `startDate` DATE NULL,
    `endDate` DATE NULL,
    `industries` JSON NULL,
    `services` JSON NULL,
    `channels` JSON NULL,
    `objective` TEXT NULL,
    `offer` TEXT NULL,
    `targetLeads` INTEGER NULL,
    `targetConversions` INTEGER NULL,
    `budget` DECIMAL(18, 2) NULL,
    `trialCapacity` INTEGER NULL,
    `settings` JSON NULL,
    `ownerId` INTEGER NULL,
    `notes` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `sales_campaigns_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `campaign_packages` (
    `campaignId` INTEGER NOT NULL,
    `packageId` INTEGER NOT NULL,
    `offerGroup` VARCHAR(4) NULL,
    `position` INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY (`campaignId`, `packageId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `trial_enrollments` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `referenceNo` VARCHAR(40) NOT NULL,
    `campaignId` INTEGER NOT NULL,
    `leadId` INTEGER NOT NULL,
    `clientId` INTEGER NULL,
    `projectId` INTEGER NULL,
    `status` VARCHAR(40) NOT NULL DEFAULT 'Pending start',
    `salesOwnerId` INTEGER NULL,
    `marketingOwnerId` INTEGER NULL,
    `producerId` INTEGER NULL,
    `financeReviewerId` INTEGER NULL,
    `agreementRef` VARCHAR(120) NULL,
    `agreementVersion` VARCHAR(40) NULL,
    `agreementSignedAt` DATE NULL,
    `paidCurrency` CHAR(3) NULL,
    `paidAmount` DECIMAL(18, 2) NULL,
    `fxRate` DECIMAL(18, 6) NULL,
    `verifiedUsd` DECIMAL(18, 2) NULL,
    `paymentRef` VARCHAR(120) NULL,
    `paymentDate` DATE NULL,
    `paymentStatus` VARCHAR(20) NOT NULL DEFAULT 'Not received',
    `paymentNotes` TEXT NULL,
    `paymentVerifiedAt` DATETIME(3) NULL,
    `paymentVerifiedById` INTEGER NULL,
    `accountOwnership` VARCHAR(20) NULL,
    `pageIds` TEXT NULL,
    `accessStatus` VARCHAR(60) NULL,
    `assetsReady` BOOLEAN NOT NULL DEFAULT false,
    `capacityOverride` BOOLEAN NOT NULL DEFAULT false,
    `capacityOverrideReason` TEXT NULL,
    `startDate` DATE NULL,
    `decisionDeadline` DATE NULL,
    `activatedAt` DATETIME(3) NULL,
    `activatedById` INTEGER NULL,
    `deliverables` JSON NULL,
    `adSpendUsd` DECIMAL(18, 2) NULL,
    `adReconciledAt` DATETIME(3) NULL,
    `interestLevel` VARCHAR(20) NULL,
    `preferredPackageId` INTEGER NULL,
    `responseNotes` TEXT NULL,
    `conversionPackageId` INTEGER NULL,
    `conversionGroup` VARCHAR(4) NULL,
    `conversionFee` DECIMAL(18, 2) NULL,
    `conversionAdBudget` DECIMAL(18, 2) NULL,
    `conversionStartDate` DATE NULL,
    `conversionScope` TEXT NULL,
    `conversionRef` VARCHAR(120) NULL,
    `conversionInvoiceId` INTEGER NULL,
    `conversionRequestedAt` DATETIME(3) NULL,
    `convertedAt` DATETIME(3) NULL,
    `paidProjectId` INTEGER NULL,
    `fallbackSentAt` DATETIME(3) NULL,
    `closureRequestedAt` DATETIME(3) NULL,
    `closureReason` VARCHAR(40) NULL,
    `closureNotes` TEXT NULL,
    `accountAction` TEXT NULL,
    `finalNoticeAt` DATETIME(3) NULL,
    `closedAt` DATETIME(3) NULL,
    `closureApprovedById` INTEGER NULL,
    `createdById` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `trial_enrollments_referenceNo_key`(`referenceNo`),
    UNIQUE INDEX `trial_enrollments_leadId_key`(`leadId`),
    INDEX `trial_enrollments_campaignId_status_idx`(`campaignId`, `status`),
    INDEX `trial_enrollments_salesOwnerId_idx`(`salesOwnerId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `trial_milestones` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `trialId` INTEGER NOT NULL,
    `key` VARCHAR(40) NOT NULL,
    `label` VARCHAR(190) NOT NULL,
    `owner` VARCHAR(20) NOT NULL DEFAULT 'sales',
    `dueDate` DATE NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Pending',
    `template` VARCHAR(120) NULL,
    `isReport` BOOLEAN NOT NULL DEFAULT false,
    `description` TEXT NULL,
    `evidence` TEXT NULL,
    `data` JSON NULL,
    `completedAt` DATETIME(3) NULL,
    `completedById` INTEGER NULL,

    INDEX `trial_milestones_dueDate_status_idx`(`dueDate`, `status`),
    UNIQUE INDEX `trial_milestones_trialId_key_key`(`trialId`, `key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `training_programs` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `title` VARCHAR(190) NOT NULL,
    `description` TEXT NULL,
    `audience` VARCHAR(20) NOT NULL DEFAULT 'all',
    `durationDays` INTEGER NOT NULL DEFAULT 5,
    `passMark` INTEGER NOT NULL DEFAULT 80,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `seedKey` VARCHAR(60) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `training_programs_seedKey_key`(`seedKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `training_modules` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `programId` INTEGER NOT NULL,
    `day` INTEGER NOT NULL,
    `position` INTEGER NOT NULL DEFAULT 1,
    `title` VARCHAR(190) NOT NULL,
    `track` VARCHAR(20) NOT NULL DEFAULT 'all',
    `minutes` INTEGER NOT NULL DEFAULT 20,
    `content` LONGTEXT NULL,
    `script` LONGTEXT NULL,
    `videoUrl` VARCHAR(255) NULL,
    `quiz` JSON NULL,
    `practical` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `training_modules_programId_day_position_idx`(`programId`, `day`, `position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `training_enrollments` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `programId` INTEGER NOT NULL,
    `userId` INTEGER NOT NULL,
    `track` VARCHAR(20) NOT NULL DEFAULT 'inbound',
    `status` VARCHAR(20) NOT NULL DEFAULT 'Assigned',
    `startDate` DATE NOT NULL,
    `dueDate` DATE NOT NULL,
    `score` INTEGER NULL,
    `assignedById` INTEGER NULL,
    `submittedAt` DATETIME(3) NULL,
    `completedAt` DATETIME(3) NULL,
    `reviewedById` INTEGER NULL,
    `reviewedAt` DATETIME(3) NULL,
    `reviewNotes` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `training_enrollments_programId_userId_key`(`programId`, `userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `training_progress` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `enrollmentId` INTEGER NOT NULL,
    `moduleId` INTEGER NOT NULL,
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `quizScore` INTEGER NULL,
    `answers` JSON NULL,
    `practicalResponse` TEXT NULL,
    `completedAt` DATETIME(3) NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `training_progress_enrollmentId_moduleId_key`(`enrollmentId`, `moduleId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE UNIQUE INDEX `leads_metaLeadId_key` ON `leads`(`metaLeadId`);

-- CreateIndex
CREATE INDEX `leads_campaignId_campaignStatus_idx` ON `leads`(`campaignId`, `campaignStatus`);

-- AddForeignKey
ALTER TABLE `leads` ADD CONSTRAINT `leads_campaignId_fkey` FOREIGN KEY (`campaignId`) REFERENCES `sales_campaigns`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales_campaigns` ADD CONSTRAINT `sales_campaigns_ownerId_fkey` FOREIGN KEY (`ownerId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `campaign_packages` ADD CONSTRAINT `campaign_packages_campaignId_fkey` FOREIGN KEY (`campaignId`) REFERENCES `sales_campaigns`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `trial_enrollments` ADD CONSTRAINT `trial_enrollments_campaignId_fkey` FOREIGN KEY (`campaignId`) REFERENCES `sales_campaigns`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `trial_enrollments` ADD CONSTRAINT `trial_enrollments_leadId_fkey` FOREIGN KEY (`leadId`) REFERENCES `leads`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `trial_enrollments` ADD CONSTRAINT `trial_enrollments_clientId_fkey` FOREIGN KEY (`clientId`) REFERENCES `clients`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `trial_milestones` ADD CONSTRAINT `trial_milestones_trialId_fkey` FOREIGN KEY (`trialId`) REFERENCES `trial_enrollments`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `training_modules` ADD CONSTRAINT `training_modules_programId_fkey` FOREIGN KEY (`programId`) REFERENCES `training_programs`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `training_enrollments` ADD CONSTRAINT `training_enrollments_programId_fkey` FOREIGN KEY (`programId`) REFERENCES `training_programs`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `training_enrollments` ADD CONSTRAINT `training_enrollments_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `training_progress` ADD CONSTRAINT `training_progress_enrollmentId_fkey` FOREIGN KEY (`enrollmentId`) REFERENCES `training_enrollments`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `training_progress` ADD CONSTRAINT `training_progress_moduleId_fkey` FOREIGN KEY (`moduleId`) REFERENCES `training_modules`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

