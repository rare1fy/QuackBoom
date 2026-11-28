// 镜头、打击感与规则调参表（tunePanel.ts 滑条实时写入本对象，syncSim 每帧同步至 SIM_CFG）。
import { SIM_CFG } from '../../core/worm/data';

export const TUNE = {
  // 2.5D 横版微俯镜头参数（拉近至 21.5m 让体素肥鸭与恶鹅饱满醒目！）
  camZ: 21.5,
  camOverviewZ: 52,
  camLiftY: 1.75,
  camFov: 30,
  camLead: 2.2,
  // 打击感权重
  hitstop: 1,
  shake: 1,
  // 对局规则与物理参数（映射 SIM_CFG）
  turnSec: SIM_CFG.turnSec,
  retreatSec: SIM_CFG.retreatSec,
  maxWind: SIM_CFG.maxWind,
  gravity: SIM_CFG.gravity,
  blastScale: SIM_CFG.blastScale,
  suddenRound: SIM_CFG.suddenRound,
  aiSkill: SIM_CFG.aiSkill,
};

export type TuneKey = keyof typeof TUNE;

export const TUNE_UI: Array<[TuneKey, string, number, number, number]> = [
  ['camZ', '近景镜头距离', 14, 38, 0.5],
  ['camOverviewZ', '总览镜头距离', 38, 72, 1],
  ['camLiftY', '镜头微俯高度', 0, 6, 0.2],
  ['camFov', '镜头视角 FOV', 20, 48, 1],
  ['camLead', '瞄准前引距离', 0, 6, 0.2],
  ['hitstop', '顿帧强度倍数', 0, 2.5, 0.05],
  ['shake', '震屏强度倍数', 0, 2.5, 0.05],
  ['turnSec', '单回合限时(秒)', 10, 60, 1],
  ['retreatSec', '开火撤离时间(秒)', 1, 8, 0.2],
  ['maxWind', '最大风力上限', 0, 2.5, 0.1],
  ['gravity', '全局重力强度', 8, 30, 0.5],
  ['blastScale', '爆炸威力半径倍率', 0.5, 2.2, 0.05],
  ['suddenRound', '孤礁涨水起始轮数', 2, 20, 1],
  ['aiSkill', '电脑准度水平', 0.2, 1.0, 0.02],
];

/** 每帧把调参面板的规则滑条同步进核心 SIM_CFG */
export function syncSim(): void {
  SIM_CFG.turnSec = TUNE.turnSec;
  SIM_CFG.retreatSec = TUNE.retreatSec;
  SIM_CFG.maxWind = TUNE.maxWind;
  SIM_CFG.gravity = TUNE.gravity;
  SIM_CFG.blastScale = TUNE.blastScale;
  SIM_CFG.suddenRound = Math.round(TUNE.suddenRound);
  SIM_CFG.aiSkill = TUNE.aiSkill;
}
