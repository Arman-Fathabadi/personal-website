// Draws the face of the coin as heights (white = high): `node prints.cjs anybody.woff2 out_folder` writes coin.png.
const { chromium } = require('playwright');
const fs = require('fs');
const [, , font, out] = process.argv;

const page = (body, w, h) => `<style>
@font-face{font-family:A;src:url(data:font/woff2;base64,${fs.readFileSync(font).toString('base64')});font-weight:100 900;font-stretch:50% 150%}
*{margin:0;box-sizing:border-box}body{background:#000;color:#fff;width:${w}px;height:${h}px;font-family:A}</style>${body}`;

(async () => {
  const browser = await chromium.launch();
  const shot = async (body, w, h, name) => {
    const p = await browser.newPage({ viewport: { width: w, height: h } });
    await p.setContent(page(body, w, h));
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: `${out}/${name}.png` });
    await p.close();
  };
  const ring = 'BUDGET WIZER   •   EVERY COIN COUNTS   •   ';
  const beads = Array.from({ length: 96 }, (_, i) => {
    const a = (i / 96) * Math.PI * 2;
    return `<circle cx="${512 + 452 * Math.cos(a)}" cy="${512 + 452 * Math.sin(a)}" r="8.5" fill="#bbb"/>`;
  }).join('');
  const rays = Array.from({ length: 72 }, (_, i) => `<path d="M512 512L512 212" stroke="#4c4c4c" stroke-width="3" transform="rotate(${i * 5} 512 512)"/>`).join('');
  const bars = [[-150, 110], [-75, 175], [0, 250], [75, 340]].map(([x, h]) => `<rect x="${512 + x}" y="${682 - h}" width="58" height="${h}" rx="5" fill="#d8d8d8"/>`).join('');
  await shot(
    `<svg width="1024" height="1024" viewBox="0 0 1024 1024"><rect width="1024" height="1024" fill="#333"/>
    <circle cx="512" cy="512" r="506" fill="#fff"/><circle cx="512" cy="512" r="472" fill="#333"/>${beads}
    <circle cx="512" cy="512" r="300" fill="none" stroke="#999" stroke-width="7"/>${rays}<circle cx="512" cy="512" r="232" fill="#3a3a3a"/>
    ${bars}<path d="M340 700H700" stroke="#d8d8d8" stroke-width="16" stroke-linecap="round"/>
    <path id="c" d="M512 164a348 348 0 1 1-.1 0" fill="none"/>
    <text transform="rotate(-70 512 512)" font-size="78" font-weight="800" fill="#e6e6e6" style="font-stretch:112%;white-space:pre" textLength="2170" lengthAdjust="spacing"><textPath href="#c">${ring}</textPath></text></svg>`,
    1024, 1024, 'coin',
  );
  await browser.close();
})();
