import type { Metadata } from 'next';
import Project from '@/components/shot/Project';
import { work } from '@/data/work';

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => work.map(({ slug }) => ({ slug }));
const find = async (params: Props['params']) => {
  const { slug } = await params;
  return work.find((w) => w.slug === slug)!;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const project = await find(params);
  return { title: `${project.name} | Arman Fathabadi`, description: project.summary, robots: { index: false } };
}

export default async function ProjectPage({ params }: Props) {
  return <Project project={await find(params)} />;
}
