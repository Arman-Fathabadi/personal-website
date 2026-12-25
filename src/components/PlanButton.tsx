'use client';

import { useState } from 'react';
import { useFilm } from '@/film/Film';
import { WEEK } from '@/film/tasks';
import styles from '@/film/Film.module.css';

const TASKS = WEEK.flat().length * 3;

/** Fills the three weeks behind the first one, like the button of the same name in PrepTime. Pressed again, it takes them back. */
export default function PlanButton() {
  const film = useFilm();
  const [planned, setPlanned] = useState(false);
  return (
    <div className={`${styles.live} ${styles.plan}`}>
      <button
        type="button"
        className={styles.planButton}
        onClick={() => {
          film.plan(!planned);
          setPlanned(!planned);
        }}
      >
        <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          {planned ? <path d="M4 8h8a4.5 4.5 0 0 1 0 9H8M7 4 3 8l4 4" /> : <path d="m3 17 9-9M10.5 6.5l3 3M15 2v3M13.5 3.5h3M17 9v2.4M15.8 10.2h2.4M7 3v2.4M5.8 4.2h2.4" />}
        </svg>
        {planned ? 'Undo' : 'Plan three weeks'}
      </button>
      <p role="status">{planned ? `${TASKS} tasks planned` : ''}</p>
    </div>
  );
}
