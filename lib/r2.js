import {
  S3Client, GetObjectCommand, PutObjectCommand, HeadObjectCommand, DeleteObjectsCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

/**
 * Cloudflare R2 (S3-compatible). Environment variables:
 *   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET
 *   R2_PUBLIC_URL   public address of the bucket (r2.dev address or your custom domain), no trailing slash
 */
const env = () => ({
  account: process.env.R2_ACCOUNT_ID,
  id: process.env.R2_ACCESS_KEY_ID,
  secret: process.env.R2_SECRET_ACCESS_KEY,
  bucket: process.env.R2_BUCKET,
  pub: (process.env.R2_PUBLIC_URL || '').replace(/\/+$/, ''),
});

export const configured = () => { const e = env(); return !!(e.account && e.id && e.secret && e.bucket && e.pub); };

export function needR2() {
  if (!configured()) {
    throw new Error('File storage is not connected yet (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET or R2_PUBLIC_URL is missing). See the README, then redeploy.');
  }
}

let client = null, clientKey = '';
function s3() {
  needR2();
  const e = env();
  const key = `${e.account}|${e.id}|${e.secret}`;
  if (!client || clientKey !== key) {
    client = new S3Client({
      region: 'auto',
      endpoint: `https://${e.account}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId: e.id, secretAccessKey: e.secret },
      // R2 does not accept the extra checksum headers newer SDK versions add by default (they would also leak into presigned URLs).
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });
    clientKey = key;
  }
  return client;
}
const bucket = () => env().bucket;

/** The public web address of a stored file. */
export const publicUrl = (key) => `${env().pub}/${key.split('/').map(encodeURIComponent).join('/')}`;

/** True when `u` is an https address inside this bucket's public address. */
export function isOwnUrl(u) {
  try {
    const base = new URL(env().pub + '/'), x = new URL(u);
    const local = base.hostname === 'localhost' || base.hostname === '127.0.0.1';
    return x.origin === base.origin && x.pathname.startsWith(base.pathname) && (x.protocol === 'https:' || local);
  } catch { return false; }
}

/** The storage key of one of our public addresses (null when the address is not ours). */
export function keyOf(u) {
  if (!isOwnUrl(u)) return null;
  const base = new URL(env().pub + '/');
  return decodeURIComponent(new URL(u).pathname.slice(base.pathname.length));
}

const noKey = (e) => e?.name === 'NoSuchKey' || e?.name === 'NotFound' || e?.$metadata?.httpStatusCode === 404;

/** { body, etag } or null when the file does not exist. */
export async function getText(key) {
  try {
    const r = await s3().send(new GetObjectCommand({ Bucket: bucket(), Key: key }));
    return { body: await r.Body.transformToString(), etag: r.ETag };
  } catch (e) { if (noKey(e)) return null; throw e; }
}

/** Saves a file. With `ifMatch` it only succeeds when nobody changed the file since it was read. */
export async function putText(key, body, { contentType = 'application/json', cacheControl = 'no-cache', ifMatch, ifNoneMatch } = {}) {
  await s3().send(new PutObjectCommand({
    Bucket: bucket(), Key: key, Body: body, ContentType: contentType, CacheControl: cacheControl,
    ...(ifMatch ? { IfMatch: ifMatch } : {}), ...(ifNoneMatch ? { IfNoneMatch: ifNoneMatch } : {}),
  }));
}

export async function exists(key) {
  try { await s3().send(new HeadObjectCommand({ Bucket: bucket(), Key: key })); return true; }
  catch (e) { if (noKey(e)) return false; throw e; }
}

export async function deleteKeys(keys) {
  for (let i = 0; i < keys.length; i += 1000) {
    await s3().send(new DeleteObjectsCommand({
      Bucket: bucket(),
      Delete: { Objects: keys.slice(i, i + 1000).map((Key) => ({ Key })), Quiet: true },
    }));
  }
}

/** A short-lived address the browser can PUT one file to. The browser must send exactly the returned headers. */
export async function presignUpload(key, contentType, cacheControl) {
  const url = await getSignedUrl(s3(), new PutObjectCommand({
    Bucket: bucket(), Key: key, ContentType: contentType, CacheControl: cacheControl,
  }), { expiresIn: 3600 });
  return { uploadUrl: url, headers: { 'Content-Type': contentType, 'Cache-Control': cacheControl } };
}

/** A short-lived address that makes the browser save the file instead of showing it. */
export function presignDownload(key, filename) {
  return getSignedUrl(s3(), new GetObjectCommand({
    Bucket: bucket(), Key: key,
    ResponseContentDisposition: `attachment; filename="${filename.replace(/[^\w.\- ]+/g, '_')}"`,
  }), { expiresIn: 300 });
}
