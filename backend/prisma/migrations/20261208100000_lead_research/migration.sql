
-- CreateTable
CREATE TABLE `prospect_research` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `referenceNo` VARCHAR(40) NOT NULL,
    `researcherId` INTEGER NOT NULL,
    `campaignId` INTEGER NULL,
    `leadId` INTEGER NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Draft',
    `name` VARCHAR(190) NOT NULL,
    `industry` VARCHAR(120) NULL,
    `location` VARCHAR(190) NULL,
    `phone` VARCHAR(60) NULL,
    `email` VARCHAR(190) NULL,
    `decisionMaker` VARCHAR(190) NULL,
    `website` TEXT NULL,
    `maps` TEXT NULL,
    `social` TEXT NULL,
    `linkedin` TEXT NULL,
    `chosen` TEXT NULL,
    `gap` TEXT NULL,
    `solution` TEXT NULL,
    `whyWorks` TEXT NULL,
    `priority` VARCHAR(20) NOT NULL DEFAULT 'Not assessed',
    `priorityReason` TEXT NULL,
    `conversionEstimate` INTEGER NULL,
    `conversionBasis` TEXT NULL,
    `services` JSON NULL,
    `outboundChannel` VARCHAR(20) NOT NULL DEFAULT 'Not decided',
    `outboundTarget` TEXT NULL,
    `outboundApproach` TEXT NULL,
    `openingMessage` TEXT NULL,
    `keyPoints` TEXT NULL,
    `handoverTo` VARCHAR(20) NOT NULL DEFAULT 'manager',
    `handoverUserId` INTEGER NULL,
    `approvalRef` VARCHAR(120) NULL,
    `trackerStatus` VARCHAR(40) NOT NULL DEFAULT 'Researching',
    `followUpDate` DATE NULL,
    `nextAction` TEXT NULL,
    `sources` TEXT NULL,
    `submittedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `prospect_research_referenceNo_key`(`referenceNo`),
    INDEX `prospect_research_researcherId_status_idx`(`researcherId`, `status`),
    INDEX `prospect_research_leadId_idx`(`leadId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `prospect_research_entries` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `researchId` INTEGER NOT NULL,
    `direction` VARCHAR(20) NOT NULL,
    `channel` VARCHAR(20) NOT NULL,
    `at` DATETIME(3) NOT NULL,
    `contact` VARCHAR(190) NULL,
    `message` TEXT NULL,
    `outcome` VARCHAR(40) NOT NULL DEFAULT 'Not specified',
    `followUp` DATE NULL,
    `nextAction` TEXT NULL,
    `userId` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `prospect_research_entries_researchId_at_idx`(`researchId`, `at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `prospect_research_entries` ADD CONSTRAINT `prospect_research_entries_researchId_fkey` FOREIGN KEY (`researchId`) REFERENCES `prospect_research`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

