import Link from 'next/link';
import { site } from '@/data/site';

const links = [
  { name: 'Work', href: '/#projects' },
  { name: 'About', href: '/#about' },
  { name: 'Contact', href: '/#contact' },
];

export default function SiteHeader() {
  return (
    <header className="mx-auto flex min-h-20 max-w-page flex-wrap items-center justify-between gap-x-8 px-gutter">
      <Link href="/preview" className="hidden py-3 font-bold sm:block">
        Arman Fathabadi
      </Link>
      <nav aria-label="Main">
        <ul className="-mx-3 flex">
          {links.map((l) => (
            <li key={l.name}>
              <Link href={l.href} className="block px-3 py-3 decoration-2 underline-offset-8 hover:underline">
                {l.name}
              </Link>
            </li>
          ))}
          {site.resumeUrl && (
            <li>
              <a href={site.resumeUrl} className="block px-3 py-3 decoration-2 underline-offset-8 hover:underline">
                Resume
              </a>
            </li>
          )}
        </ul>
      </nav>
    </header>
  );
}
