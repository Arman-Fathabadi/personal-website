import Image from 'next/image';
import Link from 'next/link';
import { projects } from '@/data/projects';
import { site } from '@/data/site';
import Film from '@/film/Film';
import film from '@/film/Film.module.css';
import CarCredit from './CarCredit';
import ContactForm from './ContactForm';
import GraphBox from './GraphBox';
import Header from './Header';
import page from './Page.module.css';
import Still from './Still';

const SCENES = { 1: film.chase, 2: film.graph, 3: film.week, 4: film.coins };

const jobs = [
  {
    role: 'Dev team member and contributor',
    place: 'Student clubs, Toronto Metropolitan University',
    when: 'September 2023 to now',
    did: [
      'Build interactive prototypes and core gameplay in C# with the Metropolitan Game Studio.',
      'Solve problems with the TMU Algorithms and Coding Club and contribute to its technical workshops.',
    ],
  },
  {
    role: 'Technical Operations Coordinator',
    place: 'Carefree Lodge, long-term care home',
    when: 'June 2022 to August 2024',
    did: [
      'Built an asset tracking system with Python and SQL that made inventory 20% more accurate.',
      'Kept audio and video running for more than 200 residents, with 99% uptime.',
      'Brought the internal site up to WCAG 2.1 accessibility standards and cut complaints by 30%.',
    ],
  },
];

const skills = [
  ['Languages', 'Python, Java, JavaScript and TypeScript, C and C++, C#'],
  ['Frameworks', 'React, Next.js, React Native, Node.js and Express, FastAPI, Zustand'],
  ['Tools', 'Git and GitHub, Docker, AWS, Linux, Unity 6, Unreal Engine, Arduino'],
  ['Data and design', 'SQL, Firebase, REST APIs, MVC, client-server'],
];

/** `real` shows the realistic film; `children` go on top of everything. */
export default function Home({ real, children }: { real?: boolean; children?: React.ReactNode }) {
  return (
    <Film real={real}>
      <Header home="" />
      <main id="main">
        <section data-stop="0" className={`${film.stop} ${film.opening}`}>
          <div className={film.pin}>
            <Still stop={0} eager real={real} />
            <div className={film.words}>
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
                <a href="#contact" className={film.link}>
                  Write to me
                </a>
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
              <Still stop={p.stop} real={real} />
              <div className={film.words}>
                <h2 id={`${p.slug}-title`} className={film.title}>
                  {p.name}
                </h2>
                <p className={film.body}>{p.summary}</p>
                {p.stop === 1 && (
                  <p className={`${film.body} ${film.quiet} ${film.steer}`}>
                    <span className={film.mouse}>Move your mouse or use the left and right arrow keys to steer.</span>
                    <span className={film.touch}>Slide your finger sideways to steer.</span>
                  </p>
                )}
                {p.stop === 2 && <GraphBox />}
                <div className={film.actions}>
                  <Link href={`/projects/${p.slug}`} className={film.button}>
                    How I built it
                  </Link>
                  {p.demo && (
                    <a href={p.demo} className={film.link}>
                      Try it live
                    </a>
                  )}
                  <a href={p.source} className={film.link}>
                    Source code
                  </a>
                </div>
              </div>
            </div>
          </section>
        ))}

        <div data-cover className={page.cover}>
          <section id="about" data-tone className={`${page.section} ${page.amber} ${page.about}`}>
            <div className={page.intro}>
              <h2 className={page.heading}>About me</h2>
              <p className={page.large}>
                I’m Arman. I started programming in high school, and now I study computer science at Toronto
                Metropolitan University.
              </p>
              <p>
                I like building things people can use right away: a game you can feel, a calculator you can trust, a
                budget that a whole family shares. I care about making them accessible to everyone and solid
                underneath.
              </p>
              <p>
                At university I build games with the Metropolitan Game Studio and solve problems with the TMU
                Algorithms and Coding Club.
              </p>
            </div>
            <Image src="/images/arman.webp" alt="Arman Fathabadi" width={900} height={900} className={page.portrait} />
          </section>

          <section data-tone className={`${page.section} ${page.ember}`} aria-labelledby="experience">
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
          </section>
        </div>

        <section id="contact" data-stop="5" className={film.contact} aria-labelledby="contact-title">
          <Still stop={5} real={real} />
          <div data-tone className={page.letter}>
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
            {real && <CarCredit />}
          </footer>
        </section>
      </main>
      {children}
    </Film>
  );
}
