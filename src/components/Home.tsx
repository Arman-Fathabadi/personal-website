import Link from 'next/link';
import { jobs, skills } from '@/data/life';
import { projects } from '@/data/projects';
import { site } from '@/data/site';
import Film from '@/film/Film';
import film from '@/film/Film.module.css';
import CarCredit from './CarCredit';
import ContactForm from './ContactForm';
import GraphBox from './GraphBox';
import Header from './Header';
import page from './Page.module.css';
import PlanButton from './PlanButton';
import Still from './Still';

const SCENES = { 1: film.chase, 2: film.graph, 3: film.week, 4: film.coins };

export default function Home() {
  return (
    <Film>
      <Header home="" />
      <main id="main">
        <section data-stop="0" className={`${film.stop} ${film.opening}`}>
          <div className={film.pin}>
            <Still stop={0} eager />
            <div data-words className={film.words}>
              <h1 className={film.lede}>
                <span className="sr-only">Arman Fathabadi. </span>I build games, apps and tools
              </h1>
              <p className={film.body}>
                Computer science student at Toronto Metropolitan University, looking for a {site.internshipTerm}{' '}
                internship.
              </p>
              <div className={film.actions}>
                <a href="#work" className={film.button}>
                  See my work
                </a>
                <Link href="/at-a-glance/" className={film.link}>
                  At a glance
                </Link>
              </div>
            </div>
          </div>
        </section>

        {projects.map((p, i) => (
          <section
            key={p.slug}
            id={i === 0 ? 'work' : p.slug}
            data-stop={p.stop}
            className={`${film.stop} ${SCENES[p.stop]}`}
            aria-labelledby={`${p.slug}-title`}
          >
            <div className={film.pin}>
              <Still stop={p.stop} />
              <div data-words className={film.words}>
                <h2 id={`${p.slug}-title`} className={film.title}>
                  {p.name}
                </h2>
                <p className={film.body}>
                  <span className={film.full}>{p.summary}</span>
                  <span className={film.brief}>{p.brief}</span>
                </p>
                {p.stop === 1 && (
                  <p className={`${film.body} ${film.quiet} ${film.steer}`}>
                    <span className={film.mouse}>Move your mouse or use the left and right arrow keys to steer.</span>
                    <span className={film.touch}>Slide your finger sideways to steer.</span>
                  </p>
                )}
                {p.stop === 2 && <GraphBox />}
                {p.stop === 3 && <PlanButton />}
                <div className={film.actions}>
                  <Link href={`/projects/${p.slug}`} className={film.button}>
                    How I built it
                  </Link>
                  {p.demo && (
                    <a href={p.demo} className={film.link}>
                      Try it live
                    </a>
                  )}
                  {p.source && (
                    <a href={p.source} className={film.link}>
                      Source code
                    </a>
                  )}
                </div>
              </div>
            </div>
          </section>
        ))}

        <section id="about" data-stop="5" className={`${film.stop} ${film.about}`} aria-labelledby="about-title">
          <div className={film.pin}>
            <Still stop={5} />
            <span role="img" aria-label="Arman Fathabadi in a quilted jacket, in front of a low sun" className="sr-only" />
            <div data-words className={film.words}>
              <h2 id="about-title" className={film.title}>
                About me
              </h2>
              <p className={page.large}>
                I’m Arman. I started programming in high school, and now I study computer science at Toronto Metropolitan
                University.
              </p>
              <p className={film.body}>
                I like building things people can use right away: a game you can feel, a calculator you can trust, a budget
                that a whole family shares.
                <span className={film.full}> I care about making them accessible to everyone and solid underneath.</span>
              </p>
            </div>
          </div>
        </section>

        {/* The sun goes down while this scrolls by, and comes up again on the empty stretch after it. */}
        <section data-stop="6" data-until="6.35" className={film.evening} aria-labelledby="experience">
          <div data-text className={`${page.section} ${film.night}`}>
            <h2 id="experience" className={page.heading}>
              Experience
            </h2>
            {jobs.map((job) => (
              <article key={job.role} className={page.job}>
                <div>
                  <h3 className={page.subheading}>{job.role}</h3>
                  <p>{job.place}</p>
                  <p>{job.when}</p>
                </div>
                <ul>
                  {job.did.map((d) => (
                    <li key={d}>{d}</li>
                  ))}
                  {job.more && (
                    <li>
                      <Link href={job.more.href} className={page.inline}>
                        {job.more.text}
                      </Link>
                    </li>
                  )}
                </ul>
              </article>
            ))}
            <h2 className={`${page.heading} ${page.second}`}>Skills</h2>
            <dl className={page.skills}>
              {skills.map(([name, list]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{list}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section id="contact" data-stop="7" className={film.contact} aria-labelledby="contact-title">
          <Still stop={7} />
          <div data-tone data-words className={page.letter}>
            <h2 id="contact-title" className={page.heading}>
              Write to me
            </h2>
            <p>I’m looking for a {site.internshipTerm} internship, and I’m happy to answer questions about my work.</p>
            <ContactForm />
          </div>
          <footer className={page.links}>
            <a href={`mailto:${site.email}`}>{site.email}</a>
            <a href={site.github}>GitHub</a>
            <a href={site.linkedin}>LinkedIn</a>
            <CarCredit />
          </footer>
        </section>
      </main>
    </Film>
  );
}
