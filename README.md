<<<<<<< HEAD
# ATS Project Gallery (Next.js + Cloudflare R2)

Aatral AI Tech Solutions project showcase with an admin page. No database, no native modules.

**Stack:** Next.js 15 (App Router) · React 19 · Cloudflare R2 (files and project data) · Node 22.

## 1. Set up Cloudflare R2
1. Cloudflare dashboard → **R2 → Create bucket** (for example `ats-gallery`).
2. Open the bucket → **Settings → Public access**: enable the **r2.dev subdomain** (quick start) or connect a **custom domain** (recommended for production). Copy the public address into `R2_PUBLIC_URL` (no trailing slash).
3. Same page → **CORS policy** → add (replace the origins with your site address; keep `http://localhost:3000` for local work):
```json
[
  {
    "AllowedOrigins": ["https://your-site.vercel.app", "http://localhost:3000"],
    "AllowedMethods": ["PUT", "GET", "HEAD"],
    "AllowedHeaders": ["content-type", "cache-control"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```
4. **R2 → Manage API tokens → Create API token** with **Object Read & Write** on this bucket. Copy the Access Key ID and Secret Access Key. Your **Account ID** is shown on the R2 overview page.

## 2. Environment variables
| Name | Value |
|---|---|
| `ADMIN_PASSWORD` | your admin password |
| `R2_ACCOUNT_ID` | Cloudflare account ID |
| `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` | from the API token |
| `R2_BUCKET` | bucket name |
| `R2_PUBLIC_URL` | public bucket address, no trailing slash |
| `SESSION_SECRET` | optional, any long random text |

On Vercel add them under **Settings → Environment Variables**, then redeploy. Locally: `cp .env.example .env.local`, fill it in, then `npm install` and `npm run dev`.

## Admin page (`/admin`)
Project name, headline, client, category, details, up to 12 key features, photos, videos (files or YouTube/Vimeo links) and one PDF brochure. Photos are resized in the browser; videos and PDFs go straight from the browser to R2 using a short-lived signed upload address (limits: video 300 MB, PDF 50 MB, photo 25 MB). Brochure downloads go through `/api/download`, which redirects to a signed "save as" address.

## Moving existing data from Vercel Blob
```
node --env-file=.env.local scripts/migrate-blob-to-r2.mjs https://<your-store>.public.blob.vercel-storage.com
```
Copies the project list and all photos, videos and brochures into R2 and rewrites their addresses. Keep the old store until you have checked the new site.

## Notes
- All project data is one file, `data/projects.json`, saved with a conditional write so two admins saving at once cannot overwrite each other.
- Without `ADMIN_PASSWORD` the temporary password `admin123` works, so always set it.
- Never commit `.env.local`.
=======
# AtsPortfolio
Company Portfolio which is used to display the projects of the OUR company
>>>>>>> b0ce242f7bf565b207cd1f3c3bf6f26bac3f3149
