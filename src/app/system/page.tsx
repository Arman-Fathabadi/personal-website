import type { Metadata } from 'next';
import CarCredit from '@/components/CarCredit';
import ContactForm from '@/components/ContactForm';
import Header from '@/components/Header';
import page from '@/components/Page.module.css';
import film from '@/film/Film.module.css';
import styles from './system.module.css';

export const metadata: Metadata = {
  title: 'Design system | Arman Fathabadi',
  robots: { index: false, follow: false },
};

const colors = [
  { name: 'Dusk', token: '--dusk', on: '--salt', use: 'Text on sunset, amber and salt' },
  { name: 'Salt', token: '--salt', on: '--dusk', use: 'Text on dark scenes, the letter panel' },
  { name: 'Ember', token: '--ember', on: '--salt', use: 'The letters and main buttons' },
  { name: 'Amber', token: '--amber', on: '--dusk', use: 'Behind the words about me' },
  { name: 'Midnight', token: '--midnight', on: '--salt', use: 'FatalChase' },
  { name: 'Sky', token: '--sky', on: '--ink', use: 'Scientific Calculator' },
  { name: 'Key', token: '--key', on: '--ink', use: 'Its main button' },
  ...(process.env.THESIS ? [{ name: 'Mat', token: '--mat', on: '--salt', use: 'The thesis' }] : []),
  { name: 'Board', token: '--board', on: '--ink', use: 'PrepTime' },
  { name: 'Today', token: '--today', on: '#fff', use: 'Its main button' },
  { name: 'Noon', token: '--noon', on: '#fff', use: 'Budget Wizer' },
  { name: 'Ink', token: '--ink', on: '#fff', use: 'Text on sky, key and board' },
  { name: 'Stop', token: '--stop', on: '#fff', use: 'Error messages, nothing else' },
];

const scenes = [
  [0, 'Opening, sunset'],
  [1, 'FatalChase, midnight'],
  [2, 'Scientific Calculator, daylight'],
  [3, 'PrepTime, afternoon'],
  [4, 'Budget Wizer, noon'],
  [5, 'About, golden hour'],
  [7, 'Contact, sunrise'],
] as const;

const rules = [
  'The camera is the only big effect. Text never slides, bounces or fades in by itself.',
  'Every project has a scene made from the project itself, and its page takes a colour from it.',
  'Text shows only while the camera rests, in one corner, over a calm part of the picture.',
  'Rounded corners mean you can press it or type in it. Everything else is square.',
  'The very wide headings name things. Sentences use the narrower ones.',
  'Whatever 3D shows also exists as a picture and as words.',
];

export default function SystemPage() {
  return (
    <>
      <Header />
      <main id="main" className={styles.main}>
        <h1 className={page.heading}>Design system</h1>
        <p className={`${page.large} ${styles.lead}`}>
          One shot through seven scenes. These are the parts this site is made of, shown with their live values.
        </p>

        <h2 className={page.subheading}>Colour</h2>
        <ul className={styles.colors}>
          {colors.map((c) => (
            <li key={c.token} style={{ background: `var(${c.token})`, color: c.on.startsWith('--') ? `var(${c.on})` : c.on }}>
              <strong>{c.name}</strong>
              <span>{c.use}</span>
            </li>
          ))}
        </ul>

        <h2 className={page.subheading}>Scenes</h2>
        <ul className={styles.scenes}>
          {scenes.map(([stop, name]) => (
            <li key={name}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/film/still-${stop}-wide.webp?v=${process.env.FILM_EDITION}`} alt="" width={1600} height={1000} loading="lazy" />
              {name}
            </li>
          ))}
        </ul>
        <CarCredit />

        <h2 className={page.subheading}>Type</h2>
        <dl className={styles.type}>
          <div>
            <dt>Names and page headings: Anybody, 850 weight, 150% width</dt>
            <dd className={page.heading}>FatalChase</dd>
          </div>
          <div>
            <dt>Statements: Anybody, 700 weight, 100% width</dt>
            <dd className={page.opener}>I wanted a game about the feeling of speed.</dd>
          </div>
          <div>
            <dt>Section headings: the same, smaller</dt>
            <dd className={page.subheading}>The hard part</dd>
          </div>
          <div>
            <dt>Introductions: Atkinson Hyperlegible Next</dt>
            <dd className={page.large}>I started programming in high school.</dd>
          </div>
          <div>
            <dt>Text: Atkinson Hyperlegible Next, 18 pixels, lines up to 40rem</dt>
            <dd className={styles.text}>
              A typeface made by the Braille Institute so that similar letters are hard to mix up.
            </dd>
          </div>
        </dl>

        <h2 className={page.subheading}>Buttons and links</h2>
        <div className={styles.buttons}>
          <div className={styles.light}>
            <button type="button" className={film.button}>
              See my work
            </button>
            <button type="button" className={film.link}>
              Write to me
            </button>
          </div>
          <div className={styles.dark}>
            <button type="button" className={film.button}>
              How I built it
            </button>
            <button type="button" className={film.link}>
              Source code
            </button>
          </div>
        </div>
        <p className={styles.note}>
          Every button is at least 48 pixels high. Tab to one to see the double focus ring, which shows on any sky.
        </p>

        <h2 className={page.subheading}>Form</h2>
        <p className={styles.note}>
          Press the button with the fields empty to see the error messages. Filled in, it opens your email app.
        </p>
        <div className={page.letter}>
          <ContactForm />
        </div>

        <h2 className={page.subheading}>Rules</h2>
        <ul className={styles.rules}>
          {rules.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </main>
    </>
  );
}
