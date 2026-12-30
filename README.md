# Frigga Aqua

**One Platform. Every Water Need.** A water marketplace for Bengaluru by Frigga Cloud Labs. Customers order sealed drinking water or book water tankers. Suppliers run their business from a portal. Admins verify suppliers and handle problems.

| Customer | Supplier | Admin |
|---|---|---|
| ![Home](docs/screenshots/01-home.png) | ![Orders](docs/screenshots/06-supplier-orders.png) | ![Review](docs/screenshots/08-admin-supplier-review.png) |

**Status:** built and tested locally. Not deployed yet. See [Known limitations](#known-limitations).

## Stack

React 19, Vite, Tailwind CSS 4, React Router, Axios, Context API, Socket.IO client, Leaflet with OpenStreetMap. Node.js 22, Express 5, Socket.IO, Mongoose, Zod. MongoDB Atlas, Razorpay, Cloudinary, SMTP email. Vercel hosts the frontend and Render hosts the API.

## Run it locally

You need Node.js 22 and Docker (or any MongoDB running as a replica set).

```bash
docker compose up -d                 # MongoDB on localhost:27017

cd server
npm install
cp .env.example .env.development     # then set JWT_ACCESS_SECRET
npm run seed:demo                    # optional, local databases only
npm run dev                          # http://localhost:5000/api/health

cd ../client
npm install
npm run dev                          # http://localhost:5173
```

Demo sign-ins, password `DemoPass123`: `customer@demo.local`, `supplier@demo.local`, `admin@demo.local`. Demo suppliers are labelled "Demo data" on screen. For a real admin, run `npm run create-admin`.

Payment, email and file storage switch on when you add their keys. Without keys the app says the feature is off. It never pretends.

## Tests

```bash
cd server && npm test                # 103 API, database, security and concurrency tests
cd client && npm test                # 3 unit tests
cd client && npm run build && cd ../e2e && npm install && npx playwright install chromium && npm test   # 11 browser tests
```

The tests start their own MongoDB. Results are in [docs/TEST_REPORT.md](docs/TEST_REPORT.md).

## Documentation

| File | What it covers |
|---|---|
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | Diagrams, data model, order and booking states |
| [DECISIONS.md](docs/DECISIONS.md) | Why it is built this way, for interviews |
| [API.md](docs/API.md) | Every endpoint |
| [DEPLOYMENT.md](docs/DEPLOYMENT.md) | Atlas, Render, Vercel, Razorpay, domain, backups |
| [COMPLIANCE.md](docs/COMPLIANCE.md) | Supplier verification and what to check with a professional |
| [TEST_REPORT.md](docs/TEST_REPORT.md) | What was tested, and what was not |
| [CODE0_LOG.md](docs/CODE0_LOG.md) | Blank log for your own Code0 activity |

## Known limitations

- Razorpay, Cloudinary, SMTP and OpenStreetMap have not been exercised with real accounts. Tests use local stand-ins that speak the same HTTP.
- Online payments land in your Razorpay account. The app shows what each supplier earned but does not pay them. Split payouts need Razorpay Route.
- No GST invoices. Prices are shown as the supplier enters them.
- Tracking follows status updates from the supplier. There is no live GPS from the vehicle.
- No SMS or WhatsApp. Both need a provider account, and SMS in India also needs DLT registration.
- Mobile numbers are format-checked, not verified by OTP.
- Distances are straight-line. Delivery estimates use assumed speeds and should be tuned with real trips.
- One API instance only. A second one needs the Socket.IO Redis adapter.
- The policy pages are drafts for a lawyer to review.
