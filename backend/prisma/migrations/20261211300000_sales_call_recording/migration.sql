-- AlterTable
ALTER TABLE `sales_calls` ADD COLUMN `recordingUrl` VARCHAR(500) NULL,
    ADD COLUMN `recordingConfirmed` BOOLEAN NOT NULL DEFAULT false;
