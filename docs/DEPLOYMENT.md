# Deployment

Do the steps in order. Type secrets only into each provider's own dashboard, never into code or chat.

## Costs to decide first

| Service | Free plan | Why you may need to pay |
|---|---|---|
| Render | Works for a demo | Sleeps when idle, which also pauses payment expiry. [Blocks SMTP ports 25, 465 and 587](https://render.com/docs/outbound-connections), so no email |
| MongoDB Atlas | Works | Backups are limited. See [Backups](#backups) |
| Vercel | Hobby plan | Check its terms for commercial use |

For real customers, use at least a paid Render instance. Change `plan: free` in `render.yaml` when you decide.

## Demo site or real business?

`render.yaml` is set up as a **public demo**: `APP_ENV=staging` with `DEMO_MODE=true`. On first start it adds suppliers labelled "Demo data" and three accounts, `customer@demo.local`, `supplier@demo.local` and `admin@demo.local`, all with your `DEMO_PASSWORD`. The sign-in page opens them with one click and no password while the demo is on, so never use the demo site for real customers. To change the password, change `DEMO_PASSWORD` in Render, which restarts the API. For real customers, create a second service and database with `APP_ENV=production` and without `DEMO_MODE`, then follow every step below.

### Switching from the demo to the real business

Change these in Render, then deploy: `APP_ENV=production`, `DEMO_MODE=false`, `MONGODB_DB=frigga_live`, `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PHONE` and `ADMIN_PASSWORD`. The app starts on a new, empty database and creates that one admin. The demo database is left untouched, so changing the settings back brings the demo back. Remove `ADMIN_PASSWORD` once you have signed in.

## 1. GitHub

```bash
git remote add origin https://github.com/<you>/frigga-aqua.git
git push -u origin main
```

## 2. MongoDB Atlas

1. Create a cluster near Render's region (Singapore).
2. Create a database user with **readWrite on one database only**, for example `frigga_aqua_prod`.
3. Leave the IP list empty until step 3, then add Render's outbound ranges. Avoid `0.0.0.0/0`.
4. Copy the connection string and put the database name in it.

Use a different database and user for staging.

## 3. Render (API)

1. New > Blueprint > choose the repo. It reads `render.yaml`.
2. Fill in the values it asks for. `CLIENT_URL` and `CORS_ORIGINS` are your Vercel address. Leave optional ones empty to keep that feature off.
3. Open the service, choose **Connect > Outbound**, and add those ranges to the Atlas IP list.
4. Open `https://<service>.onrender.com/api/health`. It should say `"database":"connected"`.

Indexes are created at start-up. Nothing is ever dropped or seeded.

## 4. Vercel (frontend)

1. In `client/vercel.json`, replace `REPLACE-ME` with your Render service name. Commit and push.
2. Import the repo with **Root Directory** set to `client`.
3. Set `VITE_API_URL=/api`, `VITE_SOCKET_URL=https://<service>.onrender.com` and `VITE_SITE_URL=https://<your site>`.
4. Deploy. The build stops with a clear message if any of these is missing.
5. If the address differs from what you told Render, update `CLIENT_URL` and `CORS_ORIGINS`.

## 5. First admin

From your computer, with your IP temporarily on the Atlas list:

```bash
cd server
cp .env.example .env.production    # fill in; this file is git-ignored
APP_ENV=production npm run create-admin
```

On Windows PowerShell: `$env:APP_ENV="production"; npm run create-admin`. Delete the file and the IP entry afterwards.

## 6. Check the proxy count

Rate limits need the visitor's real address. Open the live site, find your request in Render's logs, and look at `ip`. If it is not your own public address, raise or lower `TRUST_PROXY_HOPS` by one and try again. Every account also has its own sign-in limit that does not depend on this.

## 7. Verify the live site

- [ ] `/api/health` works on both the Render address and the Vercel address
- [ ] Reloading `/water` and `/tankers` works, and a wrong address shows the 404 page
- [ ] Register, sign in, reload. You stay signed in, also in Safari
- [ ] Address search and map tiles load
- [ ] Two browsers: a supplier status change appears for the customer without a reload
- [ ] A document upload opens for the admin and not for another account
- [ ] An email arrives, and its notification status is `accepted`
- [ ] Restart the Render service. The order is still there

## Razorpay

**Test mode**
1. In the Razorpay dashboard's test mode, create API keys and set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`.
2. Add a webhook to `https://<service>.onrender.com/api/webhooks/razorpay` for `payment.authorized`, `payment.captured`, `payment.failed`, `order.paid`, `refund.processed` and `refund.failed`. Put its secret in `RAZORPAY_WEBHOOK_SECRET`. The webhook is optional in test mode and required for live keys.
3. Pay with a Razorpay test card. Then cancel an order and check the refund. Then pay and close the tab at once: the webhook should still confirm the order.

**Going live**
1. Complete Razorpay's KYC. Your site needs its policy and contact pages first.
2. Create live keys and a separate live webhook with its own secret.
3. Change the three values in Render. Live keys are refused unless `APP_ENV=production`, and the test banner disappears by itself.
4. Make one small real payment and refund it before you announce anything.

## Cloudinary and email

Without Cloudinary, uploads are stored in MongoDB, which survives deploys and is covered by its backups. Add Cloudinary when files start to fill the free 512 MB database. Documents are only ever served through the API.

For email, verify your sending domain with SPF and DKIM. Then you can set `REQUIRE_EMAIL_VERIFICATION=true`.

The public OpenStreetMap geocoder and tiles suit light use only. Set `GEOCODER_CONTACT`, and move to a paid provider as traffic grows. `GEOCODER_URL` accepts any Nominatim-compatible service.

## Custom domain

`friggaaqua.com` has not been checked or bought. Once you own a domain, add it in Vercel, which issues HTTPS. Then update `VITE_SITE_URL`, `CLIENT_URL` and `CORS_ORIGINS`.

## Backups

Use an Atlas tier with scheduled snapshots for real customers. On a free cluster, take your own copy:

```bash
mongodump --uri "$MONGODB_URI" --gzip --archive=frigga-$(date +%F).gz
```

Practise restoring into a **separate** database, never straight over production:

```bash
mongorestore --uri "$RESTORE_URI" --gzip --archive=frigga-2027-01-31.gz --nsFrom="frigga_aqua_prod.*" --nsTo="restore_test.*"
```

Then run `npm run indexes` against it and check the counts. Backups hold personal data, so encrypt them and limit who can open them. Cloudinary files are not included.

## Monitoring

Logs are JSON with passwords, tokens, emails and phones masked. Each error response carries a `requestId` you can search for. Point an uptime monitor at `/api/health`.
