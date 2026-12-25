/**
 * The face of the calculator, laid out like the Java app: the same keys in the same rows. Centimetres from the middle,
 * x to the right and z towards the person using it. `art/apps.cjs` draws the lettering from the same list.
 */
export type Key = { label: string; kind: 'menu' | 'number' | 'operator' | 'function' | 'more'; x: number; z: number; w: number; d: number };

export const FACE = { w: 12.4, d: 21, high: 1.5 };
export const DISPLAY = { z: -7.12, w: 11, d: 2.7 };

const ROWS: [kind: Key['kind'], depth: number, labels: string[]][] = [
  ['menu', 0.95, ['DEL', 'AC', 'Light', 'History']],
  ['number', 1.62, ['7', '8', '9', '+']],
  ['number', 1.62, ['4', '5', '6', '−']],
  ['number', 1.62, ['1', '2', '3', '×']],
  ['number', 1.62, ['0', '.', '=', '÷']],
  ['function', 1.2, ['sin', 'cos', 'tan', 'log']],
  ['function', 1.2, ['√', 'x^y', 'π', 'e']],
  ['more', 0.86, ['sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh']],
  ['more', 0.86, ['ln', 'log_2', 'log_b', 'n!', 'nPr', 'nCr']],
  ['more', 0.86, ['Matrix', 'Complex', 'Convert', 'mod', 'abs', 'ceil']],
  // The app leaves the last three places of this row empty and takes x, y and brackets from the keyboard.
  ['more', 0.86, ['floor', 'Deg', 'Graph', 'x', 'y', '( )']],
];

export const KEYS: Key[] = [];
let z = -FACE.d / 2 + 0.7;
for (const [kind, d, labels] of ROWS) {
  const gap = kind === 'more' ? 0.26 : 0.34;
  const w = (DISPLAY.w - gap * (labels.length - 1)) / labels.length;
  labels.forEach((label, i) => {
    KEYS.push({ label, kind: '+−×÷='.includes(label) ? 'operator' : kind, x: -DISPLAY.w / 2 + w / 2 + i * (w + gap), z: z + d / 2, w, d });
  });
  z += d + (kind === 'menu' ? DISPLAY.d + 0.75 : gap);
}

/** What the display says while the film types, and which key has just been pressed. */
export const TYPED: [t: number, key: string, says: string][] = [
  [1.655, 'sin', 'sin('],
  [1.7, 'x', 'sin(x)'],
  [1.745, 'Graph', 'sin(x)'],
  [1.8, '×', 'sin(x) ×'],
  [1.828, 'cos', 'sin(x) × cos('],
  [1.856, 'y', 'sin(x) × cos(y)'],
];
