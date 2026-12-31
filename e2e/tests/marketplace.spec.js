import { expect, test } from '@playwright/test';

// One long story told by three people in three separate browsers, exactly as it happens in real life.
test.describe.configure({ mode: 'serial' });

const PASSWORD = 'Passw0rd123';
const run = Date.now().toString().slice(-7);
const BUSINESS = `E2E Water ${run}`;
const PLATE = `KA01EE${run.slice(-4)}`;
const pdf = { name: 'document.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n% e2e\n') };
const nextYear = new Date(Date.now() + 365 * 86400_000).toISOString().slice(0, 10);
const shots = process.env.SHOTS;
let admin; let supplier; let customer;
const problems = [];

async function person(browser, options = {}) {
  const context = await browser.newContext({ geolocation: { latitude: 12.915, longitude: 77.638 }, permissions: ['geolocation'], viewport: { width: 1280, height: 900 }, ...options });
  await context.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#eef4f8" stroke="#dce8f0"/></svg>' }));
  // Stands in for Razorpay's hosted page: signs a payment the way Razorpay would and calls back.
  await context.route('https://checkout.razorpay.com/**', (r) => r.fulfill({ contentType: 'text/javascript', body: 'window.Razorpay = function (o) { this.on = () => {}; this.open = () => window.__pay(o.order_id).then(o.handler); };' }));
  await context.exposeFunction('__pay', async (orderId) => {
    const res = await fetch(`http://127.0.0.1:5901/v1/_pay/${orderId}`, { method: 'POST' });
    return res.json();
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push(`${page.url()} ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 4\d\d/.test(m.text())) problems.push(`${page.url()} ${m.text()}`); });
  return page;
}
const shot = async (page, name) => { if (shots) { await page.waitForTimeout(400); await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true }); } };
const signIn = async (page, email, password) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.locator('main').getByRole('button', { name: 'Sign in' }).click();
};
async function upload(scope, type, expires = nextYear) {
  await scope.getByLabel('Document', { exact: true }).selectOption({ label: type });
  if (expires) await scope.getByLabel('Valid until').fill(expires);
  await scope.getByLabel('File').setInputFiles(pdf);
  await scope.getByRole('button', { name: 'Upload' }).click();
  await expect(scope.getByRole('listitem').filter({ hasText: type }).first()).toBeVisible();
}

test.beforeAll(async ({ browser }) => { [admin, supplier, customer] = [await person(browser), await person(browser), await person(browser)]; });
test.afterAll(async () => { await Promise.all([admin, supplier, customer].map((p) => p.context().close())); });

test('a supplier registers and uploads documents', async () => {
  await supplier.goto('/become-a-supplier');
  for (const [name, value] of [['Owner name', 'Ravi Kumar'], ['Business name', BUSINESS], ['Email', `s${run}@e2e.test`], ['Mobile number', `98${run}1`], ['Password', PASSWORD], ['Business address', '1 Depot Road, HSR Layout']]) await supplier.getByLabel(name, { exact: true }).fill(value);
  await supplier.getByLabel('Locality').fill('HSR Layout');
  await supplier.getByLabel(/^Drinking water in sealed/).check();
  await supplier.getByLabel('Water tankers').check();
  await supplier.getByRole('button', { name: 'Use my current location' }).click();
  await expect(supplier.getByText('Drag the pin')).toBeVisible();
  await expect(supplier.getByLabel('State or union territory')).toHaveValue('Karnataka'); // worked out from the pin
  await supplier.getByRole('button', { name: 'Register business' }).click();
  await expect(supplier.getByText('waiting for approval')).toBeVisible();
  for (const type of ['Owner identity proof', 'Business registration or trade licence', 'FSSAI licence or registration']) await upload(supplier.locator('main'), type);
});

test('the supplier adds a product, a driver and a tanker', async () => {
  await supplier.goto('/supplier/products');
  await supplier.getByRole('button', { name: 'Add product' }).click();
  await supplier.getByLabel('Product name').fill('Clear Spring can');
  await supplier.getByLabel('Price in ₹').fill('72.50');
  await supplier.getByLabel('Stock').fill('20');
  await supplier.getByRole('button', { name: 'Save product' }).click();
  await expect(supplier.getByText('₹72.50')).toBeVisible();

  await supplier.goto('/supplier/drivers');
  await supplier.getByLabel('Name', { exact: true }).fill('Manju');
  await supplier.getByLabel('Mobile number').fill('9876501234');
  await supplier.getByRole('button', { name: 'Add driver' }).click();
  await expect(supplier.getByText('+919876501234')).toBeVisible();

  await supplier.goto('/supplier/tankers');
  await supplier.getByRole('button', { name: 'Register tanker' }).click();
  await supplier.getByLabel('Vehicle number').fill(PLATE);
  await supplier.getByLabel('Where does the water come from?').fill('Own borewell at the HSR depot');
  await supplier.getByLabel('Price in ₹').fill('900');
  await supplier.getByLabel('From hour').fill('0');
  await supplier.getByLabel('To hour').fill('24');
  await supplier.getByRole('button', { name: 'Save tanker' }).click();
  await supplier.getByRole('button', { name: 'Documents' }).click();
  const dialog = supplier.getByRole('dialog');
  for (const type of ['Vehicle registration certificate (RC)', 'Civic body tanker registration']) await upload(dialog, type);
});

test('customers cannot see the supplier before approval', async () => {
  await customer.goto('/');
  await customer.getByRole('button', { name: 'Set location' }).click();
  await customer.getByRole('dialog').getByLabel('State or union territory').selectOption('Karnataka');
  await customer.getByRole('dialog').getByLabel('Search for an address').fill('hsr');
  await customer.getByRole('dialog').getByRole('button', { name: 'Search' }).click();
  await customer.getByRole('dialog').getByRole('button', { name: /test geocoder/ }).click();
  await customer.getByRole('button', { name: 'Deliver here' }).click();
  await expect(customer.getByText('No suppliers have joined yet').first()).toBeVisible();
});

test('an admin checks the documents and approves the supplier and tanker', async () => {
  await signIn(admin, 'admin@e2e.test', 'AdminPassw0rd1');
  await expect(admin.getByRole('heading', { name: 'Overview' })).toBeVisible();
  await admin.goto('/admin/suppliers');
  await admin.getByRole('link', { name: BUSINESS }).click();
  await expect(admin.getByRole('button', { name: 'Approve' })).toBeDisabled();
  for (let left = 3; left > 0; left -= 1) {
    await admin.getByRole('button', { name: 'Verify', exact: true }).first().click();
    await expect(admin.getByRole('button', { name: 'Verify', exact: true })).toHaveCount(left - 1);
  }
  await shot(admin, '08-admin-supplier-review');
  await admin.getByRole('button', { name: 'Approve' }).click();
  await expect(admin.getByRole('button', { name: 'Suspend' })).toBeVisible();

  await admin.goto('/admin/tankers');
  await admin.getByRole('button', { name: /^Documents/ }).click();
  for (let left = 2; left > 0; left -= 1) {
    await admin.getByRole('button', { name: 'Verify', exact: true }).first().click();
    await expect(admin.getByRole('button', { name: 'Verify', exact: true })).toHaveCount(left - 1);
  }
  await admin.getByRole('button', { name: 'Verify tanker' }).click();
  await expect(admin.getByText('No tankers here')).toBeVisible();
});

test('a customer signs up and orders water, paying cash', async () => {
  await customer.goto('/register');
  for (const [name, value] of [['Full name', 'Asha Rao'], ['Email', `c${run}@e2e.test`], ['Mobile number', `97${run}2`], ['Password', PASSWORD]]) await customer.getByLabel(name, { exact: true }).fill(value);
  await customer.getByRole('button', { name: 'Create account' }).click();
  await expect(customer.getByRole('link', { name: 'My orders' })).toBeVisible();
  await expect(customer.getByText('Clear Spring can')).toBeVisible();
  await shot(customer, '01-home');
  await customer.goto('/water');
  await customer.getByRole('button', { name: /^Add Clear Spring can/ }).click();
  await customer.getByRole('button', { name: 'More' }).click();
  await expect(customer.getByRole('link', { name: 'Cart, 2 items' })).toBeVisible();
  await shot(customer, '02-drinking-water');
  await customer.getByRole('link', { name: 'Cart, 2 items' }).click();
  await customer.getByRole('button', { name: 'Add an address' }).click();
  await customer.getByLabel('Flat, house or building').fill('Flat 12, Lake View');
  await customer.getByRole('dialog').getByLabel('Locality').fill('HSR Layout');
  await expect(customer.getByRole('dialog').getByLabel('City or town')).toHaveValue('Bengaluru');
  await customer.getByLabel('PIN code').fill('560102');
  await customer.getByRole('button', { name: 'Save address' }).click();
  await customer.getByLabel('Cash on delivery').check();
  await shot(customer, '03-cart');
  await supplier.goto('/supplier/orders');
  await expect(supplier.getByText('No new orders')).toBeVisible();
  await customer.getByRole('button', { name: 'Place order' }).click();
  await expect(customer.getByRole('heading', { name: 'Water order' })).toBeVisible();
});

test('the order appears for the supplier by itself, and every step reaches the customer live', async () => {
  // Neither page is reloaded in this test. Everything arrives over the socket.
  await expect(supplier.getByText('2 × Clear Spring can 20L')).toBeVisible();
  await expect(supplier.locator('main').getByText('Lake View')).toHaveCount(0); // private until accepted
  await supplier.getByRole('button', { name: 'Accept' }).click();
  await expect(customer.locator('[aria-current=step]')).toContainText('Accepted');
  await supplier.getByRole('tab', { name: 'In progress' }).click();
  await expect(supplier.getByText('Lake View')).toBeVisible();
  await supplier.getByRole('button', { name: 'Start preparing' }).click();
  await expect(customer.locator('[aria-current=step]')).toContainText('Preparing');
  await expect(customer.getByRole('button', { name: 'Cancel', exact: true })).toHaveCount(0);
  await supplier.getByRole('button', { name: 'Assign driver' }).click();
  await supplier.getByLabel('Driver', { exact: true }).selectOption({ index: 1 });
  await supplier.getByRole('button', { name: 'Assign', exact: true }).click();
  await expect(customer.getByText('Manju')).toBeVisible();
  await shot(supplier, '06-supplier-orders');
  await supplier.getByRole('button', { name: 'Out for delivery' }).click();
  await expect(customer.locator('[aria-current=step]')).toContainText('Out for delivery');

  // The driver opens the link on a phone and shares a real browser position. No sign-in.
  const link = await supplier.getByRole('link', { name: 'Open', exact: true }).getAttribute('href');
  const driver = await person(supplier.context().browser(), { viewport: { width: 390, height: 800 }, geolocation: { latitude: 12.93, longitude: 77.62 } });
  await driver.goto(link);
  await driver.getByRole('button', { name: 'Share my live location' }).click();
  await expect(driver.getByText('Last sent')).toBeVisible();
  await expect(customer.getByRole('heading', { name: 'Live location' })).toBeVisible();
  await expect(customer.getByText(/3\.\d km/).first()).toBeVisible();
  await shot(driver, '11-driver-sharing');
  await customer.getByRole('button', { name: 'Ask Frigga Aqua' }).click();
  await customer.getByLabel('Your question').fill('Where is my water now and how long will it take?');
  await customer.getByRole('button', { name: 'Send' }).click();
  await expect(customer.getByText(/The driver is 3\.\d km from your address/)).toBeVisible();
  await shot(customer, '04-order-tracking');
  await customer.getByRole('button', { name: 'Close chat' }).click();
  await supplier.getByRole('button', { name: 'Mark delivered' }).click();
  await expect(customer.getByRole('heading', { name: 'Live location' })).toHaveCount(0);
  await driver.reload();
  await expect(driver.getByText('This delivery is finished')).toBeVisible();
  await driver.context().close();
  await customer.getByRole('button', { name: 'Yes, confirm delivery' }).click();
  await customer.getByRole('radio', { name: '5 out of 5' }).click();
  await customer.getByRole('button', { name: 'Submit rating' }).click();
  await expect(customer.getByText('Your rating')).toBeVisible();
});

test('a tanker needs the non-potable acknowledgement, then is paid online', async () => {
  await customer.goto('/tankers');
  await expect(customer.getByText('Non-potable, not for drinking')).toBeVisible();
  await shot(customer, '05-tankers');
  await customer.getByRole('button', { name: 'Book', exact: true }).click();
  await expect(customer.getByLabel(/Credit card/)).toBeEnabled();
  await expect(customer.getByLabel(/Debit card/)).toBeEnabled();
  await customer.getByLabel(/Google Pay, PhonePe/).check();
  await expect(customer.getByRole('button', { name: 'Continue to payment' })).toBeDisabled();
  await customer.getByLabel(/not for drinking or cooking/).check();
  await customer.getByRole('button', { name: 'Continue to payment' }).click();
  await expect(customer.getByRole('heading', { name: 'Tanker booking' })).toBeVisible();
  await expect(customer.getByText('Test payment')).toBeVisible();
  await expect(customer.locator('main').getByText('Paid', { exact: true })).toBeVisible();
  await customer.goto('/tankers');
  await expect(customer.getByText('No tanker is free for that')).toBeVisible(); // its slot is taken
});

test('the supplier rejects it and the customer is refunded', async () => {
  await supplier.goto('/supplier/orders');
  await supplier.getByRole('tab', { name: 'Tankers' }).click();
  await supplier.getByRole('button', { name: 'Reject' }).click();
  await supplier.getByLabel('Reason').fill('Pump repair');
  await supplier.getByRole('button', { name: 'Reject order' }).click();
  await customer.goto('/orders?kind=booking');
  await customer.getByRole('link', { name: /tanker/ }).filter({ hasText: BUSINESS }).click();
  await expect(customer.getByText('Refunded')).toBeVisible();
  await customer.getByRole('button', { name: 'Raise a complaint' }).click();
  await customer.getByLabel('Tell us what happened').fill('Rejected after I had already paid.');
  await customer.getByRole('button', { name: 'Send complaint' }).click();
  await expect(customer.getByText('Complaint FAC-')).toBeVisible();
});

test('dashboards show the real numbers', async () => {
  await supplier.goto('/supplier');
  await expect(supplier.getByText('₹137.75').first()).toBeVisible(); // 145 less 5% commission
  await shot(supplier, '07-supplier-overview');
  await admin.goto('/admin');
  await expect(admin.getByText('₹7.25', { exact: true })).toBeVisible();
  await shot(admin, '09-admin-overview');
  await admin.goto('/admin/complaints');
  await admin.getByLabel('Outcome for the customer').fill('Refund confirmed');
  await admin.getByRole('button', { name: 'Resolve' }).click();
  await expect(admin.getByText('No complaints here')).toBeVisible();
});

test('the session survives a reload, and other roles are kept out', async () => {
  await customer.goto('/profile');
  await customer.reload();
  await expect(customer.getByRole('heading', { name: 'Profile' })).toBeVisible();
  await customer.goto('/admin');
  await expect(customer).toHaveURL(/:\d+\/$/);
  await customer.goto('/no-such-page');
  await expect(customer.getByText('This page has run dry')).toBeVisible();
});

test('suppliers and admins always land on their dashboard, never on a dead page', async () => {
  for (const [page, home] of [[supplier, '/supplier'], [admin, '/admin']]) {
    for (const path of ['/', '/orders', '/cart', '/profile', '/login', '/no-such-page', home === '/admin' ? '/supplier/orders' : '/admin/orders']) {
      await page.goto(path);
      await expect(page, path).toHaveURL(new RegExp(`${home}$`));
      await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
    }
    const links = await page.locator('a[href^="/"]').evaluateAll((all) => [...new Set(all.map((a) => a.getAttribute('href')))]);
    for (const link of links) {
      await page.goto(link);
      await expect(page.locator('main h1').first(), link).toBeVisible();
      await expect(page.getByText('This page has run dry'), link).toHaveCount(0);
    }
  }
});

test('every public page works on a phone without sideways scrolling', async ({ browser }) => {
  const phone = await person(browser, { viewport: { width: 375, height: 760 } });
  for (const url of ['/', '/water', '/tankers', '/suppliers', '/login', '/register', '/become-a-supplier', '/privacy', '/terms', '/refunds', '/contact', '/nope']) {
    await phone.goto(url);
    await expect(phone.locator('h1')).toBeVisible();
    const overflow = await phone.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${url} scrolls sideways`).toBeLessThanOrEqual(0);
  }
  await phone.goto('/');
  await shot(phone, '10-mobile-home');
  await phone.context().close();
  expect(problems, 'browser console errors').toEqual([]);
});

test('switching between water orders and tanker bookings never breaks the page', async () => {
  // Slow replies make the moment between two lists long enough to matter. This used to crash.
  const slow = async (r) => { await new Promise((ok) => { setTimeout(ok, 400); }); await r.continue(); };
  await customer.route('**/api/customer/orders?**', slow);
  await customer.goto('/orders');
  await expect(customer.getByText('Clear Spring can').first()).toBeVisible();
  for (let i = 0; i < 3; i += 1) {
    await customer.getByRole('tab', { name: 'Tanker bookings' }).click();
    await expect(customer.getByText(/tanker, domestic/).first()).toBeVisible();
    await customer.getByRole('tab', { name: 'Drinking water' }).click();
    await expect(customer.getByText('Clear Spring can').first()).toBeVisible();
  }
  await expect(customer.getByText('Something went wrong')).toHaveCount(0);
  await customer.unroute('**/api/customer/orders?**', slow);
});

test('a delivered order can be ordered again', async () => {
  await customer.goto('/orders');
  await customer.locator('main').getByRole('link', { name: /Clear Spring can/ }).last().click();
  await customer.getByRole('button', { name: 'Order again' }).click();
  await expect(customer.getByRole('heading', { name: 'Cart and checkout' })).toBeVisible();
  await expect(customer.getByText('Clear Spring can')).toBeVisible();
  await customer.reload();
  await expect(customer.getByText('Clear Spring can')).toBeVisible(); // the cart is on the server
});

test('a refresh keeps what was typed, but never a password', async ({ browser }) => {
  const visitor = await person(browser);
  await visitor.goto('/become-a-supplier');
  await visitor.getByLabel('Business name').fill('Half finished Water');
  await visitor.getByLabel('Password').fill('Secret12345');
  await visitor.getByRole('button', { name: 'Use my current location' }).click();
  await expect(visitor.getByLabel('State or union territory')).toHaveValue('Karnataka');
  await visitor.reload();
  await expect(visitor.getByLabel('Business name')).toHaveValue('Half finished Water');
  await expect(visitor.getByLabel('State or union territory')).toHaveValue('Karnataka');
  await expect(visitor.getByLabel('Password')).toHaveValue('');
  expect(await visitor.evaluate(() => JSON.stringify({ ...sessionStorage }))).not.toContain('Secret12345');
  await visitor.context().close();
});

test('a tab left open during an update loads the new version by itself', async ({ browser }) => {
  const staff = await person(browser);
  let missing = true;
  await staff.route('**/assets/admin-*.js', (r) => (missing ? r.fulfill({ status: 404, contentType: 'text/html', body: 'gone' }) : r.continue()));
  await staff.goto('/login');
  await staff.evaluate(() => sessionStorage.removeItem('fa_reloaded_at'));
  staff.once('load', () => { missing = false; });
  await staff.getByLabel('Email').fill('admin@e2e.test');
  await staff.getByLabel('Password').fill('AdminPassw0rd1');
  missing = true;
  const reloaded = staff.waitForEvent('load').then(() => { missing = false; });
  await staff.locator('main').getByRole('button', { name: 'Sign in' }).click();
  await reloaded;
  await staff.goto('/admin');
  await expect(staff.getByRole('heading', { name: 'Overview' })).toBeVisible();
  await staff.context().close();
});

test('the page survives being translated by the browser', async ({ browser }) => {
  const reader = await person(browser);
  await reader.goto('/tankers');
  // Chrome translation wraps every piece of text in <font> tags, behind React's back.
  await reader.evaluate(() => { const walk = document.createTreeWalker(document.querySelector('#root'), NodeFilter.SHOW_TEXT); const texts = []; while (walk.nextNode()) texts.push(walk.currentNode); texts.forEach((t) => { const f = document.createElement('font'); t.replaceWith(f); f.append(t); }); });
  for (const name of [/Drinking water/, /Suppliers/, /Water tankers/]) await reader.getByRole('navigation', { name: 'Main' }).getByRole('link', { name }).click();
  await expect(reader.getByText('Something went wrong')).toHaveCount(0);
  await reader.context().close();
});

test('a sleeping server is waited for, not reported as broken', async ({ browser }) => {
  const early = await person(browser);
  let asleep = true;
  await early.route('**/api/config', (r) => (asleep ? r.fulfill({ status: 502, body: '' }) : r.continue()));
  await early.goto('/');
  await expect(early.getByText(/Waking up the server/)).toBeVisible({ timeout: 15_000 });
  asleep = false;
  await expect(early.getByRole('heading', { name: /anywhere in India/ })).toBeVisible({ timeout: 15_000 });
  await early.context().close();
});

test('real mode shows no demo wording anywhere', async () => {
  for (const path of ['/', '/water', '/tankers', '/suppliers']) {
    await customer.goto(path);
    await expect(customer.locator('main h1').first()).toBeVisible();
    await expect(customer.getByText(/demo|sample/i)).toHaveCount(0);
  }
});

test('a customer can scan the supplier UPI code at the door, once the order is accepted', async () => {
  await supplier.goto('/supplier/profile');
  await supplier.getByLabel('Your UPI ID (optional)').fill('not a upi id');
  await supplier.getByRole('button', { name: 'Save details' }).click();
  await expect(supplier.getByText('Enter a UPI ID like name@bank').first()).toBeVisible();
  await supplier.getByLabel('Your UPI ID (optional)').fill('testwater@okbank');
  await supplier.getByRole('button', { name: 'Save details' }).click();
  await expect(supplier.getByText('Business details saved')).toBeVisible();
  await customer.goto('/cart');
  await customer.getByLabel(/UPI at your door/).check();
  await shot(customer, '12-payment-choices');
  await customer.getByRole('button', { name: 'Place order' }).click();
  await expect(customer.getByRole('heading', { name: 'Water order' })).toBeVisible();
  await expect(customer.getByText('testwater@okbank')).toHaveCount(0);
  await supplier.goto('/supplier/orders');
  await supplier.getByRole('button', { name: 'Accept' }).click();
  await expect(customer.getByText('testwater@okbank')).toBeVisible();
  await expect(customer.getByRole('img', { name: /UPI code to pay/ })).toBeVisible();
  await shot(customer, '13-upi-at-door');
});

test('an admin adds a supplier, uploads their papers and approves them', async () => {
  await admin.goto('/admin/suppliers');
  await admin.getByRole('link', { name: 'Add supplier' }).click();
  for (const [name, value] of [['Owner name', 'Meena Iyer'], ['Business name', `Office Added ${run}`], ['Email', `o${run}@e2e.test`], ['Mobile number', `96${run}3`], ['First password', PASSWORD], ['Business address', '4 Market Road'], ['Locality', 'Indiranagar']]) await admin.getByLabel(name, { exact: true }).fill(value);
  await admin.getByLabel(/^Drinking water in sealed/).check();
  await admin.getByRole('button', { name: 'Use my current location' }).click();
  await expect(admin.getByLabel('City or town')).toHaveValue('Bengaluru');
  await admin.getByRole('button', { name: 'Add supplier' }).click();
  await expect(admin.getByText('Upload a document for this supplier')).toBeVisible();
  await admin.getByText('Upload a document for this supplier').click();
  for (const type of ['Owner identity proof', 'Business registration or trade licence', 'FSSAI licence or registration']) await upload(admin.locator('main'), type);
  for (let left = 3; left > 0; left -= 1) {
    await admin.getByRole('button', { name: 'Verify', exact: true }).first().click();
    await expect(admin.getByRole('button', { name: 'Verify', exact: true })).toHaveCount(left - 1);
  }
  await admin.getByRole('button', { name: 'Approve' }).click();
  await expect(admin.getByRole('button', { name: 'Suspend' })).toBeVisible();
});

test('a new visitor can find how to become a supplier', async ({ browser }) => {
  const visitor = await person(browser, { viewport: { width: 390, height: 800 } });
  await visitor.goto('/register');
  await visitor.getByRole('group', { name: 'Account type' }).getByRole('link', { name: /Supplier/ }).click();
  await expect(visitor.getByRole('heading', { name: 'Become a supplier' })).toBeVisible();
  await visitor.context().close();
});
