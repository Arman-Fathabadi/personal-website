import { soft } from './shot';
import { FIRST_HOUR, LAST_HOUR, WEEK } from './tasks';

/** How far the first week has filled up at this moment of the film; the last task lands just before 1. */
export const filledAt = (t: number) => soft(t, 2.52, 2.95) * 1.02;

/** Tasks land from Monday morning to Sunday night, and the days overlap a little. The same as `orderOf` in shots/week.ts. */
const ORDERS = WEEK.flatMap((tasks, day) =>
  tasks.map(([, from, to]) => (day + (0.85 * ((from + to) / 2 - FIRST_HOUR)) / (LAST_HOUR - FIRST_HOUR)) / 7),
);
/** How many of them have touched down. */
export const landedAt = (t: number) => ORDERS.filter((order) => filledAt(t) * 1.3 - order > 0.24).length;
