# Decisions, and how to explain them

**How do you stop two customers booking the same tanker?**
MongoDB cannot express "no overlapping ranges" as a constraint. Each booking is split into 30-minute buckets and one `TankerSlot` document is inserted per bucket, with a unique index on `{tanker, bucket}`. Overlapping bookings share at least one bucket, so the second insert fails in the database. Checking first and then writing would leave a gap for a race. Test: eight simultaneous customers, one booking.

**How do you avoid overselling?**
`updateOne({_id, stock: {$gte: qty}}, {$inc: {stock: -qty}})`. The check and the decrement are one atomic operation, inside a transaction with the order. Test: ten customers, three cans, exactly three orders.

**What if the customer double-clicks "Place order"?**
The browser sends an idempotency key and there is a unique index on `{customer, idempotencyKey}`. The first version had a bug that tests caught: the second request saw an already-emptied cart and returned an error. Now it looks for its twin's result before reporting any failure.

**How do you know a payment is real?**
The browser callback only starts a check. The server verifies the HMAC signature, then asks Razorpay for the payment and compares order, amount, currency and captured state. The webhook takes the same path. A conditional update from `created` to `paid` means repeats do nothing.

**What if both the callback and the webhook are lost?**
Before closing an unpaid order, the expiry job asks Razorpay whether it was paid. Money that arrives after closing is refunded automatically.

**Why is the refresh token in a cookie and the access token in memory?**
Script injected into the page cannot read an HttpOnly cookie, and the in-memory token lasts 15 minutes. Refresh tokens are stored hashed and work once. Replaying an old one revokes the whole session.

**Why does Vercel proxy the API?**
Vercel and Render are different sites, so a direct cookie would be third-party, which Safari blocks. The rewrite makes it first-party. Sockets go straight to Render and authenticate with the access token instead.

**Why do all API responses say `no-store`?**
Vercel's CDN respects the origin's cache headers for rewritten requests by default. One cached cart could be served to someone else, so caching is opt-in.

**Why do socket events carry only an ID and a status?**
The client refetches over REST, where access is checked. A mistake in socket routing then cannot leak an address. If the socket drops, pages poll every 20 seconds.

**How is potable water kept separate?**
"Drinking" is not a tanker use at all. The supplier's potable claim is stored apart from the admin-verified date. The label appears only while a verified report is in date, and lapses by itself. For anything else the server refuses the booking without an acknowledgement.

**Why is a supplier's own radius used for search?**
`$geoNear` sorts by true distance from a 2dsphere index, then a filter keeps suppliers whose radius reaches the customer. A locality, city or state name never decides who is "nearby". The state and city lists only move the map.

**Why hide the customer's address until acceptance?**
The supplier needs only area and distance to decide. The rest appears once they commit.

**How does live location work without a driver app?**
The supplier sends the driver a link signed with an HMAC for that one delivery. The page uses the browser's GPS and posts every 10 seconds. The server keeps only the latest point, accepts it only while the order is on its way, and deletes it at the end. The time left is recalculated from that point. After two minutes without an update the app says "last seen" instead of pretending it is live.

**Why is the chat assistant rule-based?**
The questions that matter ("where is it, how long, how much") have exact answers in the database. Patterns pick the question and the same services the pages use supply the answer, so access rules still apply and nothing is invented. The cost is that it only understands questions about the app. A language model could be added to choose the intent, with the answers still coming from these functions.

**Why real MongoDB in tests?**
Transactions, unique indexes and geo queries are the risky parts, and mocks would hide them.
