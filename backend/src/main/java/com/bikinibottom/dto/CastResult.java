package com.bikinibottom.dto;

import lombok.Data;

/**
 * 抛竿后的「咬钩遭遇」：把这条鱼的全部参数交给前端，用于第一人称搏鱼玩法。
 */
@Data
public class CastResult {

    /** 本次遭遇 ID（结算时回传） */
    private String encounterId;

    /** 鱼名 */
    private String fishName;

    /** 鱼 emoji */
    private String fishIcon;

    /** 品级 COMMON / RARE / LEGENDARY / MYTHIC / SHANHAI */
    private String tier;

    /** 品级中文名 */
    private String tierName;

    /** 重量（斤） */
    private Double weight;

    /** 成功钓起可得金币 */
    private Integer rewardShells;

    /** 成功钓起可得金石 */
    private Integer rewardGold;

    /** 图鉴小传 / 山海经出处 */
    private String lore;

    /** 装备钓力 */
    private Integer rodPower;

    /** 有效鱼线承重（斤） */
    private Integer lineStrength;

    /** 当前最大可钓重量（斤）；-1 表示无上限 */
    private Long maxCatchWeight;

    /** 根骨值 */
    private Integer strength;

    /** 当前钓道境界对钓鱼收益的加成百分比（1 重天为 0%），用于搏鱼时展示 */
    private Integer realmBonusPct;

    /** 收线难度系数（约 0.12 ~ 5，越大越吃力） */
    private Double difficulty;

    /** 鱼线被挣断的风险（0~1，仅展示参考） */
    private Double breakRisk;

    /** 接近水面时暴走的概率（0~1） */
    private Double berserkChance;

    /** 钓后鱼饵剩余 */
    private Integer totalBait;

    /** 当前金币余额 */
    private Integer shells;

    /** 当前金币余额（兼容字段，恒为 0） */
    private Integer goldStones;

    /** 本次抛竿所在钓场地图 id / 名称 */
    private String mapId;

    private String mapName;

    /** 本次实际使用的鱼饵（与离线引擎同构，供前端展示） */
    private Long baitId;

    private String baitName;

    private String baitIcon;

    /** 提示文案 */
    private String message;

    /** 本次锁定的天象 key（前端据此还原画面，与结算加成一致） */
    private String skyKey;

    /** 本次锁定的时辰 index（0~11） */
    private Integer shichenIndex;

    /** 本次触发的仙缘奇遇 id（未触发为 null） */
    private String fortuneId;

    /** 本次本命法宝淬炼等级（0~10，clamp 后的值） */
    private Integer blessing;
}
