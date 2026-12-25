-- ============================================================
-- 仙钓大陆登录注册 + 修仙钓鱼小游戏 - 数据库初始化脚本
-- 数据库：spongebob_db
-- 适用：MySQL 8.0+
-- 执行方式：mysql -uroot -p123456 < spongebob_db.sql
-- ============================================================

-- 创建数据库（不存在则创建）
CREATE DATABASE IF NOT EXISTS spongebob_db
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_general_ci;

USE spongebob_db;

-- 用户表
DROP TABLE IF EXISTS `user`;
CREATE TABLE `user` (
  `id`          BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键 ID',
  `username`    VARCHAR(50)  NOT NULL                COMMENT '用户名',
  `email`       VARCHAR(100) NOT NULL                COMMENT '邮箱',
  `password`    VARCHAR(100) NOT NULL                COMMENT '密码（BCrypt 加密存储）',
  `shells`      INT          NOT NULL DEFAULT 50     COMMENT '金币余额（游戏货币）',
  `strength`    INT          NOT NULL DEFAULT 10     COMMENT '基础力量（根骨，影响收线与可抗衡鱼重）',
  `cultivation` INT          NOT NULL DEFAULT 0      COMMENT '修为%（无上限，单独作用于基础力量；总力量=strength×(1+cultivation/100)）',
  `gold_stones` INT          NOT NULL DEFAULT 0      COMMENT '金石（兼容字段，已并入金币）',
  `power_realm` INT          NOT NULL DEFAULT 1      COMMENT '钓道境界（修仙式层级，1-999，突破消耗金币按 2^(境界-1) 翻倍）',
  `permission`  INT          NOT NULL DEFAULT 1      COMMENT '权限：0=管理员（可进后台），1=普通玩家（默认）',
  `skills`      VARCHAR(255) DEFAULT NULL             COMMENT '已修炼的钓鱼功法 id 列表，逗号分隔（如 "jingxin,xieli"）',
  `max_caught_weight` BIGINT NOT NULL DEFAULT 0       COMMENT '历史最重单尾钓获（斤），协会徽章依据，无上限',
  `assoc_badge` INT          NOT NULL DEFAULT 0        COMMENT '钓鱼协会认证徽章星级（0=未认证，1~9）',
  `current_map` VARCHAR(30)  NOT NULL DEFAULT 'linghu' COMMENT '当前所在钓场地图 id（对应前端 maps.js）',
  `codex`       TEXT                                    COMMENT '已解锁图鉴的鱼名列表，逗号分隔',
  `last_sign_date` VARCHAR(10) DEFAULT NULL              COMMENT '最近一次签到日期 yyyy-MM-dd',
  `sign_streak` INT          NOT NULL DEFAULT 0         COMMENT '当前连续签到天数',
  `sign_total`  INT          NOT NULL DEFAULT 0         COMMENT '累计签到天数',
  `feature`     TEXT         DEFAULT NULL                COMMENT '洞天福地统一状态 JSON（灵池/悬赏/本命法宝）',
  `create_time` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '注册时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_username` (`username`),
  UNIQUE KEY `uk_email` (`email`)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_general_ci
  COMMENT ='仙门用户表';

-- 商店商品目录
DROP TABLE IF EXISTS `item`;
CREATE TABLE `item` (
  `id`          BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键 ID',
  `name`        VARCHAR(50)  NOT NULL                COMMENT '商品名',
  `type`        VARCHAR(10)  NOT NULL                COMMENT 'ROD 钓竿 / BAIT 鱼饵 / LUCK 幸运物 / LINE 鱼线工具',
  `price`       INT          NOT NULL                COMMENT '售价（金币）',
  `power`       INT          NOT NULL DEFAULT 0      COMMENT '钓力 / 幸运加成',
  `line_strength`    INT     NOT NULL DEFAULT 0      COMMENT '鱼线承重（斤）',
  `max_catch_weight` BIGINT  NOT NULL DEFAULT 0      COMMENT '最大可钓重量（斤），-1 表示无上限',
  `icon`        VARCHAR(10)  DEFAULT NULL            COMMENT '展示 emoji',
  `description` VARCHAR(200) DEFAULT NULL            COMMENT '描述',
  `sort`        INT          NOT NULL DEFAULT 0      COMMENT '排序',
  PRIMARY KEY (`id`)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_general_ci
  COMMENT ='商店商品目录';

-- 用户背包
DROP TABLE IF EXISTS `user_item`;
CREATE TABLE `user_item` (
  `id`        BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键 ID',
  `user_id`   BIGINT NOT NULL                COMMENT '用户 ID',
  `item_id`   BIGINT NOT NULL                COMMENT '商品 ID',
  `quantity`  INT    NOT NULL DEFAULT 0      COMMENT '拥有数量',
  `equipped`  TINYINT NOT NULL DEFAULT 0     COMMENT '是否装备（仅钓竿：1=已装备）',
  PRIMARY KEY (`id`),
  KEY `idx_user_item_user` (`user_id`)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_general_ci
  COMMENT ='用户背包';

-- 后台管理员账号
DROP TABLE IF EXISTS `admin_account`;
CREATE TABLE `admin_account` (
  `id`          BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键 ID',
  `username`    VARCHAR(50)  NOT NULL                COMMENT '管理员用户名',
  `password`    VARCHAR(100) NOT NULL                COMMENT '密码（BCrypt 加密）',
  `role`        VARCHAR(20)  NOT NULL DEFAULT 'ADMIN' COMMENT '角色',
  `create_time` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_admin_username` (`username`)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_general_ci
  COMMENT ='后台管理员账号';

-- AI 对话预设
DROP TABLE IF EXISTS `ai_dialog`;
CREATE TABLE `ai_dialog` (
  `id`          BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键 ID',
  `scene`       VARCHAR(100) NOT NULL                COMMENT '触发词 / 场景名',
  `reply`       VARCHAR(1000) NOT NULL               COMMENT '回复内容',
  `enabled`     TINYINT      NOT NULL DEFAULT 1      COMMENT '是否启用（1=启用）',
  `sort_order`  INT          NOT NULL DEFAULT 0      COMMENT '排序',
  `create_time` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  PRIMARY KEY (`id`)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_general_ci
  COMMENT ='AI 对话预设';

-- 钓鱼爆率配置
DROP TABLE IF EXISTS `catch_rate`;
CREATE TABLE `catch_rate` (
  `id`          BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键 ID',
  `tier_code`   VARCHAR(20)  NOT NULL                COMMENT '品级编码',
  `tier_name`   VARCHAR(20)  NOT NULL                COMMENT '品级中文名',
  `base_weight` INT          NOT NULL DEFAULT 0      COMMENT '相对权重（爆率权重）',
  `enabled`     TINYINT      NOT NULL DEFAULT 1      COMMENT '是否启用',
  `create_time` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_tier_code` (`tier_code`)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_general_ci
  COMMENT ='钓鱼爆率配置';

-- 示例数据（密码均为 BCrypt 加密）
-- admin 为后台管理员（permission=0，密码 admin123）；spongebob 为体验号：20.02 万金币；patrick 为纯新号
INSERT INTO `user` (`username`, `email`, `password`, `shells`, `strength`, `cultivation`, `gold_stones`, `permission`) VALUES
  ('admin',     'admin@bikini.bottom',     '$2a$10$q6HqKEmIivgt8nQkx2hOOORGYsOynu23W2utrsqcO87.cMu2JF5j2', 0, 10, 0, 0, 0),
  ('spongebob', 'spongebob@bikini.bottom', '$2a$10$6abzJLWM0DkWMUz/U0jTLeJgDVZvWlyNv9zeGx0vqMEh6RhEaIndC', 200200, 10, 0, 0, 1),
  ('patrick',   'patrick@bikini.bottom',   '$2a$10$dKiaOy1ff6HO3SvKQnAlUOVK8nmrcLhYAxdzVM02MYvDL6wXAjoTy', 50, 10, 0, 0, 1);

-- 商店商品目录（id 固定，便于逻辑引用）
INSERT INTO `item` (`id`, `name`, `type`, `price`, `power`, `icon`, `description`, `sort`, `line_strength`, `max_catch_weight`) VALUES
  (1,  '初级钓竿',       'ROD',  0,     1, '🎣', '仙门标配，承重 300 斤',        10, 300,     800),
  (2,  '银质钓竿',       'ROD',  200,   2, '🎣', '钓力提升，承重 2000 斤',         20, 2000,    5000),
  (3,  '黄金钓竿',       'ROD',  800,   3, '🎣', '承重 2 万斤，传说鱼也拦不住',     30, 20000,   50000),
  (4,  '钻石钓竿',       'ROD',  3000,  4, '🎣', '深海霸主专用，承重 20 万斤',      40, 200000,  400000),
  (8,  '精钢巨物竿',     'ROD',  12000, 6, '🔱', '专为巨物而生，承重 80 万斤',      45, 800000,  1200000),
  (11, '深渊海神竿',     'ROD',  80000, 9, '🌊', '海神遗物，承重无上限',            48, 3000000, -1),
  (5,  '普通鱼饵',       'BAIT', 10,    0, '🪱', '每次抛竿消耗 1 个',              50, 0,       0),
  (6,  '豪华鱼饵',       'BAIT', 35,    1, '🦐', '提升稀有鱼概率',                60, 0,       0),
  (10, '深海秘饵',       'BAIT', 90,    3, '🧪', '大幅提升稀有 / 神话鱼概率',      65, 0,       0),
  (7,  '幸运四叶草',     'LUCK', 500,   2, '🍀', '永久提升稀有 / 传说概率 +8%',    70, 0,       0),
  (9,  '螺纹钢航母阻拦索', 'LINE', 50000, 0, '🧵', '十万斤内绝不挣断，能钓百万斤巨鱼', 80, 100000, 1000000);

-- 示例账号初始道具：1 把初级钓竿（已装备）+ 5 个普通鱼饵
INSERT INTO `user_item` (`user_id`, `item_id`, `quantity`, `equipped`) VALUES
  (1, 1, 1, 1), (1, 5, 5, 0),
  (2, 1, 1, 1), (2, 5, 5, 0);

-- 钓鱼爆率配置（各品级相对权重；与 GameService 内置默认值一致，后台可改）
INSERT INTO `catch_rate` (`tier_code`, `tier_name`, `base_weight`, `enabled`) VALUES
  ('COMMON',    '普通', 60, 1),
  ('RARE',      '稀有', 24, 1),
  ('LEGENDARY', '传说', 10, 1),
  ('MYTHIC',    '神话',  4, 1),
  ('SHANHAI',   '山海',  1, 1);

-- AI 助手预设问答（触发词 -> 回复，玩家消息包含触发词即命中）
-- 9 条预设，与前端 src/api/localEngine.js 的 AI_DIALOGS 保持同构（金币已统一货币，移除旧「金石」条目）
INSERT INTO `ai_dialog` (`scene`, `reply`, `enabled`, `sort_order`) VALUES
  ('你好', '嗨～我是仙钓大陆的小仙童！有什么想知道的尽管问，钓巨物的秘诀我最懂啦', 1, 1),
  ('怎么玩', '先抛竿 → 浮漂点头出现「咬钩了！」时 2.2 秒内提竿 → 按住屏幕收线、松手泄力，让张力停在绿色安全区，收满 100% 就上岸啦', 1, 2),
  ('断线', '张力冲到 100% 鱼线就断啦。松手泄力比一直按住更稳，暴走阶段（进度 78%）尤其要小心，鱼竿可能会被拽断', 1, 3),
  ('根骨', '根骨越高，收线越稳、能抗衡的灵鱼越重。用金币淬炼，每次 +5；金币还能买装备、突破钓道境界', 1, 4),
  ('金币', '金币是仙钓大陆唯一的货币：钓稀有鱼和巨物给得最多，买装备、淬炼根骨、突破境界全靠它', 1, 5),
  ('巨物', '想钓十万斤、百万斤的山海巨兽，需要「螺纹钢航母阻拦索」（十万斤内不挣断）+「深渊海神竿」，两件同时装备取最大承重', 1, 6),
  ('鱼饵', '每次抛竿消耗 1 个鱼饵。豪华鱼饵 / 深海秘饵能显著提升稀有鱼概率，配合幸运四叶草更香', 1, 7),
  ('存档', '在线模式下存档在服务器数据库，多设备共享；断网时自动切到本地引擎，存档在浏览器 localStorage，注意别清缓存', 1, 8),
  ('协会', '钓鱼协会每波发布 10 条任务（至少 1 条山海鱼、3 条神话鱼）；比赛在线报名 1 分钟匹配后与 100 名玩家比 1 小时总重，真人不足由人机补齐。参赛保底 100 万金币，前三名 1 亿 / 5000 万 / 1000 万！单尾 1000 斤以上还有 1~9 星认证徽章', 1, 9);
