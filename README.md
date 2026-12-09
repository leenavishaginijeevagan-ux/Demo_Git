# Leena Vishagini | Portfolio

Personal portfolio website for Leena Vishagini, featuring her AI and data science projects, skills, certifications, achievements, and experience.

## Run locally

**Prerequisite:** Node.js

1. Add this line to the Windows hosts file (`C:\Windows\System32\drivers\etc\hosts`), editing the file as Administrator:

   ```text
   https://github.com/leenavishaginijeevagan-ux/Demo_Git.git
   ```

2. Install dependencies with `npm install`.
3. Start the development server with `npm run dev`.
4. Open [https://github.com/leenavishaginijeevagan-ux/Demo_Git.git].

Vite listens on `127.0.0.1:80` and only allows the configured local hostname. Port 80 must be available. If Windows or another service does not allow or already uses port 80, stop that service or use a local reverse proxy; a nonstandard Vite port would require including `:<port>` in the URL. The `.local` suffix can conflict with mDNS on some networks; if name resolution is unreliable, use a reserved testing suffix such as `.test` and update both the hosts entry and Vite's `allowedHosts`.

## Deploy to Vercel

Import this repository into Vercel or deploy it with `npx vercel --prod`. The Vercel project settings are defined in `vercel.json`; Vercel will build the site with `npm run build` and publish `dist`.

Use **leena-portfolio** as the Vercel project name to request the `leena-portfolio.vercel.app` address. Vercel assigns the address after deployment if it is available; otherwise, choose an available project name or configure a custom domain.
