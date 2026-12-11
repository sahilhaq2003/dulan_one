-- AlterTable
ALTER TABLE `sales_campaigns` ADD COLUMN `locked` BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE `campaign_access` (
  `campaignId` INTEGER NOT NULL,
  `userId` INTEGER NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `campaign_access_userId_idx`(`userId`),
  PRIMARY KEY (`campaignId`, `userId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `campaign_proposals` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `campaignId` INTEGER NOT NULL,
  `title` VARCHAR(190) NOT NULL,
  `description` TEXT NULL,
  `packageId` INTEGER NULL,
  `position` INTEGER NOT NULL DEFAULT 0,
  `createdById` INTEGER NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  INDEX `campaign_proposals_campaignId_idx`(`campaignId`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `campaign_access` ADD CONSTRAINT `campaign_access_campaignId_fkey` FOREIGN KEY (`campaignId`) REFERENCES `sales_campaigns`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `campaign_proposals` ADD CONSTRAINT `campaign_proposals_campaignId_fkey` FOREIGN KEY (`campaignId`) REFERENCES `sales_campaigns`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
