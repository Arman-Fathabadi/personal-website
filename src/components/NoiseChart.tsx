'use client';

import { useState } from 'react';
import { errors, noise } from '@/data/thesis';
import styles from '@/app/thesis/thesis.module.css';

const MAX = errors[errors.length - 1];
const [LOW, HIGH] = [0.6, 0.85];
const left = (error: number) => (error / MAX) * 100;
const top = (share: number) => ((HIGH - share) / (HIGH - LOW)) * 100;
const percent = (share: number) => `${(share * 100).toFixed(1)}%`;
const layers = (n: number) => `${n} ${n === 1 ? 'layer' : 'layers'}`;

/** How much of the best cut is left as a quantum computer makes more mistakes. */
export default function NoiseChart() {
  const [at, setAt] = useState(errors.indexOf(2));
  const winner = noise.reduce((a, b) => (b.share[at] > a.share[at] ? b : a));

  const point = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const error = ((e.clientX - box.left) / box.width) * MAX;
    setAt(errors.reduce((near, x, i) => (Math.abs(x - error) < Math.abs(errors[near] - error) ? i : near), 0));
  };
  const key = (e: React.KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, Home: -errors.length, End: errors.length }[e.key];
    if (!step) return;
    e.preventDefault();
    setAt(Math.min(errors.length - 1, Math.max(0, at + step)));
  };

  return (
    <figure className={styles.chart}>
      <p className={styles.readout} aria-live="polite">
        At {errors[at]}% errors, {layers(winner.layers)} {winner.layers === 1 ? 'does' : 'do'} best
      </p>
      <ul className={styles.legend}>
        {noise.map((n) => (
          <li key={n.layers} data-layers={n.layers}>
            <strong>{percent(n.share[at])}</strong> {layers(n.layers)}
          </li>
        ))}
      </ul>
      <div className={styles.frame}>
        {[0.6, 0.7, 0.8].map((y) => (
          <span key={y} className={styles.level} style={{ top: `${top(y)}%` }}>
            {y * 100}%
          </span>
        ))}
        <div
          className={styles.plot}
          role="slider"
          tabIndex={0}
          aria-label="Errors per operation on two qubits"
          aria-valuemin={0}
          aria-valuemax={MAX}
          aria-valuenow={errors[at]}
          aria-valuetext={`${errors[at]}%: ${noise.map((n) => `${layers(n.layers)} ${percent(n.share[at])}`).join(', ')}`}
          onPointerMove={point}
          onPointerDown={point}
          onKeyDown={key}
        >
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {noise.map((n) => (
              <polyline key={n.layers} data-layers={n.layers} points={n.share.map((s, i) => `${left(errors[i])},${top(s)}`).join(' ')} />
            ))}
          </svg>
          <span className={styles.hair} style={{ left: `${left(errors[at])}%` }} />
          {noise.map((n) => (
            <span key={n.layers} data-layers={n.layers} className={styles.dot} style={{ left: `${left(errors[at])}%`, top: `${top(n.share[at])}%` }} />
          ))}
        </div>
        {[0, 2, 4, 6, 8, 10].map((x) => (
          <span key={x} className={styles.tick} style={{ left: `${left(x)}%` }}>
            {x}%
          </span>
        ))}
      </div>
      <figcaption>
        <p>
          Average cut as a share of the best one, on the network with six pins, against the errors per operation on two qubits. Simulated with
          Qiskit Aer, 2,048 readings for each of three seeds. Every point with errors also misreads 2% of the results.
        </p>
        <details>
          <summary>All the numbers</summary>
          <table>
            <thead>
              <tr>
                <th scope="col">Errors</th>
                {noise.map((n) => (
                  <th key={n.layers} scope="col">
                    {layers(n.layers)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {errors.map((x, i) => (
                <tr key={x}>
                  <th scope="row">{x}%</th>
                  {noise.map((n) => (
                    <td key={n.layers}>{percent(n.share[i])}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </figcaption>
    </figure>
  );
}
