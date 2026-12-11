-- AlterTable
ALTER TABLE `client_subscriptions` ADD COLUMN `adBudget` DECIMAL(18, 2) NULL,
    ADD COLUMN `agreementAcceptedAt` DATETIME(3) NULL,
    ADD COLUMN `createdById` INTEGER NULL,
    ADD COLUMN `cycleNo` INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN `notes` TEXT NULL,
    ADD COLUMN `paymentConfirmedAt` DATETIME(3) NULL,
    ADD COLUMN `requiresAgreement` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `requiresPayment` BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE `billing_schedules` ADD COLUMN `subscriptionId` INTEGER NULL;

-- CreateTable
CREATE TABLE `ad_budget_entries` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `clientId` INTEGER NOT NULL,
    `subscriptionId` INTEGER NULL,
    `kind` VARCHAR(12) NOT NULL,
    `amount` DECIMAL(18, 2) NOT NULL,
    `charged` DECIMAL(18, 2) NULL,
    `platform` VARCHAR(30) NULL,
    `description` VARCHAR(255) NULL,
    `date` DATE NOT NULL,
    `createdById` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ad_budget_entries_clientId_date_idx`(`clientId`, `date`),
    INDEX `ad_budget_entries_subscriptionId_idx`(`subscriptionId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `billing_schedules_subscriptionId_idx` ON `billing_schedules`(`subscriptionId`);

-- AddForeignKey
ALTER TABLE `billing_schedules` ADD CONSTRAINT `billing_schedules_subscriptionId_fkey` FOREIGN KEY (`subscriptionId`) REFERENCES `client_subscriptions`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ad_budget_entries` ADD CONSTRAINT `ad_budget_entries_clientId_fkey` FOREIGN KEY (`clientId`) REFERENCES `clients`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ad_budget_entries` ADD CONSTRAINT `ad_budget_entries_subscriptionId_fkey` FOREIGN KEY (`subscriptionId`) REFERENCES `client_subscriptions`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

