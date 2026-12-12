// Demo: virtual membership cards. Mirrors membershipController / membershipService
// of the real backend: same routes, response shapes, rules and messages.
//
// Tables in the demo db: membership_families, memberships, membership_periods, membership_uses,
// membership_cancellations, membership_extensions (cancellation policy).

import { route, seeder, httpError, nextId, nowIso, dateOnly } from './core';
import { SAMPLE_CUSTOMERS, SAMPLE_CARS } from './bookings';
import { MEMBERSHIP_PLANS, MEMBERSHIP_PAY_METHODS, SEDAN_TYPES, SUV_TYPES, findPlan, priceFor } from '../membership';

const REGULAR_WASH = 'Body Wash – In & Out';
const VIP_WASH = 'VIP Car Wash';
const QR_PREFIX = 'MTCARD:';
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const DAY = 86400000;
const toUtc = (ymd) => { const [y, m, d] = ymd.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const ymdOf = (t) => new Date(t).toISOString().slice(0, 10);
const addDays = (ymd, n) => ymdOf(toUtc(ymd) + n * DAY);
const daysBetween = (a, b) => Math.round((toUtc(b) - toUtc(a)) / DAY);
function monthEnd(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  const lastOfNext = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return ymdOf(Date.UTC(y, m, Math.min(d, lastOfNext)) - DAY);
}
const memberNo = (id) => `MT-${100000 + Number(id)}`;
const newToken = () => Math.random().toString(36).slice(2, 12) + Math.random().toString(36).slice(2, 12);
const normalizePlate = (p) => String(p || '').toUpperCase().replace(/[^A-Z0-9؀-ۿ]/g, '');
const normalizePhone = (raw) => {
  const digits = String(raw || '').replace(/\D/g, '').replace(/^00/, '');
  if (/^[3-7]\d{7}$/.test(digits)) return `974${digits}`;
  return /^[1-9]\d{7,14}$/.test(digits) ? digits : null;
};
const bad = (message, status = 400) => httpError(status, message);
const today = () => dateOnly(0);
const actorOf = (user) => user?.username || 'owner';

function ensure(db) {
  db.membership_families ||= [];
  db.memberships ||= [];
  db.membership_periods ||= [];
  db.membership_uses ||= [];
  db.membership_cancellations ||= [];
  db.membership_extensions ||= [];
}

function formatCard(db, m) {
  const t = today();
  const periods = db.membership_periods.filter((p) => p.membership_id === m.id).sort((a, b) => (a.starts_on < b.starts_on ? -1 : 1));
  const current = periods.find((p) => p.starts_on <= t && t <= p.ends_on) || null;
  const last = periods[periods.length - 1] || null;
  const next = periods.find((p) => p.starts_on > t) || null;
  let state = m.status;
  if (m.status === 'active') state = m.suspended_at ? 'suspended' : current ? 'active' : next ? 'upcoming' : 'expired';
  const live = db.membership_uses.filter((u) => u.membership_id === m.id && !u.undone_at && current && u.period_id === current.id);
  const vipUsed = live.filter((u) => u.kind === 'vip').length;
  const plan = findPlan(m.plan);
  return {
    id: m.id, member_no: m.member_no, qr: `${QR_PREFIX}${m.qr_token}`, plan: m.plan, plan_name: plan?.name || m.plan,
    family_id: m.family_id, phone: m.phone, holder_name: m.holder_name, member_phone: m.member_phone,
    plate: m.plate, vehicle_type: m.vehicle_type, car_name: m.car_name || null, monthly_price: plan ? priceFor(plan, m.vehicle_type) : null,
    status: m.status, state,
    valid_from: current?.starts_on || next?.starts_on || last?.starts_on || null,
    valid_until: last?.ends_on || null,
    days_left: state === 'active' && last ? daysBetween(t, last.ends_on) + 1 : 0,
    current_period_id: current?.id || null,
    vip_allowed: current ? current.vip_allowed : plan?.vip_washes ?? 0,
    vip_used: vipUsed,
    vip_left: current ? Math.max(0, current.vip_allowed - vipUsed) : 0,
    regular_used: live.filter((u) => u.kind === 'regular').length,
    regular_wash: REGULAR_WASH, vip_wash: VIP_WASH,
    periods: periods.map((p) => ({ ...p })),
    note: m.note, user_id: m.user_id, created_by: m.created_by, created_at: m.created_at,
    cancelled_at: m.cancelled_at, cancelled_by: m.cancelled_by, cancel_reason: m.cancel_reason,
    renew_off: !!m.renew_off, renew_off_at: m.renew_off_at || null,
    suspended_at: m.suspended_at || null, suspended_by: m.suspended_by || null, suspend_reason: m.suspend_reason || null,
    cancel_kind: m.cancel_kind || null,
  };
}

const cardOf = (db, id) => {
  const m = db.memberships.find((x) => x.id === Number(id));
  if (!m) throw bad('Membership card not found', 404);
  return m;
};
const plateTaken = (db, norm, exceptId = 0) => db.memberships.find((m) => m.plate_norm === norm && m.status !== 'cancelled' && m.id !== exceptId) || null;

function addPeriod(db, card, { kind, starts_on, price, payment_method, vip_allowed }, actor) {
  const p = { id: nextId('membership_periods'), membership_id: card.id, kind, starts_on, ends_on: monthEnd(starts_on), price, payment_method, vip_allowed, created_by: actor, created_at: nowIso() };
  db.membership_periods.push(p);
  return p;
}

function chargeWallet(db, phone, amount, note, actor) {
  db.wallets ||= [];
  db.wallet_transactions ||= [];
  const w = db.wallets.find((x) => x.phone === phone);
  if (!w) throw bad('This customer has no wallet', 404);
  if (round2(amount) > Number(w.balance)) throw bad(`The wallet only has QAR ${round2(w.balance)}; QAR ${round2(amount)} is needed`);
  w.balance = round2(Number(w.balance) - amount);
  w.updated_at = nowIso();
  db.wallet_transactions.push({ id: nextId('wallet_transactions'), wallet_id: w.id, type: 'payment', amount: -round2(amount), balance_after: w.balance, payment_method: null, booking_id: null, note, created_by: actor, created_at: nowIso() });
}

function readCars(plan, cars) {
  if (!Array.isArray(cars) || !cars.length) throw bad('Add at least one car');
  if (cars.length < plan.min_cars) throw bad(`The ${plan.name} needs at least ${plan.min_cars} cars`);
  const seen = new Set();
  return cars.map((c, i) => {
    const plate = String(c.plate || '').trim().toUpperCase().slice(0, 30);
    const plate_norm = normalizePlate(plate);
    if (!plate_norm) throw bad(`Car ${i + 1}: enter the plate number`);
    if (seen.has(plate_norm)) throw bad(`Plate ${plate} is in the list twice`);
    seen.add(plate_norm);
    const price = priceFor(plan, c.vehicle_type);
    if (price == null) throw bad(`Car ${i + 1} (${plate}): the ${plan.name} is for ${plan.vehicle_types.join(', ')}`);
    let member_phone = null;
    if (c.member_phone) {
      member_phone = normalizePhone(c.member_phone);
      if (!member_phone) throw bad(`Car ${i + 1}: the family member's phone is not valid`);
    }
    const car_name = String(c.car_name || '').trim().replace(/\s+/g, ' ').slice(0, 100) || null;
    return { plate, plate_norm, vehicle_type: c.vehicle_type, car_name, price, holder_name: String(c.holder_name || '').trim() || null, member_phone };
  });
}

function newCard(db, fields) {
  const id = nextId('memberships');
  const m = {
    id, member_no: fields.status === 'requested' ? null : memberNo(id), qr_token: newToken(), plan: fields.plan, family_id: fields.family_id || null,
    phone: fields.phone, holder_name: fields.holder_name, member_phone: fields.member_phone || null,
    plate: fields.plate, plate_norm: normalizePlate(fields.plate), vehicle_type: fields.vehicle_type, car_name: fields.car_name || null,
    status: fields.status || 'active', user_id: fields.user_id || null, note: fields.note || null,
    created_by: fields.created_by, created_at: fields.created_at || nowIso(), cancelled_at: null, cancelled_by: null, cancel_reason: null,
    renew_off: 0, renew_off_at: null, suspended_at: null, suspended_by: null, suspend_reason: null, cancel_kind: null,
  };
  db.memberships.push(m);
  return m;
}

const lastEnd = (db, id) => db.membership_periods.filter((p) => p.membership_id === id).reduce((mx, p) => (p.ends_on > mx ? p.ends_on : mx), '');

// ── sample cards ────────────────────────────────────────────
seeder(45, (d) => {
  d.membership_families = [];
  d.memberships = [];
  d.membership_periods = [];
  d.membership_uses = [];
  d.membership_cancellations = [];
  d.membership_extensions = [];
  const t = today();
  const sale = (custIndex, plan, daysAgo, extra = {}) => {
    const [name, phone] = SAMPLE_CUSTOMERS[custIndex];
    const [type, plate] = extra.car || SAMPLE_CARS[custIndex];
    const m = newCard(d, { plan, phone, holder_name: extra.holder || name, plate, vehicle_type: type, car_name: extra.car_name || null, created_by: 'owner', family_id: extra.family_id, member_phone: extra.member_phone, created_at: new Date(Date.now() - daysAgo * DAY).toISOString() });
    const starts = addDays(t, -daysAgo);
    const p = { id: nextId('membership_periods'), membership_id: m.id, kind: 'new', starts_on: starts, ends_on: monthEnd(starts), price: priceFor(findPlan(plan), type), payment_method: extra.method || 'Cash', vip_allowed: 2, created_by: 'owner', created_at: m.created_at };
    d.membership_periods.push(p);
    for (const kind of extra.uses || []) d.membership_uses.push({ id: nextId('membership_uses'), membership_id: m.id, period_id: p.id, kind, booking_id: null, note: null, created_by: 'staff', created_at: new Date(Date.now() - DAY).toISOString(), undone_at: null, undone_by: null });
    return m;
  };
  const camry = sale(0, 'sedan', 3, { car_name: 'Toyota Camry', uses: ['regular', 'regular'] });  // Sedan, active
  // the customer asked in the app to cancel it yesterday: 99 less 2 washes x 30 = 39 back
  d.membership_cancellations.push({ id: nextId('membership_cancellations'), membership_id: camry.id, source: 'app', kind: 'customer', reason: 'Moving to Al Wakrah', requested_at: new Date(Date.now() - DAY).toISOString(), requested_by: 'app', minutes_since_start: 2 * 24 * 60, status: 'pending', rule: 'less_washes', refund_amount: 39, refund_method: null, refund_status: 'none', refund_paid_at: null, refund_paid_by: null, ends_on: null, removed_periods: null, decided_at: null, decided_by: null, decision_note: null });
  sale(1, 'suv', 27, { car_name: 'Toyota Land Cruiser', method: 'Card', uses: ['regular', 'vip', 'regular'] }); // SUV, expiring soon
  const fam = { id: nextId('membership_families'), phone: SAMPLE_CUSTOMERS[2][1], name: SAMPLE_CUSTOMERS[2][0], created_by: 'owner', created_at: nowIso() };
  d.membership_families.push(fam);
  sale(2, 'family', 10, { family_id: fam.id });                          // Family: 7-Seater
  sale(2, 'family', 10, { family_id: fam.id, car: ['Sedan', '512844'], car_name: 'Nissan Sunny', holder: 'Mariam Khalid', member_phone: '97455012399', uses: ['vip'] });
  sale(3, 'sedan', 40);                                                   // expired
  newCard(d, { plan: 'suv', phone: SAMPLE_CUSTOMERS[4][1], holder_name: SAMPLE_CUSTOMERS[4][0], plate: SAMPLE_CARS[4][1], vehicle_type: SAMPLE_CARS[4][0], status: 'requested', created_by: 'app', user_id: 5 });
});

// ── routes ──────────────────────────────────────────────────
route('GET', '/api/v1/membership/plans', () => ({ success: true, data: { plans: MEMBERSHIP_PLANS, regular_wash: REGULAR_WASH, vip_wash: VIP_WASH, payment_methods: MEMBERSHIP_PAY_METHODS } }));

route('GET', '/api/v1/memberships', ({ db, query = {} }) => {
  ensure(db);
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 25));
  const t = today();
  const q = String(query.search || '').trim();
  const qn = normalizePlate(q);
  let list = db.memberships.slice().sort((a, b) => b.id - a.id);
  if (q) list = list.filter((m) => (m.member_no || '').includes(q.toUpperCase()) || (qn && m.plate_norm.includes(qn)) || m.phone.includes(q.replace(/\D/g, '') || '§') || (m.member_phone || '').includes(q.replace(/\D/g, '') || '§') || (m.holder_name || '').toLowerCase().includes(q.toLowerCase()) || (m.car_name || '').toLowerCase().includes(q.toLowerCase()));
  const st = query.state || 'all';
  if (st === 'requested' || st === 'cancelled') list = list.filter((m) => m.status === st);
  if (st === 'active') list = list.filter((m) => m.status === 'active' && !m.suspended_at && lastEnd(db, m.id) >= t);
  if (st === 'cancel_requests') list = list.filter((m) => db.membership_cancellations.some((c) => c.membership_id === m.id && c.status === 'pending'));
  if (st === 'refunds_due') list = list.filter((m) => db.membership_cancellations.some((c) => c.membership_id === m.id && c.refund_status === 'due'));
  if (st === 'suspended') list = list.filter((m) => m.status === 'active' && m.suspended_at);
  if (st === 'expiring') list = list.filter((m) => m.status === 'active' && lastEnd(db, m.id) >= t && lastEnd(db, m.id) <= addDays(t, 5));
  if (st === 'expired') list = list.filter((m) => m.status === 'active' && lastEnd(db, m.id) < t);
  const total = list.length;
  return { success: true, data: list.slice((page - 1) * limit, page * limit).map((m) => formatCard(db, m)), pagination: { page, per_page: limit, total, total_pages: Math.max(1, Math.ceil(total / limit)) } };
});

route('GET', '/api/v1/membership/summary', ({ db }) => {
  ensure(db);
  const t = today();
  const act = db.memberships.filter((m) => m.status === 'active');
  const monthStart = `${t.slice(0, 8)}01`;
  const sold = db.membership_periods.filter((p) => p.created_at.slice(0, 10) >= monthStart);
  return { success: true, data: {
    active: act.filter((m) => !m.suspended_at && lastEnd(db, m.id) >= t).length,
    expiring: act.filter((m) => lastEnd(db, m.id) >= t && lastEnd(db, m.id) <= addDays(t, 5)).length,
    expired: act.filter((m) => lastEnd(db, m.id) < t).length,
    requested: db.memberships.filter((m) => m.status === 'requested').length,
    sold_this_month: sold.length,
    sales_this_month: round2(sold.reduce((s, p) => s + Number(p.price), 0)),
    suspended: act.filter((m) => m.suspended_at).length,
    cancel_requests: db.membership_cancellations.filter((c) => c.status === 'pending').length,
    refunds_due: db.membership_cancellations.filter((c) => c.refund_status === 'due').length,
    refunds_due_amount: round2(db.membership_cancellations.filter((c) => c.refund_status === 'due').reduce((s, c) => s + Number(c.refund_amount), 0)),
  } };
});

route('GET', '/api/v1/membership/lookup', ({ db, query = {} }) => {
  ensure(db);
  const q = String(query.q || '').trim();
  if (!q) throw bad('Scan the card or type a member number or plate');
  let m;
  if (q.toUpperCase().startsWith(QR_PREFIX)) m = db.memberships.find((x) => x.qr_token === q.slice(QR_PREFIX.length));
  else {
    const digits = q.replace(/^MT-?/i, '');
    const no = /^\d{6}$/.test(digits) ? `MT-${digits}` : null;
    const norm = normalizePlate(q);
    m = db.memberships.filter((x) => x.member_no === no || x.plate_norm === norm).sort((a, b) => (a.status === 'cancelled') - (b.status === 'cancelled') || b.id - a.id)[0];
  }
  if (!m) return { success: true, data: null };
  return { success: true, data: { ...formatCard(db, m), uses: db.membership_uses.filter((u) => u.membership_id === m.id).slice().reverse() } };
});

route('GET', '/api/v1/membership/:id', ({ db, params }) => {
  ensure(db);
  const m = cardOf(db, params.id);
  const alone = m.plan === 'family' && m.status === 'active' && familyOthers(db, m) < 1;
  return { success: true, data: {
    ...formatCard(db, m),
    uses: db.membership_uses.filter((u) => u.membership_id === m.id).slice().reverse(),
    cancellations: db.membership_cancellations.filter((c) => c.membership_id === m.id).sort((a, b) => b.id - a.id),
    family_alone: alone,
    individual_price: alone ? priceFor(findPlan(sizeOf(m.vehicle_type)), m.vehicle_type) : null,
  } };
});

route('POST', '/api/v1/membership/sell', ({ db, body = {}, user }) => {
  ensure(db);
  const plan = findPlan(body.plan);
  if (!plan) throw bad('Choose a card type');
  const phone = normalizePhone(body.phone);
  if (!phone) throw bad('Enter a valid phone number');
  const name = String(body.name || '').trim();
  if (!name) throw bad("Enter the member's name");
  if (!MEMBERSHIP_PAY_METHODS.includes(body.payment_method)) throw bad(`Payment must be ${MEMBERSHIP_PAY_METHODS.join(', ')}`);
  const list = readCars(plan, body.cars);
  for (const c of list) { const taken = plateTaken(db, c.plate_norm); if (taken) throw bad(`Plate ${c.plate} already has card ${taken.member_no || '(requested)'}`, 409); }
  const total = list.reduce((s, c) => s + c.price, 0);
  const actor = actorOf(user);
  if (body.payment_method === 'Wallet') chargeWallet(db, phone, total, `Membership: ${list.map((c) => c.plate).join(', ')}`, actor);
  let family_id = null;
  if (plan.key === 'family') { family_id = nextId('membership_families'); db.membership_families.push({ id: family_id, phone, name, created_by: actor, created_at: nowIso() }); }
  const cards = list.map((c) => {
    const m = newCard(db, { plan: plan.key, phone, holder_name: c.holder_name || name, member_phone: c.member_phone && c.member_phone !== phone ? c.member_phone : null, plate: c.plate, vehicle_type: c.vehicle_type, car_name: c.car_name, family_id, note: body.note, created_by: actor });
    addPeriod(db, m, { kind: 'new', starts_on: today(), price: c.price, payment_method: body.payment_method, vip_allowed: plan.vip_washes }, actor);
    return formatCard(db, m);
  });
  return { success: true, message: `${cards.length} card(s) sold`, data: { cards, total: round2(total) } };
});

const payMethodOk = (m) => { if (!MEMBERSHIP_PAY_METHODS.includes(m)) throw bad(`Payment must be ${MEMBERSHIP_PAY_METHODS.join(', ')}`); };

route('POST', '/api/v1/membership/activate/:id', ({ db, params, body = {}, user }) => {
  ensure(db);
  payMethodOk(body.payment_method);
  const m = cardOf(db, params.id);
  if (m.status !== 'requested') throw bad('Only a requested card can be activated', 409);
  const taken = plateTaken(db, m.plate_norm, m.id);
  if (taken) throw bad(`Plate ${m.plate} already has card ${taken.member_no}`, 409);
  const plan = findPlan(m.plan);
  const price = priceFor(plan, m.vehicle_type);
  if (body.payment_method === 'Wallet') chargeWallet(db, m.phone, price, `Membership ${memberNo(m.id)}`, actorOf(user));
  m.status = 'active';
  m.member_no ||= memberNo(m.id);
  addPeriod(db, m, { kind: 'new', starts_on: today(), price, payment_method: body.payment_method, vip_allowed: plan.vip_washes }, actorOf(user));
  return { success: true, message: `Card ${m.member_no} is active`, data: formatCard(db, m) };
});

route('POST', '/api/v1/membership/renew/:id', ({ db, params, body = {}, user }) => {
  ensure(db);
  payMethodOk(body.payment_method);
  const m = cardOf(db, params.id);
  if (m.status !== 'active') throw bad('Only an active or expired card can be renewed', 409);
  if (m.suspended_at) throw bad('This card is suspended. Lift the suspension first.', 409);
  // the last car of a Family card goes to the single-car price
  if (m.plan === 'family' && familyOthers(db, m) < 1) { m.plan = sizeOf(m.vehicle_type); m.family_id = null; }
  const plan = findPlan(m.plan);
  const price = priceFor(plan, m.vehicle_type);
  const t = today();
  const end = lastEnd(db, m.id);
  const starts_on = end && end >= t ? addDays(end, 1) : t;
  if (daysBetween(t, starts_on) > 31) throw bad('This card is already paid for the next month', 409);
  if (body.payment_method === 'Wallet') chargeWallet(db, m.phone, price, `Membership ${m.member_no} renewal`, actorOf(user));
  addPeriod(db, m, { kind: 'renewal', starts_on, price, payment_method: body.payment_method, vip_allowed: plan.vip_washes }, actorOf(user));
  m.renew_off = 0;
  m.renew_off_at = null;
  const card = formatCard(db, m);
  return { success: true, message: `Card ${m.member_no} renewed until ${new Date(`${card.valid_until}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}`, data: card };
});

route('POST', '/api/v1/membership/use/:id', ({ db, params, body = {}, user }) => {
  ensure(db);
  if (!['regular', 'vip'].includes(body.kind)) throw bad('kind must be regular or vip');
  const m = cardOf(db, params.id);
  const view = formatCard(db, m);
  if (view.state !== 'active') throw bad(`Card ${m.member_no} is ${view.state}`, 409);
  if (body.kind === 'vip' && view.vip_left < 1) throw bad(`Card ${m.member_no} has no VIP washes left this month (${view.vip_used} of ${view.vip_allowed} used)`, 409);
  db.membership_uses.push({ id: nextId('membership_uses'), membership_id: m.id, period_id: view.current_period_id, kind: body.kind, booking_id: body.booking_id || null, note: null, created_by: actorOf(user), created_at: nowIso(), undone_at: null, undone_by: null });
  const card = formatCard(db, m);
  return { success: true, message: body.kind === 'vip' ? `VIP wash recorded (${card.vip_left} left this month)` : 'Free wash recorded', data: card };
});

route('POST', '/api/v1/membership/undo-use/:id', ({ db, params, user }) => {
  ensure(db);
  const u = db.membership_uses.find((x) => x.id === Number(params.id));
  if (!u) throw bad('Wash not found', 404);
  if (u.undone_at) throw bad('This wash was already taken back', 409);
  u.undone_at = nowIso();
  u.undone_by = actorOf(user);
  return { success: true, message: 'Wash taken back', data: formatCard(db, cardOf(db, u.membership_id)) };
});

route('PUT', '/api/v1/membership/:id', ({ db, params, body = {} }) => {
  ensure(db);
  const m = cardOf(db, params.id);
  if (m.status === 'cancelled') throw bad('This card is cancelled', 409);
  const set = {};
  if (body.holder_name !== undefined) {
    const v = String(body.holder_name || '').trim().slice(0, 150);
    if (!v) throw bad('Enter the name for the card');
    set.holder_name = v;
  }
  if (body.car_name !== undefined) set.car_name = String(body.car_name || '').trim().replace(/\s+/g, ' ').slice(0, 100) || null;
  if (body.member_phone !== undefined) {
    const p = body.member_phone ? normalizePhone(body.member_phone) : null;
    if (body.member_phone && !p) throw bad("The family member's phone is not valid");
    set.member_phone = p && p !== m.phone ? p : null;
  }
  if (!Object.keys(set).length) throw bad('Nothing to change');
  Object.assign(m, set);
  return { success: true, message: 'Card details saved', data: formatCard(db, m) };
});

// ── cancellation policy (backend membershipCancelService.js) ──
// 48 h and no wash: full refund. 7 days: paid less washes at the walk-in price.
// Later: no refund, card runs to its end date without renewal. A month paid in
// advance is always refunded. Misuse: no refund. Magic Track's own reason: unused days back.
const POLICY = { FULL_REFUND_HOURS: 48, REFUND_DAYS: 7, PAY_BACK_DAYS: 14, INTERRUPTION_DAYS: 2 };
const WALK_IN_PRICE = { regular: { Sedan: 30, Crossover: 35, SUV: 35, '7-Seater': 40, 'GMC / Large SUV': 40 }, vip: null };
const CANCEL_KINDS = { customer: 'Customer asked', misuse: 'Misuse by the member', other: 'Ended by Magic Track' };
const sizeOf = (type) => (SEDAN_TYPES.includes(type) ? 'sedan' : SUV_TYPES.includes(type) ? 'suv' : null);
const dayText = (ymd) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const qar = (n) => `QAR ${round2(n).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 'es'}`;
const requireSuper = (user) => {
  if (user && String(user.role || '').trim().toLowerCase() !== 'super_admin') throw httpError(403, 'This endpoint requires one of: super_admin', { error: 'forbidden' });
};
const readNote = (raw) => String(raw ?? '').trim().replace(/\s+/g, ' ').slice(0, 255) || null;

/** Other cards of the same family that are live and will renew. */
function familyOthers(db, m) {
  if (!m.family_id) return 0;
  return db.memberships.filter((x) => x.family_id === m.family_id && x.id !== m.id && x.status === 'active' && !x.renew_off).length;
}

function walkIn(kind, vehicleType) {
  const regular = WALK_IN_PRICE.regular[vehicleType] ?? (sizeOf(vehicleType) === 'sedan' ? 30 : 35);
  return kind === 'regular' ? regular : WALK_IN_PRICE.vip?.[vehicleType] ?? regular;
}

function quote(db, m, { kind = 'customer', minutes = null } = {}) {
  const t = today();
  const periods = db.membership_periods.filter((p) => p.membership_id === m.id).sort((a, b) => (a.starts_on < b.starts_on ? -1 : 1));
  const current = periods.find((p) => p.starts_on <= t && t <= p.ends_on) || null;
  const future = periods.filter((p) => p.starts_on > t);
  const futureRefund = round2(future.reduce((s, p) => s + Number(p.price), 0));
  const last = periods[periods.length - 1] || null;
  const out = {
    kind, rule: '', refund: 0, max_refund: 0, ends_now: true, ends_on: t,
    paid: current ? round2(current.price) : 0, used: { regular: 0, vip: 0 }, walk_in_cost: 0, vip_price_missing: false,
    minutes_since_start: null, future_periods: future.map((p) => p.id), future_refund: futureRefund,
    original_method: (current || future[0] || last)?.payment_method || null, explain: '',
  };
  if (m.status === 'requested') return { ...out, rule: 'not_paid', explain: 'Not paid yet, so nothing to refund.' };
  if (current) {
    for (const u of db.membership_uses) if (u.period_id === current.id && !u.undone_at) out.used[u.kind] += 1;
    out.walk_in_cost = round2(out.used.regular * walkIn('regular', m.vehicle_type) + out.used.vip * walkIn('vip', m.vehicle_type));
    out.vip_price_missing = out.used.vip > 0;
    const sincePaid = Math.floor((Date.now() - Date.parse(current.created_at)) / 60000);
    const sinceDay = Math.floor((Date.now() - Date.parse(`${current.starts_on}T00:00:00+03:00`)) / 60000);
    out.minutes_since_start = minutes ?? Math.max(0, Math.min(sincePaid, sinceDay));
  }
  const washes = out.used.regular + out.used.vip;
  const usedText = `${plural(washes, 'wash')} used (${qar(out.walk_in_cost)} at the walk-in price)`;
  const plus = futureRefund ? ` Plus ${qar(futureRefund)} for the month already paid that hasn't started.` : '';
  if (kind === 'misuse') Object.assign(out, { rule: 'misuse', refund: 0, explain: 'Cancelled for misuse: no refund.' });
  else if (kind === 'other') {
    const unused = current ? Math.max(0, daysBetween(t, current.ends_on)) : 0;
    const length = current ? daysBetween(current.starts_on, current.ends_on) + 1 : 1;
    const part = current ? round2((Number(current.price) * unused) / length) : 0;
    Object.assign(out, { rule: 'pro_rata', refund: round2(part + futureRefund), explain: `Ended by Magic Track: ${unused} unused day${unused === 1 ? '' : 's'} refunded (${qar(part)}).${plus}` });
  } else if (!current) {
    Object.assign(out, future.length
      ? { rule: 'not_started', refund: futureRefund, explain: `The card hasn't started yet: full refund of ${qar(futureRefund)}.` }
      : { rule: 'ended', refund: 0, explain: 'The card has already ended: nothing to refund.' });
  } else if (out.minutes_since_start <= POLICY.FULL_REFUND_HOURS * 60 && washes === 0) {
    Object.assign(out, { rule: 'full', refund: round2(out.paid + futureRefund), explain: `Cancelled within ${POLICY.FULL_REFUND_HOURS} hours with no wash used: full refund of ${qar(out.paid)}.${plus}` });
  } else if (out.minutes_since_start <= POLICY.REFUND_DAYS * 24 * 60) {
    const back = Math.max(0, round2(out.paid - out.walk_in_cost));
    Object.assign(out, {
      rule: 'less_washes', refund: round2(back + futureRefund),
      explain: back ? `Cancelled within ${POLICY.REFUND_DAYS} days: ${qar(out.paid)} paid less ${usedText} = ${qar(back)}.${plus}`
        : `Cancelled within ${POLICY.REFUND_DAYS} days, but the ${usedText} cost more than the ${qar(out.paid)} paid: no refund, nothing extra to pay.${plus}`,
    });
  } else {
    Object.assign(out, {
      rule: 'none', refund: futureRefund, ends_now: false, ends_on: current.ends_on,
      explain: `More than ${POLICY.REFUND_DAYS} days since the card started: no refund. It stays active until ${dayText(current.ends_on)} and won't renew.${plus}`,
    });
  }
  out.max_refund = round2((out.ends_now && current ? out.paid : 0) + futureRefund);
  if (out.rule === 'misuse') out.max_refund = round2(out.paid + futureRefund);
  return out;
}

function readRefund(q, { refund_amount, refund_method }) {
  const amount = refund_amount === undefined || refund_amount === null || refund_amount === '' ? q.refund : round2(refund_amount);
  if (!(amount >= 0)) throw bad('Enter a refund amount of 0 or more');
  if (amount > q.max_refund) throw bad(`The refund can't be more than ${qar(q.max_refund)}, the amount paid`);
  const method = refund_method || (MEMBERSHIP_PAY_METHODS.includes(q.original_method) ? q.original_method : 'Cash');
  if (amount > 0 && !MEMBERSHIP_PAY_METHODS.includes(method)) throw bad(`Refund by ${MEMBERSHIP_PAY_METHODS.join(', ')}`);
  return { amount, method };
}

function creditWallet(db, m, amount, actor) {
  db.wallets ||= [];
  db.wallet_transactions ||= [];
  let w = db.wallets.find((x) => x.phone === m.phone);
  if (!w) { w = { id: nextId('wallets'), phone: m.phone, name: m.holder_name, balance: 0, created_at: nowIso(), updated_at: nowIso() }; db.wallets.push(w); }
  w.balance = round2(Number(w.balance) + amount);
  w.updated_at = nowIso();
  db.wallet_transactions.push({ id: nextId('wallet_transactions'), wallet_id: w.id, type: 'credit', amount: round2(amount), balance_after: w.balance, payment_method: null, booking_id: null, note: `Membership ${m.member_no || m.plate} refund`, created_by: actor, created_at: nowIso() });
}

/** Ends the card (or turns renewal off), refunds, and records the decision. */
function apply(db, m, q, c, { kind, reason, amount, method, paidNow }, actor) {
  if (q.ends_now) Object.assign(m, { status: 'cancelled', cancelled_at: nowIso(), cancelled_by: actor, cancel_reason: reason || CANCEL_KINDS[kind], cancel_kind: kind });
  else Object.assign(m, { renew_off: 1, renew_off_at: nowIso() });
  let removed = null;
  if (q.future_periods.length) {
    removed = JSON.stringify(db.membership_periods.filter((p) => q.future_periods.includes(p.id)).map((p) => ({ id: p.id, price: p.price, payment_method: p.payment_method })));
    db.membership_periods = db.membership_periods.filter((p) => !q.future_periods.includes(p.id));
  }
  let refundStatus = 'none';
  if (amount > 0) {
    if (method === 'Wallet') { creditWallet(db, m, amount, actor); refundStatus = 'paid'; } else refundStatus = paidNow ? 'paid' : 'due';
  }
  Object.assign(c, {
    status: 'approved', kind, rule: q.rule, refund_amount: amount, refund_method: amount > 0 ? method : null, refund_status: refundStatus,
    refund_paid_at: refundStatus === 'paid' ? nowIso() : null, refund_paid_by: refundStatus === 'paid' ? actor : null,
    ends_on: q.ends_on, removed_periods: removed, decided_at: nowIso(), decided_by: actor,
  });
  return refundStatus;
}

const cancelMessage = (m, q) => (q.ends_now ? `Card ${m.member_no || m.plate} cancelled` : `Card ${m.member_no} ends on ${dayText(q.ends_on)} and won't renew`);

route('GET', '/api/v1/membership-policy/staff', () => ({ success: true, data: { ...POLICY, kinds: CANCEL_KINDS, walk_in: WALK_IN_PRICE } }));

route('GET', '/api/v1/membership/cancel-preview/:id', ({ db, params, query = {} }) => {
  ensure(db);
  const kind = String(query.kind || 'customer');
  if (!CANCEL_KINDS[kind]) throw bad('Unknown kind of cancellation');
  const m = cardOf(db, params.id);
  if (m.status === 'cancelled') throw bad('This card is already cancelled', 409);
  const pending = db.membership_cancellations.find((c) => c.membership_id === m.id && c.status === 'pending');
  return { success: true, data: quote(db, m, { kind, minutes: kind === 'customer' ? pending?.minutes_since_start ?? null : null }) };
});

route('PUT', '/api/v1/membership/cancel/:id', ({ db, params, body = {}, user }) => {
  ensure(db);
  requireSuper(user);
  const kind = body.kind || 'customer';
  const reason = readNote(body.reason);
  if (!CANCEL_KINDS[kind]) throw bad('Choose why the card is cancelled');
  if (kind !== 'customer' && !reason) throw bad('Write the reason. The member is told it and may reply.');
  const m = cardOf(db, params.id);
  if (m.status === 'cancelled') throw bad('This card is already cancelled', 409);
  const open = db.membership_cancellations.find((c) => c.membership_id === m.id && c.status === 'pending');
  const q = quote(db, m, { kind, minutes: kind === 'customer' ? open?.minutes_since_start ?? null : null });
  const { amount, method } = readRefund(q, body);
  let c = open;
  if (c) c.reason = reason || c.reason;
  else {
    c = { id: nextId('membership_cancellations'), membership_id: m.id, source: 'staff', kind, reason, requested_at: nowIso(), requested_by: actorOf(user), minutes_since_start: q.minutes_since_start, status: 'pending', rule: null, refund_amount: 0, refund_method: null, refund_status: 'none', refund_paid_at: null, refund_paid_by: null, ends_on: null, removed_periods: null, decided_at: null, decided_by: null, decision_note: null };
    db.membership_cancellations.push(c);
  }
  const status = apply(db, m, q, c, { kind, reason, amount, method, paidNow: !!body.paid_now }, actorOf(user));
  return { success: true, message: cancelMessage(m, q), data: formatCard(db, m), refund: { amount, method, status } };
});

const cancellationOf = (db, id) => {
  const c = db.membership_cancellations.find((x) => x.id === Number(id));
  if (!c) throw bad('Cancellation request not found', 404);
  return c;
};

route('POST', '/api/v1/membership/cancellation/:id/approve', ({ db, params, body = {}, user }) => {
  ensure(db);
  requireSuper(user);
  const c = cancellationOf(db, params.id);
  if (c.status !== 'pending') throw bad(`This request is already ${c.status}`, 409);
  const m = cardOf(db, c.membership_id);
  const q = quote(db, m, { minutes: c.minutes_since_start });
  const { amount, method } = readRefund(q, body);
  const status = apply(db, m, q, c, { kind: 'customer', reason: c.reason, amount, method, paidNow: !!body.paid_now }, actorOf(user));
  if (readNote(body.note)) c.decision_note = readNote(body.note);
  return { success: true, message: cancelMessage(m, q), data: formatCard(db, m), refund: { amount, method, status } };
});

route('POST', '/api/v1/membership/cancellation/:id/decline', ({ db, params, body = {}, user }) => {
  ensure(db);
  requireSuper(user);
  const note = readNote(body.note);
  if (!note) throw bad('Write why the request is declined. The member is told.');
  const c = cancellationOf(db, params.id);
  if (c.status !== 'pending') throw bad(`This request is already ${c.status}`, 409);
  Object.assign(c, { status: 'declined', decided_at: nowIso(), decided_by: actorOf(user), decision_note: note });
  return { success: true, message: 'Request declined', data: formatCard(db, cardOf(db, c.membership_id)) };
});

route('POST', '/api/v1/membership/cancellation/:id/refund-paid', ({ db, params, user }) => {
  ensure(db);
  const c = cancellationOf(db, params.id);
  if (c.refund_status !== 'due') throw bad('No refund is waiting on this cancellation', 409);
  Object.assign(c, { refund_status: 'paid', refund_paid_at: nowIso(), refund_paid_by: actorOf(user) });
  return { success: true, message: 'Refund marked as paid', data: formatCard(db, cardOf(db, c.membership_id)) };
});

route('PUT', '/api/v1/membership/renewal/:id', ({ db, params, body = {} }) => {
  ensure(db);
  const on = body.on === true || body.on === 'true';
  const m = cardOf(db, params.id);
  if (m.status !== 'active') throw bad('Only an active card can change renewal', 409);
  if (on && db.membership_cancellations.some((c) => c.membership_id === m.id && c.status === 'approved')) throw bad('This card was cancelled and ends on its end date. Renew it at the branch to go on.', 409);
  Object.assign(m, { renew_off: on ? 0 : 1, renew_off_at: on ? null : nowIso() });
  const card = formatCard(db, m);
  return { success: true, message: on ? 'Renewal is on' : `Renewal is off. The card ends on ${dayText(card.valid_until)}`, data: card };
});

route('PUT', '/api/v1/membership/car/:id', ({ db, params, body = {} }) => {
  ensure(db);
  const m = cardOf(db, params.id);
  if (!['active', 'requested'].includes(m.status)) throw bad('Only a live card can move to another car', 409);
  const plate = String(body.plate || '').trim().toUpperCase().slice(0, 30);
  const norm = normalizePlate(plate);
  if (!norm) throw bad('Enter the new plate number');
  const type = body.vehicle_type || m.vehicle_type;
  if (!sizeOf(type)) throw bad('Choose the car type');
  const taken = plateTaken(db, norm, m.id);
  if (taken) throw bad(`Plate ${plate} already has card ${taken.member_no || '(requested)'}`, 409);
  const plan = m.plan === 'family' ? 'family' : sizeOf(type);
  const before = priceFor(findPlan(m.plan), m.vehicle_type);
  const after = priceFor(findPlan(plan), type);
  Object.assign(m, { plate, plate_norm: norm, vehicle_type: type, plan });
  const note = before !== after ? ` From the next renewal the price is QAR ${after} a month (was QAR ${before}).` : '';
  return { success: true, message: `Card moved to ${plate}.${note}`, data: formatCard(db, m) };
});

route('POST', '/api/v1/membership/suspend/:id', ({ db, params, body = {}, user }) => {
  ensure(db);
  requireSuper(user);
  const reason = readNote(body.reason);
  if (!reason) throw bad('Write the reason. The member is told it and may reply.');
  const m = cardOf(db, params.id);
  if (m.status !== 'active') throw bad('Only an active card can be suspended', 409);
  if (m.suspended_at) throw bad('This card is already suspended', 409);
  Object.assign(m, { suspended_at: nowIso(), suspended_by: actorOf(user), suspend_reason: reason });
  return { success: true, message: `Card ${m.member_no} suspended`, data: formatCard(db, m) };
});

route('POST', '/api/v1/membership/unsuspend/:id', ({ db, params, user }) => {
  ensure(db);
  requireSuper(user);
  const m = cardOf(db, params.id);
  if (!m.suspended_at) throw bad('This card is not suspended', 409);
  Object.assign(m, { suspended_at: null, suspended_by: null, suspend_reason: null });
  return { success: true, message: `Card ${m.member_no} works again`, data: formatCard(db, m) };
});

route('GET', '/api/v1/membership-extensions', ({ db }) => {
  ensure(db);
  return { success: true, data: db.membership_extensions.slice().sort((a, b) => b.id - a.id).slice(0, 20) };
});

route('POST', '/api/v1/membership-extensions', ({ db, body = {}, user }) => {
  ensure(db);
  requireSuper(user);
  const n = Number.parseInt(body.days, 10);
  if (!(n >= 1 && n <= 60)) throw bad('Add between 1 and 60 days');
  const reason = readNote(body.reason);
  if (!reason) throw bad('Write why washing stopped');
  const t = today();
  const current = db.membership_periods.filter((p) => p.starts_on <= t && p.ends_on >= t && db.memberships.some((m) => m.id === p.membership_id && m.status === 'active'));
  for (const p of current) {
    for (const f of db.membership_periods.filter((x) => x.membership_id === p.membership_id && x.starts_on > t)) { f.starts_on = addDays(f.starts_on, n); f.ends_on = addDays(f.ends_on, n); }
    p.ends_on = addDays(p.ends_on, n);
  }
  db.membership_extensions.push({ id: nextId('membership_extensions'), days: n, reason, cards: current.length, created_by: actorOf(user), created_at: nowIso() });
  return { success: true, message: `${n} day${n === 1 ? '' : 's'} added to ${current.length} active card${current.length === 1 ? '' : 's'}`, data: { cards: current.length, days: n, until_example: addDays(t, n) } };
});
