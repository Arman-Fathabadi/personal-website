'use client';

import { useEffect, useState } from 'react';
import { useFilm } from '@/film/Film';
import styles from './PreviewTools.module.css';

const CHOICES = [['', 'Automatic'], ['high', 'High'], ['middle', 'Medium'], ['low', 'Light']];
const NAMES = { high: 'High', middle: 'Medium', low: 'Light' };

/** Readings and the quality choice on the unlinked test page. */
export default function PreviewTools() {
  const film = useFilm();
  const [report, setReport] = useState('Loading the film');
  const [quality, setQuality] = useState('');

  useEffect(() => {
    setQuality(new URLSearchParams(window.location.search).get('quality') ?? '');
    const meter = window.setInterval(() => {
      const real = film.real();
      if (real) setReport(`${NAMES[real.quality]}, ${real.backend}${real.fps ? `, ${Math.round(real.fps)} frames a second` : ''}`);
    }, 1000);
    return () => window.clearInterval(meter);
  }, [film]);

  return (
    <section className={styles.tools} aria-label="Test controls">
      <label>
        Test page. Picture quality
        <select
          value={quality}
          onChange={(e) => {
            // A canvas can't change its graphics engine, so every quality starts afresh.
            const url = new URL(window.location.href);
            if (e.target.value) url.searchParams.set('quality', e.target.value);
            else url.searchParams.delete('quality');
            window.location.href = url.href;
          }}
        >
          {CHOICES.map(([value, label]) => (
            <option key={label} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <span>{report}</span>
    </section>
  );
}
