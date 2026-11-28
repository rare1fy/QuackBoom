// 《嘎嘎乱炸》游戏命名、肥鸭帮 vs 大鹅帮名册、十词条说明与局内播报（源自 docs/agy/嘎嘎乱炸_成品.txt 核对版）
import type { BiomeId, MoveStyle, MutatorId, PlayRule, SpeciesId, WeaponId } from './data';

export const TITLE = '嘎嘎乱炸';

export const SUBTITLE = '点地狂奔拉弓轰礁，把村霸大鹅连毛带土炸进大海！';

export const TITLES: Array<[string, string]> = [
  ['嘎嘎乱炸', '点地狂奔拉弓轰礁，把村霸大鹅连毛带土炸进大海！'],
  ['鹅鸭轰轰岛', '风斜弹歪一寸差，把整座孤礁连鹅带土轰进海里。'],
  ['炸毛鹅鸭团', '扁嘴顶钢盔，借八面怪风一炮炸塌半边礁台。'],
  ['脆皮轰炸鸭', '揣着香蕉与雷管，不是把大鹅轰下水，就是把自己炸上天。'],
  ['鹅鸭大炮台', '层岩越炸越矮，海水越涨越高，活在最后一块石头上的赢。'],
];

/** Team 0 = 战术肥鸭帮（玩家主控阵营），Team 1 = 村霸大鹅帮（敌方守关/对手阵营） */
export const TEAM_NAMES: [string, string] = ['战术肥鸭帮', '村霸大鹅帮'];

export const DUCK_NAMES: string[] = ['雪球肚滑', '尖叫小黄', '绿头猛男', '扁嘴滑铲'];
export const GOOSE_NAMES: string[] = ['红包村霸', '灰面狮爷', '弹簧弯脖', '旋转拧肉'];

export const WORM_NAMES: [string[], string[]] = [DUCK_NAMES, GOOSE_NAMES];

export const SPECIES_ROSTER: Record<SpeciesId, [string[], string[]]> = {
  duck: [DUCK_NAMES, GOOSE_NAMES],
  goose: [GOOSE_NAMES, DUCK_NAMES],
  veggie: [DUCK_NAMES, GOOSE_NAMES],
  seal: [DUCK_NAMES, GOOSE_NAMES],
  worm: [DUCK_NAMES, GOOSE_NAMES],
};

export const MUTATOR_TEXT: Record<MutatorId, { name: string; short: string; desc: string; color: number }> = {
  roast: { name: '外焦里嫩', short: '越炸越飞落海亡', desc: '挨炸不死只攒焦香度%，越炸飞得越远落海淘汰', color: 0xff8c28 },
  swap: { name: '移形换位', short: '炸中瞬间互换位', desc: '炸伤对手瞬间双方强制互换坐标，当场换房坑人', color: 0xc968ff },
  egg: { name: '屁滚金蛋', short: '狂奔沿途掉金蛋', desc: '奔跑时每隔几步身后自动滚落一颗延时金炸蛋', color: 0xffd638 },
  wego: { name: '同频对轰', short: '同帧齐射半空爆', desc: '松手瞬间双方同帧齐射，炮弹半空相撞直接殉爆', color: 0xff5242 },
  moon: { name: '月球漂浮', short: '月球低重高弹跳', desc: '全场失重低重力高弹跳，一棒子飘越半座孤礁', color: 0x62dcff },
  boomerang: { name: '妖风回旋', short: '狂风翻倍拐大弯', desc: '狂风翻倍且每轮反转，炮弹拐大弯回旋绕墙削头', color: 0x72f5a8 },
  twin: { name: '双黄连珠', short: '双弹齐发火力翻', desc: '每次开炮枪口分叉吐出双黄连珠弹，双倍火力洗地', color: 0xffb838 },
  giant: { name: '挨打膨胀', short: '越挨打体型越大', desc: '越挨揍体型吹得越大只，自身爆炸威力也跟着暴涨', color: 0xff6e9c },
  roulette: { name: '军火轮盘', short: '每轮同款随机枪', desc: '每轮全场强制派发同款随机重武，全员神仙对轰', color: 0xf5d458 },
  sky_drop: { name: '天降横祸', short: '换手天降油桶雷', desc: '每轮换手天空随机砸落高爆油桶与跳跳感应地雷', color: 0xff6438 },
};

export const SPECIES_TEXT: Record<SpeciesId, { name: string; desc: string }> = {
  duck: { name: '战术肥鸭帮', desc: '圆肚扁嘴扑翅肚滑，挨炸漫天飙鸭毛变油亮脆皮烤鸭' },
  goose: { name: '村霸大鹅帮', desc: '长弯鹅脖顶红额包，冲锋伸长脖子哈气恐吓' },
  veggie: { name: '战术肥鸭帮', desc: '圆肚扁嘴扑翅肚滑' },
  seal: { name: '战术肥鸭帮', desc: '圆肚扁嘴扑翅肚滑' },
  worm: { name: '战术肥鸭帮', desc: '圆肚扁嘴扑翅肚滑' },
};

export const MOVE_TEXT: Record<MoveStyle, { name: string; desc: string }> = {
  tap: { name: '全岛点地跑', desc: '点哪跑到哪不限距离，矮坎自动跳，断崖自动刹停' },
  sling: { name: '拉弓弹射跳', desc: '每回合附赠一次拉弓自身飞跃跳上高台' },
  walk: { name: '摇杆自由步', desc: '传统方向键与双跳踏板操控' },
};

export const RULE_TEXT: Record<PlayRule, { name: string; desc: string }> = {
  classic: { name: '闯关决战', desc: '轰塌掩体或击落大海歼灭全部敌军' },
  smash: { name: '外焦里嫩', desc: '大乱斗破韧百分比击飞落海' },
  wego: { name: '同频对轰', desc: '双方同帧齐射 + 空中对撞殉爆' },
  cards: { name: '火药抽牌', desc: '3点火药费连打多张武器卡' },
};

export const WEAPON_TEXT: Record<WeaponId, { name: string; desc: string }> = {
  bazooka: { name: '迎风火箭筒', desc: '往后拉弓重炮，风往哪吹弹往哪偏' },
  grenade: { name: '跳跳延时雷', desc: '撞弧壁滚进坑底，读秒到了轰然开花' },
  banana: { name: '散花香蕉弹', desc: '触地蹦出五颗黄皮炸弹，削平整片高台' },
  dynamite: { name: '嗤火大雷管', desc: '搁在脚底冒火星，趁四秒没到赶紧溜开' },
  shotgun: { name: '双响破墙铳', desc: '指哪打哪不受风吹，一回合连轰两发' },
  bat: { name: '送海全垒棒', desc: '贴脸一棒抡圆了，把死对头直接抽进大海' },
  airstrike: { name: '呼啸空投雨', desc: '点亮信标招来四枚飞弹，露天罚站必挨炸' },
  jetpack: { name: '喷火小背囊', desc: '喷气飞越深海断崖，落地还能再掏家伙' },
};

export const BIOME_NAME: Record<BiomeId, string> = {
  meadow: '青苔叠礁',
  rust: '锈铁废坞',
  magma: '赤火断崖',
};

export const CALLOUTS: Record<string, string> = {
  retreat: '快闪开！',
  dud: '哑雷！白吓一跳',
  homerun: '全垒打！抽飞十丈远！',
  clash: '半空亲嘴 · 双弹殉爆！',
  wego_lock: '弹道上膛 · 同频对轰！',
  swap: '移形换位 · 当场换房！',
  egg: '屁股漏宝 · 金蛋落地！',
  sky_drop: '天降横祸 · 小心头顶！',
  leap: '弹射飞跃！',
  crate_heal: '空投落礁 · 急救膏药箱',
  crate_ammo: '空投落礁 · 军火重木箱',
  water_rise: '孤礁下沉 · 海水起涨！',
  win_red: '肥鸭吃席 · 今晚烤鹅宴！',
  win_blue: '村霸清场 · 肥鸭去喂鱼！',
  draw: '全员喂鱼 · 两帮泡海澡！',
};
