-- CreateTable
CREATE TABLE `research_documents` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `title` VARCHAR(190) NOT NULL,
  `category` VARCHAR(40) NULL,
  `notes` TEXT NULL,
  `uploadedById` INTEGER NOT NULL,
  `assignedToId` INTEGER NULL,
  `viewedAt` DATETIME(3) NULL,
  `deletedAt` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  INDEX `research_documents_assignedToId_deletedAt_idx`(`assignedToId`, `deletedAt`),
  INDEX `research_documents_uploadedById_deletedAt_idx`(`uploadedById`, `deletedAt`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
