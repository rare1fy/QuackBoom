// 游戏命名、实验室多模式说明与多物种贱萌角色名册
import type { BiomeId, MoveStyle, PlayRule, SpeciesId, WeaponId } from './data';

export const TITLE = '弹射实验室';

export const TITLES: Array<[string, string]> = [
  ['轰虫战纪', '风斜弹歪一寸差，把整座孤礁连人带土轰进海里。'],
  ['虫炮轰礁', '软肉顶钢盔，借八面怪风一炮炸塌半边礁台。'],
  ['炸岛小虫兵', '揣着香蕉与雷管，不是把对手轰下水，就是把自己炸上天。'],
  ['弹坑百虫传', '拉弓定仰角，算准风偏弧线，打穿岩层送它喂鱼。'],
  ['断礁炮虫', '层岩越炸越矮，海水越涨越高，活在最后一块石头上的赢。'],
];

export const TEAM_NAMES: [string, string] = ['赤盔队', '苍镜队'];

export const WORM_NAMES: [string[], string[]] = [
  ['铁头阿拱', '歪炮二胖', '短引老六', '滚地肉丸'],
  ['斜眼阿钻', '哑雷聪明', '瞎猜风王', '贴水苟仔'],
];

export const SPECIES_ROSTER: Record<SpeciesId, [string[], string[]]> = {
  duck: [
    ['铁盔嘎嘎', '脆皮烤鸭', '冲锋扁扁', '潜水胖黄'],
    ['斜眼呆鸭', '哑雷阿嘎', '逆风扑棱', '苟命咸鸭'],
  ],
  veggie: [
    ['断魂朝天椒', '爆汁烂番茄', '弯月青豆荚', '紫皮独头蒜'],
    ['魔鬼小米辣', '催泪紫洋葱', '剥皮老香蕉', '炭烤胖茄子'],
  ],
  seal: [
    ['糯米大肚皮', '拍肚小胖球', '蠕动糯米团', '抢桶海豹仔'],
    ['斜眼小海狮', '哑雷胖海豹', '顺风滑肚仔', '贴水懒海狗'],
  ],
  worm: WORM_NAMES,
};

export const SPECIES_TEXT: Record<SpeciesId, { name: string; desc: string }> = {
  duck: { name: '战术肥鸭', desc: '扁嘴扭臀颠步与贴地肚滑，挨炸漫天飙鸭毛变脆皮烤鸭' },
  veggie: { name: '暴躁果蔬', desc: '弯椒豆荚尺蠖拱背蠕动、圆果软糖滚瓜，挨炸飙汁烤焦' },
  seal: { name: '肥海豹崽', desc: '一身肥膘波浪起伏蠕动，受惊啪啪拍肚皮瞪圆黑豆眼' },
  worm: { name: '经典炮虫', desc: '原版节肢软体小虫兵，供同场横向对比动态手感' },
};

export const MOVE_TEXT: Record<MoveStyle, { name: string; desc: string }> = {
  tap: { name: '点地翻滚', desc: '轻点脚下光圈即翻滚/蠕动过去，停稳后全屏往后拉弓开火' },
  sling: { name: '拉弓弹射', desc: '无常规走位，每回合附赠一次拉弓飞跃把自己弹上高台' },
  walk: { name: '自由滑步', desc: '保留传统摇杆/方向键走位与双跳，配全屏往后拉弓开火' },
};

export const RULE_TEXT: Record<PlayRule, { name: string; desc: string }> = {
  smash: { name: '击飞乱斗', desc: '大乱斗破韧百分比，越挨炸飞得越远，两三炮轰落大海' },
  wego: { name: '双盲齐射', desc: '双方拉弓锁定后同帧升空对轰，炮弹空中相遇直接对爆' },
  cards: { name: '抽牌连招', desc: '每回合3点火药费摸4张弹药牌，单回合连打多发组合技' },
  classic: { name: '经典血条', desc: '经典百血轮流回合制 + 八格军火箱，供基线节奏对照' },
};

export const WEAPON_TEXT: Record<WeaponId, { name: string; desc: string }> = {
  bazooka: { name: '迎风火箭筒', desc: '往后拉弓重炮，风往哪吹弹往哪偏' },
  grenade: { name: '跳跳延时雷', desc: '撞弧壁滚进坑底，读秒到了轰然开花' },
  banana: { name: '散花香蕉弹', desc: '触地蹦出五颗黄皮炸弹，削平整片高台' },
  dynamite: { name: '嗤火大雷管', desc: '搁在脚底冒火星，趁四秒没到赶紧溜开' },
  shotgun: { name: '双响破墙铳', desc: '指哪打哪不受风吹，一回合连轰两发' },
  bat: { name: '送海全垒棒', desc: '贴脸一棒抡圆了，把倒霉蛋直接抽进大海' },
  airstrike: { name: '呼啸空投雨', desc: '点亮信标招来四枚飞弹，露天罚站必挨炸' },
  jetpack: { name: '喷火小背囊', desc: '喷气翻越断崖绝壁，落地还能再掏家伙' },
};

export const BIOME_NAME: Record<BiomeId, string> = {
  meadow: '青苔叠礁',
  rust: '锈铁废坞',
  magma: '赤火断崖',
};

export const CALLOUTS: Record<string, string> = {
  retreat: '快闪开！',
  dud: '哑雷！白吓一跳',
  homerun: '全垒打！飞出十丈远！',
  clash: '空中对撞殉爆！',
  wego_lock: '弹道已上膛 · 双盲齐射！',
  leap: '弹射飞跃！',
  crate_heal: '空投落礁 · 急救膏药箱',
  crate_ammo: '空投落礁 · 军火重木箱',
  water_rise: '孤礁下沉 · 海水起涨！',
  win_red: '赤盔队独霸孤礁',
  win_blue: '苍镜队笑到最后',
  draw: '同归于尽 · 孤礁空无一兵',
};
