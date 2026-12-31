# API

Success: `{ "success": true, "data": ..., "meta": { page, limit, total, pages } }`. Failure: `{ "success": false, "error": { code, message, details, requestId } }`.

Send `Authorization: Bearer <accessToken>`. `/auth/refresh` and `/auth/logout` use the cookie and need the header `X-Requested-With: FriggaAqua`. Lists accept `page` and `limit` (up to 100). `:kind` is `order` or `booking`. Amounts are in paise. Input rules are in `server/src/validators/index.js`.

`POST /api/webhooks/razorpay` accepts only requests signed by Razorpay.

## Authentication

| Method | Path | Handler |
|---|---|---|
| POST | `/api/auth/register` | `auth.registerCustomer` |
| POST | `/api/auth/register-supplier` | `auth.registerSupplier` |
| POST | `/api/auth/login` | `auth.login` |
| POST | `/api/auth/demo` | `auth.demoLogin` |
| POST | `/api/auth/refresh` | `auth.refresh` |
| POST | `/api/auth/logout` | `auth.logout` |
| GET | `/api/auth/me` | `auth.me` |
| POST | `/api/auth/verify-email` | `auth.verifyEmail` |
| POST | `/api/auth/resend-verification` | `auth.resendVerification` |
| POST | `/api/auth/forgot-password` | `auth.forgotPassword` |
| POST | `/api/auth/reset-password` | `auth.resetPassword` |
| POST | `/api/auth/change-password` | `auth.changePassword` |

## Public

| Method | Path | Handler |
|---|---|---|
| GET | `/api/health` | `pub.health` |
| GET | `/api/config` | `pub.config` |
| GET | `/api/products` | `pub.products` |
| GET | `/api/suppliers` | `pub.suppliers` |
| GET | `/api/suppliers/nearest` | `pub.nearest` |
| GET | `/api/suppliers/:id` | `pub.supplierDetail` |
| GET | `/api/suppliers/:id/reviews` | `pub.supplierReviews` |
| GET | `/api/tankers` | `pub.tankers` |
| GET | `/api/tankers/:id/availability` | `pub.tankerAvailability` |
| GET | `/api/geo/search` | `pub.geocode` |
| GET | `/api/files/public/:id` | `pub.publicFile` |
| GET, POST | `/api/track/:token` | `assist.trackInfo`, `assist.trackUpdate` |
| POST | `/api/assistant` | `assist.ask` |

## Any signed-in user

| Method | Path | Handler |
|---|---|---|
| GET | `/api/files/:id` | `pub.privateFile` |
| GET | `/api/notifications` | `customer.notifications` |
| POST | `/api/notifications/read` | `customer.markNotificationsRead` |

## Customer

| Method | Path | Handler |
|---|---|---|
| PUT | `/api/customer/profile` | `customer.updateProfile` |
| POST | `/api/customer/addresses` | `customer.addAddress` |
| PUT | `/api/customer/addresses/:id` | `customer.updateAddress` |
| DELETE | `/api/customer/addresses/:id` | `customer.deleteAddress` |
| GET | `/api/customer/cart` | `customer.getCart` |
| PUT | `/api/customer/cart/items` | `customer.setCartItem` |
| DELETE | `/api/customer/cart` | `customer.clearCart` |
| POST | `/api/customer/orders` | `customer.placeOrder` |
| POST | `/api/customer/bookings` | `customer.placeBooking` |
| GET | `/api/customer/orders` | `customer.listOrders` |
| GET | `/api/customer/orders/:kind/:id` | `customer.orderDetail` |
| POST | `/api/customer/orders/:kind/:id/cancel` | `customer.cancelOrder` |
| POST | `/api/customer/orders/:kind/:id/pay` | `customer.payAgain` |
| POST | `/api/customer/orders/:kind/:id/confirm` | `customer.confirmDelivery` |
| POST | `/api/customer/orders/:kind/:id/review` | `customer.reviewOrder` |
| POST | `/api/customer/orders/:kind/:id/complaints` | `customer.raiseComplaint` |
| POST | `/api/customer/payments/verify` | `customer.verifyPayment` |
| POST | `/api/customer/payments/failed` | `customer.paymentFailed` |

## Supplier

| Method | Path | Handler |
|---|---|---|
| GET | `/api/supplier/overview` | `supplier.overview` |
| GET | `/api/supplier/profile` | `supplier.profile` |
| PATCH | `/api/supplier/profile` | `supplier.updateProfile` |
| POST | `/api/supplier/documents` | `supplier.uploadDocument` |
| POST | `/api/supplier/images` | `supplier.uploadImage` |
| POST | `/api/supplier/drivers` | `supplier.addDriver` |
| PUT | `/api/supplier/drivers/:id` | `supplier.updateDriver` |
| GET | `/api/supplier/products` | `supplier.listProducts` |
| POST | `/api/supplier/products` | `supplier.createProduct` |
| PATCH | `/api/supplier/products/:id` | `supplier.updateProduct` |
| DELETE | `/api/supplier/products/:id` | `supplier.deleteProduct` |
| GET | `/api/supplier/tankers` | `supplier.listTankers` |
| POST | `/api/supplier/tankers` | `supplier.createTanker` |
| PATCH | `/api/supplier/tankers/:id` | `supplier.updateTanker` |
| DELETE | `/api/supplier/tankers/:id` | `supplier.deleteTanker` |
| POST | `/api/supplier/tankers/:id/documents` | `supplier.uploadTankerDocument` |
| GET | `/api/supplier/orders` | `supplier.listOrders` |
| POST | `/api/supplier/orders/:kind/:id/status` | `supplier.changeOrderStatus` |
| GET | `/api/supplier/complaints` | `supplier.listComplaints` |
| POST | `/api/supplier/complaints/:id/respond` | `supplier.respondToComplaint` |

## Admin

| Method | Path | Handler |
|---|---|---|
| GET | `/api/admin/overview` | `admin.overview` |
| GET | `/api/admin/customers` | `admin.listCustomers` |
| GET | `/api/admin/customers/:id` | `admin.customerDetail` |
| PATCH | `/api/admin/customers/:id` | `admin.setCustomerActive` |
| GET | `/api/admin/suppliers` | `admin.listSuppliers` |
| POST | `/api/admin/suppliers` | `admin.addSupplier` |
| GET | `/api/admin/suppliers/:id` | `admin.supplierDetail` |
| POST | `/api/admin/suppliers/:id/documents` | `admin.addSupplierDocument` |
| POST | `/api/admin/suppliers/:id/decision` | `admin.decideSupplier` |
| POST | `/api/admin/suppliers/:id/documents/:docId` | `admin.reviewSupplierDocument` |
| GET | `/api/admin/tankers` | `admin.listTankers` |
| POST | `/api/admin/tankers/:id/decision` | `admin.decideTanker` |
| POST | `/api/admin/tankers/:id/potability` | `admin.decidePotability` |
| POST | `/api/admin/tankers/:id/documents/:docId` | `admin.reviewTankerDocument` |
| GET | `/api/admin/compliance` | `admin.compliance` |
| GET | `/api/admin/orders` | `admin.listOrders` |
| POST | `/api/admin/orders/:kind/:id/cancel` | `admin.cancelOrder` |
| GET | `/api/admin/complaints` | `admin.listComplaints` |
| PATCH | `/api/admin/complaints/:id` | `admin.updateComplaint` |
| GET | `/api/admin/payments` | `admin.listPayments` |
| POST | `/api/admin/payments/:id/refund` | `admin.refundPayment` |
| GET | `/api/admin/audit` | `admin.auditLog` |
