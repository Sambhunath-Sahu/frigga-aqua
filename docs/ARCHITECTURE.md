# Architecture

```mermaid
flowchart LR
  B[Browser<br>React app] -->|pages and /api, first-party cookie| V[Vercel]
  V -->|rewrites /api| R[Render<br>Express API]
  B <-->|WebSocket with access token| R
  R --> M[(MongoDB Atlas)]
  R --> P[Razorpay]
  P -->|signed webhook| R
  R --> C[Cloudinary]
  R --> E[SMTP provider]
  R --> N[OpenStreetMap geocoder]
  B --> T[OpenStreetMap tiles]
  B --> K[Razorpay Checkout]
```

## Server layout

| Folder | Role |
|---|---|
| `routes` | URL, role and validator for each endpoint, on one page |
| `validators` | Zod schemas. Handlers only ever see validated input |
| `controllers` | HTTP in, HTTP out |
| `services` | Business rules: discovery, fulfilment, payments, compliance, analytics |
| `models` | Mongoose schemas and indexes |
| `realtime` | Socket.IO authentication and rooms |

## Data model

```mermaid
erDiagram
  USER ||--o| SUPPLIER : owns
  SUPPLIER ||--o{ PRODUCT : sells
  SUPPLIER ||--o{ TANKER : runs
  USER ||--o{ ORDER : places
  USER ||--o{ TANKER_BOOKING : places
  ORDER ||--|| PAYMENT : has
  TANKER_BOOKING ||--|| PAYMENT : has
  TANKER_BOOKING ||--o{ TANKER_SLOT : reserves
  TANKER ||--o{ TANKER_SLOT : has
  ORDER ||--o| REVIEW : receives
  ORDER ||--o{ COMPLAINT : receives
  USER ||--o{ NOTIFICATION : gets
```

Also: `Cart`, `RefreshToken`, `FileAsset`, `AuditLog`, `GeoCache`. All money is stored as whole paise.

## Order states

```mermaid
stateDiagram-v2
  [*] --> PAYMENT_PENDING : online
  [*] --> PENDING : cash
  PAYMENT_PENDING --> PENDING : payment verified
  PAYMENT_PENDING --> EXPIRED : 15 minutes
  PENDING --> ACCEPTED
  PENDING --> REJECTED
  ACCEPTED --> PREPARING
  PREPARING --> DRIVER_ASSIGNED
  DRIVER_ASSIGNED --> OUT_FOR_DELIVERY
  OUT_FOR_DELIVERY --> DELIVERED
  PENDING --> CANCELLED
  ACCEPTED --> CANCELLED
```

Tankers run Pending, Accepted, Driver Assigned, Dispatched, Out for Delivery, Arrived, Filling, Delivered. The allowed moves and who may make them are in `TRANSITIONS` in `server/src/constants.js`. Suppliers and admins can also cancel later, with a reason. Any close without delivery returns the stock or frees the slot, and refunds online payments.

## Scaling past one API instance

Bookings, stock, payments and expiry are already safe across instances because the database decides. Three things are not shared: sockets (add `@socket.io/redis-adapter`), rate limits (add a Redis store) and the geocoder queue.
