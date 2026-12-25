-- ============================================================
-- 仙钓大陆数据库结构（H2 内存库，MySQL 兼容模式）
-- 对应实体：User / Item / UserItem
-- NON_KEYWORDS=USER 已在 application-h2.yml 中设置，避免 user 被当保留字
-- ============================================================

-- 用户表（新增 shells 金币余额字段）
CREATE TABLE user (
  id          BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
  username    VARCHAR(50)  NOT NULL,
  email       VARCHAR(100) NOT NULL,
  password    VARCHAR(100) NOT NULL,
  shells      INT          NOT NULL DEFAULT 50,
  strength    INT          NOT NULL DEFAULT 10,
  cultivation INT          NOT NULL DEFAULT 0,  -- 修为%（无上限，单独作用于基础力量；总力量=strength×(1+cultivation/100)）
  gold_stones INT          NOT NULL DEFAULT 0,
  power_realm INT          NOT NULL DEFAULT 1,
  permission  INT          NOT NULL DEFAULT 1,
  skills      VARCHAR(255),
  max_caught_weight BIGINT NOT NULL DEFAULT 0,   -- 历史最重单尾钓获（斤），协会徽章依据，无上限
  assoc_badge INT          NOT NULL DEFAULT 0,   -- 钓鱼协会认证徽章星级（0~9）
  current_map VARCHAR(30)  NOT NULL DEFAULT 'linghu', -- 当前所在钓场地图 id（对应前端 maps.js）
  codex        CLOB,                                    -- 已解锁图鉴鱼名，逗号分隔
  last_sign_date VARCHAR(10),                           -- 最近签到日期 yyyy-MM-dd
  sign_streak  INT          NOT NULL DEFAULT 0,         -- 连续签到天数
  sign_total   INT          NOT NULL DEFAULT 0,         -- 累计签到天数
  feature      CLOB,                                    -- 洞天福地统一状态 JSON（灵池/悬赏/本命法宝）
  create_time TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX uk_username ON user (username);
CREATE UNIQUE INDEX uk_email    ON user (email);

-- 商店商品目录
CREATE TABLE item (
  id          BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(50)  NOT NULL,
  type        VARCHAR(10)  NOT NULL,   -- ROD 钓竿 / BAIT 鱼饵 / LUCK 幸运物
  price       INT          NOT NULL,   -- 售价（金币）
  power       INT          NOT NULL DEFAULT 0, -- 钓力/幸运加成
  line_strength     INT    NOT NULL DEFAULT 0, -- 鱼线承重（斤）
  max_catch_weight  BIGINT NOT NULL DEFAULT 0, -- 最大可钓重量（斤），-1 表示无上限
  icon        VARCHAR(10),             -- 展示用 emoji
  description VARCHAR(200),
  sort        INT          NOT NULL DEFAULT 0
);

-- 用户背包（拥有道具）
CREATE TABLE user_item (
  id        BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id   BIGINT NOT NULL,
  item_id   BIGINT NOT NULL,
  quantity  INT    NOT NULL DEFAULT 0,
  equipped  TINYINT NOT NULL DEFAULT 0  -- 仅钓竿：1=已装备
);
CREATE INDEX idx_user_item_user ON user_item (user_id);

-- 后台管理员账号
CREATE TABLE admin_account (
  id          BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
  username    VARCHAR(50)  NOT NULL,
  password    VARCHAR(100) NOT NULL,
  role        VARCHAR(20)  NOT NULL DEFAULT 'ADMIN',
  create_time TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX uk_admin_username ON admin_account (username);

-- AI 对话预设（后台可维护「触发词 -> 回复」）
CREATE TABLE ai_dialog (
  id          BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
  scene       VARCHAR(100) NOT NULL,
  reply       VARCHAR(1000) NOT NULL,
  enabled     TINYINT      NOT NULL DEFAULT 1,
  sort_order  INT          NOT NULL DEFAULT 0,
  create_time TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 钓鱼爆率配置（各品级相对权重，后台可实时修改）
CREATE TABLE catch_rate (
  id          BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
  tier_code   VARCHAR(20)  NOT NULL,
  tier_name   VARCHAR(20)  NOT NULL,
  base_weight INT          NOT NULL DEFAULT 0,
  enabled     TINYINT      NOT NULL DEFAULT 1,
  create_time TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX uk_tier_code ON catch_rate (tier_code);
