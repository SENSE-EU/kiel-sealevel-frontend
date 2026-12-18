import {
  CatmullRomCurve3,
  Euler,
  MathUtils,
  PerspectiveCamera,
  Vector3,
} from 'three';
import { describe, expect, it } from 'vitest';
import { createSurveyShot } from './surveyShot';

function setup(aspect: number, fromMineChapter: boolean) {
  const horizontal = MathUtils.degToRad(61.9);
  const vertical = MathUtils.radToDeg(
    2 * Math.atan(Math.tan(horizontal / 2) / aspect),
  );
  const camera = new PerspectiveCamera(Math.min(74, vertical), aspect);
  const mine = new Vector3(-0.983, 0.309, -20.899);
  const centre = new Vector3(0, 0, -20);
  camera.position.set(0, 1, fromMineChapter ? -23 : 3);
  camera.lookAt(0, 0.5, fromMineChapter ? -20 : 0);
  const lanes = [-25.6, -23.1, -20.6, -18.1];
  const curve = new CatmullRomCurve3(
    [
      ...lanes.flatMap((z, i) => {
        const x = i % 2 === 0 ? -5.5 : 5.5;
        return [x, 0, -x].map((x) => new Vector3(x, 1.7, z));
      }),
      new Vector3(-7.1, 2, -18.1),
      new Vector3(-7.1, 2, -25.6),
    ],
    true,
  );
  return {
    camera,
    curve,
    mine,
    shot: createSurveyShot(camera, curve, curve.getLength(), 1, mine, centre),
  };
}

describe('S1 survey shot', () => {
  it.each([
    [16 / 9, 0],
    [390 / 844, 0],
    [16 / 9, -50],
    [16 / 9, 50],
  ])(
    'keeps the turn from hotspot 2 smooth at aspect %s and orbit angle %s',
    (aspect, orbit) => {
      const { camera, shot } = setup(aspect, false);
      const casing = new Vector3(-0.367, -0.041, 1.321);
      const offset = new Vector3(0.35, 0.3, 0.55).applyAxisAngle(
        new Vector3(0, 1, 0),
        MathUtils.degToRad(orbit),
      );
      camera.position.copy(casing).add(offset);
      camera.lookAt(casing);

      const previous = camera.quaternion.clone();
      const angles = new Euler(0, 0, 0, 'YXZ');
      angles.setFromQuaternion(previous);
      let yawTravel = 0;
      let pitchTravel = 0;
      let peakSpeed = 0;
      let flyingBetweenChapters = true;
      const delta = 1 / 60;
      shot.start();
      for (let frame = 0; frame < 900; frame++) {
        const previousZ = camera.position.z;
        if (shot.update(delta) === undefined) break;
        // The flight heads toward negative Z, then the AUV chase heads back toward the mine.
        flyingBetweenChapters &&= camera.position.z <= previousZ;
        const speed = previous.angleTo(camera.quaternion) / delta;
        peakSpeed = Math.max(peakSpeed, speed);
        previous.copy(camera.quaternion);
        const { x: pitch, y: yaw } = angles;
        angles.setFromQuaternion(previous);
        if (flyingBetweenChapters) {
          yawTravel += Math.abs(
            MathUtils.euclideanModulo(angles.y - yaw + Math.PI, 2 * Math.PI) -
              Math.PI,
          );
          pitchTravel += Math.abs(angles.x - pitch);
        }
      }
      expect(MathUtils.radToDeg(yawTravel)).toBeLessThanOrEqual(180);
      expect(MathUtils.radToDeg(pitchTravel)).toBeLessThanOrEqual(180);
      expect(MathUtils.radToDeg(peakSpeed)).toBeLessThanOrEqual(75.01);
    },
  );

  it.each([16 / 9, 9 / 16])(
    'flies between chapters and hands back on the mine at aspect %s',
    (aspect) => {
      const { camera, curve, mine, shot } = setup(aspect, false);
      shot.start();
      for (let i = 0; i < 96; i++) shot.update(1 / 60);
      expect(camera.position.y).toBeGreaterThan(3);
      let frames = 96;
      let sharesFrame = false;
      while (frames < 900) {
        const u = shot.update(1 / 60);
        if (u === undefined) break;
        frames++;
        const auv = curve.getPointAt(u);
        if (auv.distanceTo(mine) > 2) continue;
        camera.updateMatrixWorld();
        sharesFrame ||= [mine, auv].every((point) => {
          const { x, y, z } = point.clone().project(camera);
          return Math.abs(x) < 0.8 && Math.abs(y) < 0.8 && z < 1;
        });
      }
      expect(frames).toBeLessThan(900);
      expect(sharesFrame).toBe(true);
      const distance = camera.position.distanceTo(mine);
      expect(distance).toBeGreaterThan(2.9);
      expect(distance).toBeLessThan(6.6);
      expect(camera.position.z).toBeGreaterThan(mine.z);
      camera.updateMatrixWorld();
      expect(new Vector3().copy(mine).project(camera).length()).toBeLessThan(1);
    },
  );

  it('can give control back before a same-chapter pass finishes', () => {
    const { camera, shot } = setup(16 / 9, true);
    shot.start();
    expect(shot.update(1 / 60)).toBeDefined();
    const last = camera.position.clone();
    shot.cancel();
    expect(shot.update(1 / 60)).toBeUndefined();
    expect(camera.position).toEqual(last);
  });

  it.each([16 / 9, 9 / 16])(
    'frames the AUV and mine in one still pose at aspect %s',
    (aspect) => {
      const { camera, curve, mine, shot } = setup(aspect, false);
      shot.start(true);
      const u = shot.update(0)!;
      camera.updateMatrixWorld();
      const auv = curve.getPointAt(u);
      for (const point of [mine, auv]) {
        const { x, y } = point.clone().project(camera);
        expect(Math.max(Math.abs(x), Math.abs(y))).toBeLessThan(0.7);
      }
      expect(camera.position.distanceTo(mine)).toBeGreaterThan(3);
      expect(shot.update(1 / 60)).toBeUndefined();
    },
  );

  // Workshop feedback: picking station 3 ended on the mine (station 4's subject) with station 3's own pin
  // out of frame, worst on phones.
  it.each([16 / 9, 4 / 3, 390 / 844])(
    "ends with both the mine and station 3's pin in view at aspect %s",
    (aspect) => {
      const { camera, curve, mine } = setup(aspect, false);
      const station = new Vector3(-1.8, 1.28, -22.6);
      const centre = new Vector3(0, 0, -20);
      const shot = createSurveyShot(
        camera,
        curve,
        curve.getLength(),
        1,
        mine,
        centre,
        station,
      );
      const previous = camera.quaternion.clone();
      let peakSpeed = 0;
      shot.start();
      let frames = 0;
      while (frames < 1200 && shot.update(1 / 60) !== undefined) {
        peakSpeed = Math.max(
          peakSpeed,
          previous.angleTo(camera.quaternion) * 60,
        );
        previous.copy(camera.quaternion);
        frames++;
      }
      expect(frames).toBeLessThan(1200);
      camera.updateMatrixWorld();
      for (const point of [mine, station]) {
        const { x, y, z } = point.clone().project(camera);
        expect(Math.max(Math.abs(x), Math.abs(y))).toBeLessThan(0.85);
        expect(z).toBeLessThan(1);
      }
      expect(MathUtils.radToDeg(peakSpeed)).toBeLessThanOrEqual(75.01);
    },
  );
});
