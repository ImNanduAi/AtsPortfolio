import crypto from 'crypto';
import { unstable_cache, revalidateTag, revalidatePath } from 'next/cache';
import { configured as r2Configured, needR2, getText, putText, deleteKeys, keyOf } from './r2';

/**
 * Everything lives in Cloudflare R2:
 *
 *   data/projects.json   ONE small file holding every project (text, media list, and their order)
 *   media/...            photos, videos and PDF brochures (uploaded straight from the browser)
 *
 *  - Pages are built once and cached; the project list is re-read only after an admin saves something
 *    (or once a day), so visitors cause no storage request and no function run.
 *  - One admin save = one upload of that one file, however many photos or fields changed.
 */
const MANIFEST = 'data/projects.json';
const TAG = 'projects';

export const configured = r2Configured;
export const newId = (n = 12) => crypto.randomBytes(n).toString('hex');
export const isMediaId = (s) => /^[a-f0-9]{24}$/.test(String(s));

function cleanFeatures(a) {
  return Array.isArray(a) ? a.filter((f) => f && f.t).map((f) => ({ t: String(f.t), d: String(f.d || '') })) : [];
}

/** Turns a stored row into the project object the pages use. */
function shape(row) {
  const d = row.data || {};
  const items = (d.media || []).slice().sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  const images = items.filter((m) => m.kind === 'image');
  return {
    id: row.id,
    created_at: Number(row.created_at),
    updated_at: Number(row.updated_at),
    name: d.name || '',
    details: d.details || '',
    tagline: d.tagline || '',
    client: d.client || '',
    category: d.category || '',
    delivered: d.delivered || '',
    features: cleanFeatures(d.features),
    images,
    videos: items.filter((m) => m.kind === 'video'),
    links: items.filter((m) => m.kind === 'link'),
    brochure: items.find((m) => m.kind === 'pdf') || null,
    cover: images[0] || null,
    isNew: Date.now() - Number(row.created_at) < 3 * 24 * 3600 * 1000,
  };
}

/** Newest saved manifest (read through the storage API, so it is always current). { rows: null } when it does not exist yet. */
async function readManifest() {
  const f = await getText(MANIFEST);
  if (!f) return { rows: null, etag: null };
  const j = JSON.parse(f.body);
  return { rows: Array.isArray(j.projects) ? j.projects : [], etag: f.etag };
}

/** What visitors see. */
async function readForVisitors() {
  needR2();
  const m = await readManifest();
  return m.rows || [];
}

// Remembered between visits; refreshed after every admin save (revalidateTag) and at least once a day.
const cachedForVisitors = unstable_cache(readForVisitors, ['projects-v3'], { tags: [TAG], revalidate: 86400 });

export async function listProjects() { return (await cachedForVisitors()).map(shape); }
export async function getProject(id) { return (await listProjects()).find((p) => p.id === String(id)) || null; }

/** For the admin page: always the newest data. */
export async function listProjectsFresh() {
  needR2();
  const m = await readManifest();
  return (m.rows || []).map(shape);
}

/** One project's saved row ({ id, created_at, updated_at, data }) or null. */
export async function getRow(id) {
  needR2();
  const m = await readManifest();
  return (m.rows || []).find((r) => r.id === String(id)) || null;
}

/**
 * Read the manifest, let `fn(rows)` change it, and save it with ONE upload. `fn` returns { rows, result },
 * or { result } alone to change nothing (then nothing is uploaded). If another save happened in between
 * (ETag mismatch) it simply starts again from the newest copy.
 */
async function mutate(fn) {
  needR2();
  for (let attempt = 0; ; attempt++) {
    const { rows, etag } = await readManifest();
    const out = fn(structuredClone(rows || []));
    if (!out.rows) return out.result;
    try {
      await putText(MANIFEST, JSON.stringify({ v: 3, projects: out.rows }), {
        // first save: only create (never overwrite); later saves: only replace the copy we just read
        ...(etag ? { ifMatch: etag } : { ifNoneMatch: '*' }),
      });
    } catch (e) {
      if (attempt < 3 && (e?.$metadata?.httpStatusCode === 412 || /precondition/i.test(`${e?.name} ${e?.message}`))) continue;
      throw e;
    }
    revalidateTag(TAG);
    revalidatePath('/');
    revalidatePath('/projects/[id]', 'page');
    return out.result;
  }
}

export async function insertProject(row) {
  await mutate((rows) => ({ rows: [row, ...rows.filter((r) => r.id !== row.id)] })); // a new project goes to the top
}

/** Lets `change(data)` edit one project's data. Returns the new data, or null if there is no such project. */
export async function updateData(id, change) {
  return mutate((rows) => {
    const row = rows.find((r) => r.id === String(id));
    if (!row) return { result: null };
    row.data = change(row.data || {});
    row.updated_at = Date.now();
    return { rows, result: row.data };
  });
}

export async function deleteRow(id) {
  await mutate((rows) => ({ rows: rows.filter((r) => r.id !== String(id)) }));
}

/** Saves the order the admin chose (first id is shown first). */
export async function saveOrder(ids) {
  await mutate((rows) => {
    const byId = new Map(rows.map((r) => [r.id, r]));
    const next = ids.map((i) => byId.get(i)).filter(Boolean);
    const left = rows.filter((r) => !ids.includes(r.id));
    return { rows: [...next, ...left] };
  });
}

/** Web addresses of the files that belong to a media item (a photo has a large and a small file). */
export function filesOf(m) {
  if (!m?.file || m.kind === 'link') return [];
  return m.kind === 'image' ? [m.file, m.file.replace(/\.(webp|jpg)$/, '_t.$1')] : [m.file];
}

export async function removeFiles(items) {
  const keys = items.flatMap(filesOf).map(keyOf).filter(Boolean);
  if (!keys.length) return;
  try { await deleteKeys(keys); } catch (e) { console.error('Could not remove files:', e.message); }
}