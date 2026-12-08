
-- AlterTable
ALTER TABLE `leads` ADD COLUMN `approvalRemarks` TEXT NULL,
    ADD COLUMN `approvedAt` DATETIME(3) NULL,
    ADD COLUMN `approvedById` INTEGER NULL,
    ADD COLUMN `assignedAt` DATETIME(3) NULL,
    ADD COLUMN `commMethod` VARCHAR(20) NULL,
    ADD COLUMN `priority` VARCHAR(10) NULL,
    ADD COLUMN `researchId` INTEGER NULL;

-- AlterTable
ALTER TABLE `sales_calls` ADD COLUMN `contactPerson` VARCHAR(190) NULL,
    ADD COLUMN `customerResponse` TEXT NULL,
    ADD COLUMN `followUpDate` DATE NULL,
    ADD COLUMN `objections` TEXT NULL,
    ADD COLUMN `remarks` TEXT NULL,
    ADD COLUMN `requirements` TEXT NULL;

-- CreateTable
CREATE TABLE `lead_research` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `referenceNo` VARCHAR(40) NOT NULL,
    `researcherId` INTEGER NOT NULL,
    `status` VARCHAR(30) NOT NULL DEFAULT 'Draft',
    `campaignId` INTEGER NULL,
    `companyName` VARCHAR(190) NOT NULL,
    `industry` VARCHAR(120) NULL,
    `businessType` VARCHAR(120) NULL,
    `address` TEXT NULL,
    `contactPerson` VARCHAR(190) NULL,
    `designation` VARCHAR(120) NULL,
    `phone` VARCHAR(60) NULL,
    `whatsapp` VARCHAR(60) NULL,
    `email` VARCHAR(190) NULL,
    `website` VARCHAR(500) NULL,
    `facebook` VARCHAR(500) NULL,
    `instagram` VARCHAR(500) NULL,
    `linkedin` VARCHAR(500) NULL,
    `description` TEXT NULL,
    `digitalPresence` TEXT NULL,
    `problems` TEXT NULL,
    `opportunities` TEXT NULL,
    `competitors` TEXT NULL,
    `findings` TEXT NULL,
    `services` JSON NULL,
    `priority` VARCHAR(10) NOT NULL DEFAULT 'Medium',
    `recommendedMethod` VARCHAR(20) NULL,
    `methodReason` TEXT NULL,
    `submittedAt` DATETIME(3) NULL,
    `reviewedById` INTEGER NULL,
    `reviewedAt` DATETIME(3) NULL,
    `reviewNotes` TEXT NULL,
    `approvedById` INTEGER NULL,
    `approvedAt` DATETIME(3) NULL,
    `approvalRemarks` TEXT NULL,
    `finalMethod` VARCHAR(20) NULL,
    `assignedToId` INTEGER NULL,
    `initialProbability` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `lead_research_referenceNo_key`(`referenceNo`),
    INDEX `lead_research_researcherId_status_idx`(`researcherId`, `status`),
    INDEX `lead_research_status_submittedAt_idx`(`status`, `submittedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `lead_email_activities` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `researchId` INTEGER NULL,
    `leadId` INTEGER NULL,
    `userId` INTEGER NULL,
    `recipient` VARCHAR(190) NULL,
    `subject` VARCHAR(255) NOT NULL,
    `content` TEXT NULL,
    `sentAt` DATETIME(3) NOT NULL,
    `replyStatus` VARCHAR(30) NOT NULL DEFAULT 'Awaiting Response',
    `replyContent` TEXT NULL,
    `replyAt` DATETIME(3) NULL,
    `outcome` VARCHAR(40) NULL,
    `followUpDate` DATE NULL,
    `remarks` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `lead_email_activities_researchId_sentAt_idx`(`researchId`, `sentAt`),
    INDEX `lead_email_activities_leadId_sentAt_idx`(`leadId`, `sentAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `lead_probability_changes` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `leadId` INTEGER NOT NULL,
    `fromPct` INTEGER NULL,
    `toPct` INTEGER NOT NULL,
    `reason` TEXT NOT NULL,
    `userId` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `lead_probability_changes_leadId_createdAt_idx`(`leadId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE UNIQUE INDEX `leads_researchId_key` ON `leads`(`researchId`);

-- AddForeignKey
ALTER TABLE `leads` ADD CONSTRAINT `leads_researchId_fkey` FOREIGN KEY (`researchId`) REFERENCES `lead_research`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lead_email_activities` ADD CONSTRAINT `lead_email_activities_researchId_fkey` FOREIGN KEY (`researchId`) REFERENCES `lead_research`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lead_email_activities` ADD CONSTRAINT `lead_email_activities_leadId_fkey` FOREIGN KEY (`leadId`) REFERENCES `leads`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lead_probability_changes` ADD CONSTRAINT `lead_probability_changes_leadId_fkey` FOREIGN KEY (`leadId`) REFERENCES `leads`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

