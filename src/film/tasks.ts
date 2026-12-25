/** The sample week of PrepTime, from `web/lib/demoWeek.ts` in its repository: name, first and last hour, colour. */
type Hue = keyof typeof HUES;
export type Task = [name: string, from: number, to: number, hue: Hue];

/** The task colours of the app. */
export const HUES = {
  cyan: '#06b6d4', green: '#22c55e', red: '#ef4444', orange: '#f97316', pink: '#ec4899', purple: '#a855f7', blue: '#3b82f6',
  fuchsia: '#d946ef', violet: '#8b5cf6', slate: '#64748b',
};

/** Monday to Sunday. */
export const WEEK: Task[][] = [
  [
    ['Morning Workout', 7, 8, 'cyan'], ['Breakfast', 8, 8.5, 'green'], ['Deep Work - Coding', 9, 12, 'red'],
    ['Lunch Break', 12, 13, 'green'], ['Meetings', 14, 16, 'orange'], ['Email & Admin', 16, 17, 'orange'], ['Dinner', 18, 19, 'green'],
    ['Evening Reading', 20, 21.5, 'pink'], ['Wind Down', 21.5, 23, 'pink'],
  ],
  [
    ['Morning Workout', 7, 8, 'cyan'], ['Breakfast', 8, 8.5, 'green'], ['Study Session', 9, 11, 'purple'],
    ['Project Work', 11, 13, 'red'], ['Lunch', 13, 14, 'green'], ['Client Calls', 15, 17, 'orange'], ['Creative Work', 17, 18.5, 'red'],
    ['Dinner', 18.5, 19.5, 'green'], ['Hobby Time', 20, 22, 'blue'], ['Relax', 22, 23, 'pink'],
  ],
  [
    ['Gym', 7, 8.5, 'cyan'], ['Breakfast', 8.5, 9, 'green'], ['Deep Focus', 9, 12, 'fuchsia'], ['Lunch', 12, 13, 'green'],
    ['Team Sync', 14, 15, 'orange'], ['Creative Work', 15, 17, 'red'], ['Planning', 17, 18, 'orange'], ['Dinner', 18, 19, 'green'],
    ['Learning', 19.5, 21, 'purple'], ['TV Time', 21, 23, 'pink'],
  ],
  [
    ['Morning Run', 7, 8, 'cyan'], ['Breakfast', 8, 8.5, 'green'], ['Learning Time', 9, 11, 'purple'], ['Development', 11, 13, 'red'],
    ['Lunch Break', 13, 14, 'green'], ['Planning', 14, 16, 'orange'], ['Code Review', 16, 17.5, 'red'], ['Dinner', 18, 19, 'green'],
    ['Side Project', 19.5, 21.5, 'blue'], ['Chill Time', 21.5, 23, 'pink'],
  ],
  [
    ['Workout', 7, 8, 'cyan'], ['Breakfast', 8, 8.5, 'green'], ['Focus Block', 9, 12, 'fuchsia'], ['Lunch', 12, 13, 'green'],
    ['Review & Wrap-up', 14, 16, 'orange'], ['Team Happy Hour', 17, 18.5, 'violet'], ['Dinner', 19, 20, 'green'],
    ['Movie Night', 20.5, 23, 'pink'],
  ],
  [
    ['Morning Yoga', 8, 9, 'cyan'], ['Brunch', 10, 11, 'green'], ['Personal Project', 11.5, 14, 'blue'], ['Lunch', 14, 15, 'green'],
    ['Errands', 15.5, 17, 'slate'], ['Dinner Prep', 17.5, 18.5, 'slate'], ['Dinner', 18.5, 19.5, 'green'],
    ['Social Time', 20, 22, 'violet'], ['Wind Down', 22, 23, 'pink'],
  ],
  [
    ['Light Exercise', 9, 10, 'cyan'], ['Breakfast', 10, 10.5, 'green'], ['Reading', 11, 13, 'purple'], ['Lunch', 13, 14, 'green'],
    ['Meal Prep', 14.5, 16.5, 'slate'], ['Planning Week', 17, 18, 'orange'], ['Dinner', 18.5, 19.5, 'green'],
    ['Family Time', 20, 21.5, 'violet'], ['Relax', 21.5, 23, 'pink'],
  ],
];

/** Hours that the board shows, and the day that is today on it. */
export const FIRST_HOUR = 6;
export const LAST_HOUR = 23;
export const TODAY = 4;
export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** The date of the first Monday; the weeks after it carry on from there. */
export const FIRST_DAY = new Date(2026, 11, 21);
