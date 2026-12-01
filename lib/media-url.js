// Photos, videos and brochures live in Cloudflare R2. A project stores the full web address of each file,
// and the small thumbnail of a photo is the same address with "_t" before the extension.
export const thumbName = (file) => file.replace(/\.(webp|jpg)$/, '_t.$1');
export const mediaUrl = (file) => file;
export const thumbUrl = (file) => thumbName(file);
/** A link that makes the browser save the file (served by /api/download, which asks R2 for a "save as" address). */
export const downloadUrl = (file, name) => `/api/download?file=${encodeURIComponent(file)}${name ? `&name=${encodeURIComponent(name)}` : ''}`;
