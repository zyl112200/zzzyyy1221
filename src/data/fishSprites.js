// 鱼类名称 → 立绘映射（素材由 AI 生成，半写实游戏 CG 风格，见 assets/fish/）
// 全部 71 种常规鱼均已配半写实 CG 立绘（1024×1024、透明底、白描边），商店/背包/钓鱼场景共用。
import xiaochouyu from '../assets/fish/xiaochouyu.png'
import redaiyu from '../assets/fish/redaiyu.png'
import hetun from '../assets/fish/hetun.png'
import shadingyu from '../assets/fish/shadingyu.png'
import qingyu from '../assets/fish/qingyu.png'

import zhangyu from '../assets/fish/zhangyu.png'
import youyu from '../assets/fish/youyu.png'
import diwangxie from '../assets/fish/diwangxie.png'
import juxingshiban from '../assets/fish/juxingshiban.png'
import dianman from '../assets/fish/dianman.png'

import shenhailongyu from '../assets/fish/shenhailongyu.png'
import dujiaojing from '../assets/fish/dujiaojing.png'
import huangjinhaima from '../assets/fish/huangjinhaima.png'
import dawangwuzei from '../assets/fish/dawangwuzei.png'
import youlingsha from '../assets/fish/youlingsha.png'

import kun from '../assets/fish/kun.png'
import zhulong from '../assets/fish/zhulong.png'
import jiuweihu from '../assets/fish/jiuweihu.png'
import baize from '../assets/fish/baize.png'
import fenghuang from '../assets/fish/fenghuang.png'
import qilin from '../assets/fish/qilin.png'

import kunpeng from '../assets/fish/kunpeng.png'
import taotie from '../assets/fish/taotie.png'
import qiongqi from '../assets/fish/qiongqi.png'
import xiangliu from '../assets/fish/xiangliu.png'
import xuanwu from '../assets/fish/xuanwu.png'
import yinglong from '../assets/fish/yinglong.png'
import bashe from '../assets/fish/bashe.png'
import lingyu from '../assets/fish/lingyu.png'
import dijiang from '../assets/fish/dijiang.png'
import zheng from '../assets/fish/zheng.png'
import jinyu from '../assets/fish/jinyu.png'
import jiyu from '../assets/fish/jiyu.png'
import luyu from '../assets/fish/luyu.png'
import caoyu from '../assets/fish/caoyu.png'
import guiyu from '../assets/fish/guiyu.png'
import lianyu from '../assets/fish/lianyu.png'
import bianyu from '../assets/fish/bianyu.png'
import diaoyu from '../assets/fish/diaoyu.png'
import jinqiangyu from '../assets/fish/jinqiangyu.png'
import qiyu from '../assets/fish/qiyu.png'
import jianyu from '../assets/fish/jianyu.png'
import yaoyu from '../assets/fish/yaoyu.png'
import longdanshiban from '../assets/fish/longdanshiban.png'
import dahuangyu from '../assets/fish/dahuangyu.png'
import majiaoyu from '../assets/fish/majiaoyu.png'
import ankangyu from '../assets/fish/ankangyu.png'
import hujing from '../assets/fish/hujing.png'
import dabaisha from '../assets/fish/dabaisha.png'
import jingsha from '../assets/fish/jingsha.png'
import fancheyu from '../assets/fish/fancheyu.png'
import huangdaiyu from '../assets/fish/huangdaiyu.png'
import jiaolong from '../assets/fish/jiaolong.png'
import chiwen from '../assets/fish/chiwen.png'
import pulao from '../assets/fish/pulao.png'
import qingluan from '../assets/fish/qingluan.png'
import bifang from '../assets/fish/bifang.png'
import chongmingniao from '../assets/fish/chongmingniao.png'
import kuiniu from '../assets/fish/kuiniu.png'
import fuzhu from '../assets/fish/fuzhu.png'
import luwu from '../assets/fish/luwu.png'
import yingzhao from '../assets/fish/yingzhao.png'
import huan from '../assets/fish/huan.png'
import hundun from '../assets/fish/hundun.png'
import taowu from '../assets/fish/taowu.png'
import yayu from '../assets/fish/yayu.png'
import zaochi from '../assets/fish/zaochi.png'
import jiuying from '../assets/fish/jiuying.png'
import xiushe from '../assets/fish/xiushe.png'
import dafeng from '../assets/fish/dafeng.png'
import jimeng from '../assets/fish/jimeng.png'

export const FISH_SPRITES = {
  // 普通
  小丑鱼: xiaochouyu,
  热带鱼: redaiyu,
  河豚: hetun,
  沙丁鱼: shadingyu,
  鲭鱼: qingyu,
  // 稀有
  章鱼: zhangyu,
  鱿鱼: youyu,
  帝王蟹: diwangxie,
  巨型石斑: juxingshiban,
  电鳗: dianman,
  // 传说
  深海龙鱼: shenhailongyu,
  独角鲸: dujiaojing,
  黄金海马: huangjinhaima,
  大王乌贼: dawangwuzei,
  幽灵鲨: youlingsha,
  // 神话
  鲲: kun,
  烛龙: zhulong,
  九尾狐: jiuweihu,
  白泽: baize,
  凤凰: fenghuang,
  麒麟: qilin,
  // 山海
  鲲鹏: kunpeng,
  饕餮: taotie,
  穷奇: qiongqi,
  相柳: xiangliu,
  玄武: xuanwu,
  应龙: yinglong,
  巴蛇: bashe,
  陵鱼: lingyu,
  帝江: dijiang,
  狰: zheng,
  锦鲤: jinyu,
  鲫鱼: jiyu,
  鲈鱼: luyu,
  草鱼: caoyu,
  鳜鱼: guiyu,
  鲢鱼: lianyu,
  鳊鱼: bianyu,
  鲷鱼: diaoyu,
  金枪鱼: jinqiangyu,
  旗鱼: qiyu,
  剑鱼: jianyu,
  鳐鱼: yaoyu,
  龙胆石斑: longdanshiban,
  大黄鱼: dahuangyu,
  马鲛鱼: majiaoyu,
  鮟鱇鱼: ankangyu,
  虎鲸: hujing,
  大白鲨: dabaisha,
  鲸鲨: jingsha,
  翻车鱼: fancheyu,
  皇带鱼: huangdaiyu,
  蛟龙: jiaolong,
  螭吻: chiwen,
  蒲牢: pulao,
  青鸾: qingluan,
  毕方: bifang,
  重明鸟: chongmingniao,
  夔牛: kuiniu,
  夫诸: fuzhu,
  陆吾: luwu,
  英招: yingzhao,
  讙: huan,
  混沌: hundun,
  梼杌: taowu,
  猰貐: yayu,
  凿齿: zaochi,
  九婴: jiuying,
  修蛇: xiushe,
  大风: dafeng,
  计蒙: jimeng
}

// 各地图的专属鱼同样使用写实立绘，避免水中/图鉴里退化成 emoji
Object.assign(FISH_SPRITES, {
  冰原王鲑: qingyu,
  玄冰巨鲲: kun,
  雪峰飞鲤: redaiyu,
  幽冥龙王: zhulong,
  九幽冥鲛: youlingsha,
  蓬莱金鳌: xuanwu,
  寒渊烛龙: zhulong,
  冰魄银鳗: dianman,
  霜甲巨蟹: diwangxie,
  极光锦鲤: redaiyu
})
