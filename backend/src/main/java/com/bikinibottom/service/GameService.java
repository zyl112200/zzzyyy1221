package com.bikinibottom.service;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.bikinibottom.common.Result;
import com.bikinibottom.config.GameMaps;
import com.bikinibottom.dto.CastResult;
import com.bikinibottom.dto.CultivateResult;
import com.bikinibottom.dto.GameProfile;
import com.bikinibottom.dto.OwnedItemDto;
import com.bikinibottom.dto.RealmUpResult;
import com.bikinibottom.dto.SettleRequest;
import com.bikinibottom.dto.SettleResult;
import com.bikinibottom.dto.TrainResult;
import com.bikinibottom.entity.Item;
import com.bikinibottom.entity.User;
import com.bikinibottom.entity.UserItem;
import com.bikinibottom.mapper.ItemMapper;
import com.bikinibottom.mapper.UserItemMapper;
import com.bikinibottom.mapper.UserMapper;
import com.bikinibottom.service.DropRateService;
import com.bikinibottom.util.FortuneUtil;
import com.bikinibottom.util.SkyUtil;
import lombok.Data;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;

/**
 * 仙钓大陆钓鱼小游戏业务：金币经济 + 根骨 + 第一人称搏鱼。
 * <p>抛竿由 {@link #cast(String)} 生成一次「咬钩遭遇」并暂存在内存里，
 * 前端完成拉扯后由 {@link #settle(SettleRequest)} 结算奖励或断线断竿。</p>
 */
@Service
public class GameService {

    private final UserMapper userMapper;
    private final ItemMapper itemMapper;
    private final UserItemMapper userItemMapper;
    private final DropRateService dropRateService;
    private final AssociationService associationService;
    private final Random random = new Random();

    /** 钓道境界上限（重天数） */
    private static final int REALM_MAX = 999;
    /** 每突破一重天带来的钓鱼收益加成（百分比），境界越高收获越丰 */
    private static final int REALM_BONUS_PER_LEVEL = 5;
    /** 观水诀对稀有及以上品级权重的加成倍率（无此功法则为 1.0） */
    private static final double GUANSHUI_BOOST = 1.6;
    /** 前端技能「巨型数值」安全上限（与本地引擎一致，超过则视为不可企及） */
    private static final long SAFE_MAX = 9007199254740991L;
    /** 根骨上限：避免 20+strength*2 整数溢出与一键修炼死循环 */
    private static final int STRENGTH_MAX = 100_000_000;

    /** 钓到神话 / 山海级稀有鱼时，AI 助手的随机祝贺台词（{fish} 占位鱼名，仙侠风） */
    private static final String[] RARE_CHEERS = {
            "哇哦！你竟把「{fish}」这等灵物钓了上来，整个仙钓界都要为你轰动啦！",
            "不得了！「{fish}」成功上岸，这可是能写进钓道传奇的鱼！",
            "稀世珍宝「{fish}」被你收入囊中，仙人见了都惊叹！",
            "神话 / 山海级的「{fish}」！你这钓技，连钓圣都得拜你为师！"
    };

    /** 钓鱼功法定义（与前端 src/data/skills.js 一一对应，字段含义见该文件注释） */
    public static record SkillDef(String id, String name, String icon, int cost, String desc, String effect,
                                  double base, double max) {
    }

    private static final List<SkillDef> SKILLS = List.of(
            new SkillDef("jingxin", "静心诀", "lotus", 30, "心如止水，搏鱼时鱼线张力上升减缓，更易稳在安全区。", "张力上升减缓", 15, 45),
            new SkillDef("xieli", "卸力诀", "shell", 50, "借力打力，收线速度提升，巨物也拉得动。", "收线速度提升", 18, 54),
            new SkillDef("guanshui", "观水诀", "search", 40, "察水色、辨鱼踪，稀有及以上灵鱼现身概率提升。", "稀有概率提升", 1.6, 2.6),
            new SkillDef("siji", "四季钓经", "leaf", 35, "顺应天时，咬钩等待时间缩短。", "等待时间缩短", 25, 60),
            new SkillDef("yinling", "引灵诀", "star", 80, "引动天地灵气入竿，钓鱼收益提升。", "钓鱼收益提升", 20, 60),
            new SkillDef("chaoxi", "潮汐真诀", "moon", 45, "浮漂信号更清晰，提竿命中窗口延长。", "命中窗口延长", 600, 2000),
            new SkillDef("wugou", "无钩钓法", "hook", 60, "姜太公直钩钓天下，钓道境界与功法突破所需金币降低。", "突破消耗降低", 15, 40),
            new SkillDef("diaodao", "钓道真解", "scroll", 120, "钓形·钓气·钓心三合一，钓鱼收益额外提升。", "钓鱼收益提升", 8, 24)
    );

    private static final Map<String, SkillDef> SKILL_MAP;

    static {
        Map<String, SkillDef> m = new LinkedHashMap<>();
        for (SkillDef s : SKILLS) {
            m.put(s.id(), s);
        }
        SKILL_MAP = Collections.unmodifiableMap(m);
    }

    // ---- 功法境界与熟练度常量（与前端 src/data/skills.js 同构） ----
    private static final int SUB_PER_HEAVEN = 6;
    private static final int SKILL_LEVEL_MAX = 99999 * SUB_PER_HEAVEN;
    private static final int LINEAR_LEVEL_MAX = 9 * SUB_PER_HEAVEN;
    private static final int PROF_MAX = 100;
    private static final int[] PROF_GAIN_BY_TIER = {3, 6, 12, 22, 40}; // COMMON,RARE,LEGENDARY,MYTHIC,SHANHAI

    /** 功法进度：境界等级 lv（1..SKILL_LEVEL_MAX）与熟练度 prof（0..PROF_MAX） */
    public static record SkillProgress(int lv, int prof) {
    }

    private static final Map<String, Integer> TIER_INDEX = Map.of(
            "COMMON", 0, "RARE", 1, "LEGENDARY", 2, "MYTHIC", 3, "SHANHAI", 4);

    /** 功法在 level 的效果强度（与前端 skillPower 同构） */
    private static double skillPower(SkillDef def, int level) {
        if (def == null || level < 1) return 0;
        int lv = Math.min(level, SKILL_LEVEL_MAX);
        if (lv <= LINEAR_LEVEL_MAX) {
            double t = (lv - 1) / (double) (LINEAR_LEVEL_MAX - 1);
            return def.base() + (def.max() - def.base()) * t;
        }
        double t = 1 + Math.log((lv - 1) / (double) (LINEAR_LEVEL_MAX - 1))
                / Math.log((SKILL_LEVEL_MAX - 1) / (double) (LINEAR_LEVEL_MAX - 1));
        return def.base() + (def.max() - def.base()) * t;
    }

    /** 解析 user.skills 为 { id -> SkillProgress }，兼容旧纯 id 串 / id:lv:prof 串 */
    private static Map<String, SkillProgress> parseSkillState(String raw) {
        Map<String, SkillProgress> state = new LinkedHashMap<>();
        if (raw == null || raw.isEmpty()) return state;
        for (String part : raw.split(",")) {
            String seg = part.trim();
            if (seg.isEmpty()) continue;
            String[] p = seg.split(":");
            if (p.length == 0 || !SKILL_MAP.containsKey(p[0])) continue;
            int lv = 1, prof = 0;
            if (p.length > 1) {
                try { lv = Math.max(1, Math.min(SKILL_LEVEL_MAX, Integer.parseInt(p[1]))); } catch (NumberFormatException ignored) {}
            }
            if (p.length > 2) {
                try { prof = Math.max(0, Math.min(PROF_MAX, Integer.parseInt(p[2]))); } catch (NumberFormatException ignored) {}
            }
            state.put(p[0], new SkillProgress(lv, prof));
        }
        return state;
    }

    /** 序列化功法进度表为存档串（按 SKILLS 顺序稳定输出） */
    private static String serializeSkillState(Map<String, SkillProgress> state) {
        StringBuilder sb = new StringBuilder();
        for (SkillDef def : SKILLS) {
            SkillProgress e = state.get(def.id());
            if (e == null) continue;
            if (sb.length() > 0) sb.append(',');
            sb.append(def.id()).append(':').append(e.lv()).append(':').append(e.prof());
        }
        return sb.toString();
    }

    /** 按境界计算的所有被动加成（与前端 skillBonusOf 同构）：reel,tension,wait,bite,guanshui,wugou,yield */
    private static double[] skillBonusOf(Map<String, SkillProgress> state) {
        double reelMul = 1, tensionMul = 1, waitMul = 1, biteAdd = 0,
                guanshuiBoost = 1, wugouDiscount = 1, yieldMul = 1;
        SkillProgress xieli = state.get("xieli");
        if (xieli != null) reelMul = 1 + skillPower(SKILL_MAP.get("xieli"), xieli.lv()) / 100.0;
        SkillProgress jingxin = state.get("jingxin");
        if (jingxin != null) tensionMul = 1 - skillPower(SKILL_MAP.get("jingxin"), jingxin.lv()) / 100.0;
        SkillProgress siji = state.get("siji");
        if (siji != null) waitMul = 1 - skillPower(SKILL_MAP.get("siji"), siji.lv()) / 100.0;
        SkillProgress chaoxi = state.get("chaoxi");
        if (chaoxi != null) biteAdd = Math.round(skillPower(SKILL_MAP.get("chaoxi"), chaoxi.lv()));
        SkillProgress guanshui = state.get("guanshui");
        if (guanshui != null) guanshuiBoost = skillPower(SKILL_MAP.get("guanshui"), guanshui.lv());
        SkillProgress wugou = state.get("wugou");
        if (wugou != null) wugouDiscount = 1 - skillPower(SKILL_MAP.get("wugou"), wugou.lv()) / 100.0;
        SkillProgress yinling = state.get("yinling");
        if (yinling != null) yieldMul *= 1 + skillPower(SKILL_MAP.get("yinling"), yinling.lv()) / 100.0;
        SkillProgress diaodao = state.get("diaodao");
        if (diaodao != null) yieldMul *= 1 + skillPower(SKILL_MAP.get("diaodao"), diaodao.lv()) / 100.0;
        return new double[]{reelMul, tensionMul, waitMul, biteAdd, guanshuiBoost, wugouDiscount, yieldMul};
    }

    /** 钓起指定品级鱼时每部已参悟功法获得的熟练度（与前端 proficiencyGain 同构） */
    private static int proficiencyGain(String tier, double weight) {
        int idx = TIER_INDEX.getOrDefault(tier, 0);
        int base = PROF_GAIN_BY_TIER[idx];
        int bonus = Math.min(10, (int) Math.floor(Math.log10(Math.max(1, weight)) * 2));
        return base + bonus;
    }

    /** 从当前 level 突破到 level+1 所需金币（与前端 breakthroughCost 同构） */
    private static long breakthroughCost(SkillDef def, int level, double wugouDiscount) {
        if (def == null) return -1;
        int lv = Math.max(1, level);
        if (lv >= SKILL_LEVEL_MAX) return -1;
        double raw = def.cost() * (10 + 8 * (lv - 1)) * Math.pow(1.25, lv - 1);
        return Math.max(1, Math.round(raw * wugouDiscount));
    }

    /** 待结算的咬钩遭遇（encounterId -> encounter），并发安全以支持多请求同时结算 */
    private final Map<String, PendingEncounter> pending = new ConcurrentHashMap<>();

    private static final long ENCOUNTER_TTL_MS = 10 * 60 * 1000L;

    public GameService(UserMapper userMapper, ItemMapper itemMapper, UserItemMapper userItemMapper,
                       DropRateService dropRateService, AssociationService associationService) {
        this.userMapper = userMapper;
        this.itemMapper = itemMapper;
        this.userItemMapper = userItemMapper;
        this.dropRateService = dropRateService;
        this.associationService = associationService;
    }

    // ==========================================================
    //  基础
    // ==========================================================

    private User getUser(String username) {
        return userMapper.selectOne(Wrappers.<User>lambdaQuery().eq(User::getUsername, username));
    }

    /** 基础力量（根骨，初始 10），不含修为加成 */
    private int strengthOf(User u) {
        return u.getStrength() == null ? 10 : u.getStrength();
    }

    /** 修为百分比（初始 0，无上限），单独计算在基础力量上 */
    private int cultivationOf(User u) {
        return u.getCultivation() == null ? 0 : u.getCultivation();
    }

    /**
     * 总力量 = 基础力量 × (1 + 修为%)，无上限。
     * 基础力量提升后按同百分比重算；所有钓鱼计算一律走这里。
     */
    private int totalPowerOf(User u) {
        return (int) Math.min(Integer.MAX_VALUE,
                Math.round(strengthOf(u) * (1 + cultivationOf(u) / 100.0)));
    }

    /** 兼容字段：货币已统一为金币，金石余额恒为 0（旧存档由数据库迁移脚本折算） */
    private int goldOf(User u) {
        return 0;
    }

    private int realmOf(User u) {
        return u.getPowerRealm() == null ? 1 : u.getPowerRealm();
    }

    /** 解析用户已修炼的功法 id 列表（兼容 id:lv:prof 串 / 旧纯 id 串） */
    private List<String> userSkills(User u) {
        return new ArrayList<>(parseSkillState(u.getSkills()).keySet());
    }

    /** 用户功法进度表 { id -> SkillProgress } */
    private Map<String, SkillProgress> userSkillState(User u) {
        return parseSkillState(u.getSkills());
    }

    /** 转为 DTO 友好结构 { id -> { lv, prof } }（与前端 skillState 同构） */
    private static Map<String, Map<String, Integer>> skillStateDto(Map<String, SkillProgress> state) {
        Map<String, Map<String, Integer>> out = new LinkedHashMap<>();
        for (Map.Entry<String, SkillProgress> en : state.entrySet()) {
            Map<String, Integer> e = new LinkedHashMap<>();
            e.put("lv", en.getValue().lv());
            e.put("prof", en.getValue().prof());
            out.put(en.getKey(), e);
        }
        return out;
    }

    /**
     * 突破到下一重天所需金币：每次升级线性递增 100，即 realm 重天突破到 realm+1 重天需要
     * 100 × realm 金币（100→200→300…）。已达上限返回 0。
     */
    private long realmNextCost(int realm) {
        if (realm >= REALM_MAX) {
            return 0L;
        }
        return 100L * realm; // realm→realm+1 需 100×realm 金币
    }

    /** 玩家档案（含钓竿兜底，保证新手永远有一把可用的竿） */
    public Result<GameProfile> me(String username) {
        User u = getUser(username);
        if (u == null) {
            return Result.error("仙门名录上没有此人");
        }
        ensureStarterRod(u.getId());
        return Result.success(buildProfile(u));
    }

    /**
     * 钓竿兜底：一把竿都没有（被巨物拽断且没备用的）时补 1 把初级钓竿并装备，避免玩家彻底卡死。
     * 若存在同款旧记录则复用，绝不新增重复行（历史 bug：重复行导致 selectOne 抛 TooManyResults）。
     */
    private void ensureStarterRod(Long userId) {
        List<UserItem> owned = userItemMapper.selectList(
                Wrappers.<UserItem>lambdaQuery().eq(UserItem::getUserId, userId));
        for (UserItem ui : owned) {
            Item it = itemMapper.selectById(ui.getItemId());
            int q = ui.getQuantity() == null ? 0 : ui.getQuantity();
            if (it != null && "ROD".equals(it.getType()) && q > 0) {
                return;   // 还有能用的竿
            }
        }
        UserItem rod = findFirst(userId, 1L);
        if (rod != null) {
            rod.setQuantity(1);
            rod.setEquipped(1);
            userItemMapper.updateById(rod);
        } else {
            rod = new UserItem();
            rod.setUserId(userId);
            rod.setItemId(1L);
            rod.setQuantity(1);
            rod.setEquipped(1);
            userItemMapper.insert(rod);
        }
    }

    /** 救济饵：弹尽粮绝（没饵且金币不够 10）时补 3 个普通饵，防止新手彻底卡死 */
    private void claimReliefBait(Long userId) {
        UserItem bait = findFirst(userId, 5L);
        if (bait != null) {
            bait.setQuantity(3);
            userItemMapper.updateById(bait);
        } else {
            bait = new UserItem();
            bait.setUserId(userId);
            bait.setItemId(5L);
            bait.setQuantity(3);
            bait.setEquipped(0);
            userItemMapper.insert(bait);
        }
    }

    /** 取某道具的第一条背包记录（容忍历史重复行，避免 selectOne 抛 TooManyResults） */
    private UserItem findFirst(Long userId, Long itemId) {
        List<UserItem> list = userItemMapper.selectList(
                Wrappers.<UserItem>lambdaQuery()
                        .eq(UserItem::getUserId, userId)
                        .eq(UserItem::getItemId, itemId));
        return list.isEmpty() ? null : list.get(0);
    }

    private GameProfile buildProfile(User u) {
        GameProfile p = new GameProfile();
        p.setUsername(u.getUsername());
        p.setShells(u.getShells() == null ? 0 : u.getShells());
        p.setStrength(strengthOf(u));            // 基础力量（根骨）
        // 总力量 = 基础力量 × (1 + 修为%)，参与全部计算；前端主页「力量」展示用
        p.setPower(totalPowerOf(u));
        p.setBasePower(strengthOf(u));
        p.setCultivation(cultivationOf(u));
        p.setGoldStones(0); // 兼容字段

        int realm = realmOf(u);
        p.setPowerRealm(realm);
        Map<String, SkillProgress> sState = userSkillState(u);
        List<String> skills = new ArrayList<>(sState.keySet());
        p.setSkills(skills);
        double[] sBonus = skillBonusOf(sState);
        p.setSkillState(skillStateDto(sState));
        long nextCost = realmNextCost(realm);
        if (nextCost > 0 && nextCost < SAFE_MAX) {
            nextCost = Math.round(nextCost * sBonus[5]); // 无钩钓法按境界折扣
        }
        p.setNextRealmCost(nextCost > 0 ? nextCost : null);
        p.setRealmBonusPct((realm - 1) * REALM_BONUS_PER_LEVEL);

        Map<Long, Item> itemMap = itemMapper.selectList(null).stream()
                .collect(Collectors.toMap(Item::getId, i -> i));

        List<UserItem> owned = userItemMapper.selectList(
                Wrappers.<UserItem>lambdaQuery().eq(UserItem::getUserId, u.getId()));

        int totalBait = 0;
        boolean luckOwned = false;
        Item equippedRod = null;
        Item equippedLine = null;

        List<OwnedItemDto> inventory = new ArrayList<>();
        for (UserItem ui : owned) {
            Item it = itemMap.get(ui.getItemId());
            if (it == null) {
                continue;
            }
            if ("BAIT".equals(it.getType())) {
                totalBait += ui.getQuantity();
            }
            if ("LUCK".equals(it.getType()) && ui.getQuantity() > 0) {
                luckOwned = true;
            }
            boolean equipped = ui.getEquipped() != null && ui.getEquipped() == 1;
            if ("ROD".equals(it.getType()) && equipped) {
                equippedRod = it;
            }
            if ("LINE".equals(it.getType()) && equipped) {
                equippedLine = it;
            }
            OwnedItemDto dto = new OwnedItemDto();
            dto.setUserItemId(ui.getId());
            dto.setItemId(it.getId());
            dto.setName(it.getName());
            dto.setType(it.getType());
            dto.setIcon(it.getIcon());
            dto.setPrice(it.getPrice());
            dto.setPower(it.getPower());
            dto.setLineStrength(it.getLineStrength());
            dto.setMaxCatchWeight(it.getMaxCatchWeight());
            dto.setDescription(it.getDescription());
            dto.setQuantity(ui.getQuantity());
            dto.setEquipped(ui.getEquipped());
            inventory.add(dto);
        }

        // 没有显式装备的竿 / 线时，自动选用最强的那一件
        if (equippedRod == null) {
            equippedRod = inventory.stream()
                    .filter(d -> "ROD".equals(d.getType()))
                    .max(Comparator.comparingInt(d -> d.getPower() == null ? 0 : d.getPower()))
                    .map(d -> itemMap.get(d.getItemId()))
                    .orElse(null);
        }
        if (equippedLine == null) {
            equippedLine = inventory.stream()
                    .filter(d -> "LINE".equals(d.getType()))
                    .max(Comparator.comparingInt(d -> d.getLineStrength() == null ? 0 : d.getLineStrength()))
                    .map(d -> itemMap.get(d.getItemId()))
                    .orElse(null);
        }

        int rodLine = equippedRod == null || equippedRod.getLineStrength() == null ? 0 : equippedRod.getLineStrength();
        int lineLine = equippedLine == null || equippedLine.getLineStrength() == null ? 0 : equippedLine.getLineStrength();
        long rodMax = equippedRod == null || equippedRod.getMaxCatchWeight() == null ? 0L : equippedRod.getMaxCatchWeight();
        long lineMax = equippedLine == null || equippedLine.getMaxCatchWeight() == null ? 0L : equippedLine.getMaxCatchWeight();
        // 任一装备 maxCatchWeight < 0（深渊海神竿 = -1）即视为「无上限」，优先于鱼线有限上限
        boolean unlimitedCatch = rodMax < 0 || lineMax < 0;

        p.setEquippedRodId(equippedRod != null && equippedRod.getId() != null
                ? equippedRod.getId().intValue() : null);
        p.setEquippedRodName(equippedRod != null ? equippedRod.getName() : "无");
        p.setEquippedRodPower(equippedRod != null && equippedRod.getPower() != null ? equippedRod.getPower() : 0);
        p.setEquippedLineName(equippedLine != null ? equippedLine.getName() : "无");
        p.setLineStrength(Math.max(rodLine, lineLine));
        p.setMaxCatchWeight(unlimitedCatch ? -1L : (Math.max(rodMax, lineMax) == 0 ? 800L : Math.max(rodMax, lineMax)));
        p.setTotalBait(totalBait);
        p.setLuckOwned(luckOwned);
        p.setCurrentMap(u.getCurrentMap() == null ? GameMaps.DEFAULT_MAP : u.getCurrentMap());
        // 图鉴解锁列表：逗号分隔 → List
        List<String> codex = new ArrayList<>();
        if (u.getCodex() != null && !u.getCodex().isBlank()) {
            for (String name : u.getCodex().split(",")) {
                if (!name.isBlank()) codex.add(name.trim());
            }
        }
        p.setCodex(codex);
        p.setInventory(inventory);
        return p;
    }

    /** 地图目录：返回全部钓场（含专属鱼概率 / 建议力量 / 重量系数），供前端选图面板 */
    public Result<List<Map<String, Object>>> maps() {
        return Result.success(GameMaps.maps());
    }

    /** 切换当前钓场：校验 id 后持久化到 user 表 */
    public Result<GameProfile> setMap(String username, String mapId) {
        User u = getUser(username);
        if (u == null) {
            return Result.error("仙门名录上没有此人");
        }
        if (GameMaps.get(mapId) == null) {
            return Result.error("未知地图：" + mapId);
        }
        u.setCurrentMap(mapId);
        userMapper.updateById(u);
        return Result.success("已前往 " + GameMaps.get(mapId).get("name"), buildProfile(u));
    }

    /** 商店目录 */
    public Result<List<Item>> shopItems() {
        List<Item> items = itemMapper.selectList(
                Wrappers.<Item>lambdaQuery().orderByAsc(Item::getSort));
        return Result.success(items);
    }

    /**
     * 鱼饵列表：返回当前玩家拥有的鱼饵（含库存），供前端切换鱼饵。
     * 与离线引擎 localEngine.js listBaits 返回结构保持一致：
     * [{ itemId, name, icon, power, quantity }]，仅含 quantity>0 的 BAIT 类道具，按 power 升序。
     */
    public Result<List<Map<String, Object>>> listBaits(String username) {
        User u = getUser(username);
        if (u == null) {
            return Result.error("仙门名录上没有此人");
        }
        List<Item> baits = itemMapper.selectList(
                Wrappers.<Item>lambdaQuery().eq(Item::getType, "BAIT"));
        List<UserItem> owned = userItemMapper.selectList(
                Wrappers.<UserItem>lambdaQuery().eq(UserItem::getUserId, u.getId()));
        Map<Long, Integer> qtyMap = owned.stream()
                .collect(Collectors.toMap(UserItem::getItemId, ui -> ui.getQuantity() == null ? 0 : ui.getQuantity()));
        List<Map<String, Object>> rows = new ArrayList<>();
        for (Item it : baits) {
            int qty = qtyMap.getOrDefault(it.getId(), 0);
            if (qty <= 0) {
                continue;
            }
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("itemId", it.getId());
            row.put("name", it.getName());
            row.put("icon", it.getIcon());
            row.put("power", it.getPower() == null ? 0 : it.getPower());
            row.put("quantity", qty);
            rows.add(row);
        }
        rows.sort(Comparator.comparingInt(r -> ((Number) r.get("power")).intValue()));
        return Result.success(rows);
    }

    /** 购买：扣金币 + 入库（首把竿 / 首条线自动装备） */
    public Result<GameProfile> buy(String username, Long itemId, Integer quantity) {
        if (quantity == null || quantity < 1) {
            quantity = 1;
        }
        // 限制单次购买数量，避免 price × quantity 整数溢出绕过金币校验（P0）
        if (quantity > 10000) {
            return Result.error("单次最多购买 10000 件，请分批购买");
        }
        User u = getUser(username);
        if (u == null) {
            return Result.error("仙门名录上没有此人");
        }
        Item item = itemMapper.selectById(itemId);
        if (item == null) {
            return Result.error("商店里没有这件商品");
        }
        long costL = (long) item.getPrice() * quantity;
        if (costL > Integer.MAX_VALUE) {
            return Result.error("购买数量过大，请分批购买");
        }
        int cost = (int) costL;
        if ((u.getShells() == null ? 0 : u.getShells()) < cost) {
            return Result.error("金币不够啦，先去钓鱼赚点");
        }

        u.setShells(u.getShells() - cost);
        userMapper.updateById(u);

        boolean hasEquippedOfType = userItemMapper.selectCount(
                Wrappers.<UserItem>lambdaQuery().eq(UserItem::getUserId, u.getId()).eq(UserItem::getEquipped, 1)) > 0;

        UserItem existing = findFirst(u.getId(), itemId);
        if (existing != null) {
            existing.setQuantity(existing.getQuantity() + quantity);
            userItemMapper.updateById(existing);
        } else {
            UserItem ui = new UserItem();
            ui.setUserId(u.getId());
            ui.setItemId(itemId);
            ui.setQuantity(quantity);
            boolean autoEquip = ("ROD".equals(item.getType()) || "LINE".equals(item.getType())) && !hasEquippedOfType;
            ui.setEquipped(autoEquip ? 1 : 0);
            userItemMapper.insert(ui);
        }
        return Result.success("购买成功", buildProfile(u));
    }

    /** 装备钓竿 / 鱼线工具 */
    public Result<GameProfile> equip(String username, Long userItemId) {
        User u = getUser(username);
        if (u == null) {
            return Result.error("仙门名录上没有此人");
        }
        UserItem target = userItemMapper.selectById(userItemId);
        if (target == null || !target.getUserId().equals(u.getId())) {
            return Result.error("背包里没有这件道具");
        }
        Item it = itemMapper.selectById(target.getItemId());
        if (it == null || (!"ROD".equals(it.getType()) && !"LINE".equals(it.getType()))) {
            return Result.error("只有钓竿或鱼线工具才能装备");
        }
        // 同类型的装备全部卸下，再装备这一件
        List<UserItem> mine = userItemMapper.selectList(
                Wrappers.<UserItem>lambdaQuery().eq(UserItem::getUserId, u.getId()));
        for (UserItem ui : mine) {
            if (ui.getEquipped() != null && ui.getEquipped() == 1) {
                Item other = itemMapper.selectById(ui.getItemId());
                if (other != null && it.getType().equals(other.getType())) {
                    ui.setEquipped(0);
                    userItemMapper.updateById(ui);
                }
            }
        }
        target.setEquipped(1);
        userItemMapper.updateById(target);
        return Result.success("已装备 " + it.getName(), buildProfile(u));
    }

    // ==========================================================
    //  抛竿：生成咬钩遭遇
    // ==========================================================

    /** 抛竿钓鱼：使用默认鱼饵（保留旧调用兼容） */
    public Result<CastResult> cast(String username, String mapId) {
        return cast(username, mapId, null, 0);
    }

    /** 抛竿钓鱼：消耗 1 鱼饵，生成一条咬钩的鱼交给前端搏斗（baitId 可选，指定则优先使用） */
    public Result<CastResult> cast(String username, String mapId, Long baitId) {
        return cast(username, mapId, baitId, 0);
    }

    /**
     * 抛竿（含洞天「本命法宝」淬炼等级）。天时灵汐 / 仙缘奇遇 / 本命法宝三组倍率
     * 在抛竿瞬间合成，与前端 localEngine.js 同构；结果锁定到遭遇与新字段，
     * 前端据此还原画面，保证显示与结算一致。
     */
    public Result<CastResult> cast(String username, String mapId, Long baitId, int blessingRaw) {
        return cast(username, mapId, baitId, blessingRaw, null);
    }

    /**
     * 抛竿（含仙钓道途「灵契 + 图鉴大成」加成）。bondFx 由前端从 feature 状态计算后传入，
     * 与前端 localEngine.js 同构 clamp，防止异常值破坏平衡。
     */
    public Result<CastResult> cast(String username, String mapId, Long baitId, int blessingRaw,
                                   Map<String, Object> bondFx) {
        User u = getUser(username);
        if (u == null) {
            return Result.error("仙门名录上没有此人");
        }
        // 钓竿是刚需兜底（断了就补一把，避免卡死）；鱼饵不白送，只在“没饵且买不起饵”时救济 3 个
        ensureStarterRod(u.getId());

        GameProfile profile = buildProfile(u);
        if (profile.getEquippedRodPower() == 0) {
            return Result.error("你还没有钓竿，先去商店看看");
        }
        if (profile.getTotalBait() <= 0) {
            int shells = u.getShells() == null ? 0 : u.getShells();
            if (shells < 10) {
                // 弹尽粮绝救济：给 3 个普通饵，防止新手彻底卡死
                claimReliefBait(u.getId());
                profile = buildProfile(getUser(username));
            }
            if (profile.getTotalBait() <= 0) {
                return Result.error("没有鱼饵了，去商店买点");
            }
        }

        Item usedBait = consumeBait(u.getId(), baitId);
        boolean premiumBait = usedBait != null && usedBait.getPower() != null && usedBait.getPower() > 0;
        int rodPower = profile.getEquippedRodPower();
        boolean luck = Boolean.TRUE.equals(profile.getLuckOwned());
        long maxCatch = profile.getMaxCatchWeight() == null ? 800L : profile.getMaxCatchWeight();
        boolean unlimited = maxCatch < 0; // -1 = 无上限（深渊海神竿），不再截断鱼重
        int lineStrength = profile.getLineStrength() == null ? 300 : profile.getLineStrength();
        // 总力量（基础 × (1+修为%)）参与全部计算：鱼重、品级、断线判定都以它为准
        int strength = profile.getPower() == null ? 10 : profile.getPower();
        List<String> skills = userSkills(u);
        double[] sBonus = skillBonusOf(userSkillState(u));

        // 钓场地图：优先指定地图，其次玩家当前所在，最后回退灵湖
        Map<String, Object> map = GameMaps.get(mapId);
        if (map == null) {
            map = GameMaps.get(u.getCurrentMap());
        }
        if (map == null) {
            map = GameMaps.defaultMap();
        }
        // 指定地图时顺带更新玩家「当前所在」，选图后无需再点确认
        if (mapId != null && GameMaps.get(mapId) != null && !mapId.equals(u.getCurrentMap())) {
            u.setCurrentMap(mapId);
            userMapper.updateById(u);
        }

        // ===== 新玩法：天时灵汐 / 仙缘奇遇 / 本命法宝，在抛竿瞬间合成三组倍率 =====
        // 与前端 localEngine.js 同构；奇遇约 22% 触发；blessing 为洞天本命法宝等级 0~10。
        SkyUtil.SkySnap sky = SkyUtil.now(java.time.LocalDateTime.now());
        Map<String, Double> skyFx = sky.effects();
        FortuneUtil.Fortune fortune = FortuneUtil.roll(random);
        int blessing = Math.max(0, Math.min(10, blessingRaw));
        // 本命法宝每重：稀有 +0.6% / 鱼重 +1.5% / 收益 +4% / 张力 +2%（张力作用于前端手感）
        double forgeRare = blessing * 0.006;
        double forgeWeight = 1 + blessing * 0.015;
        double forgeCoin = 1 + blessing * 0.04;
        // 仙钓道途 · 灵契 + 图鉴大成加成（bondFx 由前端计算后传入，同构 clamp）
        double bondRare = 0, bondWeight = 1, bondCoin = 1;
        if (bondFx != null) {
            bondRare = clamp(num(bondFx.get("rareBoost")), 0, 0.5);
            bondWeight = clamp(num(bondFx.get("weightMul")), 1, 3);
            bondCoin = clamp(num(bondFx.get("coinMul")), 1, 5);
        }
        double rareAdd = skyFx.get("rareBoost") + (fortune == null ? 0 : fortune.rareBoost()) + forgeRare + bondRare;
        double weightMul = skyFx.get("weightMul") * (fortune == null ? 1 : fortune.weightMul()) * forgeWeight * bondWeight;
        double yieldMul = skyFx.get("coinMul") * (fortune == null ? 1 : fortune.coinMul()) * forgeCoin * bondCoin;

        // 专属鱼概率：地图基础值 + 高级饵 / 幸运物各 +5% + 天时/奇遇/法宝稀有加成，封顶 98%
        double exRate = ((Number) map.get("exclusiveRate")).doubleValue();
        if (premiumBait) {
            exRate = Math.min(1, exRate + 0.05);
        }
        if (luck) {
            exRate = Math.min(1, exRate + 0.05);
        }
        exRate = Math.min(0.98, exRate + rareAdd);

        String tier;
        double weight;
        FishDef def = null;
        if (random.nextDouble() < exRate) {
            // 专属鱼：重量 = 力量 × 地图系数（受钓竿承重上限限制）
            Map<String, String> exFish = GameMaps.randomExclusiveFish();
            double exMin = ((Number) map.get("exMin")).doubleValue();
            double exMax = ((Number) map.get("exMax")).doubleValue();
            double mul = exMin + random.nextDouble() * (exMax - exMin);
            weight = Math.round(strength * mul * weightMul * 10) / 10.0;
            if (!unlimited && weight > maxCatch) {
                weight = maxCatch;
            }
            tier = tierByMul(weight / Math.max(1, strength));
            def = new FishDef(exFish.get("name"), exFish.get("icon"), exFish.get("lore"));
        } else if (unlimited) {
            // 无上限模式（深渊海神竿）：与前端 localEngine 同构，重量由总力量 × 倍数决定，
            // 不受 TIERS.maxW 封顶；品级按「重量/力量倍数」分段，力量涨上去即可钓任意重。
            double m;
            double r = random.nextDouble();
            if (r < 0.55) m = 0.4 + random.nextDouble() * 0.6;
            else if (r < 0.85) m = 1.0 + random.nextDouble() * 0.5;
            else m = 1.5 + random.nextDouble() * 2.5;
            // 观水诀：抬升低倍数区间，使稀有品级更易出现（与前端同构）
            if (sBonus[4] > 1.0 && m < 1.5) {
                m = Math.min(1.5, m * (1 + 0.35 * (sBonus[4] - 1.0) / 0.6));
            }
            weight = Math.round(strength * m * weightMul * 10) / 10.0;
            tier = tierByMul(weight / Math.max(1, strength));
        } else {
            // 普通鱼：按品级权重抽取（观水诀提升稀有及以上权重）
            tier = pickTier((int) maxCatch, rodPower, luck, premiumBait, sBonus[4]);
            weight = sampleWeight(tier, (int) maxCatch) * weightMul;
            if (weight > maxCatch) {
                weight = maxCatch;
            }
        }
        TierDef td = TIERS.get(tier);
        // 货币统一为金币：原「金币口径奖励」与原「金石口径奖励」合并成一份金币
        // 无上限模式下鱼重可极大，金币奖励统一钳制到 int 上限，防止溢出变负
        int rewardGold = safeInt(Math.max(1, td.goldMul() * Math.pow(weight, 0.45)));
        int rewardShells = safeInt(td.shellMul() * (10 + 3 * Math.pow(weight, 0.75)) + rewardGold);
        // 天时 / 奇遇 / 本命法宝收益倍率 + 奇遇额外金币（与前端同构）
        rewardShells = safeInt(rewardShells * yieldMul + FortuneUtil.bonusShells(fortune));

        // 钓道境界加成：境界越高，钓到的金币越多（每重天 +5%）
        int realmLvl = realmOf(u);
        if (realmLvl > 1) {
            double realmMul = 1 + (realmLvl - 1) * REALM_BONUS_PER_LEVEL / 100.0;
            rewardShells = safeInt(rewardShells * realmMul);
            rewardGold = 0; // 兼容字段：金石已取消
        }

        // 钓鱼功法：引灵诀 / 钓道真解，按境界动态加成（可叠加）
        rewardShells = safeInt(rewardShells * sBonus[6]);
        rewardGold = 0; // 兼容字段：金石已取消

        double powerScore = 1500 + strength * 600.0 + rodPower * 2500.0;
        double difficulty = clamp(weight / powerScore, 0.12, 5.0);
        double breakRisk = weight <= lineStrength
                ? 0.01 + 0.05 * weight / Math.max(1, lineStrength)
                : Math.min(0.95, 0.10 + 0.65 * (weight - lineStrength) / Math.max(1, lineStrength));
        // 暴走概率按「重量/力量倍数」归一化：无上限时 maxCatch=-1 不能作分母
        double berserkNorm = unlimited ? Math.max(1, strength) * 4.0 : Math.max(1, maxCatch);
        double berserkChance = Math.min(0.95, td.berserkBase() + Math.min(1.0, weight / berserkNorm) * 0.15);

        if (def == null) {
            def = pickFish(tier);
        }

        // 暂存遭遇
        cleanupPending();
        PendingEncounter pe = new PendingEncounter();
        pe.setEncounterId(UUID.randomUUID().toString());
        pe.setUsername(username);
        pe.setFishName(def.name());
        pe.setFishIcon(def.icon());
        pe.setTier(tier);
        pe.setTierName(td.label());
        pe.setWeight(weight);
        pe.setRewardShells(rewardShells);
        pe.setRewardGold(rewardGold);
        pe.setLore(def.lore());
        pe.setCreatedAt(System.currentTimeMillis());
        pending.put(pe.getEncounterId(), pe);

        CastResult r = new CastResult();
        r.setEncounterId(pe.getEncounterId());
        r.setFishName(def.name());
        r.setFishIcon(def.icon());
        r.setTier(tier);
        r.setTierName(td.label());
        r.setWeight(weight);
        r.setRewardShells(rewardShells);
        r.setRewardGold(rewardGold);
        r.setLore(def.lore());
        r.setRodPower(rodPower);
        r.setLineStrength(lineStrength);
        r.setMaxCatchWeight(maxCatch);
        r.setStrength(strength);
        r.setDifficulty(round2(difficulty));
        r.setBreakRisk(round2(breakRisk));
        r.setBerserkChance(round2(berserkChance));
        r.setTotalBait(profile.getTotalBait() - 1);
        r.setShells(profile.getShells());
        r.setGoldStones(0); // 兼容字段
        r.setRealmBonusPct((realmLvl - 1) * REALM_BONUS_PER_LEVEL);
        r.setMapId(String.valueOf(map.get("id")));
        r.setMapName(String.valueOf(map.get("name")));
        if (usedBait != null) {
            r.setBaitId(usedBait.getId());
            r.setBaitName(usedBait.getName());
            r.setBaitIcon(usedBait.getIcon());
        }
        // 天时 / 奇遇 / 本命法宝：锁定到本次遭遇，前端据此还原画面与手感
        r.setSkyKey(sky.weatherKey());
        r.setShichenIndex(sky.shichenIndex());
        r.setFortuneId(fortune == null ? null : fortune.id());
        r.setBlessing(blessing);
        r.setMessage((fortune == null ? "" : "【仙缘·" + fortune.name() + "】")
                + "有东西咬钩了！这是" + map.get("name") + "的" + def.name() + "，握紧鱼竿，开始收线！");
        return Result.success(r);
    }

    // ==========================================================
    //  结算：成功入账 / 断线断竿
    // ==========================================================

    public Result<SettleResult> settle(SettleRequest req) {
        if (req == null || req.getUsername() == null || req.getEncounterId() == null) {
            return Result.error("结算参数不完整");
        }
        User u = getUser(req.getUsername());
        if (u == null) {
            return Result.error("仙门名录上没有此人");
        }
        // 原子抢占结算权：computeIfPresent 保证并发请求下只有一个线程拿到遭遇，
        // 其余线程得到 null，从根本上杜绝同一条鱼被重复入账（P0）
        final PendingEncounter[] claimed = new PendingEncounter[1];
        pending.computeIfPresent(req.getEncounterId(), (id, encounter) -> {
            if (encounter.isSettled() || !encounter.getUsername().equals(req.getUsername())) {
                return encounter;
            }
            encounter.setSettled(true);
            claimed[0] = encounter;
            return null; // 移除，后续并发请求拿不到
        });
        PendingEncounter pe = claimed[0];
        if (pe == null) {
            return Result.error("这条鱼已经结算过了，或这次咬钩不属于你");
        }

        boolean landed = Boolean.TRUE.equals(req.getLanded());
        String breakType = req.getBreakType() == null ? "NONE" : req.getBreakType();

        SettleResult r = new SettleResult();
        r.setFishName(pe.getFishName());
        r.setFishIcon(pe.getFishIcon());
        r.setTier(pe.getTier());
        r.setTierName(pe.getTierName());
        r.setWeight(pe.getWeight());
        r.setBreakType(breakType);

        if (landed) {
            u.setShells((u.getShells() == null ? 0 : u.getShells()) + pe.getRewardShells());
            // 图鉴解锁：钓起的鱼写入 codex（逗号分隔，去重）
            // 功法熟练度：唯一来源 = 成功钓起鱼；按鱼品级与重量增长，满 PROF_MAX 封顶待突破
            Map<String, SkillProgress> sState = userSkillState(u);
            int gain = proficiencyGain(pe.getTier(), pe.getWeight());
            List<Map<String, Object>> profChanges = new ArrayList<>();
            for (Map.Entry<String, SkillProgress> en : sState.entrySet()) {
                SkillProgress e = en.getValue();
                if (e.prof() >= PROF_MAX) continue;
                int before = e.prof();
                int after = Math.min(PROF_MAX, e.prof() + gain);
                sState.put(en.getKey(), new SkillProgress(e.lv(), after));
                Map<String, Object> ch = new LinkedHashMap<>();
                ch.put("id", en.getKey());
                ch.put("name", SKILL_MAP.get(en.getKey()).name());
                ch.put("gain", after - before);
                ch.put("prof", after);
                ch.put("full", after >= PROF_MAX);
                profChanges.add(ch);
            }
            if (!profChanges.isEmpty()) {
                u.setSkills(serializeSkillState(sState));
                r.setSkillProfGain(gain);
                r.setSkillProfChanges(profChanges);
            }
            String codex = u.getCodex() == null ? "" : u.getCodex();
            if (Arrays.stream(codex.split(",")).noneMatch(n -> n.equals(pe.getFishName()))) {
                u.setCodex(codex.isBlank() ? pe.getFishName() : codex + "," + pe.getFishName());
            }
            userMapper.updateById(u);
            r.setLanded(true);
            r.setRodBroken(false);
            r.setRewardShells(pe.getRewardShells());
            r.setRewardGold(pe.getRewardGold());
            r.setMessage("钓起来了！" + pe.getFishName() + " " + pe.getWeight() + " 斤，"
                    + "获得 " + pe.getRewardShells() + " 金币");
            // 神话 / 山海级稀有鱼上岸：给 AI 助手一句随机祝贺台词（前端自动唤起播报）
            if ("MYTHIC".equals(pe.getTier()) || "SHANHAI".equals(pe.getTier())) {
                r.setCelebrateMessage(RARE_CHEERS[random.nextInt(RARE_CHEERS.length)]
                        .replace("{fish}", pe.getFishName()));
            }
            // 钓鱼协会挂钩：协会任务进度 / 2 分钟钓鱼比赛 / 认证徽章
            List<String> assocMsgs = associationService.onCatch(u, pe.getFishName(), pe.getWeight());
            if (assocMsgs != null && !assocMsgs.isEmpty()) {
                r.setAssocMessages(assocMsgs);
            }
            // 修为系统成长（与本地引擎同一规则）：钓起「重量超过自身上限（当前总力量）10%」的鱼触发突破。
            // 突破时：① 基础力量按 1%~50% 随机波动增长；② 修为百分比独立按 1~50 个百分点增长。
            // 两者均无上限；修为单独存储，只作用于基础力量，基础力量提升后按同百分比重算总力量。
            int oldTotal = totalPowerOf(u);
            if (pe.getWeight() > oldTotal * 1.1) {
                int baseGainPct = 1 + random.nextInt(50);   // 基础力量增长：1~50%
                int cultGain = 1 + random.nextInt(50);      // 修为增长：1~50 个百分点（独立随机）
                int oldBase = strengthOf(u);
                int oldCult = cultivationOf(u);
                int newBase = (int) Math.min(Integer.MAX_VALUE, Math.round(oldBase * (1 + baseGainPct / 100.0)));
                int newCult = (int) Math.min(Integer.MAX_VALUE, (long) oldCult + cultGain);
                int newTotal = (int) Math.min(Integer.MAX_VALUE,
                        Math.round(newBase * (1 + newCult / 100.0)));
                u.setStrength(newBase);
                u.setCultivation(newCult);
                userMapper.updateById(u);
                r.setPowerGain(newBase - oldBase);          // 基础力量净增
                r.setPowerGainBase(newBase - oldBase);
                r.setPowerGainPct(baseGainPct);             // 基础力量增长百分比（1~50）
                r.setCultivationGain(cultGain);             // 修为净增百分点
                r.setPowerGainTotal(newTotal - oldTotal);   // 总力量净增（含修为放大）
                r.setPowerKind("over-limit");
                r.setMessage(r.getMessage() + " 突破极限！基础力量 +" + (newBase - oldBase)
                        + "（+" + baseGainPct + "%），修为 +" + cultGain + "% → " + newCult
                        + "%，总力量 " + newTotal);
            }
        } else {
            r.setLanded(false);
            r.setRewardShells(0);
            r.setRewardGold(0);
            boolean rodBroken = false;
            String message;
            switch (breakType) {
                case "ROD" -> {
                    breakEquippedRod(u);
                    rodBroken = true;
                    message = "啪！鱼竿被暴走的巨物生生拽断，鱼跑了…快去背包换一根";
                }
                case "LINE" -> message = "啪！鱼线被 " + pe.getWeight() + " 斤的力道挣断，鱼跑了…换更结实的线吧";
                case "ESCAPE" -> message = "提竿太慢，鱼儿脱钩溜走了";
                case "TIMEOUT" -> message = "收线太久，鱼儿沉底逃走了…";
                default -> message = "这条鱼还是跑掉了…";
            }
            r.setRodBroken(rodBroken);
            r.setMessage(message);
        }

        r.setShells(u.getShells() == null ? 0 : u.getShells());
        r.setGoldStones(0); // 兼容字段
        r.setStrength(strengthOf(u));       // 基础力量
        r.setBasePower(strengthOf(u));
        r.setCultivation(cultivationOf(u));
        r.setPower(totalPowerOf(u));        // 总力量（含修为）
        r.setRealmBonusPct((realmOf(u) - 1) * REALM_BONUS_PER_LEVEL);
        r.setSkillState(skillStateDto(userSkillState(u)));
        return Result.success(r);
    }

    private void breakEquippedRod(User u) {
        // 同时装备了钓竿与鱼线时会有多条 equipped=1，必须按 ROD 类型筛出钓竿
        List<UserItem> equipped = userItemMapper.selectList(
                Wrappers.<UserItem>lambdaQuery().eq(UserItem::getUserId, u.getId()).eq(UserItem::getEquipped, 1));
        UserItem rod = null;
        for (UserItem ui : equipped) {
            Item it = itemMapper.selectById(ui.getItemId());
            if (it != null && "ROD".equals(it.getType())) {
                rod = ui;
                break;
            }
        }
        if (rod == null) {
            return;
        }
        int q = rod.getQuantity() == null ? 1 : rod.getQuantity();
        if (q <= 1) {
            userItemMapper.deleteById(rod.getId());
        } else {
            rod.setQuantity(q - 1);
            rod.setEquipped(0);
            userItemMapper.updateById(rod);
        }
    }

    // ==========================================================
    //  根骨：用金币升级
    // ==========================================================

    public Result<TrainResult> train(String username) {
        User u = getUser(username);
        if (u == null) {
            return Result.error("仙门名录上没有此人");
        }
        int strength = strengthOf(u);
        if (strength >= STRENGTH_MAX) {
            return Result.error("根骨已臻至上限，无法再淬炼");
        }
        int coins = u.getShells() == null ? 0 : u.getShells();
        int cost = 20 + strength * 2;
        if (coins < cost) {
            return Result.error("金币不足，升级需要 " + cost + " 金币（多钓稀有巨物能拿到更多）");
        }
        int gained = 5;
        u.setShells(coins - cost);
        u.setStrength(strength + gained);
        userMapper.updateById(u);

        TrainResult r = new TrainResult();
        r.setStrength(u.getStrength());
        r.setCost(cost);
        r.setGoldStones(0); // 兼容字段
        r.setGained(gained);
        r.setMessage("根骨 +" + gained + "！现在能更稳地拉起巨物了");
        return Result.success(r);
    }

    // ==========================================================
    //  钓道境界：用金币突破（成本翻倍 2^境界）
    // ==========================================================

    /**
     * 钓道境界突破：消耗金币升级到下一重天，成本 = 100 × 当前重天数（100→200→300…），最高 999 重天。
     * 突破后钓鱼收益按每重天 +5% 永久提升。
     */
    public Result<RealmUpResult> realmUp(String username) {
        User u = getUser(username);
        if (u == null) {
            return Result.error("仙门名录上没有此人");
        }
        int realm = realmOf(u);
        if (realm >= REALM_MAX) {
            return Result.error("钓道境界已臻至 999 重天巅峰，无需再突破");
        }
        long cost = realmNextCost(realm);
        if (cost > 0 && cost < SAFE_MAX && userSkills(u).contains("wugou")) {
            cost = Math.round(cost * skillBonusOf(userSkillState(u))[5]);
        }
        int shells = u.getShells() == null ? 0 : u.getShells();
        if (shells < cost) {
            return Result.error("金币不足，突破到 " + (realm + 1) + " 重天需要 " + cost + "");
        }
        u.setShells(shells - (int) cost);
        u.setPowerRealm(realm + 1);
        userMapper.updateById(u);

        RealmUpResult r = new RealmUpResult();
        r.setPowerRealm(u.getPowerRealm());
        r.setCost(cost);
        r.setShells(u.getShells());
        r.setGoldStones(0); // 兼容字段
        r.setRealmBonusPct((u.getPowerRealm() - 1) * REALM_BONUS_PER_LEVEL);
        long nextCost = realmNextCost(u.getPowerRealm());
        if (nextCost > 0 && nextCost < SAFE_MAX && userSkills(u).contains("wugou")) {
            nextCost = Math.round(nextCost * skillBonusOf(userSkillState(u))[5]);
        }
        r.setNextRealmCost(nextCost > 0 ? nextCost : null);
        r.setMessage("突破！钓道境界升至 " + u.getPowerRealm() + " 重天，钓鱼收益 +" + r.getRealmBonusPct() + "%");
        return Result.success(r);
    }

    /**
     * 根骨一键修炼：用尽全部金币，能升几级升几级（每次 +5 根骨，成本 20 + 根骨×2）。
     */
    public Result<TrainResult> trainAll(String username) {
        User u = getUser(username);
        if (u == null) {
            return Result.error("仙门名录上没有此人");
        }
        int strength = strengthOf(u);
        int coins = u.getShells() == null ? 0 : u.getShells();
        int times = 0;
        long totalCost = 0;
        while (strength < STRENGTH_MAX) {
            long costL = 20L + (long) strength * 2;
            if (costL > Integer.MAX_VALUE || coins < costL) {
                break;
            }
            int cost = (int) costL;
            coins -= cost;
            strength += 5;
            totalCost += cost;
            times++;
        }
        if (times == 0) {
            return Result.error("金币不足，至少需 " + (20 + strength * 2) + " 金币才能修炼");
        }
        u.setShells(coins);
        u.setStrength(strength);
        userMapper.updateById(u);

        TrainResult r = new TrainResult();
        r.setStrength(u.getStrength());
        r.setCost((int) Math.min(Integer.MAX_VALUE, totalCost));
        r.setGoldStones(0); // 兼容字段
        r.setGained(times * 5);
        r.setMessage("连修 " + times + " 次！根骨 +" + (times * 5) + "，金币耗尽");
        return Result.success(r);
    }

    /**
     * 钓道境界一键突破：用尽全部金币，能破几重破几重（每重成本 100 × 当前重天数）。
     */
    public Result<RealmUpResult> realmUpAll(String username) {
        User u = getUser(username);
        if (u == null) {
            return Result.error("仙门名录上没有此人");
        }
        int realm = realmOf(u);
        if (realm >= REALM_MAX) {
            return Result.error("钓道境界已臻至 999 重天巅峰，无需再突破");
        }
        int shells = u.getShells() == null ? 0 : u.getShells();
        List<String> skills = userSkills(u);
        int times = 0;
        long totalCost = 0;
        while (realm < REALM_MAX) {
            long cost = realmNextCost(realm);
            if (cost > 0 && cost < SAFE_MAX && skills.contains("wugou")) {
                cost = Math.round(cost * skillBonusOf(userSkillState(u))[5]);
            }
            if (shells < cost) {
                break;
            }
            shells -= (int) cost;
            realm += 1;
            totalCost += cost;
            times++;
        }
        if (times == 0) {
            long need = realmNextCost(realm);
            if (need > 0 && need < SAFE_MAX && skills.contains("wugou")) {
                need = Math.round(need * skillBonusOf(userSkillState(u))[5]);
            }
            return Result.error("金币不足，突破到 " + (realm + 1) + " 重天需要 " + need + "");
        }
        u.setShells(shells);
        u.setPowerRealm(realm);
        userMapper.updateById(u);

        RealmUpResult r = new RealmUpResult();
        r.setPowerRealm(u.getPowerRealm());
        r.setCost(totalCost);
        r.setShells(u.getShells());
        r.setGoldStones(0); // 兼容字段
        r.setRealmBonusPct((u.getPowerRealm() - 1) * REALM_BONUS_PER_LEVEL);
        long nextCost = realmNextCost(u.getPowerRealm());
        if (nextCost > 0 && nextCost < SAFE_MAX && skills.contains("wugou")) {
            nextCost = Math.round(nextCost * skillBonusOf(userSkillState(u))[5]);
        }
        r.setNextRealmCost(nextCost > 0 ? nextCost : null);
        r.setMessage("连破 " + times + " 重天！钓道境界升至 " + u.getPowerRealm() + " 重天，收益 +" + r.getRealmBonusPct() + "%");
        return Result.success(r);
    }

    // ==========================================================
    //  钓鱼功法：目录 / 修炼
    // ==========================================================

    /** 功法目录（前端「功法阁」渲染用，无需登录） */
    public Result<List<SkillDef>> skills() {
        return Result.success(SKILLS);
    }

    /**
     * 参悟钓鱼功法：消耗金币解锁（一重天·入门，熟练度 0）。功法 id 与 src/data/skills.js 一一对应。
     * 与本地引擎 localEngine.js 的 cultivate 同构。
     */
    public Result<CultivateResult> cultivate(String username, String skillId) {
        User u = getUser(username);
        if (u == null) {
            return Result.error("查无此人，无法修炼功法");
        }
        SkillDef def = SKILL_MAP.get(skillId);
        if (def == null) {
            return Result.error("功法不存在，无此传承");
        }
        Map<String, SkillProgress> state = userSkillState(u);
        if (state.containsKey(skillId)) {
            return Result.error("该功法已参悟，靠钓鱼积累熟练度后可突破");
        }
        int coins = u.getShells() == null ? 0 : u.getShells();
        if (coins < def.cost()) {
            return Result.error("金币不足，参悟《" + def.name() + "》需要 " + def.cost() + " 金币");
        }
        u.setShells(coins - def.cost());
        state.put(skillId, new SkillProgress(1, 0));
        u.setSkills(serializeSkillState(state));
        userMapper.updateById(u);

        CultivateResult r = new CultivateResult();
        r.setShells(u.getShells());
        r.setGoldStones(0); // 兼容字段
        r.setSkills(userSkills(u));
        r.setSkillState(skillStateDto(state));
        return Result.success("成功参悟《" + def.name() + "》！", r);
    }

    /**
     * 功法突破：熟练度满后消耗大量金币，境界 +1、熟练度清零。
     * 与本地引擎 localEngine.js 的 breakthrough 同构。
     */
    public Result<CultivateResult> breakthrough(String username, String skillId) {
        User u = getUser(username);
        if (u == null) {
            return Result.error("查无此人，无法突破功法");
        }
        SkillDef def = SKILL_MAP.get(skillId);
        if (def == null) {
            return Result.error("功法不存在，无此传承");
        }
        Map<String, SkillProgress> state = userSkillState(u);
        SkillProgress cur = state.get(skillId);
        if (cur == null) {
            return Result.error("尚未参悟《" + def.name() + "》，无法突破");
        }
        if (cur.prof() < PROF_MAX) {
            return Result.error("《" + def.name() + "》熟练度未满（" + cur.prof() + "/" + PROF_MAX + "），只能钓鱼积累");
        }
        double wugouDiscount = skillBonusOf(state)[5];
        long cost = breakthroughCost(def, cur.lv(), wugouDiscount);
        if (cost < 0) {
            return Result.error("《" + def.name() + "》已臻至最高境界");
        }
        int coins = u.getShells() == null ? 0 : u.getShells();
        if (coins < cost) {
            return Result.error("金币不足，突破《" + def.name() + "》需要 " + cost + " 金币");
        }
        u.setShells((int) (coins - cost));
        int newLv = cur.lv() + 1;
        state.put(skillId, new SkillProgress(newLv, 0));
        u.setSkills(serializeSkillState(state));
        userMapper.updateById(u);

        CultivateResult r = new CultivateResult();
        r.setShells(u.getShells());
        r.setGoldStones(0);
        r.setSkills(userSkills(u));
        r.setSkillState(skillStateDto(state));
        r.setCost((int) cost);
        return Result.success("《" + def.name() + "》突破成功！境界提升至 " + newLv + " 级，消耗 " + cost + " 金币", r);
    }

    // ==========================================================
    //  鱼饵
    // ==========================================================

    /**
     * 消耗 1 个鱼饵：指定 baitId 且库存充足时优先用它，否则退回「普通饵优先、其次任意饵」，
     * 与离线引擎 localEngine.js 的 consumeBait 同构。返回实际消耗的商品（供前端展示与判定高级饵）。
     */
    private Item consumeBait(Long userId, Long baitId) {
        UserItem bait = null;
        if (baitId != null) {
            UserItem target = findFirst(userId, baitId);
            if (target != null && target.getQuantity() != null && target.getQuantity() > 0) {
                bait = target;
            }
        }
        if (bait == null) {
            bait = findFirst(userId, 5L);
            if (bait == null || bait.getQuantity() == null || bait.getQuantity() <= 0) {
                List<UserItem> baits = userItemMapper.selectList(
                        Wrappers.<UserItem>lambdaQuery().eq(UserItem::getUserId, userId));
                for (UserItem ui : baits) {
                    Item it = itemMapper.selectById(ui.getItemId());
                    if (it != null && "BAIT".equals(it.getType()) && ui.getQuantity() != null && ui.getQuantity() > 0) {
                        bait = ui;
                        break;
                    }
                }
            }
        }
        if (bait == null) return null;
        Item it = itemMapper.selectById(bait.getItemId());
        bait.setQuantity(bait.getQuantity() - 1);
        userItemMapper.updateById(bait);
        return it;
    }

    // ==========================================================
    //  鱼池与数值
    // ==========================================================

    private record TierDef(String code, String label, double minW, double maxW,
                           double shellMul, double goldMul, double berserkBase, double baseWeight) {
    }

    private record FishDef(String name, String icon, String lore) {
    }

    private static final Map<String, TierDef> TIERS = new LinkedHashMap<>();

    static {
        TIERS.put("COMMON", new TierDef("COMMON", "普通", 0.5, 8, 1.0, 0.6, 0.05, 60));
        TIERS.put("RARE", new TierDef("RARE", "稀有", 15, 300, 2.5, 1.5, 0.22, 24));
        TIERS.put("LEGENDARY", new TierDef("LEGENDARY", "传说", 300, 8000, 6, 3.5, 0.42, 10));
        TIERS.put("MYTHIC", new TierDef("MYTHIC", "神话", 5000, 120000, 15, 8, 0.65, 4));
        TIERS.put("SHANHAI", new TierDef("SHANHAI", "山海", 20000, 1000000, 30, 15, 0.85, 1));
    }

    private static final Map<String, List<FishDef>> POOLS = new LinkedHashMap<>();

    static {
        POOLS.put("COMMON", List.of(
                new FishDef("小丑鱼", "🐠", "灵湖最常见的灵鱼，颜色鲜艳。"),
                new FishDef("热带鱼", "🐟", "礁石间穿梭的小精灵。"),
                new FishDef("河豚", "🐡", "一生气就鼓成一颗刺球。"),
                new FishDef("沙丁鱼", "🐟", "成群结队地游过码头。"),
                new FishDef("鲭鱼", "🐟", "速度极快的洄游鱼。"),
                new FishDef("锦鲤", "🐟", "象征祥瑞的灵鱼，跃过龙门便化龙。"),
                new FishDef("鲫鱼", "🐟", "灵湖最常见的家常灵鱼，肉质细嫩。"),
                new FishDef("鲈鱼", "🐟", "秋江肥鲈，背鳍如刺，游速极快。"),
                new FishDef("草鱼", "🐟", "水草丰茂处悠游的大鱼，力道绵长。"),
                new FishDef("鳜鱼", "🐟", "桃花流水鳜鱼肥，背刺带毒。"),
                new FishDef("鲢鱼", "🐟", "头大性跃，常结群翻浪。"),
                new FishDef("鳊鱼", "🐟", "体扁如叶，银光流转。"),
                new FishDef("鲷鱼", "🐟", "绯红锦鳞，礁石间的绅士。")
        ));
        POOLS.put("RARE", List.of(
                new FishDef("章鱼", "🐙", "八条腕足力大无穷，吸盘能拽住礁石。"),
                new FishDef("鱿鱼", "🦑", "深海中的敏捷猎手，喷墨而逃。"),
                new FishDef("帝王蟹", "🦀", "甲壳厚如铠甲，钳力惊人。"),
                new FishDef("巨型石斑", "🐟", "礁石缝里的伏击者，体重惊人。"),
                new FishDef("电鳗", "⚡", "一尾十万伏特，靠近就发麻。"),
                new FishDef("金枪鱼", "🐟", "大洋疾驰的银蓝箭客，游速冠绝。"),
                new FishDef("旗鱼", "🐟", "高耸帆背、长吻如剑，破浪而来。"),
                new FishDef("剑鱼", "🐟", "修长剑吻可劈开惊涛。"),
                new FishDef("鳐鱼", "🐟", "胸鳍如翼，贴着海底滑翔。"),
                new FishDef("龙胆石斑", "🐟", "礁谷深处的巨石斑，力大沉稳。"),
                new FishDef("大黄鱼", "🐟", "金鳞耀目，鸣声如鼓。"),
                new FishDef("马鲛鱼", "🐟", "洄游如箭，银光掠影。"),
                new FishDef("鮟鱇鱼", "🐟", "深渊提灯者，额前悬一星幽光。")
        ));
        POOLS.put("LEGENDARY", List.of(
                new FishDef("深海龙鱼", "🐉", "深渊尽头的一点幽光，传说是龙的幼崽。"),
                new FishDef("独角鲸", "🐋", "额前长角，传说能破开冰层。"),
                new FishDef("黄金海马", "👑", "传闻渊主做梦都想收藏的稀世珍宝。"),
                new FishDef("大王乌贼", "🦑", "能与巨鲸搏斗的深海巨兽。"),
                new FishDef("幽灵鲨", "🦈", "只在月圆之夜浮出水面。"),
                new FishDef("虎鲸", "🐋", "黑白雷霆，结群纵横大洋。"),
                new FishDef("大白鲨", "🦈", "血盆利齿，大洋霸主。"),
                new FishDef("鲸鲨", "🐋", "星斑巨躯，温顺如山。"),
                new FishDef("翻车鱼", "🐟", "圆盘巨身，随波逐浪。"),
                new FishDef("皇带鱼", "🐉", "银带飘逸、红冠如焰，龙宫使者。"),
                new FishDef("蛟龙", "🐉", "《说文》：蛟，龙之属也，能兴云雨。"),
                new FishDef("螭吻", "🐉", "龙生九子之一，鱼龙之形，好吞喜望。"),
                new FishDef("蒲牢", "🐉", "龙生九子之一，好鸣善吼，声震百里。")
        ));
        POOLS.put("MYTHIC", List.of(
                new FishDef("鲲", "🐋", "《庄子·逍遥游》：北冥有鱼，其名为鲲，鲲之大，不知其几千里也。"),
                new FishDef("烛龙", "🐲", "《山海经》：钟山之神，视为昼，瞑为夜，吹为冬，呼为夏。"),
                new FishDef("九尾狐", "🦊", "《山海经》：青丘之山，有兽焉，其状如狐而九尾。"),
                new FishDef("白泽", "🦄", "通晓万物之情的神兽，知天下鬼神之名。"),
                new FishDef("凤凰", "🔥", "浴火重生的百鸟之王，见则天下安宁。"),
                new FishDef("麒麟", "🦌", "祥瑞之兽，踏云而行，不履生虫。"),
                new FishDef("青鸾", "🦅", "《山海经》：青鸾，瑞鸟，见则天下安宁。"),
                new FishDef("毕方", "🔥", "《山海经》：毕方，状如鹤，一足，衔火。"),
                new FishDef("重明鸟", "🦅", "《拾遗记》：双瞳神鸟，能辟邪魅。"),
                new FishDef("夔牛", "🐂", "《山海经》：夔，一足，出入水则必风雨，声如雷。"),
                new FishDef("夫诸", "🦌", "《山海经》：夫诸，状如白鹿而四角，见则大水。"),
                new FishDef("陆吾", "🐯", "《山海经》：陆吾，昆仑之丘神，虎身九尾人面。"),
                new FishDef("英招", "🐎", "《山海经》：英招，马身人面虎纹鸟翼，司平圃。"),
                new FishDef("讙", "🦊", "《山海经》：讙，状如狸，一目三尾，能御凶。")
        ));
        POOLS.put("SHANHAI", List.of(
                new FishDef("鲲鹏", "🦅", "《逍遥游》：化而为鸟，其名为鹏，其翼若垂天之云。"),
                new FishDef("饕餮", "👹", "《山海经》：羊身人面，虎齿人爪，贪食无厌。"),
                new FishDef("穷奇", "🐯", "《山海经》：状如虎而有翼，音如嗥狗。"),
                new FishDef("相柳", "🐍", "《山海经》：九首蛇身，所到之处化为沼泽。"),
                new FishDef("玄武", "🐢", "龟蛇合体，镇守北方之神。"),
                new FishDef("应龙", "🐉", "有翼之龙，助黄帝斩蚩尤，蓄水为雨。"),
                new FishDef("巴蛇", "🐍", "《山海经》：巴蛇食象，三年而出其骨。"),
                new FishDef("陵鱼", "🧜", "《山海经》：人面鱼身，居于海中。"),
                new FishDef("帝江", "🦋", "《山海经》：状如黄囊，赤如丹火，六足四翼。"),
                new FishDef("狰", "🐆", "《山海经》：五尾一角，音如击石。"),
                new FishDef("混沌", "🌀", "四凶之一，浑敦无窍，元气未分。"),
                new FishDef("梼杌", "🐯", "《神异经》：梼杌，人面虎身，四凶之一。"),
                new FishDef("猰貐", "🐲", "《山海经》：猰貐，状如貙虎，食人凶兽。"),
                new FishDef("凿齿", "🦷", "《山海经》：凿齿，兽首人身，齿如凿刃。"),
                new FishDef("九婴", "🐍", "《淮南子》：九婴，水火之怪，九头九口。"),
                new FishDef("修蛇", "🐍", "《山海经》：修蛇，巴山巨蟒，吞象三年吐骨。"),
                new FishDef("大风", "🦅", "《淮南子》：大风，风伯，能致狂飙。"),
                new FishDef("计蒙", "🌊", "《山海经》：计蒙，龙首人身，出入必有飘风暴雨。")
        ));
    }

    /** 按装备上限过滤品级，再按钓力 / 幸运 / 高级饵 / 观水诀加权抽取 */
    private String pickTier(int maxCatch, int rodPower, boolean luck, boolean premium, double skillLuck) {
        double luckFactor = 1 + rodPower * 0.12 + (luck ? 0.5 : 0) + (premium ? 0.35 : 0);
        Map<String, Double> weights = new LinkedHashMap<>();
        double total = 0;
        for (TierDef t : TIERS.values()) {
            if (t.minW() > maxCatch) {
                continue; // 装备承重根本够不到这个品级
            }
            // 爆率权重优先取后台配置（catch_rate 表），缺省回退到内置默认值
            int defaultW = (int) Math.round(t.baseWeight());
            double base = dropRateService.getWeightMap().getOrDefault(t.code(), defaultW);
            if (!"COMMON".equals(t.code())) {
                base *= luckFactor * skillLuck;
            }
            weights.put(t.code(), base);
            total += base;
        }
        double roll = random.nextDouble() * total;
        for (Map.Entry<String, Double> e : weights.entrySet()) {
            roll -= e.getValue();
            if (roll <= 0) {
                return e.getKey();
            }
        }
        return "COMMON";
    }

    private double sampleWeight(String tier, int maxCatch) {
        TierDef t = TIERS.get(tier);
        double cap = Math.min(t.maxW(), maxCatch);
        double low = Math.min(t.minW(), cap);
        double w = low + random.nextDouble() * (cap - low);
        if (w < 0.5) {
            w = 0.5;
        }
        return Math.round(w * 10) / 10.0;
    }

    private FishDef pickFish(String tier) {
        List<FishDef> pool = POOLS.getOrDefault(tier, POOLS.get("COMMON"));
        return pool.get(random.nextInt(pool.size()));
    }

    /** 专属鱼按「重量 / 力量」倍数定品级（与 localEngine.js tierByMul 一致） */
    private static String tierByMul(double m) {
        if (m < 1) return "COMMON";
        if (m < 1.5) return "RARE";
        if (m < 5) return "LEGENDARY";
        if (m < 20) return "MYTHIC";
        return "SHANHAI";
    }

    private void cleanupPending() {
        long now = System.currentTimeMillis();
        pending.values().removeIf(e -> now - e.getCreatedAt() > ENCOUNTER_TTL_MS);
    }

    private static double clamp(double v, double lo, double hi) {
        return Math.max(lo, Math.min(hi, v));
    }

    /** Object → double（bondFx 数值安全转换，非法值视为 0） */
    private static double num(Object v) {
        if (v instanceof Number) return ((Number) v).doubleValue();
        if (v != null) {
            try { return Double.parseDouble(String.valueOf(v)); } catch (NumberFormatException ignored) { }
        }
        return 0;
    }

    private static double round2(double v) {
        return Math.round(v * 100) / 100.0;
    }

    /** double → int 安全钳制：无上限模式下鱼重可极大，金币奖励避免溢出变负 */
    private static int safeInt(double v) {
        if (!Double.isFinite(v) || v >= Integer.MAX_VALUE) return Integer.MAX_VALUE;
        return (int) Math.max(0, Math.round(v));
    }

    // ===== 待结算遭遇 =====
    @Data
    private static class PendingEncounter {
        private String encounterId;
        private String username;
        private String fishName;
        private String fishIcon;
        private String tier;
        private String tierName;
        private double weight;
        private int rewardShells;
        private int rewardGold;
        private String lore;
        private long createdAt;
        private boolean settled;
    }
}
