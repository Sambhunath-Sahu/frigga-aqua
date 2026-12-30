# Frigga Aqua

**One Platform. Every Water Need.** A MERN water marketplace for all of India, submitted by Sambhunath Sahu for the Frigga Cloud Labs Software Developer Intern assessment. Customers order sealed drinking water or book water tankers. Suppliers run their business from a portal. Admins verify suppliers and handle problems.

| Customer | Supplier | Admin |
|---|---|---|
| ![Home](docs/screenshots/01-home.png) | ![Orders](docs/screenshots/06-supplier-orders.png) | ![Review](docs/screenshots/08-admin-supplier-review.png) |

**Live demo:** https://frigga-aqua.vercel.app (API health: https://frigga-aqua.vercel.app/api/health). It runs on free hosting, so the first request after a quiet period can take about a minute. Suppliers on it are demo data.

## The problem

Ordering water in an Indian city means calling several suppliers, not knowing the price until the tanker arrives, and not knowing when that will be. Frigga Aqua shows verified suppliers that really reach your address, with the price and an estimate up front and the driver on a live map.

## Features

- **Customers:** order sealed water, book tankers now or later, pay in cash or online, follow the driver on a live map, cancel, rate, complain
- **Chat assistant:** ask where the water is, how long it will take, who the driver is, prices, tankers, refunds. Answers are read from the database, limited to your own orders. It is rule-based, not a language model, so it cannot make up an arrival time
- **Drivers:** open a link on a phone and share live GPS. No account needed
- **Suppliers:** products, stock, tankers, drivers, documents, orders, earnings
- **Admins:** verify suppliers, tankers and potable claims, manage orders, complaints, refunds and an audit log

![Live tracking and chat](docs/screenshots/04-order-tracking.png)

- **All of India:** pick any of the 28 states and 8 union territories, or use GPS, a search or a pin. Suppliers appear only where their own delivery radius reaches
- **Ratings:** one per completed delivery, with a score breakdown, a minimum-rating filter and sorting by rating

- **Payment:** UPI, credit card, debit card, net banking and wallets through Razorpay, once its keys are set. Pay on delivery in cash, or by scanning the supplier's own UPI code

## AI development experience

**Claude (Anthropic)** wrote the application code, tests and first draft of this documentation from Sambhunath's requirements. The early commits carry that authorship.

**Code0:** the assessment asks for 3 to 5 development activities. Sambhunath records them here after doing them in VS Code. None are listed yet, because none have been done yet.

| # | Task with Code0 | How it helped | What I verified myself | Outcome and commit |
|---|---|---|---|---|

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

Demo sign-ins, password `DemoPass123`: `customer@demo.local`, `supplier@demo.local`, `admin@demo.local`. Demo mode fills 74 cities with vendors, customers, past deliveries and ratings that agree with each other. Vendors are labelled "Demo data" and their reviews "Sample rating". For a real admin, run `npm run create-admin`.

Payment, email and file storage switch on when you add their keys. Without keys the app says the feature is off. It never pretends.

## Tests

```bash
cd server && npm test                # 138 API, database, security and concurrency tests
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

## Known limitations

- Razorpay, Cloudinary and SMTP are not configured on the live demo, so it is cash on delivery only, and they have not been exercised with real accounts. Tests use local stand-ins that speak the same HTTP.
- Online payments land in your Razorpay account. The app shows what each supplier earned but does not pay them. Split payouts need Razorpay Route.
- No GST invoices. Prices are shown as the supplier enters them.
- Live location needs the driver to keep the sharing page open. Browsers stop sending GPS from a closed page or a locked phone.
- No SMS or WhatsApp. Both need a provider account, and SMS in India also needs DLT registration.
- Mobile numbers are format-checked, not verified by OTP.
- Distances are straight-line. Delivery estimates use assumed speeds and should be tuned with real trips.
- One API instance only. A second one needs the Socket.IO Redis adapter.
- The policy pages are drafts for a lawyer to review.
