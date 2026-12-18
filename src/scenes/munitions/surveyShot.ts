import {
  MathUtils,
  Matrix4,
  Quaternion,
  Vector3,
  type CatmullRomCurve3,
  type PerspectiveCamera,
} from 'three';
import { MAX_CAMERA_TURN_SPEED } from '@/engine/CameraRig';

const LEAD = 4.6;
const FLYOVER = 3.2;
const SETTLE = 2.6;
const REFERENCE_MAX_VERTICAL_FOV = 64;

/**
 * The survey shot follows the AUV past the mine, then gives the camera back at the mine. `station` is the
 * hotspot's own anchor: the final pose keeps it in frame next to the mine, so the visitor who picked that
 * station still sees its pin (the mine itself belongs to the next station).
 */
export function createSurveyShot(
  camera: PerspectiveCamera,
  curve: CatmullRomCurve3,
  length: number,
  speed: number,
  mine: Vector3,
  chapterCentre: Vector3,
  station?: Vector3,
) {
  // Radius around the hold's centre that keeps the mine and the station's pin (with its ring) in view.
  const holdRadius = station
    ? Math.max(1.4, mine.distanceTo(station) / 2 + 0.55)
    : 1.4;
  const point = new Vector3();
  const heading = new Vector3();
  const side = new Vector3();
  const direction = new Vector3();
  const profile = new Vector3();
  const centre = new Vector3();
  const goal = new Vector3();
  const from = new Vector3();
  const arrival = new Vector3();
  const fromOrientation = new Quaternion();
  const arrivalOrientation = new Quaternion();
  const trackingOrientation = new Quaternion();
  const view = new Matrix4();

  let closest = 0;
  let bestDistance = Infinity;
  for (let i = 0; i <= 800; i++) {
    curve.getPointAt(i / 800, point);
    const distance = (point.x - mine.x) ** 2 + (point.z - mine.z) ** 2;
    if (distance < bestDistance) {
      bestDistance = distance;
      closest = i / 800;
    }
  }
  const wrap = (u: number) => MathUtils.euclideanModulo(u, 1);
  const startU = wrap(closest - LEAD / length);
  const portrait = () => MathUtils.clamp((1 - camera.aspect) / 0.5, 0, 1);
  const fit = (radius: number) => {
    // Keep the reference viewer's clearance even when the portrait lens is wider.
    const vertical =
      MathUtils.degToRad(Math.min(camera.fov, REFERENCE_MAX_VERTICAL_FOV)) / 2;
    const horizontal = Math.atan(Math.tan(vertical) * camera.aspect);
    return Math.min(
      6.5,
      Math.max(
        radius / Math.sin(vertical),
        (radius * (1 - 0.35 * portrait())) / Math.sin(horizontal),
      ),
    );
  };
  const behind = () =>
    direction
      .copy(heading)
      .multiplyScalar(-0.85)
      .addScaledVector(side, 0.35)
      .add(profile.set(0, 0.45, 0))
      .normalize();

  let running = false;
  let still = false;
  let flight = 0;
  let elapsed = 0;
  let hold = 0;
  return {
    start(reducedMotion = false) {
      still = reducedMotion;
      elapsed = hold = 0;
      running = true;
      from.copy(camera.position);
      fromOrientation.copy(camera.quaternion);
      curve.getPointAt(startU, point);
      curve.getTangentAt(startU, heading).setY(0).normalize();
      side.set(-heading.z, 0, heading.x);
      arrival.copy(point).addScaledVector(behind(), fit(1.15));
      arrivalOrientation.setFromRotationMatrix(
        view.lookAt(arrival, mine, camera.up),
      );
      // Smoothstep's peak speed is 1.5 times its average speed.
      const turnTime =
        (1.5 * fromOrientation.angleTo(arrivalOrientation)) /
        MAX_CAMERA_TURN_SPEED;
      flight =
        !still &&
        Math.hypot(from.x - chapterCentre.x, from.z - chapterCentre.z) > 10
          ? Math.max(FLYOVER, turnTime)
          : 0;
    },
    /** Updates the camera and returns the synchronized position along the survey path. */
    update(delta: number): number | undefined {
      if (!running) return;
      elapsed += delta;
      // Use the wide pose where the AUV and mine share the frame.
      const u = still
        ? closest
        : wrap(startU + ((elapsed - flight) * speed) / length);
      if (elapsed < flight) {
        const progress = elapsed / flight;
        const k = MathUtils.smoothstep(progress, 0, 1);
        camera.position.lerpVectors(from, arrival, k);
        camera.position.y += Math.sin(Math.PI * k) * 2.5;
        // A look-at point sliding past the moving camera can swing through the vertical.
        camera.quaternion.slerpQuaternions(
          fromOrientation,
          arrivalOrientation,
          k,
        );
        return u;
      }

      curve.getPointAt(u, point);
      curve.getTangentAt(u, heading).setY(0).normalize();
      const distance = goal.subVectors(mine, point).dot(heading);
      const progress = MathUtils.smoothstep(1 - distance / LEAD, 0, 1);
      const holding = hold > 0 || distance < -1.3;
      let radius: number;
      if (holding) {
        hold += delta;
        if (station) centre.lerpVectors(mine, station, 0.5);
        else centre.copy(mine).add(profile.set(0, 0.2, 0));
        radius = holdRadius;
      } else {
        centre.lerpVectors(
          point,
          goal.addVectors(point, mine).multiplyScalar(0.5),
          progress,
        );
        radius = MathUtils.lerp(1.15, 2.3, progress);
        behind();
        profile.copy(side).multiplyScalar(0.85).addScaledVector(heading, -0.25);
        profile.y = 0.55;
        direction
          .lerp(profile.normalize(), progress * (1 - 0.6 * portrait()))
          .normalize();
      }
      goal.copy(centre).addScaledVector(direction, fit(radius));
      const blend = still ? 1 : 1 - Math.exp(-delta * (holding ? 1.6 : 2.2));
      camera.position.lerp(goal, blend);
      // While holding it looks at the hold's centre, so the station's pin settles in frame with the mine.
      trackingOrientation.setFromRotationMatrix(
        flight > 0 && !(holding && station)
          ? view.lookAt(camera.position, mine, camera.up)
          : view.lookAt(goal, centre, camera.up),
      );
      if (still) camera.quaternion.copy(trackingOrientation);
      else
        camera.quaternion.rotateTowards(
          trackingOrientation,
          MAX_CAMERA_TURN_SPEED * delta,
        );
      if (still || (hold > SETTLE && camera.position.distanceTo(goal) < 0.05))
        running = false;
      return u;
    },
    cancel() {
      running = false;
    },
  };
}
