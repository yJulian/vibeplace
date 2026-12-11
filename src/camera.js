import { clamp, cross, dot, sub } from './vector.js';

const LIMITS = { yaw: 0.72, minPitch: -0.1, maxPitch: 0.62, minDistance: 1, maxDistance: 3.9 };

// Orbit camera that eases towards its goal
export function createCamera() {
  const current = { yaw: -0.16, pitch: 0.085, distance: 3.5 };
  const goal = { ...current };
  // tan = tangent of half the vertical field of view
  const view = { position: [0, 0, 0], right: [1, 0, 0], up: [0, 1, 0], forward: [0, 0, -1], tan: 0.4 };

  return {
    view,

    orbit(yaw, pitch) {
      goal.yaw = clamp(goal.yaw + yaw, -LIMITS.yaw, LIMITS.yaw);
      goal.pitch = clamp(goal.pitch + pitch, LIMITS.minPitch, LIMITS.maxPitch);
    },

    zoom(factor) {
      goal.distance = clamp(goal.distance * factor, LIMITS.minDistance, LIMITS.maxDistance);
    },

    // Returns whether the camera is still moving
    update(dt, aspect) {
      const ease = 1 - Math.exp(-dt * 9);
      let moving = false;
      for (const key of ['yaw', 'pitch', 'distance']) {
        const step = (goal[key] - current[key]) * ease;
        if (Math.abs(step) < 2e-5) current[key] = goal[key];
        else {
          current[key] += step;
          moving = true;
        }
      }
      const { yaw, pitch, distance } = current;
      const horizontal = Math.cos(pitch);
      const far = (distance - LIMITS.minDistance) / (LIMITS.maxDistance - LIMITS.minDistance);
      const target = [0, 0.6 + 0.2 * far, -0.12 * (1 - far)];
      view.position = [
        target[0] + Math.sin(yaw) * horizontal * distance,
        Math.max(0.12, target[1] + Math.sin(pitch) * distance),
        target[2] + Math.cos(yaw) * horizontal * distance,
      ];
      const toTarget = sub(target, view.position);
      const length = Math.hypot(...toTarget);
      view.forward = toTarget.map((v) => v / length);
      const side = [-view.forward[2], 0, view.forward[0]];
      const sideLength = Math.hypot(...side);
      view.right = side.map((v) => v / sideLength);
      view.up = cross(view.right, view.forward);
      view.tan = Math.max(0.385, 0.31 / aspect);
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
