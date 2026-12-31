# Frigga Aqua

**One Platform. Every Water Need.**

Frigga Aqua is a full-stack MERN marketplace for water in India. Customers order sealed drinking water or book water tankers. Suppliers run their business from a portal. Admins verify suppliers and handle problems. It is submitted by **Sambhunath Sahu** for the Frigga Cloud Labs Software Developer Intern assessment.

| | |
|---|---|
| Live site | https://frigga-aqua.vercel.app |
| API health | https://frigga-aqua.vercel.app/api/health |
| Repository | https://github.com/Sambhunath-Sahu/frigga-aqua |
| Automated tests | 166, all passing: 141 API and database, 22 browser, 3 unit |

The site runs on free hosting, so the first request after a quiet period can take about a minute. Suppliers on it are demo data, and nothing is delivered.

## Demo logins

Open https://frigga-aqua.vercel.app/login and click a role under **Try the demo**. No password is needed.

| Role | Account | Password | Opens |
|---|---|---|---|
| Customer | `customer@demo.local` | Not needed, click **Customer** | Shop, cart and orders |
| Supplier | `supplier@demo.local` | Not needed, click **Supplier** | Supplier portal, `/supplier` |
| Admin | `admin@demo.local` | Not needed, click **Admin** | Admin panel, `/admin` |

These are shared, public demo accounts. Please do not enter real personal, bank or UPI details. The buttons exist only while the demo is on.

### Try the whole flow

Use two browsers, or one normal and one private window, to see live updates.

| Step | Sign in as | Do this | You should see |
|---|---|---|---|
| 1 | Customer | Set the location to HSR Layout, Bengaluru, and open **Water** | Suppliers that deliver there, with price and rating |
| 2 | Customer | Add an item from **Kaveri Boond Water Services**, open the cart and order with cash on delivery | An order number with the status Pending |
| 3 | Supplier | Open **Orders**, then **New** | The same order, without a page reload |
| 4 | Supplier | Accept it, prepare it, assign a driver and send it out | Each step appears on the customer's screen |
| 5 | Supplier | Copy the driver link and open it on a phone | The driver's position on the customer's map |
| 6 | Customer | Tap **Ask us** and type "where is my water" | The real status of the order |
| 7 | Supplier | Mark it delivered | The customer can now confirm and rate it |
| 8 | Admin | Open **Suppliers**, **Orders**, **Payments** and **Audit** | The records behind everything above |

### What each role can open

| Role | Pages |
|---|---|
| Visitor | Home, Water, Tankers, Suppliers, Become a supplier, Sign in, Register |
| Customer | Cart, Orders, Order tracking, Profile and addresses |
| Supplier | Overview, Orders, Products, Tankers, Drivers, Complaints, Business profile |
| Admin | Overview, Suppliers, Tankers, Compliance, Orders, Complaints, Customers, Payments, Audit |

## Contents

1. [Demo logins](#demo-logins)
1. [The problem](#the-problem)
2. [Screenshots](#screenshots)
3. [Features](#features)
4. [User workflows](#user-workflows)
5. [Technologies](#technologies)
6. [Architecture](#architecture)
7. [Data model](#data-model)
8. [API](#api)
9. [Validation, errors and security](#validation-errors-and-security)
10. [Setup and running](#setup-and-running)
11. [Environment variables](#environment-variables)
12. [Deployment](#deployment)
13. [Testing](#testing)
14. [Test cases](#test-cases)
15. [Bugs found and fixed](#bugs-found-and-fixed)
16. [AI development experience](#ai-development-experience)
17. [Known limitations](#known-limitations)
18. [More documents](#more-documents)

## The problem

Ordering water in an Indian city means calling several suppliers, not knowing the price until the tanker arrives, and not knowing when that will be. Quality is also unclear: a tanker for construction and a tanker with tested water can look the same.

| Problem | What Frigga Aqua does |
|---|---|
| Who delivers to me? | Shows only suppliers whose own delivery radius reaches the address |
| What will it cost? | Shows the full price, with delivery, before ordering |
| When will it come? | Gives an estimate first, then the driver's live position |
| Is it safe to drink? | Labels tanker water as potable only while an admin-verified report is in date |
| What if it goes wrong? | Cancellation, refunds, complaints and ratings are tied to the real order |

## Screenshots

| Home | Drinking water | Cart and checkout |
|---|---|---|
| ![Home](docs/screenshots/01-home.png) | ![Drinking water](docs/screenshots/02-drinking-water.png) | ![Cart](docs/screenshots/03-cart.png) |

| Live tracking and chat | Tankers | Phone |
|---|---|---|
| ![Tracking](docs/screenshots/04-order-tracking.png) | ![Tankers](docs/screenshots/05-tankers.png) | ![Phone](docs/screenshots/10-mobile-home.png) |

| Supplier orders | Admin review | Driver sharing |
|---|---|---|
| ![Supplier orders](docs/screenshots/06-supplier-orders.png) | ![Admin review](docs/screenshots/08-admin-supplier-review.png) | ![Driver](docs/screenshots/11-driver-sharing.png) |

## Features

### Customers

- Set a location by GPS, address search, map pin, or by choosing a state and city. All 28 states and 8 union territories are covered.
- Search sealed water by bottle size, price, distance and rating.
- Book a tanker by capacity and use, for now or a later slot.
- Pay in cash, by UPI at the door, or online once Razorpay keys are set.
- Follow the order and driver live, cancel in time, confirm delivery, rate it, or raise a complaint.
- Order the same items again with one tap.

### Suppliers

- Register, upload documents and see what is still missing.
- Manage products, stock, prices, tankers, drivers, working hours and delivery radius.
- Accept or reject orders, assign a driver and move each delivery forward.
- Add a UPI ID so customers can scan and pay at the door.
- See earnings, ratings and complaints.

### Admins

- Verify documents, suppliers, tankers and potable-water claims.
- Add a supplier on their behalf. The supplier still needs verified documents.
- Manage customers, orders, complaints, payments and refunds.
- See documents about to expire, and an audit log of admin actions.

### Drivers

- Open a signed link on a phone and share GPS for that one delivery. No account is needed.

### Chat assistant

- Answers questions about the user's own orders, live location, arrival time, prices, tankers, payment and refunds.
- It is rule-based, not a language model. Every figure comes from the database, so it cannot make up an arrival time.

### Reliability

- An unfinished form survives a page refresh. Passwords and files are never kept.
- A tab left open during an update loads the new version by itself.
- If one page fails, the rest of the app keeps working.
- If the free server is asleep, the app waits for it and says so.

## User workflows

**Drinking water:** choose location, add to cart, choose address and payment, order placed, supplier accepts, preparing, driver assigned, out for delivery, delivered, rate.

**Water tanker:** choose use and capacity, choose a time, accept the non-potable notice if it applies, booking placed, supplier accepts, driver assigned, dispatched, out for delivery, arrived, filling, delivered.

**New supplier:** register, upload documents, admin verifies each one, admin approves, supplier appears in search. A rejected or expired required document takes the supplier out of search.

**Online payment:** order held as unpaid, Razorpay checkout opens, server verifies the payment, supplier sees the order. Unpaid orders close after 15 minutes and the stock returns.

## Technologies

| Layer | Used |
|---|---|
| Frontend | React 19, Vite 8, Tailwind CSS 4, React Router 7, Axios, Context API |
| Maps | Leaflet with OpenStreetMap |
| Backend | Node.js 22, Express 5, Zod 4 for validation |
| Database | MongoDB with Mongoose 9: transactions, geospatial and unique indexes |
| Live updates | Socket.IO |
| Sign-in | JWT access tokens, rotating refresh cookie, bcrypt |
| Payments | Razorpay, UPI QR codes |
| Files and email | MongoDB or Cloudinary, SMTP through Nodemailer |
| Testing | Jest, Supertest, Vitest, Playwright |
| Hosting | Vercel (site), Render (API), MongoDB Atlas (database) |

## Architecture

```mermaid
flowchart LR
  B[Browser<br>React app] -->|pages and /api| V[Vercel]
  V -->|forwards /api| R[Render<br>Express API]
  B <-->|WebSocket| R
  R --> M[(MongoDB Atlas)]
  R --> P[Razorpay]
  P -->|signed webhook| R
  R --> C[Cloudinary, optional]
  R --> E[SMTP, optional]
```

Each API request passes through the same steps:

`route` → `rate limit` → `sign-in and role check` → `Zod validation` → `controller` → `service` → `model` → `JSON response`

```text
frigga-aqua/
├── client/                 React app
│   ├── public/             Icons and artwork
│   └── src/
│       ├── components/     Layout, checkout, maps, chat, shared UI
│       ├── context/        Session, location, cart, live updates
│       ├── lib/            API client, formatting, places, drafts, payment
│       └── pages/          Public, customer, supplier and admin pages
├── server/                 Express API
│   ├── scripts/            Create admin, sync indexes, local demo data
│   ├── src/
│   │   ├── config/         Settings, database, logging
│   │   ├── routes/         Every URL, with its role and validator
│   │   ├── validators/     Zod input rules
│   │   ├── controllers/    HTTP in, HTTP out
│   │   ├── services/       Business rules
│   │   ├── models/         Mongoose schemas and indexes
│   │   ├── realtime/       Socket.IO
│   │   └── middleware/     Sign-in, limits, uploads, errors
│   └── tests/              Jest and Supertest
├── e2e/                    Playwright browser tests
└── docs/                   Detailed documents
```

Diagrams of the data and the order states are in [ARCHITECTURE.md](docs/ARCHITECTURE.md). The reasons behind the main choices are in [DECISIONS.md](docs/DECISIONS.md).

## Data model

| Collection | Holds |
|---|---|
| `User` | Customers, supplier owners and admins, with saved addresses |
| `Supplier` | Business profile, location, radius, hours, documents, drivers |
| `Product` | Sealed water items, price and stock |
| `Tanker` | Capacity, uses, pricing, documents and potable status |
| `TankerSlot` | One row per 30 minutes booked, which makes double booking impossible |
| `Order`, `TankerBooking` | Purchases with their status history |
| `Payment` | Amount, method, gateway IDs, refunds |
| `Cart` | One cart per customer |
| `Review`, `Complaint` | Tied to a real order |
| `Notification`, `AuditLog` | Messages to users, and admin actions |
| `RefreshToken` | Hashed sessions |
| `FileAsset`, `FileBlob` | Uploaded files and their content |
| `GeoCache` | Saved address searches |

All money is stored as whole paise, so there are no rounding errors.

## API

The base path is `/api`. Every endpoint is listed in [API.md](docs/API.md).

| Group | Path | Who |
|---|---|---|
| Sign-in | `/api/auth/*` | Everyone |
| Search and public data | `/api/products`, `/api/suppliers`, `/api/tankers` | Everyone |
| Chat | `/api/assistant` | Everyone |
| Driver location | `/api/track/:token` | Holder of the signed link |
| Customer | `/api/customer/*` | Customers |
| Supplier | `/api/supplier/*` | Suppliers |
| Admin | `/api/admin/*` | Admins |
| Payment webhook | `/api/webhooks/razorpay` | Razorpay, by signature |

```json
{ "success": true, "data": {}, "meta": { "page": 1, "limit": 20, "total": 42, "pages": 3 } }
```

```json
{ "success": false, "error": { "code": "...", "message": "...", "details": [], "requestId": "..." } }
```

## Validation, errors and security

| Risk | Protection |
|---|---|
| Bad or hostile input | Every request body, query and ID is checked with Zod before a controller runs |
| Stolen password data | Passwords are hashed with bcrypt and never returned |
| Stolen session | Access token lasts 15 minutes. Refresh tokens work once, and replaying one ends the session |
| Password guessing | Limits per address and per account |
| Wrong role or owner | Role checks on each route group, and ownership checks on each record |
| Overselling | Stock is checked and reduced in one atomic step inside a transaction |
| Double booking | A unique database index on tanker and time |
| Double-clicking | An idempotency key returns the first result again |
| Fake payment | Signature, order, amount, currency and state are all checked with Razorpay |
| Private documents | Only the owner and admins can open them, and file type is checked by content |
| Customer privacy | Phone and full address stay hidden until the supplier accepts |

## Setup and running

You need Node.js 22 and Docker, or any MongoDB running as a replica set.

**1. Get the code and start the database**

```bash
git clone https://github.com/Sambhunath-Sahu/frigga-aqua.git
cd frigga-aqua
docker compose up -d
```

**2. Start the API**

```bash
cd server
npm install
cp .env.example .env.development     # then set JWT_ACCESS_SECRET
npm run seed:demo                    # optional, local databases only
npm run dev                          # http://localhost:5000/api/health
```

**3. Start the site, in a second terminal**

```bash
cd client
npm install
npm run dev                          # http://localhost:5173
```

After `seed:demo`, the local sign-ins are `customer@demo.local`, `supplier@demo.local` and `admin@demo.local`, with the password `DemoPass123`. The live site uses the [demo logins](#demo-logins) at the top. To create a real admin, run `npm run create-admin` in `server`.

## Environment variables

Copy the example files. Never commit the copies.

| Variable | Needed | Purpose |
|---|---|---|
| `APP_ENV` | Yes | `development`, `staging` or `production` |
| `MONGODB_URI` | Yes | Database connection |
| `MONGODB_DB` | No | Use a different database name on the same cluster |
| `JWT_ACCESS_SECRET` | Yes | Signs access tokens |
| `CLIENT_URL`, `CORS_ORIGINS` | Yes | Address of the site, and who may call the API |
| `TRUST_PROXY_HOPS` | When hosted | Number of proxies in front of the API |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | For online payment | Turns on card, UPI, net banking and wallet |
| `RAZORPAY_WEBHOOK_SECRET` | With live keys | Verifies Razorpay's messages |
| `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | For email | Turns on email |
| `CLOUDINARY_*` | No | Stores files there instead of in MongoDB |
| `DEMO_MODE`, `DEMO_PASSWORD` | Demo only | Adds labelled demo data. Refused in production |
| `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PHONE`, `ADMIN_PASSWORD` | First start | Creates the first admin |
| `VITE_API_URL`, `VITE_SOCKET_URL`, `VITE_SITE_URL` | When hosted | Addresses used by the site |

When a service has no keys, the app says that feature is off. It never pretends.

## Deployment

| Part | Host | How it updates |
|---|---|---|
| Site | Vercel | By itself on each push to `main` |
| API | Render | Manual Deploy, then Deploy latest commit |
| Database | MongoDB Atlas | Indexes are created when the API starts |

The full steps, including switching from demo to real business, are in [DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Testing

Last full run: **31 December 2026**, on Node.js 22, a real MongoDB replica set and Chrome.

| Suite | Type | Location | Cases | Passed |
|---|---|---|---|---|
| Money, time and cancel rules | Unit | `client/src/lib/format.test.js` | 3 | 3 |
| Accounts, sign-in and sessions | API and database | `server/tests/auth.test.js` | 23 | 23 |
| Drinking water: search, cart, orders and delivery | API and database | `server/tests/water.test.js` | 20 | 20 |
| Water tankers: verification, booking and time slots | API and database | `server/tests/tanker.test.js` | 18 | 18 |
| Online payments, webhooks, expiry and refunds | API and database | `server/tests/payment.test.js` | 21 | 21 |
| Live updates over sockets | API and database | `server/tests/realtime.test.js` | 3 | 3 |
| Admin, documents, complaints and platform checks | API and database | `server/tests/admin.test.js` | 15 | 15 |
| Live location, chat assistant, India-wide data and real-business mode | API and database | `server/tests/assist.test.js` | 38 | 38 |
| Rate limits and caching | API and database | `server/tests/ratelimit.test.js` | 3 | 3 |
| Whole journeys in a real browser | End to end | `e2e/tests/marketplace.spec.js` | 22 | 22 |
| **Total** | | | **166** | **166** |

Server code coverage is 92% of lines, 89% of statements, 88% of functions and 73% of branches.

```bash
cd server && npm test                                       # 141 API and database tests
cd client && npm test                                       # 3 unit tests
cd client && npm run build                                  # needed before the browser tests
cd e2e && npm install && npx playwright install chromium && npm test   # 22 browser tests
```

The tests start their own temporary MongoDB, so they never touch real data. Razorpay, email and Cloudinary are replaced by local stand-ins that speak the same HTTP.

## Test cases

### Unit tests (3)

File: [`client/src/lib/format.test.js`](client/src/lib/format.test.js)

| ID | Test case | Example input | Expected | Result |
|---|---|---|---|---|
| UNIT-01 | Money survives the round trip without rounding drift | `19.99` rupees, `125000` paise | `1999` paise, `₹1,250` | Pass |
| UNIT-02 | Delivery estimates read naturally | 60 to 95 minutes | `1 hr to 1 hr 35 min` | Pass |
| UNIT-03 | The cancel button matches the server rules | Order being prepared, tanker with driver assigned | Cannot cancel, can cancel | Pass |

### API and database tests (141)

#### Accounts, sign-in and sessions (23)

File: [`server/tests/auth.test.js`](server/tests/auth.test.js)

| ID | Area | Test case | Result |
|---|---|---|---|
| AUTH-01 | Registration | Creates a customer, normalises the phone and never returns the password hash | Pass |
| AUTH-02 | Registration | Creates a supplier as pending, not publicly visible | Pass |
| AUTH-03 | Registration | Takes a supplier from any Indian state, and refuses one abroad or with an unknown state | Pass |
| AUTH-04 | Registration | Refuses a duplicate email | Pass |
| AUTH-05 | Registration | Refuses a duplicate phone | Pass |
| AUTH-06 | Registration | Refuses a weak password: short | Pass |
| AUTH-07 | Registration | Refuses a weak password: no number | Pass |
| AUTH-08 | Registration | Refuses a weak password: over 72 bytes | Pass |
| AUTH-09 | Login | Works with the right password | Pass |
| AUTH-10 | Login | Gives the same answer for a wrong password and an unknown account | Pass |
| AUTH-11 | Login | Is not fooled by a NoSQL operator | Pass |
| AUTH-12 | Access control | /api/customer/cart needs sign-in | Pass |
| AUTH-13 | Access control | /api/supplier/overview needs sign-in | Pass |
| AUTH-14 | Access control | /api/admin/overview needs sign-in | Pass |
| AUTH-15 | Access control | /api/notifications needs sign-in | Pass |
| AUTH-16 | Access control | Roles cannot reach each other | Pass |
| AUTH-17 | Access control | A tampered token is refused | Pass |
| AUTH-18 | Sessions | Refresh rotates the token, and replaying an old one later revokes the whole session | Pass |
| AUTH-19 | Sessions | Refresh needs the app header, which a cross-site form cannot send | Pass |
| AUTH-20 | Sessions | Logout ends the session | Pass |
| AUTH-21 | Email links | Verification works once | Pass |
| AUTH-22 | Email links | Password reset signs out every device and the link works once | Pass |
| AUTH-23 | Email links | Forgot password does not reveal whether an account exists | Pass |

#### Drinking water: search, cart, orders and delivery (20)

File: [`server/tests/water.test.js`](server/tests/water.test.js)

| ID | Area | Test case | Result |
|---|---|---|---|
| WATER-01 | Discovery | Lists stocked products with distance and an estimate, using the supplier's own radius | Pass |
| WATER-02 | Discovery | Never exposes a supplier's phone, email or documents | Pass |
| WATER-03 | Discovery | Hides out of stock, unavailable, unapproved and closed | Pass |
| WATER-04 | Discovery | Drops a supplier whose required document has expired | Pass |
| WATER-05 | Discovery | Filters by size, searches safely and sorts by price | Pass |
| WATER-06 | Discovery | Refuses a location outside the service area | Pass |
| WATER-07 | Discovery | Address search caches geocoder answers and never invents a place | Pass |
| WATER-08 | Cart | Adds, updates, totals and removes | Pass |
| WATER-09 | Cart | Holds one supplier at a time and asks before replacing | Pass |
| WATER-10 | Ordering | Saves the order, takes the stock, empties the cart and tells the supplier | Pass |
| WATER-11 | Ordering | Ten customers racing for the last 3 cans: exactly 3 succeed and stock ends at 0 | Pass |
| WATER-12 | Ordering | A double-clicked order is created once | Pass |
| WATER-13 | Ordering | Refuses a stale price | Pass |
| WATER-14 | Ordering | Refuses an address beyond the supplier's radius, and COD where it is not offered | Pass |
| WATER-15 | Ordering | Charges delivery below the free threshold only | Pass |
| WATER-16 | Fulfilment | Runs from acceptance to delivery, then confirmation and rating | Pass |
| WATER-17 | Fulfilment | Cancelling and rejecting both return the stock | Pass |
| WATER-18 | Fulfilment | Customers cannot cancel once it is being prepared | Pass |
| WATER-19 | Fulfilment | Accept and cancel at the same moment: one wins, stock stays right | Pass |
| WATER-20 | Fulfilment | Other customers and suppliers cannot see or change it | Pass |

#### Water tankers: verification, booking and time slots (18)

File: [`server/tests/tanker.test.js`](server/tests/tanker.test.js)

| ID | Area | Test case | Result |
|---|---|---|---|
| TANK-01 | Registration and verification | Normalises the number, starts pending and stays hidden | Pass |
| TANK-02 | Registration and verification | Refuses an unsupported capacity and an unlisted use such as drinking | Pass |
| TANK-03 | Registration and verification | Cannot be verified without its documents | Pass |
| TANK-04 | Registration and verification | Changing a verified fact sends it back for review | Pass |
| TANK-05 | Potable and non-potable separation | A potable claim means nothing until an admin verifies an in-date report | Pass |
| TANK-06 | Potable and non-potable separation | Potable cannot be granted when the supplier never declared it | Pass |
| TANK-07 | Potable and non-potable separation | The customer must acknowledge non-potable water, and drinking is not a bookable use | Pass |
| TANK-08 | Discovery and pricing | Filters by capacity and use, and shows source, price and distance | Pass |
| TANK-09 | Discovery and pricing | Adds the distance charge beyond the included kilometres | Pass |
| TANK-10 | Discovery and pricing | Respects operating hours | Pass |
| TANK-11 | Booking conflicts | Eight customers racing for one slot: exactly one gets it | Pass |
| TANK-12 | Booking conflicts | A double-clicked booking returns the same booking, not "slot taken" | Pass |
| TANK-13 | Booking conflicts | A partial overlap is refused, back to back is allowed | Pass |
| TANK-14 | Booking conflicts | A booked tanker disappears from search for that time only | Pass |
| TANK-15 | Booking conflicts | A cancelled booking frees the slot | Pass |
| TANK-16 | Booking conflicts | A rejected booking frees the slot | Pass |
| TANK-17 | Booking conflicts | Refuses times that are too soon or too far ahead | Pass |
| TANK-18 | General | The full delivery workflow runs in order, ending with a complaint | Pass |

#### Online payments, webhooks, expiry and refunds (21)

File: [`server/tests/payment.test.js`](server/tests/payment.test.js)

| ID | Area | Test case | Result |
|---|---|---|---|
| PAY-01 | Checkout | Creates one gateway order, marked test, and hides the unpaid order from the supplier | Pass |
| PAY-02 | Checkout | A verified payment releases the order to the supplier | Pass |
| PAY-03 | Checkout | An authorized payment is captured, not left to lapse | Pass |
| PAY-04 | Checkout | If the gateway is down, nothing is left half done | Pass |
| PAY-05 | Payments are never trusted from the browser | A forged signature is refused | Pass |
| PAY-06 | Payments are never trusted from the browser | A real payment for a different amount is refused | Pass |
| PAY-07 | Payments are never trusted from the browser | A signed but failed payment is refused | Pass |
| PAY-08 | Payments are never trusted from the browser | Another customer cannot verify it | Pass |
| PAY-09 | Payments are never trusted from the browser | A reported failure is recorded and the order can still be paid | Pass |
| PAY-10 | Webhooks | Settle the order when the browser never returns | Pass |
| PAY-11 | Webhooks | A bad signature is refused | Pass |
| PAY-12 | Webhooks | Callback and repeated webhooks together have exactly one effect | Pass |
| PAY-13 | Webhooks | Payment.failed is logged without closing the order | Pass |
| PAY-14 | Expiry | An unpaid order closes and returns its stock | Pass |
| PAY-15 | Expiry | A payment whose callback and webhook were both lost is found before expiry | Pass |
| PAY-16 | Expiry | Money that arrives after expiry is refunded | Pass |
| PAY-17 | Refunds | Cancelling a paid order refunds it once, in full | Pass |
| PAY-18 | Refunds | A rejected tanker booking is refunded | Pass |
| PAY-19 | Refunds | A failed refund is visible to admins, who can retry it without paying twice | Pass |
| PAY-20 | Refunds | An active order cannot be refunded without cancelling it | Pass |
| PAY-21 | General | An idempotent retry of an online order returns the same checkout | Pass |

#### Live updates over sockets (3)

File: [`server/tests/realtime.test.js`](server/tests/realtime.test.js)

| ID | Area | Test case | Result |
|---|---|---|---|
| LIVE-01 | General | A socket without a valid token is refused | Pass |
| LIVE-02 | General | An order reaches the supplier, admin and customer live, and nobody else | Pass |
| LIVE-03 | General | Deactivating an account closes its open socket | Pass |

#### Admin, documents, complaints and platform checks (15)

File: [`server/tests/admin.test.js`](server/tests/admin.test.js)

| ID | Area | Test case | Result |
|---|---|---|---|
| ADMIN-01 | Supplier approval | Is blocked until every required document is verified | Pass |
| ADMIN-02 | Supplier approval | Suspension hides the supplier at once and blocks new orders | Pass |
| ADMIN-03 | Supplier approval | Rejecting a required document takes an approved supplier offline | Pass |
| ADMIN-04 | Supplier approval | Adding a new service sends an approved supplier back to review | Pass |
| ADMIN-05 | Documents | Are private to the owner and admins | Pass |
| ADMIN-06 | Documents | A disguised or oversized file is refused | Pass |
| ADMIN-07 | Documents | Expiring documents show up in the compliance list | Pass |
| ADMIN-08 | General | Deactivating a customer ends their session immediately | Pass |
| ADMIN-09 | General | Complaints reach the supplier and admin, and the outcome reaches the customer | Pass |
| ADMIN-10 | General | Admins can cancel an active order with a reason, and it is audited | Pass |
| ADMIN-11 | General | Analytics match the database | Pass |
| ADMIN-12 | Notifications tell the truth about email | Accepted by the provider, or failed with the reason | Pass |
| ADMIN-13 | Platform | Health reports the database without leaking configuration | Pass |
| ADMIN-14 | Platform | Security headers, CORS allowlist and error shape | Pass |
| ADMIN-15 | Platform | Discovery uses the geospatial index | Pass |

#### Live location, chat assistant, India-wide data and real-business mode (38)

File: [`server/tests/assist.test.js`](server/tests/assist.test.js)

| ID | Area | Test case | Result |
|---|---|---|---|
| ASSIST-01 | Live location | Is accepted only while on the way, shown to the customer, and wiped on delivery | Pass |
| ASSIST-02 | Live location | An old position is marked stale instead of passing as live | Pass |
| ASSIST-03 | Live location | A forged link is refused, and the customer never receives the driver link | Pass |
| ASSIST-04 | Assistant: my orders | "Where is my water now?" gives the real status | Pass |
| ASSIST-05 | Assistant: my orders | "track my order" gives the real status | Pass |
| ASSIST-06 | Assistant: my orders | "mera pani kahan hai" gives the real status | Pass |
| ASSIST-07 | Assistant: my orders | "where is the driver location of my delivery" gives the real status | Pass |
| ASSIST-08 | Assistant: my orders | "order status" gives the real status | Pass |
| ASSIST-09 | Assistant: my orders | Gives the live distance and time from the driver's position | Pass |
| ASSIST-10 | Assistant: my orders | Says so when there is no live location, rather than guessing | Pass |
| ASSIST-11 | Assistant: my orders | Knows whether an order can still be cancelled, and never cancels it | Pass |
| ASSIST-12 | Assistant: my orders | Will not reveal another customer's order, even with its number | Pass |
| ASSIST-13 | Assistant: everything else | Prices, stock and tankers come from the database | Pass |
| ASSIST-14 | Assistant: everything else | "can I drink the tanker water?" | Pass |
| ASSIST-15 | Assistant: everything else | "How can I pay?" | Pass |
| ASSIST-16 | Assistant: everything else | "what is your refund policy" | Pass |
| ASSIST-17 | Assistant: everything else | "I want to become a supplier" | Pass |
| ASSIST-18 | Assistant: everything else | "the water has a bad smell" | Pass |
| ASSIST-19 | Assistant: everything else | "which suppliers are near me" | Pass |
| ASSIST-20 | Assistant: everything else | "are suppliers verified" | Pass |
| ASSIST-21 | Assistant: everything else | "hello" | Pass |
| ASSIST-22 | Assistant: everything else | "forgot my password" | Pass |
| ASSIST-23 | Assistant: everything else | "who won the cricket match" | Pass |
| ASSIST-24 | Assistant: everything else | "&lt;script&gt;alert(1)&lt;/script&gt;" | Pass |
| ASSIST-25 | Assistant: everything else | Suppliers get their own numbers | Pass |
| ASSIST-26 | General | Demo data can be added once | Pass |
| ASSIST-27 | India-wide demo data | Covers all 28 states and 8 union territories | Pass |
| ASSIST-28 | India-wide demo data | Adds vendors, deliveries and ratings that agree with each other, once | Pass |
| ASSIST-29 | India-wide demo data | Sorts by rating and filters by a minimum rating | Pass |
| ASSIST-30 | India-wide demo data | The main demo customer has a delivery waiting to be rated | Pass |
| ASSIST-31 | Running for real | Uploads are kept in the database and served back byte for byte | Pass |
| ASSIST-32 | Running for real | The first admin comes from settings, once, and only with a strong password | Pass |
| ASSIST-33 | Running for real | Someone outside every delivery area is pointed to the nearest supplier | Pass |
| ASSIST-34 | UPI at the door and suppliers added by admins | The UPI ID is checked, and shown only to the customer of an accepted order | Pass |
| ASSIST-35 | UPI at the door and suppliers added by admins | Only an admin can add a supplier, who still needs verified documents | Pass |
| ASSIST-36 | General | Nobody can change the password of a shared demo login | Pass |
| ASSIST-37 | General | Changing the demo password in the settings changes every demo login, and no real one | Pass |
| ASSIST-38 | General | One-click demo sign-in works only while the demo is on | Pass |

#### Rate limits and caching (3)

File: [`server/tests/ratelimit.test.js`](server/tests/ratelimit.test.js)

| ID | Area | Test case | Result |
|---|---|---|---|
| LIMIT-01 | General | Repeated wrong passwords from one address are blocked, without locking out other people | Pass |
| LIMIT-02 | General | Forging a new address on every try does not get around the limit on an account | Pass |
| LIMIT-03 | General | API responses are never cacheable by the CDN in front | Pass |

### Browser tests (22)

File: [`e2e/tests/marketplace.spec.js`](e2e/tests/marketplace.spec.js). These run in order on the production build, starting from an empty database.

| ID | Who | Test case | Result |
|---|---|---|---|
| E2E-01 | Supplier | A supplier registers and uploads documents | Pass |
| E2E-02 | Supplier | The supplier adds a product, a driver and a tanker | Pass |
| E2E-03 | Customer | Customers cannot see the supplier before approval | Pass |
| E2E-04 | Admin | An admin checks the documents and approves the supplier and tanker | Pass |
| E2E-05 | Customer | A customer signs up and orders water, paying cash | Pass |
| E2E-06 | Customer and supplier | The order appears for the supplier by itself, and every step reaches the customer live | Pass |
| E2E-07 | Customer | A tanker needs the non-potable acknowledgement, then is paid online | Pass |
| E2E-08 | Customer and supplier | The supplier rejects it and the customer is refunded | Pass |
| E2E-09 | Supplier and admin | Dashboards show the real numbers | Pass |
| E2E-10 | All roles | The session survives a reload, and other roles are kept out | Pass |
| E2E-11 | Supplier and admin | Suppliers and admins always land on their dashboard, never on a dead page | Pass |
| E2E-12 | Visitor, phone | Every public page works on a phone without sideways scrolling | Pass |
| E2E-13 | Customer | Switching between water orders and tanker bookings never breaks the page | Pass |
| E2E-14 | Customer | A delivered order can be ordered again | Pass |
| E2E-15 | Visitor | A refresh keeps what was typed, but never a password | Pass |
| E2E-16 | Customer | A tab left open during an update loads the new version by itself | Pass |
| E2E-17 | Visitor | The page survives being translated by the browser | Pass |
| E2E-18 | Visitor | A sleeping server is waited for, not reported as broken | Pass |
| E2E-19 | Visitor | Real mode shows no demo wording anywhere | Pass |
| E2E-20 | Customer and supplier | A customer can scan the supplier UPI code at the door, once the order is accepted | Pass |
| E2E-21 | Admin | An admin adds a supplier, uploads their papers and approves them | Pass |
| E2E-22 | Visitor | A new visitor can find how to become a supplier | Pass |

### Checks run by hand or by script

These are not part of the automated suites.

| ID | Where | Check | Result |
|---|---|---|---|
| CHK-01 | Live site | Health reports the server running and the database connected | Pass |
| CHK-02 | Live site | Opening `/orders` directly loads the app | Pass |
| CHK-03 | Live site | A missing old script file returns 404 instead of a web page | Pass |
| CHK-04 | Live site | A remote point in Rajasthan is directed to the nearest supplier, Jodhpur, 227 km away | Pass |
| CHK-05 | Live site | Supplier search in Mumbai returns suppliers | Pass |
| CHK-06 | Live site | Adding a supplier as admin without signing in is refused with 401 | Pass |
| CHK-07 | Live site | The sign-up page and bottom menu appear | Pass |
| CHK-08 | Local | Random clicking through every role, on desktop and phone sizes, causes no crash | Pass, after the fix for bug 3 |
| CHK-09 | Local | The UPI QR code decodes to the right UPI ID, amount and order number | Pass |
| CHK-10 | Local | The production build completes | Pass |

### Not tested

- Real Razorpay, Cloudinary and email accounts.
- Signed-in ordering, checkout, tracking and admin pages on the live site. They were tested locally on the same code.
- Safari, Firefox, screen readers, heavy load, and an outside security review.
- The backup and restore commands.

## Bugs found and fixed

| # | Bug | Cause | Fix | Covered by |
|---|---|---|---|---|
| 1 | A double-clicked order said "cart is empty" | The second click saw a cart the first had already emptied | It now returns the first order. Bookings had the same flaw | WATER, TANK |
| 2 | New suppliers could not register | An empty free-delivery limit failed validation | Empty is now allowed | E2E-01 |
| 3 | Switching between water orders and tanker bookings crashed the page | The old list was drawn with the new layout for a moment | Loaded data is now tied to the list it belongs to | E2E-13 |
| 4 | A tab left open during an update crashed | It asked for a script file that no longer existed | It reloads to the new version | E2E-16 |
| 5 | Adding to cart straight after a refresh led to the sign-in page | The session had not been restored yet | The button waits for it | Fixed in code |
| 6 | The map threw an error when leaving the page | It was still animating | The animation stops first | Fixed in code |
| 7 | Admins and suppliers could reach a "This page has run dry" page | Links and saved addresses for another role were treated as missing | Each role is sent to its own dashboard | E2E-11 |

## AI development experience

The application code, tests and documents were first written with the help of an AI coding assistant, from Sambhunath's requirements.

### Code0 activities

The assessment asks for 3 to 5 activities done with the [Code0 VS Code extension](https://marketplace.visualstudio.com/items?itemName=frigga.code0). Sambhunath adds each one here after doing it.

| # | Task with Code0 | How it helped | What I verified myself | Outcome and commit |
|---|---|---|---|---|

## Known limitations

- Razorpay, Cloudinary and email are not set up on the live demo, so payment there is on delivery only.
- Online payments go to the platform's Razorpay account. The app shows what each supplier earned but does not pay them. Split payouts need Razorpay Route.
- UPI at the door goes straight to the supplier, so the app cannot confirm it. The supplier checks that it arrived.
- There are no GST invoices.
- Live location stops if the driver closes the page or locks the phone.
- There is no SMS or WhatsApp, and mobile numbers are not verified by OTP.
- Distances are straight lines, and delivery estimates use assumed speeds.
- The API runs as one instance. A second needs the Socket.IO Redis adapter.
- The policy pages are drafts for a lawyer to review.

## More documents

| File | What it covers |
|---|---|
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | Diagrams, data model, order and booking states |
| [DECISIONS.md](docs/DECISIONS.md) | Why it is built this way |
| [API.md](docs/API.md) | Every endpoint |
| [DEPLOYMENT.md](docs/DEPLOYMENT.md) | Atlas, Render, Vercel, Razorpay, domain, backups |
| [COMPLIANCE.md](docs/COMPLIANCE.md) | Supplier verification, and what to check with a professional |
| [TEST_REPORT.md](docs/TEST_REPORT.md) | Test summary and what was not tested |
