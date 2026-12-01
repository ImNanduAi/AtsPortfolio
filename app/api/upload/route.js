import { presignUpload, publicUrl, needR2 } from '@/lib/r2';
import { guard } from '@/lib/auth';
import { fail, safe } from '@/lib/api';
import { MAX_VIDEO, MAX_PDF, MAX_PROCESSED_IMAGE } from '@/lib/limits';

export const runtime = 'nodejs';

// Browsers send files straight to Cloudflare R2 (a function can only accept ~4.5 MB). This route only hands out a
// short-lived upload address, and only to a logged-in admin and only for files of the expected kind and size.
const RULES = [
  { re: /^media\/[a-f0-9]{24}(_t)?\.(webp|jpg)$/, types: ['image/webp', 'image/jpeg'], max: MAX_PROCESSED_IMAGE },
  { re: /^media\/[a-f0-9]{24}\.(mp4|webm|mov)$/, types: ['video/mp4', 'video/webm', 'video/quicktime'], max: MAX_VIDEO },
  { re: /^media\/[a-f0-9]{24}\/[A-Za-z0-9._-]{1,100}\.pdf$/, types: ['application/pdf'], max: MAX_PDF },
];

export async function POST(request) {
  return safe(async () => {
    const denied = await guard(request); if (denied) return denied;
    needR2();
    const b = await request.json().catch(() => null);
    const pathname = String(b?.pathname || ''), contentType = String(b?.contentType || ''), size = Number(b?.size) || 0;
    const rule = RULES.find((r) => r.re.test(pathname));
    if (!rule || !rule.types.includes(contentType)) return fail('This kind of file is not allowed.');
    if (size <= 0 || size > rule.max) return fail(`That file is too large (limit ${Math.round(rule.max / 1048576)} MB).`);
    const { uploadUrl, headers } = await presignUpload(pathname, contentType, 'public, max-age=31536000, immutable');
    return Response.json({ uploadUrl, headers, url: publicUrl(pathname) });
  });
}
