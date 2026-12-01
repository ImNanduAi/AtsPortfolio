import { getProject, listProjects, configured } from '@/lib/store';
import { COMPANY } from '@/lib/brand';
import StandaloneProject from '@/components/StandaloneProject';
import { notFound } from 'next/navigation';

export const revalidate = 86400; // static + rebuilt after an admin save (see lib/store.js)

// Makes this a cached (ISR) page: known projects are built ahead, new ones the first time they are opened.
export async function generateStaticParams() {
  if (!configured()) return [];
  try { return (await listProjects()).map((p) => ({ id: p.id })); } catch { return []; }
}

async function load(id) {
  try { return await getProject(id); } catch (e) { console.error(e); return null; }
}
export async function generateMetadata({ params }) {
  const { id } = await params;
  const p = await load(id);
  return { title: p ? p.name : 'Project not found' };
}
export default async function ProjectPage({ params }) {
  const { id } = await params;
  const p = await load(id);
  if (!p) notFound();
  return <StandaloneProject project={p} company={COMPANY} />;
}