/**
 * Virtual membership cards (same plans as the backend's config/membershipPlans.js).
 * One card per car, 1 month from the day it is paid: unlimited regular wash
 * and 2 VIP washes. Family card: 2+ cars, each with its own price.
 */

export const SEDAN_TYPES = ['Sedan'];
export const SUV_TYPES = ['Crossover', 'SUV', '7-Seater', 'GMC / Large SUV'];

export const MEMBERSHIP_PLANS = [
  { key: 'sedan', name: 'Sedan / Saloon Card', short: 'Sedan', vehicle_types: SEDAN_TYPES, prices: { sedan: 99 }, vip_washes: 2, min_cars: 1 },
  { key: 'suv', name: 'SUV Card', short: 'SUV', vehicle_types: SUV_TYPES, prices: { suv: 149 }, vip_washes: 2, min_cars: 1 },
  { key: 'family', name: 'Family Card', short: 'Family', vehicle_types: [...SEDAN_TYPES, ...SUV_TYPES], prices: { sedan: 80, suv: 120 }, vip_washes: 2, min_cars: 2 },
];

export const MEMBERSHIP_PAY_METHODS = ['Cash', 'Card', 'Fawran', 'Wallet'];

export const findPlan = (key) => MEMBERSHIP_PLANS.find((p) => p.key === key) || null;
const sizeOf = (type) => (SEDAN_TYPES.includes(type) ? 'sedan' : SUV_TYPES.includes(type) ? 'suv' : null);

/** Monthly price of a car on a plan, or null when the car type doesn't fit. */
export function priceFor(plan, vehicleType) {
  if (!plan || !plan.vehicle_types.includes(vehicleType)) return null;
  return plan.prices[sizeOf(vehicleType)] ?? null;
}

/** How each card state looks in lists. */
export const STATE_META = {
  active: { label: 'Active', pill: 'bg-green-100 text-green-700' },
  upcoming: { label: 'Starts later', pill: 'bg-blue-100 text-blue-700' },
  expired: { label: 'Expired', pill: 'bg-red-100 text-red-700' },
  requested: { label: 'Requested in app', pill: 'bg-amber-100 text-amber-800' },
  suspended: { label: 'Suspended', pill: 'bg-orange-100 text-orange-800' },
  cancelled: { label: 'Cancelled', pill: 'bg-gray-100 text-gray-600' },
};

/** "8 Dec 2026" from "2026-12-08" */
export const dayText = (ymd) => (ymd
  ? new Date(`${ymd}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
  : '—');

/** Cancellation policy (backend config/membershipPolicy.js): who ends the card and why. */
export const CANCEL_KINDS = {
  customer: { label: 'Customer asked', hint: 'Refund by the policy: full within 48 hours with no wash used, less the washes used within 7 days, none after.' },
  misuse: { label: 'Misuse by the member', hint: 'No refund. Write the reason: the member is told it.' },
  other: { label: 'Magic Track ends it (other reason)', hint: 'Unused days are refunded.' },
};

/** What each policy rule means, in one line. */
export const CANCEL_RULES = {
  full: 'Full refund (within 48 hours, no wash used)',
  less_washes: 'Paid less the washes used, at the walk-in price (within 7 days)',
  none: 'No refund (after 7 days): stays active to its end date, no renewal',
  not_started: 'Not started yet: full refund',
  ended: 'Already ended: nothing to refund',
  not_paid: 'Not paid: nothing to refund',
  misuse: 'Misuse: no refund',
  pro_rata: 'Ended by Magic Track: unused days refunded',
};

export const qar = (n) => `QAR ${Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
