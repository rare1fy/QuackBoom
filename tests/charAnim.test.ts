import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { Box3, Vector3 } from 'three';
import { EMOTE_IDS } from '../src/core/worm/cosmetics';
import {
  CharacterLifeClock,
  evalAirFeet,
  evalEmoteChoreography,
  evalWalkFeet,
  getHeroPersona,
} from '../src/present/worm/charAnim';
import { getDuckovModel, parseDkv1Bytes } from '../src/present/worm/duckovModels';
import { showcaseGeometry } from '../src/present/worm/birdGeometry';

const ALL_CHAR_IDS = [
  'char:duck_snowball',
  'char:duck_squeaky',
  'char:duck_mallard',
  'char:duck_chonker',
  'char:goose_white_boss',
  'char:goose_lion_king',
  'char:goose_enemy_0',
  'char:goose_enemy_1',
  'char:goose_enemy_2',
  'char:goose_enemy_3',
  'char:goose_boss_red',
  'char:goose_boss_emperor',
];

describe('角色弹性骨骼标注与程序化动作引擎（charAnim）', () => {
  beforeAll(() => {
    const bin = readFileSync(resolve(process.cwd(), 'src/assets/models/duckov_pack.bin'));
    parseDkv1Bytes(new Uint8Array(bin.buffer, bin.byteOffset, bin.byteLength));
  });

  it('duckov_pack.bin 全部 12 名角色自动标注独立双脚、双眼、脊柱区间与尾羽权重', () => {
    for (const cid of ALL_CHAR_IDS) {
      const parts = getDuckovModel(cid);
      expect(parts, `missing model ${cid}`).toBeTruthy();
      const belly = parts!.belly;
      const head = parts!.head;
      expect(belly?.spineMeta).toBeTruthy();
      expect(belly.spineMeta!.y1).toBeGreaterThan(belly.spineMeta!.y0);

      const bRig = belly.geo.getAttribute('aRigInfo');
      expect(bRig).toBeTruthy();
      let footLVerts = 0;
      let footRVerts = 0;
      let spineCapVerts = 0;
      let tailVerts = 0;
      for (let i = 0; i < bRig.count; i++) {
        const code = bRig.getX(i);
        if (code === 1) footLVerts++;
        else if (code === 2) footRVerts++;
        else if (code === 0) {
          if (bRig.getY(i) >= 0.999) spineCapVerts++;
          if (bRig.getZ(i) > 0.2) tailVerts++;
        }
      }
      expect(footLVerts, `${cid} footL`).toBeGreaterThanOrEqual(35);
      expect(footRVerts, `${cid} footR`).toBeGreaterThanOrEqual(35);
      expect(spineCapVerts, `${cid} spineCap`).toBeGreaterThan(20);
      expect(tailVerts, `${cid} tail`).toBeGreaterThan(25);

      const hRig = head.geo.getAttribute('aRigInfo');
      expect(hRig).toBeTruthy();
      let eyeLVerts = 0;
      let eyeRVerts = 0;
      for (let i = 0; i < hRig.count; i++) {
        const code = hRig.getX(i);
        if (code === 4) eyeLVerts++;
        else if (code === 5) eyeRVerts++;
      }
      expect(eyeLVerts, `${cid} eyeL`).toBeGreaterThanOrEqual(60);
      expect(eyeRVerts, `${cid} eyeR`).toBeGreaterThanOrEqual(60);
    }
  });

  it('12 名角色的双眼各有独立枢轴，左右对称、尺寸足够且眉心高于眼心', () => {
    for (const id of ALL_CHAR_IDS) {
      const { head, browL, browR } = getDuckovModel(id)!;
      const { position, aRigInfo, aPartPivot } = head.geo.attributes;
      const [left, right] = [4, 5].map(role => {
        const label = id + (role === 4 ? ' 左眼' : ' 右眼');
        const bounds = new Box3();
        const point = new Vector3();
        const pivot = new Vector3();
        const pivots = new Set<string>();
        for (let i = 0; i < position.count; i++) {
          if (aRigInfo.getX(i) !== role) continue;
          bounds.expandByPoint(point.fromBufferAttribute(position, i));
          pivot.fromBufferAttribute(aPartPivot, i);
          pivots.add(pivot.toArray().join(','));
        }
        expect(pivots.size, label + ' 枢轴数量').toBe(1);
        const span = bounds.getSize(new Vector3());
        expect(span.y, label + ' 高度').toBeGreaterThanOrEqual(0.065);
        expect(span.x, label + ' 宽度').toBeGreaterThanOrEqual(0.045);
        // 双眼坐标相对于 head，眉毛枢轴相对于角色原点。
        pivot.add(new Vector3(...head.pivot));
        const brow = role === 4 ? browL : browR;
        expect(brow.pivot[1], label + ' 眉心高度').toBeGreaterThan(pivot.y);
        return pivot;
      });
      expect(left.x, id + ' 左眼位置').toBeGreaterThan(0);
      expect(right.x, id + ' 右眼位置').toBeLessThan(0);
      expect(left.x, id + ' 左右镜像').toBeCloseTo(-right.x, 2);
      expect(left.y, id + ' 眼心高度').toBeCloseTo(right.y, 2);
      expect(left.z, id + ' 眼心深度').toBeCloseTo(right.z, 2);
      const distance = left.distanceTo(right);
      expect(distance, id + ' 眼距').toBeGreaterThan(0.135);
      expect(distance, id + ' 眼距').toBeLessThan(0.26);
    }
  });

  it('近景几何复用缓存，保留战斗原网格、骨骼权重和朝外法线', () => {
    const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3();
    for (const id of ALL_CHAR_IDS) {
      const parts = getDuckovModel(id)!;
      expect(parts.browL.faceNormal!.x).toBeGreaterThan(0);
      expect(parts.browR.faceNormal!.x).toBeLessThan(0);
      for (const name of ['belly', 'head', 'jaw', 'wingL', 'wingR']) {
        const part = parts[name];
        const original = part.geo;
        const count = original.index!.count;
        const geo = showcaseGeometry(name, part);
        expect(showcaseGeometry(name, part)).toBe(geo);
        expect(part.geo).toBe(original);
        expect(original.index!.count).toBe(count);
        expect(geo.index!.count).toBeGreaterThan(count);
        if (name === 'belly') expect(geo.boundingBox!.min.y).toBe(original.boundingBox!.min.y);
        const { position, normal, aRigInfo } = geo.attributes;
        for (const attr of Object.values(geo.attributes)) expect(attr.count).toBe(position.count);
        const idx = geo.index!.array;
        let minDot = Infinity;
        for (let i = 0; i < idx.length; i += 3) {
          a.fromBufferAttribute(position, idx[i]);
          b.fromBufferAttribute(position, idx[i + 1]).sub(a);
          c.fromBufferAttribute(position, idx[i + 2]).sub(a);
          n.fromBufferAttribute(normal, idx[i])
            .add(a.fromBufferAttribute(normal, idx[i + 1]))
            .add(a.fromBufferAttribute(normal, idx[i + 2]));
          minDot = Math.min(minDot, b.cross(c).dot(n));
        }
        expect(minDot, id + '/' + name).toBeGreaterThan(0);
        for (let i = original.attributes.position.count; i < position.count; i++) {
          const role = aRigInfo.getX(i);
          if (!Number.isInteger(role) || role > 3) throw new Error(id + '/' + name + ' 骨骼分组错误');
        }
      }
    }
  });

  it('CharacterLifeClock 能在全部 12 角色上稳定触发自然眨眼与性格待机小动作', () => {
    for (let idx = 0; idx < ALL_CHAR_IDS.length; idx++) {
      const cid = ALL_CHAR_IDS[idx];
      const persona = getHeroPersona(cid);
      expect(persona.fidgetPool.length).toBeGreaterThan(0);

      const clock = new CharacterLifeClock(cid, idx * 1.13);
      let sawBlink = false;
      let sawFidget = false;
      const isGoose = cid.includes('goose');
      for (let step = 0; step < 600; step++) {
        const b = clock.stepBlink(1 / 60, false);
        expect(b).toBeGreaterThanOrEqual(0);
        expect(b).toBeLessThanOrEqual(1);
        if (b > 0.5) sawBlink = true;
        const f = clock.stepFidget(1 / 60, true, isGoose);
        if (f.active) sawFidget = true;
      }
      expect(sawBlink, `${cid} never blinked`).toBe(true);
      expect(sawFidget, `${cid} never fidgeted`).toBe(true);
    }
  });

  it('步态与空中脚掌运动学交替对称且数值有界', () => {
    const wkA = evalWalkFeet(Math.PI * 0.5, 1.0, false);
    const wkB = evalWalkFeet(Math.PI * 1.5, 1.0, false);
    expect(wkA.footL[1]).toBeGreaterThan(0.03);
    expect(wkA.footR[1]).toBe(0);
    expect(wkB.footR[1]).toBeGreaterThan(0.03);
    expect(wkB.footL[1]).toBe(0);
    expect(wkA.hipRoll).toBeCloseTo(-wkB.hipRoll, 5);

    const modes = ['jump', 'fallPanic', 'tumble', 'backflip', 'jetpack', 'skid', 'drown'] as const;
    for (const m of modes) {
      const af = evalAirFeet(1.23, -3.5, m);
      expect(Number.isFinite(af.footL[0])).toBe(true);
      expect(Number.isFinite(af.footR[0])).toBe(true);
      expect(Math.abs(af.footL[0])).toBeLessThan(1.2);
    }
  });

  it('全部 8 套 3D 嘲讽动作平滑起落且无 NaN', () => {
    for (const em of EMOTE_IDS) {
      const start = evalEmoteChoreography(em, 0, 1.0, 1, false);
      const mid = evalEmoteChoreography(em, 0.5, 1.5, 1, true);
      const end = evalEmoteChoreography(em, 1, 2.0, 1, false);
      expect(Math.abs(start.bodyPitch)).toBeLessThan(1e-5);
      expect(Math.abs(end.bodyPitch)).toBeLessThan(1e-5);
      expect(Number.isFinite(mid.spineX + mid.spineY + mid.spineZ + mid.jaw)).toBe(true);
    }
  });
});
