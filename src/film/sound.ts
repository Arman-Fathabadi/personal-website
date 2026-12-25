import type { Film } from './engine';
import { TYPED } from './keys';
import { landedAt } from './landing';
import { during, soft } from './shot';

/** The sounds of the film, made from oscillators and noise. Nothing is downloaded and nothing plays by itself. */
export function createSound() {
  const ctx = new AudioContext();
  const master = ctx.createGain();
  master.gain.value = 0;
  const squash = ctx.createDynamicsCompressor();
  master.connect(squash).connect(ctx.destination);

  const gain = (to: AudioNode, value = 0) => {
    const g = ctx.createGain();
    g.gain.value = value;
    g.connect(to);
    return g;
  };
  const filter = (to: AudioNode, type: BiquadFilterType, hz: number, q = 0.7) => {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    f.Q.value = q;
    f.connect(to);
    return f;
  };
  const tone = (to: AudioNode, type: OscillatorType, hz: number) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = hz;
    o.connect(to);
    o.start();
    return o;
  };
  // Four seconds of soft noise, looped at different places, for rain, wind, tyres, keys and falling blocks.
  const hiss = ctx.createBuffer(2, ctx.sampleRate * 4, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const data = hiss.getChannelData(c);
    let brown = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      brown = brown * 0.97 + white * 0.03;
      data[i] = white * 0.35 + brown * 2.2;
    }
    // Fade the end into the start, so the loop has no click.
    for (let i = 0; i < 4000; i++) data[data.length - 4000 + i] = (data[data.length - 4000 + i] * (4000 - i) + data[i] * i) / 4000;
  }
  const noise = (to: AudioNode, offset: number, rate = 1) => {
    const n = ctx.createBufferSource();
    n.buffer = hiss;
    n.loop = true;
    n.playbackRate.value = rate;
    n.connect(to);
    n.start(0, offset);
  };

  /* Engine: firing order as three saws an octave and a fifth apart, through a filter that opens with the revs. */
  const engine = gain(master);
  const muffler = filter(engine, 'lowpass', 300, 1.1);
  const growl = ctx.createWaveShaper();
  growl.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh((i / 128 - 1) * 2.6));
  growl.connect(muffler);
  const parts = [[0.5, 0.5, 'sawtooth'], [1, 0.38, 'sawtooth'], [1.505, 0.2, 'square'], [2.01, 0.14, 'sawtooth']] as const;
  const pistons = parts.map(([ratio, loud, type]) => ({ ratio, osc: tone(gain(growl, loud), type, 40 * ratio) }));
  const intake = gain(muffler, 0.25);
  noise(intake, 0.7, 0.6);
  /* Tyres on the road, and sliding */
  const tyres = gain(master);
  noise(filter(filter(tyres, 'lowpass', 900), 'highpass', 120), 1.3, 0.9);
  const slide = gain(master);
  const squeal = filter(slide, 'bandpass', 950, 9);
  noise(squeal, 2.1);
  /* Rain */
  const rain = gain(master);
  noise(filter(filter(rain, 'highpass', 900), 'lowpass', 7600), 0.2, 1.25);
  /* Two sirens that wail out of step, each on its own side */
  const sirens = [-0.55, 0.5].map((side, i) => {
    const pan = ctx.createStereoPanner();
    pan.pan.value = side;
    pan.connect(master);
    const g = gain(pan);
    const body = filter(g, 'bandpass', 1050, 0.9);
    const osc = tone(body, 'sawtooth', 900);
    const wail = gain(ctx.destination);
    wail.disconnect();
    wail.gain.value = 330;
    wail.connect(osc.frequency);
    tone(wail, 'triangle', i ? 0.21 : 0.27);
    return g;
  });
  /* Wind over open land */
  const wind = gain(master);
  const gust = filter(wind, 'bandpass', 380, 0.8);
  noise(gust, 3.1, 0.5);
  const sway = gain(ctx.destination);
  sway.disconnect();
  sway.gain.value = 170;
  sway.connect(gust.frequency);
  tone(sway, 'sine', 0.13);
  /* A short knock: high for a key of the calculator, low for a task that lands on the week */
  const knock = (hz: number, loud: number, length: number) => {
    const now = ctx.currentTime;
    const g = gain(master);
    g.gain.setValueAtTime(loud, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + length);
    const n = ctx.createBufferSource();
    n.buffer = hiss;
    n.connect(filter(g, 'bandpass', hz, 1.6));
    n.start(now, Math.random() * 3, length);
    n.onended = () => g.disconnect();
  };
  /* A coin off the thumb: a few high notes that don't belong together, dying away at their own pace */
  const ring = () => {
    const now = ctx.currentTime;
    for (const [hz, loud, length] of [[2210, 0.12, 1.5], [3530, 0.08, 1.1], [5870, 0.05, 0.6]]) {
      const g = gain(master);
      g.gain.setValueAtTime(loud, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + length);
      const o = tone(g, 'sine', hz);
      o.stop(now + length);
      o.onended = () => g.disconnect();
    }
  };
  let tossed = false;
  let pressed = 0;
  let landed = 0;

  let on = false;
  let hushed = false;
  const level = () => master.gain.setTargetAtTime(on && !hushed ? 0.55 : 0, ctx.currentTime, 0.18);
  let revs = 40;
  return {
    play(yes: boolean) {
      on = yes;
      if (yes) ctx.resume().catch(() => {});
      level();
    },
    /** Silent while a page covers the film or the tab is hidden. */
    hush(yes: boolean) {
      if (yes === hushed) return;
      hushed = yes;
      level();
    },
    /** Follows the picture; called once a frame. */
    follow(film: Film) {
      if (!on || hushed) return;
      const { t, speed, slip } = film;
      const to = (p: AudioParam, v: number, slow = 0.09) => p.setTargetAtTime(v, ctx.currentTime, slow);
      // Six gears: the revs climb within each and drop at every change.
      const pace = Math.min(speed / 62, 1);
      const gear = Math.min(5, Math.floor(pace * 6));
      const turn = speed < 0.6 ? 0 : 0.25 + 0.75 * (pace * 6 - gear);
      // The driver's foot is never quite still.
      const now = ctx.currentTime;
      const foot = (Math.sin(now * 0.9) * Math.sin(now * 0.37 + 1) + Math.sin(now * 2.3) * 0.3) * Math.min(1, speed / 15);
      const target = 34 + turn * 62 + gear * 5 + foot * 9;
      revs += (target - revs) * 0.12;
      for (const { osc, ratio } of pistons) to(osc.frequency, revs * ratio * 1.6, 0.04);
      to(muffler.frequency, Math.max(160, 190 + turn * 900 + pace * 700 + foot * 380));
      const car = Math.max(1 - soft(t, 1.5, 1.62), during(t, 3.34, 3.5, 4.08, 4.24), soft(t, 6.42, 6.6));
      to(engine.gain, car * (0.055 + 0.1 * Math.min(1, speed / 26) * (1 + foot * 0.25)));
      const chase = during(t, 0.5, 0.75, 1.3, 1.56);
      to(tyres.gain, 0.4 * pace);
      to(slide.gain, slip * (chase > 0.4 ? 0.12 : 0.4));
      to(rain.gain, 0.34 * chase, 0.3);
      sirens.forEach((g, i) => to(g.gain, (i ? 0.1 : 0.14) * during(t, 0.6, 0.98, 1.1, 1.5), 0.3));
      // The calculator and the week are indoors: hardly any wind, but keys and tasks can be heard.
      to(wind.gain, 0.32 * (1 - chase) * (1 - 0.88 * during(t, 1.5, 1.62, 3.34, 3.5)) * (0.7 + 0.3 * soft(t, 3.4, 3.8)), 0.3);
      const keys = TYPED.filter(([at]) => t >= at).length;
      if (keys > pressed && t < 2) knock(2600, 0.5, 0.05);
      pressed = keys;
      const tasks = landedAt(t);
      if (tasks > landed && t < 3.1) knock(240 + Math.random() * 160, 0.8, 0.11);
      landed = tasks;
      const up = t > 4.19;
      if (up && !tossed && t < 4.45) ring();
      tossed = up;
    },
    stop() {
      void ctx.close();
    },
  };
}
export type Sound = ReturnType<typeof createSound>;
