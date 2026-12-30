import { expect, test } from 'vitest';
import { canCancel, eta, fromPaise, rupees, toPaise } from './format.js';

test('money survives the round trip without floating point drift', () => {
  expect(toPaise('19.99')).toBe(1999);
  expect(toPaise('1.15')).toBe(115);
  expect(fromPaise(1999)).toBe('19.99');
  expect(rupees(125000)).toBe('₹1,250');
  expect(rupees(1050)).toBe('₹10.50');
});
test('estimates read naturally', () => {
  expect(eta({ minMinutes: 25, maxMinutes: 40 })).toBe('25 to 40 min');
  expect(eta({ minMinutes: 60, maxMinutes: 95 })).toBe('1 hr to 1 hr 35 min');
});
test('cancel button matches the server rules', () => {
  expect(canCancel('order', 'PREPARING')).toBe(false);
  expect(canCancel('order', 'DRIVER_ASSIGNED')).toBe(false);
  expect(canCancel('booking', 'DRIVER_ASSIGNED')).toBe(true);
  expect(canCancel('booking', 'DISPATCHED')).toBe(false);
});
