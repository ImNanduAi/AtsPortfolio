// One-time copy of an existing Vercel Blob gallery into R2.
//   node --env-file=.env.local scripts/migrate-blob-to-r2.mjs https://<store>.public.blob.vercel-storage.com
// Reads data/projects.json and every media file from the old public address, uploads them to R2 under the same
// names, rewrites the stored addresses to R2_PUBLIC_URL, and saves data/projects.json in R2.
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';

const old = (process.argv[2] || '').replace(/\/+$/, '');
const need = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET', 'R2_PUBLIC_URL'];
if (!old || need.some((k) => !process.env[k])) { console.error('Usage: node --env-file=.env.local scripts/migrate-blob-to-r2.mjs <old blob store address>\nNeeds ' + need.join(', ')); process.exit(1); }

const s3 = new S3Client({
  region: 'auto', endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY },
  requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED',
});
const pub = process.env.R2_PUBLIC_URL.replace(/\/+$/, '');
const enc = (k) => k.split('/').map(encodeURIComponent).join('/');

async function copy(key, cache) {
  const r = await fetch(`${old}/${enc(key)}`);
  if (!r.ok) { console.warn(`  skipped ${key} (${r.status})`); return false; }
  await s3.send(new PutObjectCommand({
    Bucket: process.env.R2_BUCKET, Key: key, Body: Buffer.from(await r.arrayBuffer()),
    ContentType: r.headers.get('content-type') || 'application/octet-stream', CacheControl: cache,
  }));
  console.log('  copied', key);
  return true;
}

const res = await fetch(`${old}/data/projects.json?v=${Date.now()}`);
if (!res.ok) { console.error('Could not read data/projects.json from the old store (' + res.status + '). Older one-file-per-project stores must be opened once in the admin page of the old site first.'); process.exit(1); }
const manifest = await res.json();

for (const row of manifest.projects || []) {
  console.log(row.data?.name || row.id);
  for (const m of row.data?.media || []) {
    if (!m.file || m.kind === 'link') continue;
    let key;
    try { key = decodeURIComponent(new URL(m.file).pathname.replace(/^\//, '')); } catch { continue; }
    const keys = m.kind === 'image' ? [key, key.replace(/\.(webp|jpg)$/, '_t.$1')] : [key];
    for (const k of keys) await copy(k, 'public, max-age=31536000, immutable');
    m.file = `${pub}/${enc(key)}`;
  }
}
await s3.send(new PutObjectCommand({
  Bucket: process.env.R2_BUCKET, Key: 'data/projects.json', Body: JSON.stringify(manifest),
  ContentType: 'application/json', CacheControl: 'no-cache',
}));
console.log('Done. data/projects.json saved to R2.');
