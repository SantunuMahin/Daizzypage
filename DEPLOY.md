# Free Deployment Guide — Render / Koyeb + Neon Postgres

This guide deploys **Daizzy.online Year-End Grand Giveaway 2026** for **$0/month** with a custom domain and free HTTPS.

---

## Step 1: Create a Free PostgreSQL Database (Neon)
1. Sign up free at **https://neon.tech** (no credit card required).
2. Create a new project (choose a nearby region such as **Singapore** if available).
3. Copy your **Connection String** (`postgresql://...sslmode=require`) — this is your `DATABASE_URL`.

---

## Step 2: Push This Folder to GitHub
Create a new GitHub repository and push this project:
```bash
git init
git add .
git commit -m "Daizzy Year-End Grand Giveaway 2026"
git branch -M main
git remote add origin https://github.com/<your-username>/<your-repo>.git
git push -u origin main
```

---

## Step 3: Deploy Free on Render (Recommended) or Koyeb

### Option A — Render Free (Blueprint via `render.yaml`)
1. Go to **https://dashboard.render.com** → **New** → **Blueprint**.
2. Connect your GitHub repository (`render.yaml` is detected automatically).
3. When prompted for environment variables:
   - `DATABASE_URL`: paste your **Neon** `postgresql://...` connection string.
   - `DAIZZY_ADMIN_PASSCODE`: set a strong passcode for `/admin/`.
4. Click **Apply** — Render installs dependencies, runs `collectstatic`, runs `migrate`, and starts Gunicorn.

*(Render Free sleeps after ~15 minutes without traffic and wakes in ~30–50s on the first request).*

### Option B — Koyeb Free
1. Go to **https://app.koyeb.com** → **Create Service** → **GitHub**.
2. Select your repository (`Procfile` is detected automatically).
3. Set build command to `bash build.sh` (or leave default + run `python manage.py collectstatic --no-input` during build).
4. Add environment variables:
   - `DJANGO_DEBUG=False`
   - `DJANGO_SECRET_KEY=<long-random-string>`
   - `DJANGO_ALLOWED_HOSTS=.koyeb.app,daizzy.online,www.daizzy.online`
   - `DATABASE_URL=<your-neon-postgresql-url>`
   - `DAIZZY_ADMIN_PASSCODE=<your-strong-passcode>`

---

## Step 4: Connect Your Custom Domain (`daizzy.online`)
1. In Render (**Settings → Custom Domains**) or Koyeb (**Domains**), add your domain (e.g., `daizzy.online` and `www.daizzy.online`).
2. Copy the `CNAME` (for `www`) and `A` / `ALIAS` record shown by Render/Koyeb into your domain registrar's DNS panel (or Cloudflare DNS).
3. SSL/HTTPS certificates issue automatically within a few minutes.

---

## Important Note on Images on Free Tiers
Because free cloud containers reset local `media/` files on redeploy/restart:
- Paste an **Image URL** (from ImgBB, Cloudinary free tier, or committed under `static/images/`) in `/admin/` when adding combo products or updating the poster.
- Database data (orders, combos, customer ranks, event settings) is safely stored in **Neon PostgreSQL**.
