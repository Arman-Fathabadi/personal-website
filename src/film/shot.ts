import type { PerspectiveCamera, Scene, Texture, Vector3, Vector4, WebGPURenderer } from 'three/webgpu';
import type { Graph } from './expression';
import type { Model } from './cars';
import type { SkyName } from './day';
import type { Film } from './lens';
import type { Skins } from './skins';

export type Quality = 'high' | 'middle' | 'low';
export const LEVELS = {
  high: { pixels: 2.2e6, mirror: 0.5, taps: 7, samples: 4, blurSteps: 12, depth: true, rain: 2600, spray: 46, cops: 3, shadow: 2048, mist: 10, shafts: 24, fronts: 4096, relief: true, small: false },
  middle: { pixels: 1.4e6, mirror: 0.4, taps: 5, samples: 4, blurSteps: 9, depth: false, rain: 1500, spray: 30, cops: 3, shadow: 2048, mist: 7, shafts: 16, fronts: 4096, relief: true, small: false },
  low: { pixels: 1.25e6, mirror: 0.3, taps: 3, samples: 4, blurSteps: 0, depth: false, rain: 700, spray: 16, cops: 2, shadow: 1024, mist: 4, shafts: 10, fronts: 2048, relief: false, small: true },
};
export type Level = (typeof LEVELS)[Quality];

/** One instant of the film, worked out once and handed to whichever scene is on screen. The car stands at the origin. */
export type Moment = {
  /** Film position, 0 to 7. */
  t: number;
  /** Seconds since the last picture; 0 when the film is moved by hand. */
  dt: number;
  time: number;
  /** Where the car is along the road of the whole film, and how fast the road goes by. */
  z: number;
  speed: number;
  /** Metres driven, for the wheels and the street. */
  travelled: number;
  drive: Drive;
  camera: PerspectiveCamera;
  /** 1 while the camera looks ahead, -1 while it looks back. */
  facing: number;
  tall: boolean;
};
/** How the car moves on its springs, and sideways on the road. */
export type Drive = { x: number; yaw: number; steer: number; roll: number; pitch: number; heave: number; slip: number };

/** What a scene without the car asks of the camera. */
export type View = {
  fov: number;
  /** Moves the picture sideways and up, as a share of the screen. */
  shiftX: number;
  shiftY: number;
  /** Distance that is sharp. */
  focus: number;
  /** Metres around that which stay sharp; the scene's own number if left out. */
  sharp?: number;
  /** Share of the scene's light shafts. */
  shafts?: number;
  /** How far the camera moves with the pointer. */
  sway: number;
};

/** A scene of the film. Its own lights and materials, the shared car, camera and lens. */
export type Shot = {
  /** What carries mirrors and shadows is called `ground` in every scene. */
  scene: Scene;
  film: Film;
  /** Direction of a visible sun, for light shafts. */
  sun?: Vector3;
  /** Footprints (x, z, half width, half length) of whatever travels with the camera and so stays sharp. */
  still?: Vector4[];
  /** What the car does in a scene that drives it itself, for the sound. */
  car?: { speed: number; slip: number };
  /** Puts everything where it belongs at this moment. */
  place(now: Moment): void;
  /** Puts the camera at `eye`, looking at `aim`. Without this the camera follows the car, and the road shakes it. */
  view?(t: number, tall: boolean, eye: Vector3, aim: Vector3): View;
  /** Distance that is sharp in a scene with the car, when it is not the car. */
  focus?(camera: PerspectiveCamera): number | undefined;
  /** Draws a function. */
  plot?(graph: Graph, now: boolean): void;
  /** Fills the weeks to come, or empties them again. */
  plan?(on: boolean, now: boolean): void;
  dispose(): void;
};

/** What the engine lends to every scene. */
export type Kit = {
  renderer: WebGPURenderer;
  camera: PerspectiveCamera;
  level: Level;
  portrait(): boolean;
  /** Loads a picture that repeats in both directions; scenes share what they have in common. */
  picture(name: string, colors?: string): Promise<Texture>;
  skins(name: string, rows: number): Promise<Skins>;
  sky(name: SkyName): Promise<Texture>;
  model(name: string): Promise<Model>;
  /** Lets the scene on screen draw a picture before a long job goes on. */
  rest(): Promise<void>;
};
export type MakeShot = (kit: Kit) => Promise<Shot>;

/** 0 outside a stretch of the film, 1 inside it, with a soft start and end. */
export const during = (t: number, a: number, b: number, c: number, d: number) => soft(t, a, b) * (1 - soft(t, c, d));
export const soft = (x: number, a: number, b: number) => {
  const f = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return f * f * (3 - 2 * f);
};
