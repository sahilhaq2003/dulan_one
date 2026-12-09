-- AlterTable
ALTER TABLE `attendance_records`
    ADD COLUMN `lastActivityAt` DATETIME(3) NULL,
    ADD COLUMN `autoClockedOut` BOOLEAN NOT NULL DEFAULT false;

-- Existing open attendance starts its idle window from the deployment time,
-- avoiding an immediate clock-out when this feature is first deployed.
UPDATE `attendance_records`
SET `lastActivityAt` = NOW(3)
WHERE `clockOutAt` IS NULL AND `lastActivityAt` IS NULL;
