-- 失败博物馆 · 数据库初始化
-- 在宝塔 → 数据库 → phpMyAdmin 中导入此文件

CREATE DATABASE IF NOT EXISTS `museum_of_failures` DEFAULT CHARSET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `museum_of_failures`;

-- 复盘展品表
CREATE TABLE IF NOT EXISTS `exhibits` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `ts` BIGINT UNSIGNED NOT NULL COMMENT '提交时间戳',
  `identity` VARCHAR(20) NOT NULL DEFAULT 'anonymous' COMMENT '匿名/anonymous 或 花名/pseudonym',
  `pseudonym` VARCHAR(50) DEFAULT '' COMMENT '花名',
  `project` VARCHAR(200) NOT NULL DEFAULT '' COMMENT '项目名称',
  `category` VARCHAR(50) NOT NULL DEFAULT '' COMMENT '分类',
  `stage` VARCHAR(20) NOT NULL DEFAULT '' COMMENT '阶段: prepare/executing/failed',
  `summary` VARCHAR(100) DEFAULT '' COMMENT '一句话摘要',
  `goal` TEXT COMMENT '🎯 目标',
  `input_text` TEXT COMMENT '💰 投入',
  `result_text` TEXT COMMENT '📉 结果',
  `mistake` TEXT COMMENT '💥 复盘',
  `lesson` TEXT COMMENT '💡 经验',
  `votes` INT UNSIGNED DEFAULT 0 COMMENT '点赞数',
  `reads` INT UNSIGNED DEFAULT 0 COMMENT '浏览数',
  `save_count` INT UNSIGNED DEFAULT 0 COMMENT '收藏数',
  `comments` JSON COMMENT '评论列表 [{ts,text}]',
  `followups` JSON COMMENT '后续 [{ts,text}]',
  `files` JSON COMMENT '附件 [{name,size,type,data}]',
  INDEX `idx_category` (`category`),
  INDEX `idx_stage` (`stage`),
  INDEX `idx_ts` (`ts`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='复盘展品';

-- 统计表
CREATE TABLE IF NOT EXISTS `stats` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `stat_key` VARCHAR(50) NOT NULL UNIQUE COMMENT '统计键',
  `stat_value` INT UNSIGNED DEFAULT 0 COMMENT '统计值',
  INDEX `idx_key` (`stat_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='统计数据';

-- 初始化统计
INSERT IGNORE INTO `stats` (`stat_key`, `stat_value`) VALUES
('reads', 0),
('saves', 0),
('visitors', 0);
