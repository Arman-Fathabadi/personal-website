import { Color } from 'three';

/** How the world is lit at each stop. Everything between two stops is a blend of both. */
export type Look = {
  top: Color;
  mid: Color;
  horizon: Color;
  ground: Color;
  road: Color;
  mark: Color;
  sun: Color;
  /** Degrees: 0 is straight down the road, positive is to the right. */
  sunTurn: number;
  sunLift: number;
  /** Angular radius of the visible disc in degrees; 0 hides it. */
  sunSize: number;
  glow: number;
  key: Color;
  keyPower: number;
  /** Where the main light comes from, which need not be the visible sun. */
  keyTurn: number;
  keyLift: number;
  fill: number;
  fogNear: number;
  fogFar: number;
  stars: number;
  /** 1 is a solid ground, lower lets the reflections through. */
  solid: number;
  night: number;
};

const c = (hex: string) => new Color(hex);

export const LOOKS: Look[] = [
  {
    // Opening: sunset over a salt flat
    top: c('#2f4f93'), mid: c('#f07a4b'), horizon: c('#ffcb6b'), ground: c('#f0a95e'), road: c('#4a1c33'), mark: c('#ffe9c4'),
    sun: c('#fff0c2'), sunTurn: -8, sunLift: 7, sunSize: 7.5, glow: 1,
    key: c('#ffd9a0'), keyPower: 3.2, keyTurn: 38, keyLift: 16, fill: 1,
    fogNear: 90, fogFar: 520, stars: 0, solid: 0.5, night: 0,
  },
  {
    // FatalChase: midnight in the city
    top: c('#050820'), mid: c('#122264'), horizon: c('#2b47a6'), ground: c('#0a0f2a'), road: c('#0b0f22'), mark: c('#c9d4ff'),
    sun: c('#7f9bff'), sunTurn: -8, sunLift: -6, sunSize: 0, glow: 0.25,
    key: c('#b9c8ff'), keyPower: 1.5, keyTurn: 40, keyLift: 42, fill: 1.5,
    fogNear: 30, fogFar: 250, stars: 1, solid: 0.62, night: 1,
  },
];

export function makeLook(): Look {
  const l = LOOKS[0];
  return Object.fromEntries(
    Object.entries(l).map(([k, v]) => [k, v instanceof Color ? v.clone() : v]),
  ) as Look;
}

export function blendLook(out: Look, t: number) {
  const i = Math.min(LOOKS.length - 1, Math.max(0, Math.floor(t)));
  const a = LOOKS[i];
  const b = LOOKS[Math.min(LOOKS.length - 1, i + 1)];
  const raw = Math.min(1, Math.max(0, t - i));
  const f = raw * raw * (3 - 2 * raw);
  const target = out as Record<string, Color | number>;
  for (const key of Object.keys(a) as (keyof Look)[]) {
    const x = a[key];
    const y = b[key];
    if (x instanceof Color) (target[key] as Color).lerpColors(x, y as Color, f);
    else target[key] = x + ((y as number) - x) * f;
  }
  return out;
}
