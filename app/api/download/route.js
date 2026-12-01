import { keyOf, presignDownload } from '@/lib/r2';

export const runtime = 'nodejs';

// Files on another address cannot be forced to "save as" by the page alone, so brochure downloads come here and are
// redirected to a short-lived R2 address that carries a "save as" header. Only our own brochure PDFs are accepted.
export async function GET(request) {
  const u = new URL(request.url);
  const key = keyOf(u.searchParams.get('file') || '');
  if (!key || !/^media\/[a-f0-9]{24}\/[A-Za-z0-9._-]{1,100}\.pdf$/.test(key)) return new Response('Not found', { status: 404 });
  const name = (u.searchParams.get('name') || key.split('/').pop()).slice(0, 120);
  return Response.redirect(await presignDownload(key, name), 302);
}
