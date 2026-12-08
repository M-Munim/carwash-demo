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
  cancelled: { label: 'Cancelled', pill: 'bg-gray-100 text-gray-600' },
};

/** "8 Dec 2026" from "2026-12-08" */
export const dayText = (ymd) => (ymd
  ? new Date(`${ymd}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
  : '—');

export const qar = (n) => `QAR ${Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
