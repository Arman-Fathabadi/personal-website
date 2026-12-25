import type { Metadata } from 'next';
import Project from '@/components/Project';
import { projects } from '@/data/projects';

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => projects.map(({ slug }) => ({ slug }));

const find = async (params: Props['params']) => {
  const { slug } = await params;
  return projects.find((p) => p.slug === slug)!;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { name, kind, slug, about } = await find(params);
  const title = `${name}: ${kind[0].toLowerCase()}${kind.slice(1)} by Arman Fathabadi`;
  return {
    title,
    description: about,
    alternates: { canonical: `/projects/${slug}/` },
    openGraph: { type: 'article', title, description: about, images: [{ url: `/share/${slug}.jpg?v=${process.env.SHARE_EDITION}`, width: 1200, height: 630, alt: `The ${name} scene` }] },
  };
}

export default async function Page({ params }: Props) {
  return <Project project={await find(params)} />;
}
