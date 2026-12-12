import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { Box3, Euler, Ray, Vector3 } from 'three';
import { EMOTE_IDS } from '../src/core/worm/cosmetics';
import {
  CharacterLifeClock,
  evalAirFeet,
  evalEmoteChoreography,
  evalWalkFeet,
  getHeroPersona,
} from '../src/present/worm/charAnim';
import { getDuckovModel, parseDkv1Bytes } from '../src/present/worm/duckovModels';
import { backMount, heldWingPitch, showcaseGeometry, wingMount } from '../src/present/worm/birdGeometry';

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
  'char:goose_boss_slate',
  'char:goose_boss_pharaoh',
];

describe('角色弹性骨骼标注与程序化动作引擎（charAnim）', () => {
  beforeAll(() => {
    const bin = readFileSync(resolve(process.cwd(), 'src/assets/models/duckov_pack.bin'));
    parseDkv1Bytes(new Uint8Array(bin.buffer, bin.byteOffset, bin.byteLength));
  });

  it('duckov_pack.bin 全部角色自动标注独立双脚、双眼、脊柱区间与尾羽权重', () => {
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
          if (bRig.getZ(i) > 0.2) {
            tailVerts++;
            if (cid === 'char:goose_boss_emperor') {
              expect(belly.geo.attributes.color.getY(i), '摆尾权重只应附在白羽上，披风保持独立').toBeGreaterThan(0.5);
            }
          }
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

  it('左右挂点在翅膀内，抬翅后沿前方镜像，背挂避开躯干', () => {
    const a = new Vector3(), b = new Vector3(), c = new Vector3(), hit = new Vector3();
    for (const id of ALL_CHAR_IDS) {
      const parts = getDuckovModel(id)!;
      const back = backMount(parts);
      expect(back.z, id).toBeLessThan(-0.12);
      expect(back.y, id).toBeGreaterThan(0.09);
      const grips = [parts.wingL, parts.wingR].map(part => {
        const mount = wingMount(part);
        expect(wingMount(part)).toBe(mount);
        const { index, attributes: { position } } = part.geo;
        // 挂点向前后各发一条射线，两侧都应被羽毛包住。
        for (const direction of [-1, 1]) {
          const ray = new Ray(mount, new Vector3(0, 0, direction));
          let depth = Infinity;
          for (let i = 0; i < index!.count; i += 3) {
            a.fromBufferAttribute(position, index!.getX(i));
            b.fromBufferAttribute(position, index!.getX(i + 1));
            c.fromBufferAttribute(position, index!.getX(i + 2));
            if (ray.intersectTriangle(a, b, c, false, hit)) depth = Math.min(depth, hit.distanceTo(mount));
          }
          expect(depth, id).toBeGreaterThan(0.005);
          expect(depth, id).toBeLessThan(0.15);
        }
        const roll = Math.sign(mount.x) * 0.22;
        const posed = mount.clone().applyEuler(new Euler(heldWingPitch(mount, roll, 0.15), 0, roll));
        expect(posed.z, id).toBeGreaterThan(0.06);
        return posed;
      });
      expect(grips[0].distanceTo(grips[1].setX(-grips[1].x)), id).toBeLessThan(0.001);
    }
  });

  it('全部角色只保留独立对称的小黑点眼，雪球队长的正 X 侧眼点更扁', () => {
    for (const id of ALL_CHAR_IDS) {
      const parts = getDuckovModel(id)!;
      expect(Object.keys(parts).filter(key => /^(brow|eyeWhite)/i.test(key)), id + ' 眉毛或眼白').toEqual([]);
      const { head } = parts;
      const { position, color, aRigInfo, aPartPivot } = head.geo.attributes;
      const [eyeL, eyeR] = [4, 5].map(role => {
        const label = id + (role === 4 ? ' 左眼' : ' 右眼');
        const bounds = new Box3();
        const point = new Vector3();
        const pivot = new Vector3();
        const pivots = new Set<string>();
        let brightest = 0;
        let minRadius = Infinity;
        let maxRadius = 0;
        for (let i = 0; i < position.count; i++) {
          if (aRigInfo.getX(i) !== role) continue;
          bounds.expandByPoint(point.fromBufferAttribute(position, i));
          pivot.fromBufferAttribute(aPartPivot, i);
          pivots.add(pivot.toArray().join(','));
          brightest = Math.max(brightest, color.getX(i), color.getY(i), color.getZ(i));
          const radius = point.distanceTo(pivot);
          minRadius = Math.min(minRadius, radius);
          maxRadius = Math.max(maxRadius, radius);
        }
        expect(pivots.size, label + ' 枢轴数量').toBe(1);
        expect(brightest, label + ' 纯黑眼点').toBeLessThan(0.025);
        const span = bounds.getSize(new Vector3());
        expect(Math.min(span.x, span.y), label + ' 最小宽高').toBeGreaterThanOrEqual(0.017);
        expect(Math.max(span.x, span.y), label + ' 最大宽高').toBeLessThanOrEqual(0.038);
        if (id === 'char:duck_snowball') {
          // 眼球随脸颊切面外转，用到枢轴的距离量取长、短半轴，避免将宽度误计为厚度。
          expect(Math.abs(minRadius - 0.007), label + ' 厚度半径误差').toBeLessThan(0.0015);
          expect(Math.abs(maxRadius - (role === 4 ? 0.014 : 0.011)), label + ' 长半径误差').toBeLessThan(0.0015);
          expect(Math.abs(span.y / 2 - (role === 4 ? 0.009 : 0.011)), label + ' 高度半径误差').toBeLessThan(0.0015);
        }
        pivot.add(new Vector3(...head.pivot));
        return { pivot, aspect: span.x / span.y };
      });
      if (id === 'char:duck_snowball') {
        expect(eyeL.aspect - eyeR.aspect, id + ' 正 X 眼点更扁').toBeGreaterThan(0.2);
      }
      const left = eyeL.pivot, right = eyeR.pivot;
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

  it('CharacterLifeClock 能在全部角色上稳定触发自然眨眼与性格待机小动作', () => {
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
