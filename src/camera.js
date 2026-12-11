import { clamp, cross, dot, sub } from './vector.js';

const SIT_TIME = 1.7; // seconds to sit down or stand up
const SEATED = { minPitch: -1.1, maxPitch: 1.4, minFov: 0.35, maxFov: 1.15 };

const mix = (a, b, k) => a + (b - a) * k;
const wrapAngle = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const normalize = (v) => {
  const length = Math.hypot(...v);
  return v.map((x) => x / length);
};
const yawOf = ([x, , z]) => Math.atan2(-x, -z);
const pitchOf = ([x, y, z]) => Math.atan2(y, Math.hypot(x, z));

// Orbits the fire, or looks around from a seat. Both ease towards their goal.
// config: start and limits of the orbit, near and far = orbit center when zoomed in and out
export function createCamera({ start, limits, near, far }) {
  const current = { ...start, lookYaw: 0, lookPitch: 0, fov: 1 };
  const goal = { ...current };
  // tan = tangent of half the vertical field of view
  const view = { position: [0, 0, 0], right: [1, 0, 0], up: [0, 1, 0], forward: [0, 0, -1], tan: 0.4 };
  let seat = null;
  let pose = null; // as a direction and distance from the fire, so that the way to a seat leads around it
  let from = null; // pose at the start of a transition
  let progress = 1;

  function poseAt(position, forward, tan) {
    const [x, y, z] = sub(position, far);
    return {
      angle: Math.atan2(x, z),
      radius: Math.hypot(x, z),
      height: y,
      yaw: yawOf(forward),
      pitch: pitchOf(forward),
      tan,
    };
  }

  function orbitPose(aspect) {
    const { yaw, pitch, distance } = current;
    const horizontal = Math.cos(pitch);
    const zoomedOut = (distance - limits.minDistance) / (limits.maxDistance - limits.minDistance);
    const target = near.map((v, i) => mix(v, far[i], zoomedOut));
    const position = [
      target[0] + Math.sin(yaw) * horizontal * distance,
      Math.max(limits.minHeight, target[1] + Math.sin(pitch) * distance),
      target[2] + Math.cos(yaw) * horizontal * distance,
    ];
    return poseAt(position, sub(target, position), Math.max(0.385, 0.31 / aspect));
  }

  function seatedPose(aspect) {
    const towardsFire = sub(seat.target, seat.position);
    return {
      ...poseAt(seat.position, towardsFire, Math.max(0.46, 0.36 / aspect) * current.fov),
      yaw: yawOf(towardsFire) + current.lookYaw,
      pitch: clamp(pitchOf(towardsFire) + current.lookPitch, SEATED.minPitch, SEATED.maxPitch),
    };
  }

  // Part of the way from the last pose to the current goal
  function blend(to) {
    const k = progress * progress * (3 - 2 * progress);
    const turn = (key) => from[key] + wrapAngle(to[key] - from[key]) * k;
    return {
      angle: turn('angle'),
      radius: mix(from.radius, to.radius, k),
      height: mix(from.height, to.height, k) + 0.22 * Math.sin(Math.PI * k),
      yaw: turn('yaw'),
      pitch: mix(from.pitch, to.pitch, k),
      tan: mix(from.tan, to.tan, k),
    };
  }

  function applyPose() {
    const { angle, radius, height, yaw, pitch } = pose;
    view.position = [far[0] + Math.sin(angle) * radius, far[1] + height, far[2] + Math.cos(angle) * radius];
    view.forward = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
    view.right = normalize([-view.forward[2], 0, view.forward[0]]);
    view.up = cross(view.right, view.forward);
    view.tan = pose.tan;
  }

  return {
    view,

    get seat() {
      return seat;
    },

    // Takes a seat of the scene, or stands up without one
    sit(nextSeat = null) {
      if (nextSeat === seat) return;
      seat = nextSeat;
      from = pose;
      progress = from ? 0 : 1;
      for (const state of [current, goal]) Object.assign(state, { lookYaw: 0, lookPitch: 0, fov: 1 });
    },

    orbit(yaw, pitch) {
      if (seat) {
        goal.lookYaw = clamp(goal.lookYaw - yaw, -seat.turn, seat.turn);
        goal.lookPitch = clamp(goal.lookPitch + pitch, -1.2, 1.8);
        return;
      }
      goal.yaw = clamp(goal.yaw + yaw, -limits.yaw, limits.yaw);
      goal.pitch = clamp(goal.pitch + pitch, limits.minPitch, limits.maxPitch);
    },

    zoom(factor) {
      if (seat) goal.fov = clamp(goal.fov * factor, SEATED.minFov, SEATED.maxFov);
      else goal.distance = clamp(goal.distance * factor, limits.minDistance, limits.maxDistance);
    },

    // Returns whether the camera is still moving
    update(dt, aspect) {
      const ease = 1 - Math.exp(-dt * 9);
      let moving = false;
      for (const key of Object.keys(goal)) {
        const step = (goal[key] - current[key]) * ease;
        if (Math.abs(step) < 2e-5) current[key] = goal[key];
        else {
          current[key] += step;
          moving = true;
        }
      }
      pose = seat ? seatedPose(aspect) : orbitPose(aspect);
      if (progress < 1) {
        progress = Math.min(1, progress + dt / SIT_TIME);
        pose = blend(pose);
        moving = true;
      }
      applyPose();
      return moving;
    },

    // Direction through a point in client coordinates
    rayAt(x, y, rect) {
      const nx = ((((x - rect.left) / rect.width) * 2 - 1) * view.tan * rect.width) / rect.height;
      const ny = (1 - ((y - rect.top) / rect.height) * 2) * view.tan;
      return view.forward.map((f, i) => f + nx * view.right[i] + ny * view.up[i]);
    },

    // Position of a world point on a canvas of the given size
    project(point, width, height) {
      const v = sub(point, view.position);
      const z = dot(v, view.forward);
      return [
        ((dot(v, view.right) / ((z * view.tan * width) / height)) * 0.5 + 0.5) * width,
        (0.5 - (dot(v, view.up) / (z * view.tan)) * 0.5) * height,
      ];
    },
  };
}
