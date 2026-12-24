import type { Metadata } from 'next';
import DriveHero from '@/components/line/DriveHero';
import TrackStill from '@/components/line/TrackStill';
import { ButtonLink } from '@/components/ui/Button';
import SiteHeader from '@/components/ui/SiteHeader';
import { site } from '@/data/site';

export const metadata: Metadata = {
  title: 'Redesign preview | Arman Fathabadi',
  robots: { index: false, follow: false },
};

export default function Preview() {
  return (
    <>
      <SiteHeader />
      <main id="main">
        <DriveHero
          headline={
            <>
              Arman Fathabadi <br className="md:hidden" />
              builds <br className="max-md:hidden" />
              games, <br className="md:hidden" />
              tools and the <br />
              math under them.
            </>
          }
          still={
            <>
              <TrackStill view="wide" className="hidden md:block" />
              <TrackStill view="tall" className="md:hidden" />
            </>
          }
        >
          <p className="max-w-[34rem] text-step-1 leading-snug">
            Computer science student at Toronto Metropolitan University, looking for a {site.internshipTerm} internship.
          </p>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/#projects">See the work</ButtonLink>
            {site.resumeUrl ? (
              <ButtonLink kind="secondary" href={site.resumeUrl}>
                Open resume
              </ButtonLink>
            ) : (
              <ButtonLink kind="secondary" href={`mailto:${site.email}`}>
                Email me
              </ButtonLink>
            )}
          </div>
        </DriveHero>
      </main>
    </>
  );
}
