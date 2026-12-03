// 《嘎嘎乱炸》游戏命名、肥鸭帮 vs 大鹅帮名册、19武/道具说明、十词条与鹅鸭战场喊话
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
  walk: { name: '摇杆自由步', desc: '经典百战天虫纯走位与前跳/后空翻操控' },
};

export const RULE_TEXT: Record<PlayRule, { name: string; desc: string }> = {
  classic: { name: '闯关决战', desc: '轰塌掩体或击落大海歼灭全部敌军' },
  smash: { name: '外焦里嫩', desc: '大乱斗破韧百分比击飞落海' },
  wego: { name: '同频对轰', desc: '双方同帧齐射 + 空中对撞殉爆' },
  cards: { name: '火药抽牌', desc: '3点火药费连打多张武器卡' },
};

export const WEAPON_TEXT: Record<WeaponId, { name: string; short: string; desc: string }> = {
  bazooka: { name: '迎风火箭筒', short: '强风抛射', desc: '按住单向蓄力发射重炮，顺逆风偏转弧线精准打击' },
  grenade: { name: '跳跳延时雷', short: '零风弹跳', desc: '不受风力影响，沿弹坑弧壁反弹滚底，1~5秒起爆' },
  cluster: { name: '破片菠萝弹', short: '可控五裂', desc: '延时起爆喷出五枚破片，清扫掩体与坑底集群' },
  banana: { name: '散花香蕉弹', short: '疯弹清屏', desc: '超高弹性乱蹦到点分裂五颗疯跳子香蕉，喜剧清场' },
  holy: { name: '圣光金鸭蛋', short: '圣歌核爆', desc: '沉重低滚停稳响起圣歌，轰出巨型圣光大坑' },
  dynamite: { name: '嗤火大雷管', short: '巨爆快撤', desc: '搁脚底或半空空投，4.5秒巨爆并给予充裕撤离期' },
  sheep: { name: '暴走自爆鸡', short: '自走手爆', desc: '沿地狂奔遇坎跳跃，再按开火键可随时手动引爆' },
  petrol: { name: '汽油燃烧瓶', short: '流火封区', desc: '触地碎裂撒出跳跃火海，顺坡燃烧灼伤并点燃油桶' },
  shotgun: { name: '双响破墙铳', short: '微孔二连', desc: '不受风偏一回合连轰两发，微孔精准点杀与引爆油桶' },
  bat: { name: '送海全垒棒', short: '贴脸抽飞', desc: '贴脸一棒抡圆抽飞死对头，送海神技附带漫画星爆' },
  firepunch: { name: '火焰升龙翅', short: '穿顶挑飞', desc: '炽焰腾空穿薄顶棚，把上方或贴脸恶鹅直接挑飞上天' },
  blowtorch: { name: '喷火钻地枪', short: '横向挖洞', desc: '沿准星角度钻开掩体隧道，钻进掩体或挖穿敌脚下' },
  drill: { name: '垂直气锤钻', short: '向下掘井', desc: '原地垂直向下高速凿出掩体竖井，可随时停钻躲避空袭' },
  girder: { name: '战术钢梁', short: '搭桥筑墙', desc: '全图选点并旋转6档倾角与长短，焊接实体钢梁搭桥防空' },
  rope: { name: '忍者钩绳', short: '飞檐荡跃', desc: '发射爪钩钉入上方岩壁荡秋千，上下收放绳长、跳跃弹射飞跃' },
  jetpack: { name: '喷火小背囊', short: '空降投弹', desc: '喷气飞越深海高台，悬空切出雷管手雷即可空降投弹' },
  parachute: { name: '顺风降落伞', short: '乘风缓降', desc: '高台跃下自动或手动开伞，顺风安全飘落免摔伤且可半空投弹' },
  teleport: { name: '定点传送', short: '全图瞬移', desc: '点击全岛任意空位瞬间传送落位（使用后立即结束本回合）' },
  airstrike: { name: '呼啸空投雨', short: '天降四弹', desc: '锁定信标呼啸投下四枚航弹，露天目标无处躲藏' },
};

export const BIOME_NAME: Record<BiomeId, string> = {
  meadow: '阳光翠礁',
  rust: '锈铁废坞',
  magma: '赤火熔渊',
  glacier: '极光冰峡',
  desert: '金沙遗迹',
  sakura: '樱谷浮岛',
};

export const CALLOUTS: Record<string, string> = {
  retreat: '快闪开！',
  dud: '哑雷！白吓一跳',
  homerun: '全垒打！抽飞十丈远！',
  firepunch: '火焰升龙翅！直冲云霄！',
  hallelujah: '哈利路亚！圣光降临！',
  sheep_go: '暴走鸡出击！再按开火手动爆！',
  skim: '水上漂！奇迹弹跳！',
  sniper: '神仙长射！万里穿杨！',
  megablast: '毁天灭地！巨额暴击！',
  multikill: '一炮双响！连杀清场！',
  airdrop: '空降投弹！快飞走！',
  rope_hook: '抓钩钉稳！左右荡跃飞身！',
  girder_built: '钢梁焊成！搭桥筑防！',
  teleport_go: '定点瞬移 · 奇袭落位！',
  drill_go: '垂直气锤 · 开凿掩体井！',
  parachute_open: '降落伞展开 · 顺风飘落！',
  turn_loss: '操作失误受创 · 回合提前结束！',
  clash: '半空亲嘴 · 双弹殉爆！',
  wego_lock: '弹道上膛 · 同频对轰！',
  swap: '移形换位 · 当场换房！',
  egg: '屁股漏宝 · 金蛋落地！',
  sky_drop: '天降横祸 · 小心头顶！',
  leap: '弹射飞跃！',
  crate_heal: '空投落礁 · 急救膏药箱',
  crate_ammo: '空投落礁 · 军火重木箱',
  water_rise: '孤礁下沉 · 海水起涨！',
  loot_pick: '明牌神装到手！',
  loot_sunk: '装备沉海销毁 · 断敌粮草！',
  toxic_drop: '高空毒雾压顶 · 山顶不可久留！',
  toxic_hurt: '高空毒雾侵蚀！快找掩体或下山！',
  gadget_freeze: '极寒冰封泵启动 · 全海面结冰！',
  gadget_thaw: '海面冰层咔嚓解冻 · 当心落水！',
  gadget_meteor: '陨石招灾祭坛启动 · 高台遭天罚！',
  gadget_radar: '疯狂空袭雷达上线 · 轰炸机群来袭！',
  gadget_toxic: '毒雾增压阀开启 · 高空毒雾急压！',
  gadget_geyser: '地热升空喷泉喷发 · 低位直冲高台！',
  gadget_storm: '狂风失重塔激活 · 高空妖风低重！',
  win_red: '肥鸭吃席 · 今晚烤鹅宴！',
  win_blue: '村霸清场 · 肥鸭去喂鱼！',
  draw: '全员喂鱼 · 两帮泡海澡！',
};

/** 鹅鸭战场喜剧语音短气泡（对标 Worms W.M.D. 场景情绪反馈） */
export const BARK_QUOTES: Record<
  'fire' | 'retreat' | 'hurt' | 'bigHurt' | 'miss' | 'nearWater' | 'kill' | 'holy' | 'skim',
  string[]
> = {
  fire: ['看招嘎！', '吃我一炮！', '瞄准了哦！', '给你加点料！'],
  retreat: ['溜了溜了！', '快闪开呀！', '撤退撤退！'],
  hurt: ['嘎呀好痛！', '毛炸掉了！', '谁偷袭我！'],
  bigHurt: ['要变烤鸭啦！', '哎哟救命！', '这下真熟了！'],
  miss: ['风太大啦！', '手滑不算！', '打偏了一寸！'],
  nearWater: ['差点变落汤鸭！', '好险没下海！'],
  kill: ['拜拜啦大鹅！', '送你去喂鱼！', '漂亮清场！'],
  holy: ['哈利路亚！'],
  skim: ['轻功水上漂！', '哇竟然弹起来了！'],
};
