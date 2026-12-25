'use client';

import { useState } from 'react';
import { networks } from '@/data/thesis';
import styles from '@/app/thesis/thesis.module.css';

const NUMBERS = ['no', 'one', 'two', 'three'];

/** The puzzle of the thesis: put the pins on two sides so that as many threads as possible run between them. */
export default function CutMat() {
  const [which, setWhich] = useState(0);
  const { pins, threads, best, answer, quantum } = networks[which];
  const [sides, setSides] = useState(() => pins.map(() => 0));
  const cut = threads.filter(([a, b]) => sides[a] !== sides[b]).length;

  const turn = (pin: number) => setSides(sides.map((s, i) => (i === pin ? 1 - s : s)));
  const open = (n: number) => {
    setWhich(n);
    setSides(networks[n].pins.map(() => 0));
  };

  const strips = [
    { name: 'You', cut, own: true },
    // Every thread is cut in half of all cases.
    { name: 'Coin flip for every pin', cut: threads.length / 2 },
    ...quantum.map((q) => ({ name: `Quantum, ${NUMBERS[q.layers]} ${q.layers === 1 ? 'layer' : 'layers'}`, cut: q.cut })),
    { name: 'Best there is', cut: best },
  ];

  return (
    <div className={styles.game}>
      <div className={styles.mat}>
        <svg viewBox="0 0 600 480" aria-hidden="true">
          {threads.map(([a, b]) => {
            const [x1, y1] = pins[a];
            const [x2, y2] = pins[b];
            const [mx, my] = [(x1 + x2) / 2, (y1 + y2) / 2];
            // Two halves that meet in the middle. A cut lets them spring back and droop.
            return (
              <g key={`${which}-${a}-${b}`} className={sides[a] === sides[b] ? styles.thread : `${styles.thread} ${styles.cut}`}>
                <line x1={x1} y1={y1} x2={mx} y2={my} pathLength={1} style={{ transformOrigin: `${x1}px ${y1}px` }} />
                <line x1={x2} y1={y2} x2={mx} y2={my} pathLength={1} style={{ transformOrigin: `${x2}px ${y2}px` }} />
              </g>
            );
          })}
        </svg>
        {pins.map(([x, y], i) => (
          <button
            key={`${which}-${i}`}
            type="button"
            className={styles.pin}
            style={{ left: `${x / 6}%`, top: `${y / 4.8}%` }}
            aria-label={`Pin ${i + 1}`}
            aria-pressed={sides[i] === 1}
            onClick={() => turn(i)}
          />
        ))}
      </div>

      <div className={styles.score}>
        <p className={styles.count} aria-live="polite">
          {cut} of {threads.length} threads cut{cut === best && '. That is the best cut there is.'}
        </p>
        <dl className={styles.strips}>
          {strips.map((s) => (
            <div key={s.name} className={s.own ? styles.own : undefined}>
              <dt>{s.name}</dt>
              <dd>
                <span style={{ width: `${(s.cut / threads.length) * 100}%` }} />
                {Number.isInteger(s.cut) ? s.cut : s.cut.toFixed(1)}
              </dd>
            </div>
          ))}
        </dl>
        <p className={styles.note}>Coin flips and quantum results are averages of one try. The quantum ones come from a simulator without errors.</p>
        <div className={styles.buttons}>
          {networks.map((n, i) => (
            <button key={n.best} type="button" aria-pressed={i === which} onClick={() => open(i)}>
              {n.pins.length} pins
            </button>
          ))}
          <button type="button" onClick={() => setSides(answer)}>
            Show a best cut
          </button>
        </div>
      </div>
    </div>
  );
}
