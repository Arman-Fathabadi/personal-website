// Draws the pictures of the two app scenes from the lists the film uses: `node apps.cjs fonts_folder out_folder`.
// The fonts folder holds atkinson.woff2 (Atkinson Hyperlegible Next) and geist.woff2 (Geist), both from Google Fonts.
// keys.png: lettering of the calculator and the numbers on its paper. week.png: lettering of the calendar. White is ink.
// window.png: sunlight through a window with a plant in front of it.
const { chromium } = require('playwright');
const fs = require('fs');
const { DISPLAY, FACE, KEYS } = require('../src/film/keys.ts');
const { DAYS, FIRST_DAY, FIRST_HOUR, LAST_HOUR, WEEK } = require('../src/film/tasks.ts');
const [, , fonts, out] = process.argv;

const face = (name, file) =>
  `@font-face{font-family:${name};src:url(data:font/woff2;base64,${fs.readFileSync(`${fonts}/${file}.woff2`).toString('base64')});font-weight:100 900}`;
const page = (body, w, h) => `<style>${face('K', 'atkinson')}${face('G', 'geist')}
*{margin:0;box-sizing:border-box}body{background:#000;color:#fff;width:${w}px;height:${h}px;position:relative;overflow:hidden}div{position:absolute}</style>${body}`;

// Pixels per centimetre of the calculator, and per unit of the calendar. Same numbers as in calculator.ts and week.ts.
const CM = 2048 / FACE.d;
const COLUMN = 250;
const HOUR = 91;

const sizes = { menu: 42, number: 88, operator: 100, function: 58, more: 37 };
const pretty = (label) => label.replace(/\^(\w)/, '<sup>$1</sup>').replace(/_(\w)/, '<sub>$1</sub>').replace('n!', '<i>n</i>!');
const keys = KEYS.map(
  (k) => `<div style="left:${(k.x + FACE.w / 2 - k.w / 2) * CM}px;top:${(k.z + FACE.d / 2 - k.d / 2) * CM}px;width:${k.w * CM}px;height:${k.d * CM}px;
  display:grid;place-items:center;font:600 ${k.label === 'History' ? 40 : sizes[k.kind]}px/1 K"><span style="white-space:nowrap">${pretty(k.label)}</span></div>`,
).join('');
const numbers = [-6, -4, -2, 2, 4, 6]
  .map((n, i) => `<div style="left:1400px;top:${i * 128}px;width:192px;height:128px;display:grid;place-items:center;font:500 84px/1 K">${String(n).replace('-', '−')}</div>`)
  .join('');

const clock = (h) => `${((Math.floor(h) + 11) % 12) + 1}${h % 1 ? ':30' : ''}`;
const cards = WEEK.flatMap((day, d) =>
  day.map(([name, from, to]) => {
    const high = (to - from) * HOUR;
    return `<div style="left:${d * COLUMN}px;top:${(from - FIRST_HOUR) * HOUR}px;width:${COLUMN}px;height:${high}px;padding:${high < 60 ? 6 : 12}px 14px 0 24px;font:600 29px/1.04 G;letter-spacing:-.01em">
    ${name}${to - from >= 1.5 ? `<p style="font:500 23px/1.35 G;opacity:.72;margin-top:3px">${clock(from)} – ${clock(to)}</p>` : ''}</div>`;
  }),
).join('');
const hours = Array.from({ length: LAST_HOUR - FIRST_HOUR + 1 }, (_, i) => {
  const h = FIRST_HOUR + i;
  return `<div style="left:1760px;top:${i * 80}px;width:280px;height:80px;display:flex;align-items:center;justify-content:flex-end;padding-right:14px;font:500 34px/1 G">${clock(h)} ${h < 12 ? 'AM' : 'PM'}</div>`;
}).join('');
const dates = Array.from({ length: 28 }, (_, i) => {
  const date = new Date(FIRST_DAY);
  date.setDate(date.getDate() + i);
  return `<div style="left:${(i % 7) * COLUMN}px;top:${1560 + Math.floor(i / 7) * 120}px;width:125px;height:120px;display:grid;place-items:center;font:500 44px/1 G">${DAYS[i % 7]}</div>
  <div style="left:${(i % 7) * COLUMN + 125}px;top:${1560 + Math.floor(i / 7) * 120}px;width:125px;height:120px;display:grid;place-items:center;font:600 62px/1 G;letter-spacing:-.02em">${date.getDate()}</div>`;
}).join('');

// Sash window, two by three panes, and a plant on the sill. Blurred, because the sun is not a point.
const leaf = (x, y, long, turn) => `<path d="M0 0C${long * 0.18} ${-long * 0.34} ${long * 0.62} ${-long * 0.3} ${long} 0C${long * 0.62} ${long * 0.24} ${long * 0.18} ${long * 0.26} 0 0" transform="translate(${x} ${y}) rotate(${turn})"/>`;
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const twig = (x, y, turn, count, long) =>
  Array.from({ length: count }, (_, i) => {
    const a = (turn * Math.PI) / 180;
    const [px, py] = [x + Math.cos(a) * i * 34, y + Math.sin(a) * i * 34 + i * i * 1.6];
    return leaf(px, py, long * (0.75 + rnd() * 0.5), turn + (i % 2 ? 48 : -48) + rnd() * 24 - 12);
  }).join('');
const panes = [0, 1, 2].flatMap((j) => [0, 1].map((i) => `<rect x="${172 + i * 348}" y="${92 + j * 284}" width="332" height="268"/>`)).join('');
const windowLight = `<svg width="1024" height="1024"><defs><filter id="a" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="7"/></filter>
  <filter id="b" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="11"/></filter></defs>
  <g fill="#fff" filter="url(#a)">${panes}</g>
  <g fill="#000" fill-opacity=".86" filter="url(#b)">${twig(905, 930, -128, 11, 118)}${twig(930, 700, -152, 7, 104)}${twig(860, 960, -168, 8, 96)}${twig(930, 420, 170, 4, 84)}</g></svg>`;

(async () => {
  const browser = await chromium.launch();
  const shot = async (body, w, h, name) => {
    const p = await browser.newPage({ viewport: { width: w, height: h } });
    await p.setContent(page(body, w, h));
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: `${out}/${name}.png` });
    await p.close();
  };
  await shot(keys + numbers, 2048, 2048, 'keys');
  await shot(cards + hours + dates, 2048, 2048, 'week');
  await shot(windowLight, 1024, 1024, 'window');
  await browser.close();
  console.log(DISPLAY);
})();
