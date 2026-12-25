'use client';

import { useEffect, useRef, useState } from 'react';
import { ExpressionError, FIRST_GRAPH, parse } from '@/film/expression';
import { useFilm } from '@/film/Film';
import styles from '@/film/Film.module.css';

const EXAMPLES = [
  { name: 'Hills', text: FIRST_GRAPH },
  { name: 'Ripples', text: 'cos(sqrt(x^2 + y^2))' },
  { name: 'Folds', text: 'sin(x * y / 4)' },
  { name: 'Waves', text: 'sin(x + t) + cos(y / 2)' },
];

/** Where visitors type the function that the calculator draws. */
export default function GraphBox() {
  const film = useFilm();
  const [text, setText] = useState(FIRST_GRAPH);
  const [error, setError] = useState('');
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const draw = (value: string) => {
    try {
      const graph = parse(value);
      setError(film.plot(graph) ? '' : 'That has no value anywhere on this paper. Try another function.');
    } catch (e) {
      if (!(e instanceof ExpressionError)) throw e;
      setError(e.message);
    }
  };
  // Draws while you type, but waits for a pause so half-typed functions don't raise errors.
  const change = (value: string) => {
    setText(value);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => draw(value), 700);
  };
  const now = (value: string) => {
    window.clearTimeout(timer.current);
    setText(value);
    draw(value);
  };

  return (
    <form
      className={`${styles.live} ${styles.graphBox}`}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        now(text);
      }}
    >
      <label htmlFor="graph">Your function of x and y</label>
      <input
        id="graph"
        className={styles.input}
        value={text}
        onChange={(e) => change(e.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby="graph-error"
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="go"
      />
      <p id="graph-error" role="status" className={styles.problem}>
        {error}
      </p>
      <div className={styles.examples}>
        {EXAMPLES.map((e) => (
          <button key={e.name} type="button" aria-pressed={text === e.text} onClick={() => now(e.text)}>
            {e.name}
          </button>
        ))}
      </div>
    </form>
  );
}
