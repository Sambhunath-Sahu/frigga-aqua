# Test report

Run on 31 December 2026, Node.js 22, MongoDB 8.0.40 as a real replica set, Chrome.

| Suite | Result |
|---|---|
| API and database (Jest, Supertest) | 141 of 141 passed |
| Browser (Playwright) | 22 of 22 passed |
| Frontend unit (Vitest) | 3 of 3 passed |
| Frontend production build | Passed |
| `npm audit`, production dependencies | 0 known vulnerabilities, server and client |
| Clean production install, start, health check, shutdown | Passed |

Every test case is listed by ID in the [README](../README.md#test-cases). Server coverage is 92% of lines, 89% of statements, 88% of functions and 73% of branches. The least covered file is `storage.service.js`, because its Cloudinary branch needs an account.

## Highlights

| Area | Proven by |
|---|---|
| No overselling | 10 customers race for 3 cans. 3 orders, stock ends at 0 |
| No double booking | 8 customers race for 1 slot. 1 booking |
| No duplicate orders | Double-clicked order and booking each return one result |
| Payments | Forged signature, wrong amount, failed payment and another customer's payment are all refused |
| Payment timing | Callback plus three webhooks at once have one effect. Late payments are refunded |
| Refunds | Retried three times at once, one refund reaches the gateway |
| Privacy | Other customers and suppliers get 404. Sockets send nothing to strangers. Address hidden until acceptance |
| Water safety | Potable label needs a verified report and lapses with it. Drinking is not a bookable use |
| Live location | Accepted only while on the way, marked stale after 2 minutes, wiped on delivery, forged links refused |
| Chat assistant | Answers match the database. It will not reveal another customer's order, even with the number |
| All India | 36 states and union territories. Demo ratings always match real delivered demo orders |
| Real time | Supplier and customer pages update without a reload |

## Bugs the tests found, now fixed

1. A double-clicked order returned "cart is empty" for the second click. The same flaw affected bookings.
2. New suppliers could not register, because an empty free-delivery limit failed validation.
3. Switching between water orders and tanker bookings could crash the page, because the old list was drawn with the new layout for a moment.
4. A tab left open during a deploy crashed on its next page. It now loads the new version by itself.
5. Tapping Add straight after a refresh sent signed-in customers to the sign-in page.
6. The map threw an error if you left the page while it was animating.

## Not tested

- Real Razorpay, Cloudinary, SMTP and OpenStreetMap address search. Local stand-ins replaced them.
- On the live site, the signed-out checks listed in the README were run. Signed-in ordering, checkout, tracking and admin pages were tested locally, not on the live site.
- Safari and Firefox, load, screen readers, and a third-party security review.
- The backup and restore commands.
- Audit findings remain in Jest's own dependencies. They are used only for testing and are not deployed.
