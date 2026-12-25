import type { Metadata } from 'next';
import Link from 'next/link';
import CarCredit from '@/components/CarCredit';
import Header from '@/components/Header';
import page from '@/components/Page.module.css';
import PrintButton from '@/components/PrintButton';
import { jobs, skills } from '@/data/life';
import { projects } from '@/data/projects';
import { site } from '@/data/site';
import { thesis } from '@/data/thesis';
import styles from './glance.module.css';

const title = 'Arman Fathabadi at a glance';
const description = 'Projects, experience, skills and contact details of Arman Fathabadi on one page that you can print.';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/at-a-glance/' },
  openGraph: { type: 'profile', title, description, images: [{ url: `/share/home.jpg?v=${process.env.SHARE_EDITION}`, width: 1200, height: 630, alt: '' }] },
};

/** Each project keeps the colour of its scene. */
const SKIES = { 1: page.night, 2: page.sky, 3: page.board, 4: page.noon };

/** What an address looks like on paper. */
const bare = (url: string) => url.replace(/^https:\/\/(www\.)?|\/$/g, '');

export default function Glance() {
  return (
    <>
      <Header />
      <main id="main" className={styles.sheet}>
        <div className={styles.intro}>
          <h1 className={page.heading}>Arman Fathabadi</h1>
          <p className={page.large}>
            Computer science student at Toronto Metropolitan University, looking for a {site.internshipTerm} internship.
          </p>
          <address className={styles.contact}>
            <a href={`mailto:${site.email}`}>{site.email}</a>
            <a href={site.github}>{bare(site.github)}</a>
            <a href={site.linkedin}>{bare(site.linkedin)}</a>
          </address>
          <PrintButton />
        </div>

        <h2 className="sr-only">Projects</h2>
        {projects.map((p) => (
          <article key={p.slug} className={`${styles.band} ${SKIES[p.stop]}`}>
            <h3 className={styles.name}>
              <Link href={`/projects/${p.slug}/`}>{p.name}</Link>
            </h3>
            <div className={styles.what}>
              <p>{p.facts}</p>
              <p className={styles.links}>
                <Link href={`/projects/${p.slug}/`}>How I built it</Link>
                {p.demo && <a href={p.demo}>Try it live</a>}
                {p.source && <a href={p.source}>Source code</a>}
              </p>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/film/glance-${p.stop}.webp?v=${process.env.FILM_EDITION}`} alt="" width={800} height={400} />
          </article>
        ))}

        {process.env.THESIS && (
          <article className={`${styles.band} ${styles.mat}`}>
            <h2 className={styles.name}>
              <Link href="/thesis/">Thesis</Link>
            </h2>
            <div className={styles.what}>
              <p>How deep should a quantum circuit be when every step can go wrong? Simulated in Python with Qiskit, 2026 to 2027.</p>
              <p className={styles.links}>
                <Link href="/thesis/">Try the puzzle</Link>
                <a href={thesis.source}>Source code</a>
              </p>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/film/glance-5.webp?v=${process.env.FILM_EDITION}`} alt="" width={800} height={400} />
          </article>
        )}

        <div className={styles.rest}>
          <section>
            <h2 className={page.subheading}>Experience</h2>
            {jobs.filter((job) => !job.more).map((job) => (
              <article key={job.role} className={styles.job}>
                <h3>{job.role}</h3>
                <p>
                  {job.place}, {job.when}
                </p>
                <ul>
                  {job.did.map((d) => (
                    <li key={d}>{d}</li>
                  ))}
                </ul>
              </article>
            ))}
          </section>
          <section>
            <h2 className={page.subheading}>Skills</h2>
            <dl className={styles.skills}>
              {skills.map(([name, list]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{list}</dd>
                </div>
              ))}
            </dl>
          </section>
          <CarCredit />
        </div>
      </main>
    </>
  );
}
