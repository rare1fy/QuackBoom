// 游戏命名与中文文案（严格对齐 docs/agy/命名_成品.txt）
import type { BiomeId, WeaponId } from './data';

export const TITLE = '轰虫战纪';

export const TITLES: Array<[string, string]> = [
  ['轰虫战纪', '风斜弹歪一寸差，把整座孤礁连虫带土轰进海里。'],
  ['虫炮轰礁', '软肉顶钢盔，借八面怪风一炮炸塌半边礁台。'],
  ['炸岛小虫兵', '揣着香蕉与雷管，不是把对手轰下水，就是把自己炸上天。'],
  ['弹坑百虫传', '一回合二十五秒，算准风向仰角，打穿岩层送它喂鱼。'],
  ['断礁炮虫', '层岩越炸越矮，海水越涨越高，活在最后一块石头上的赢。'],
];

export const TEAM_NAMES: [string, string] = ['赤盔队', '苍镜队'];

export const WORM_NAMES: [string[], string[]] = [
  ['铁头阿拱', '歪炮二胖', '短引老六', '滚地肉丸'],
  ['斜眼阿钻', '哑雷聪明', '瞎猜风王', '贴水苟仔'],
];

export const WEAPON_TEXT: Record<WeaponId, { name: string; desc: string }> = {
  bazooka: { name: '迎风火箭筒', desc: '按住蓄力重炮，风往哪吹弹往哪偏' },
  grenade: { name: '跳跳延时雷', desc: '撞墙弹进坑里，读秒到了轰然开花' },
  banana: { name: '散花香蕉弹', desc: '落地蹦出五颗黄皮炸弹，削平整片高台' },
  dynamite: { name: '嗤火大雷管', desc: '搁在脚底冒火星，趁四秒没到赶紧逃命' },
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
  crate_heal: '空投落礁 · 急救膏药箱',
  crate_ammo: '空投落礁 · 军火重木箱',
  water_rise: '孤礁下沉 · 海水起涨！',
  win_red: '赤盔队独霸孤礁',
  win_blue: '苍镜队笑到最后',
  draw: '同归于尽 · 孤礁空无一虫',
};
