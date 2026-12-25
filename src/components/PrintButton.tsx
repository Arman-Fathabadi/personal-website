'use client';

import film from '@/film/Film.module.css';

export default function PrintButton() {
  return (
    <button type="button" className={film.button} onClick={() => window.print()}>
      Print this page
    </button>
  );
}
