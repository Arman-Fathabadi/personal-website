import type { Metadata } from 'next';
import { ButtonLink, buttonClass } from '@/components/ui/Button';
import SiteHeader from '@/components/ui/SiteHeader';
import WidthDemo from './WidthDemo';

export const metadata: Metadata = {
  title: 'Design system | Arman Fathabadi',
  robots: { index: false, follow: false },
};

const colors = [
  { name: 'Haze', token: '--haze', use: 'The page.' },
  { name: 'Headlight', token: '--headlight', use: 'Raised surfaces and the road.' },
  { name: 'Ink', token: '--ink', use: 'Text. 12.2 to 1 on Haze.' },
  { name: 'Slate', token: '--ink-soft', use: 'Secondary text. 5.4 to 1 on Haze.' },
  { name: 'Cobalt', token: '--cobalt', use: 'Links, actions and the line. 5.9 to 1 on Haze.' },
  { name: 'Brake', token: '--brake', use: 'The car and error messages, nothing else. 4.6 to 1 on Haze.' },
];

const steps = [
  { token: '--step-4', use: 'The page headline, once per page', heading: true },
  { token: '--step-3', use: 'Project names', heading: true },
  { token: '--step-2', use: 'Section headings', heading: true },
  { token: '--step-1', use: 'Introductions', heading: false },
  { token: '--step-0', use: 'Body text', heading: false },
];

const rules = [
  'The line is the only decoration. If something else needs decorating, it needs editing.',
  'Movement answers the visitor. Nothing fades or slides in on scroll.',
  'Brake red means the car or an error.',
  'Only things you press or type in have rounded corners.',
  'Numbers appear only where the order matters.',
  'Project images are real screenshots.',
];

export default function SystemPage() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto grid max-w-page gap-section px-gutter pb-section pt-10">
        <div className="max-w-[42rem]">
          <h1 className="heading text-step-3">Design system</h1>
          <p className="mt-6 text-step-1 leading-snug">
            The colors, type, spacing and components this site is built from, shown with the live values.
          </p>
        </div>

        <section aria-labelledby="color">
          <h2 id="color" className="heading text-step-2">
            Color
          </h2>
          <ul className="mt-8 grid grid-cols-2 gap-x-6 gap-y-8 md:grid-cols-3 lg:grid-cols-6">
            {colors.map((c) => (
              <li key={c.token}>
                <div className="h-32 border-2 border-ink" style={{ background: `var(${c.token})` }} />
                <p className="mt-3 font-bold">{c.name}</p>
                <p className="text-base text-ink-soft">{c.use}</p>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="type">
          <h2 id="type" className="heading text-step-2">
            Type
          </h2>
          <p className="mt-4 max-w-[38rem]">
            Headings use Anybody, whose letters can be set from half to one and a half times their normal width. Body
            text uses Atkinson Hyperlegible Next, drawn so that similar letters are hard to mix up.
          </p>
          <div className="mt-8">
            <WidthDemo />
          </div>
          <ul className="mt-12 grid gap-8">
            {steps.map((s) => (
              <li key={s.token}>
                <p
                  className={s.heading ? 'heading' : 'leading-snug'}
                  style={{
                    fontSize: `var(${s.token})`,
                    fontStretch: s.token === '--step-4' ? 'var(--width-rest)' : undefined,
                  }}
                >
                  {s.use}
                </p>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="layout">
          <h2 id="layout" className="heading text-step-2">
            Layout
          </h2>
          <p className="mt-4 max-w-[38rem]">
            Everything sits on twelve columns and lines up on the left. Reading text stays under 38rem wide.
          </p>
          <div className="mt-8 grid grid-cols-4 gap-x-6 md:grid-cols-12" aria-hidden="true">
            {Array.from({ length: 12 }, (_, i) => (
              <div key={i} className={`h-24 bg-headlight ${i > 3 ? 'max-md:hidden' : ''}`} />
            ))}
          </div>
        </section>

        <section aria-labelledby="buttons">
          <h2 id="buttons" className="heading text-step-2">
            Buttons and links
          </h2>
          <p className="mt-4 max-w-[38rem]">
            One filled button per view, for the main action. Press Tab to see the focus ring. Text links look like{' '}
            <a href="#rules" className="text-cobalt underline underline-offset-4 hover:text-cobalt-deep">
              this one
            </a>
            .
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink href="/#projects">See the work</ButtonLink>
            <ButtonLink kind="secondary" href="/#contact">
              Email me
            </ButtonLink>
            <button type="button" disabled className={buttonClass()}>
              Not available
            </button>
          </div>
        </section>

        <section aria-labelledby="rules">
          <h2 id="rules" className="heading text-step-2">
            Rules
          </h2>
          <ul className="mt-6 grid max-w-[38rem] list-disc gap-3 pl-5 marker:text-cobalt">
            {rules.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </section>
      </main>
    </>
  );
}
