package com.bikinibottom.dto;

import lombok.Data;

import java.util.List;

/**
 * 修炼钓鱼功法结果（返回最新金币余额（兼容字段，恒为 0）与已修炼功法列表，供前端刷新档案）
 */
@Data
public class CultivateResult {

    /** 修炼后的金币余额（扣费后，供前端直接刷新 HUD） */
    private Integer shells;

    /** 兼容字段，恒为 0 */
    private Integer goldStones;

    /** 已修炼的钓鱼功法 id 列表（如 ["jingxin","xieli"]） */
    private List<String> skills;

    /** 每部功法的境界与熟练度（{ id: { lv, prof } }，功法阁用） */
    private java.util.Map<String, java.util.Map<String, Integer>> skillState;

    /** 本次突破消耗的金币（参悟时为 0；与本地引擎返回结构保持一致） */
    private Integer cost;
}
