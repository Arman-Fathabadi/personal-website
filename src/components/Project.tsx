import Link from 'next/link';
import { site } from '@/data/site';
import { projects, type Project as ProjectData } from '@/data/projects';
import Film from '@/film/Film';
import film from '@/film/Film.module.css';
import CarCredit from './CarCredit';
import GraphBox from './GraphBox';
import Header from './Header';
import page from './Page.module.css';
import PlanButton from './PlanButton';
import Shots from './Shots';
import Still from './Still';

/** The scenes with the silver car, which has to be credited wherever it shows. */
const CAR = [1, 4];

/** Scene and page colour of each project. */
const LOOK = {
  1: { scene: film.chase, page: page.night },
  2: { scene: film.graph, page: page.sky },
  3: { scene: film.week, page: page.board },
  4: { scene: film.coins, page: page.noon },
};

export default function Project({ project }: { project: ProjectData }) {
  const look = LOOK[project.stop];
  const next = projects[(projects.indexOf(project) + 1) % projects.length];
  return (
    <Film>
      <Header light={CAR.includes(project.stop)} />
      <main id="main">
        <section data-stop={project.stop} className={`${film.stop} ${look.scene} ${film.alone}`}>
          <div className={film.pin}>
            <Still stop={project.stop} eager />
            <div data-words className={film.words}>
              <h1 className={film.title}>{project.name}</h1>
              <p className={film.body}>
                {project.kind}, {project.when}
              </p>
              {project.stop === 2 && <GraphBox />}
              {project.stop === 3 && <PlanButton />}
              <div className={film.actions}>
                {project.demo && (
                  <a href={project.demo} className={film.button}>
                    Try it live
                  </a>
                )}
                {project.source && (
                  <a href={project.source} className={project.demo ? film.link : film.button}>
                    Source code
                  </a>
                )}
                {!project.demo && !project.source && (
                  <Link href="/#contact" className={film.button}>
                    Ask me about it
                  </Link>
                )}
              </div>
            </div>
          </div>
        </section>

        <div data-cover className={page.cover}>
          <div data-tone className={`${page.section} ${look.page} ${page.story}`}>
            <p className={page.opener}>{project.why}</p>
            {project.shots && <Shots shots={project.shots} />}
            <section>
              <h2 className={page.subheading}>What I built</h2>
              <ul>
                {project.built.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            </section>
            <section>
              <h2 className={page.subheading}>The hard part</h2>
              <p>{project.hard}</p>
            </section>
            <section>
              <h2 className={page.subheading}>What I learned</h2>
              <p>{project.learned}</p>
            </section>
            <section>
              <h2 className={page.subheading}>Built with</h2>
              <p>{project.tech.join(', ')}</p>
            </section>
          </div>
          <Link href={`/projects/${next.slug}`} className={`${page.next} ${LOOK[next.stop].page}`} data-tone>
            <Still stop={next.stop} className={page.nextScene} />
            <span className={page.nextWords}>
              <span>Next project</span>
              <span className={page.heading}>{next.name}</span>
            </span>
          </Link>
          <footer data-tone className={`${page.ember} ${page.foot}`}>
            <Link href="/#contact">Write to me</Link>
            <Link href="/at-a-glance/">At a glance</Link>
            <a href={site.github}>GitHub</a>
            <a href={site.linkedin}>LinkedIn</a>
            {(CAR.includes(project.stop) || CAR.includes(next.stop)) && <CarCredit />}
          </footer>
        </div>
      </main>
    </Film>
  );
}
