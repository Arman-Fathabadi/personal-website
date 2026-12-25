import { MathUtils } from 'three/webgpu';
import { soft } from './shot';

/** The part of the picture that words and menu leave free, as shares of its width and height. */
export type Room = { left: number; top: number; right: number; bottom: number };

/**
 * What has to be seen at each stop: left, top, right and bottom, from -0.5 to 0.5 across the frame that the shots were
 * composed for (1:2 upright, 16:10 on its side).
 */
type Seen = Record<number, [left: number, top: number, right: number, bottom: number]>;
const UPRIGHT: Seen = {
  0: [-0.5, -0.39, 0.43, 0.15],
  1: [-0.3, -0.36, 0.42, 0],
  2: [-0.42, -0.42, 0.43, -0.03],
  3: [-0.48, -0.36, 0.42, -0.05],
  4: [-0.22, -0.47, 0.52, 0.14],
  5: [-0.42, -0.43, 0.42, -0.03],
  7: [-0.34, -0.42, 0.38, -0.02],
};
const SIDEWAYS: Seen = {
  0: [-0.42, -0.1, 0.46, 0.41],
  1: [-0.1, -0.3, 0.55, 0.22],
  2: [0.04, -0.28, 0.65, 0.45],
  3: [-0.1, -0.3, 0.55, 0.44],
  4: [-0.1, -0.32, 0.37, 0.42],
  5: [0.17, -0.32, 0.65, 0.5],
  7: [0, -0.3, 0.5, 0.3],
};
/** Film distance from a stop over which the picture goes back to how the shot was composed. */
const REACH = 0.32;

/** Width of the screen by its height that the shots are composed for. */
export const COMPOSED = { tall: 0.5, wide: 1.58 };

/** Moves and scales the picture on phones, so that the words never cover what a scene is about. */
export function buildFit() {
  let goal: (Room | undefined)[] = [];
  const now: (Room | undefined)[] = [];
  return {
    /** Free room at each stop. Stops without one keep the picture as it was composed. */
    set(rooms: (Room | undefined)[], cut: boolean) {
      goal = rooms;
      for (let i = 0; i < 8; i++) if (cut || !now[i] || !goal[i]) now[i] = goal[i] && { ...goal[i]! };
    },
    /** Lets the picture follow when the words get longer or shorter. */
    step(dt: number) {
      now.forEach((room, i) => {
        const to = goal[i];
        if (room && to) for (const k of ['left', 'top', 'right', 'bottom'] as const) room[k] = MathUtils.damp(room[k], to[k], 7, dt);
      });
    },
    /** Scale of the picture, and how far it moves right and down as a share of the screen. */
    at(t: number, tall: boolean, w: number, h: number) {
      const stop = Math.round(t);
      const room = now[stop];
      const seen = (tall ? UPRIGHT : SIDEWAYS)[stop];
      const near = 1 - soft(Math.abs(t - stop), 0.04, REACH);
      if (!room || !seen || !near) return { scale: 1, x: 0, y: 0 };
      const high = Math.min(h, w / (tall ? COMPOSED.tall : COMPOSED.wide));
      const wide = high * (tall ? COMPOSED.tall : COMPOSED.wide);
      const [left, top, right, bottom] = seen;
      const fits = Math.min(((room.right - room.left) * w) / ((right - left) * wide), ((room.bottom - room.top) * h) / ((bottom - top) * high));
      const scale = Math.exp(Math.log(MathUtils.clamp(fits, 0.45, 1.3)) * near);
      const full = MathUtils.clamp(fits, 0.45, 1.3);
      return {
        scale,
        x: ((room.left + room.right) / 2 - 0.5 - (((left + right) / 2) * wide * full) / w) * near,
        y: ((room.top + room.bottom) / 2 - 0.5 - (((top + bottom) / 2) * high * full) / h) * near,
      };
    },
  };
}
