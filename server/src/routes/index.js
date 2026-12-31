import { Router } from 'express';
import { z } from 'zod';
import * as admin from '../controllers/admin.controller.js';
import * as auth from '../controllers/auth.controller.js';
import * as customer from '../controllers/customer.controller.js';
import * as pub from '../controllers/public.controller.js';
import * as assist from '../controllers/assist.controller.js';
import * as supplier from '../controllers/supplier.controller.js';
import { accountLimiter, assistantLimiter, authLimiter, emailLimiter, loadSupplier, optionalAuth, requireAuth, singleUpload, validate } from '../middleware/index.js';
import * as v from '../validators/index.js';

const kindQuery = { kind: v.kind.default('order') };
const q = z.string().trim().max(60).optional();

/* ---------- /api/auth ---------- */
const authRoutes = Router();
authRoutes.post('/register', authLimiter, validate(v.registerCustomer), auth.registerCustomer);
authRoutes.post('/register-supplier', authLimiter, validate(v.registerSupplier), auth.registerSupplier);
authRoutes.post('/login', accountLimiter, authLimiter, validate(v.login), auth.login);
authRoutes.post('/demo', assistantLimiter, validate(v.demoLogin), auth.demoLogin);
authRoutes.post('/refresh', auth.refresh);
authRoutes.post('/logout', auth.logout);
authRoutes.get('/me', requireAuth(), auth.me);
authRoutes.post('/verify-email', authLimiter, validate(v.tokenOnly), auth.verifyEmail);
authRoutes.post('/resend-verification', requireAuth(), emailLimiter, auth.resendVerification);
authRoutes.post('/forgot-password', emailLimiter, validate(v.emailOnly), auth.forgotPassword);
authRoutes.post('/reset-password', authLimiter, validate(v.resetPassword), auth.resetPassword);
authRoutes.post('/change-password', requireAuth(), authLimiter, validate(v.changePassword), auth.changePassword);

/* ---------- Public ---------- */
const publicRoutes = Router();
publicRoutes.get('/health', pub.health);
publicRoutes.get('/config', pub.config);
publicRoutes.get('/products', validate(v.productSearch), pub.products);
publicRoutes.get('/suppliers', validate(v.supplierSearch), pub.suppliers);
publicRoutes.get('/suppliers/nearest', validate(v.supplierSearch), pub.nearest);
publicRoutes.get('/suppliers/:id', validate(v.idParam), pub.supplierDetail);
publicRoutes.get('/suppliers/:id/reviews', validate({ ...v.idParam, ...v.listQuery() }), pub.supplierReviews);
publicRoutes.get('/tankers', validate(v.tankerSearch), pub.tankers);
publicRoutes.get('/tankers/:id/availability', validate(v.idParam), pub.tankerAvailability);
publicRoutes.get('/geo/search', validate(v.geoSearch), pub.geocode);
publicRoutes.get('/files/public/:id', validate(v.idParam), pub.publicFile);

// The driver has no account. The signed token in the link is the permission, for one delivery only.
publicRoutes.get('/track/:token', validate(v.trackParam), assist.trackInfo);
publicRoutes.post('/track/:token', validate(v.trackUpdate), assist.trackUpdate);
publicRoutes.post('/assistant', assistantLimiter, optionalAuth, validate(v.assistant), assist.ask);

/* ---------- Any signed-in user ---------- */
const accountRoutes = Router();
accountRoutes.use(['/files', '/notifications'], requireAuth());
accountRoutes.get('/files/:id', validate(v.idParam), pub.privateFile);
accountRoutes.get('/notifications', validate(v.listQuery()), customer.notifications);
accountRoutes.post('/notifications/read', customer.markNotificationsRead);

/* ---------- /api/customer ---------- */
const customerRoutes = Router();
customerRoutes.use(requireAuth('customer'));
customerRoutes.put('/profile', validate(v.updateProfile), customer.updateProfile);
customerRoutes.post('/addresses', validate(v.address), customer.addAddress);
customerRoutes.put('/addresses/:id', validate({ ...v.idParam, ...v.address }), customer.updateAddress);
customerRoutes.delete('/addresses/:id', validate(v.idParam), customer.deleteAddress);
customerRoutes.get('/cart', customer.getCart);
customerRoutes.put('/cart/items', validate(v.cartItem), customer.setCartItem);
customerRoutes.delete('/cart', customer.clearCart);
customerRoutes.post('/orders', validate(v.placeOrder), customer.placeOrder);
customerRoutes.post('/bookings', validate(v.placeBooking), customer.placeBooking);
customerRoutes.get('/orders', validate(v.listQuery({ ...kindQuery, state: z.enum(['active', 'all']).default('all') })), customer.listOrders);
customerRoutes.get('/orders/:kind/:id', validate(v.kindIdParam), customer.orderDetail);
customerRoutes.post('/orders/:kind/:id/cancel', validate(v.cancel), customer.cancelOrder);
customerRoutes.post('/orders/:kind/:id/pay', validate(v.kindIdParam), customer.payAgain);
customerRoutes.post('/orders/:kind/:id/confirm', validate(v.kindIdParam), customer.confirmDelivery);
customerRoutes.post('/orders/:kind/:id/review', validate(v.review), customer.reviewOrder);
customerRoutes.post('/orders/:kind/:id/complaints', validate(v.complaint), customer.raiseComplaint);
customerRoutes.post('/payments/verify', validate(v.verifyPayment), customer.verifyPayment);
customerRoutes.post('/payments/failed', validate(v.paymentFailure), customer.paymentFailed);

/* ---------- /api/supplier ---------- */
const supplierRoutes = Router();
supplierRoutes.use(requireAuth('supplier'), loadSupplier);
supplierRoutes.get('/overview', supplier.overview);
supplierRoutes.get('/profile', supplier.profile);
supplierRoutes.patch('/profile', validate(v.supplierProfile), supplier.updateProfile);
supplierRoutes.post('/documents', singleUpload, validate(v.document), supplier.uploadDocument);
supplierRoutes.post('/images', singleUpload, supplier.uploadImage);
supplierRoutes.post('/drivers', validate(v.driver), supplier.addDriver);
supplierRoutes.put('/drivers/:id', validate({ ...v.idParam, ...v.driver }), supplier.updateDriver);
supplierRoutes.get('/products', validate(v.listQuery()), supplier.listProducts);
supplierRoutes.post('/products', validate(v.productCreate), supplier.createProduct);
supplierRoutes.patch('/products/:id', validate(v.productUpdate), supplier.updateProduct);
supplierRoutes.delete('/products/:id', validate(v.idParam), supplier.deleteProduct);
supplierRoutes.get('/tankers', validate(v.listQuery()), supplier.listTankers);
supplierRoutes.post('/tankers', validate(v.tankerCreate), supplier.createTanker);
supplierRoutes.patch('/tankers/:id', validate(v.tankerUpdate), supplier.updateTanker);
supplierRoutes.delete('/tankers/:id', validate(v.idParam), supplier.deleteTanker);
supplierRoutes.post('/tankers/:id/documents', singleUpload, validate({ ...v.idParam, ...v.document }), supplier.uploadTankerDocument);
supplierRoutes.get('/orders', validate(v.listQuery({ ...kindQuery, state: z.enum(['new', 'active', 'closed', 'all']).default('all') })), supplier.listOrders);
supplierRoutes.post('/orders/:kind/:id/status', validate(v.statusChange), supplier.changeOrderStatus);
supplierRoutes.get('/complaints', validate(v.listQuery()), supplier.listComplaints);
supplierRoutes.post('/complaints/:id/respond', validate(v.complaintResponse), supplier.respondToComplaint);

/* ---------- /api/admin ---------- */
const adminRoutes = Router();
adminRoutes.use(requireAuth('admin'));
adminRoutes.get('/overview', admin.overview);
adminRoutes.get('/customers', validate(v.listQuery({ q })), admin.listCustomers);
adminRoutes.get('/customers/:id', validate(v.idParam), admin.customerDetail);
adminRoutes.patch('/customers/:id', validate(v.setActive), admin.setCustomerActive);
adminRoutes.get('/suppliers', validate(v.listQuery({ q, status: z.enum(['pending', 'approved', 'rejected', 'suspended']).optional() })), admin.listSuppliers);
adminRoutes.post('/suppliers', validate(v.registerSupplier), admin.addSupplier);
adminRoutes.post('/suppliers/:id/documents', singleUpload, validate({ ...v.idParam, ...v.document }), admin.addSupplierDocument);
adminRoutes.get('/suppliers/:id', validate(v.idParam), admin.supplierDetail);
adminRoutes.post('/suppliers/:id/decision', validate(v.supplierDecision), admin.decideSupplier);
adminRoutes.post('/suppliers/:id/documents/:docId', validate(v.documentReview), admin.reviewSupplierDocument);
adminRoutes.get('/tankers', validate(v.listQuery({ q, status: z.enum(['pending', 'verified', 'rejected']).optional() })), admin.listTankers);
adminRoutes.post('/tankers/:id/decision', validate(v.tankerDecision), admin.decideTanker);
adminRoutes.post('/tankers/:id/potability', validate(v.potabilityDecision), admin.decidePotability);
adminRoutes.post('/tankers/:id/documents/:docId', validate(v.documentReview), admin.reviewTankerDocument);
adminRoutes.get('/compliance', admin.compliance);
adminRoutes.get('/orders', validate(v.listQuery({ ...kindQuery, q, state: z.enum(['all', 'active', 'cancelled', 'delivered']).default('all') })), admin.listOrders);
adminRoutes.post('/orders/:kind/:id/cancel', validate(v.cancel), admin.cancelOrder);
adminRoutes.get('/complaints', validate(v.listQuery({ status: z.enum(['open', 'in_review', 'resolved', 'dismissed']).optional() })), admin.listComplaints);
adminRoutes.patch('/complaints/:id', validate(v.complaintUpdate), admin.updateComplaint);
adminRoutes.get('/payments', validate(v.listQuery({ status: z.string().regex(/^[a-z_]{1,20}$/).optional() })), admin.listPayments);
adminRoutes.post('/payments/:id/refund', validate({ ...v.idParam, body: z.object({ reason: z.string().trim().max(300).optional() }) }), admin.refundPayment);
adminRoutes.get('/audit', validate(v.listQuery()), admin.auditLog);

export const api = Router();
api.use('/auth', authRoutes);
api.use(publicRoutes);
api.use('/customer', customerRoutes);
api.use('/supplier', supplierRoutes);
api.use('/admin', adminRoutes);
api.use(accountRoutes);
