// Demo: virtual membership cards. Mirrors membershipController / membershipService
// of the real backend: same routes, response shapes, rules and messages.
//
// Tables in the demo db: membership_families, memberships, membership_periods, membership_uses.

import { route, seeder, httpError, nextId, nowIso, dateOnly } from './core';
import { SAMPLE_CUSTOMERS, SAMPLE_CARS } from './bookings';
import { MEMBERSHIP_PLANS, MEMBERSHIP_PAY_METHODS, findPlan, priceFor } from '../membership';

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
}

function formatCard(db, m) {
  const t = today();
  const periods = db.membership_periods.filter((p) => p.membership_id === m.id).sort((a, b) => (a.starts_on < b.starts_on ? -1 : 1));
  const current = periods.find((p) => p.starts_on <= t && t <= p.ends_on) || null;
  const last = periods[periods.length - 1] || null;
  const next = periods.find((p) => p.starts_on > t) || null;
  let state = m.status;
  if (m.status === 'active') state = current ? 'active' : next ? 'upcoming' : 'expired';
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
  sale(0, 'sedan', 3, { car_name: 'Toyota Camry', uses: ['regular', 'regular'] });                 // Sedan, active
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
  if (st === 'active') list = list.filter((m) => m.status === 'active' && lastEnd(db, m.id) >= t);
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
    active: act.filter((m) => lastEnd(db, m.id) >= t).length,
    expiring: act.filter((m) => lastEnd(db, m.id) >= t && lastEnd(db, m.id) <= addDays(t, 5)).length,
    expired: act.filter((m) => lastEnd(db, m.id) < t).length,
    requested: db.memberships.filter((m) => m.status === 'requested').length,
    sold_this_month: sold.length,
    sales_this_month: round2(sold.reduce((s, p) => s + Number(p.price), 0)),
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
  return { success: true, data: { ...formatCard(db, m), uses: db.membership_uses.filter((u) => u.membership_id === m.id).slice().reverse() } };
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
  const plan = findPlan(m.plan);
  const price = priceFor(plan, m.vehicle_type);
  const t = today();
  const end = lastEnd(db, m.id);
  const starts_on = end && end >= t ? addDays(end, 1) : t;
  if (daysBetween(t, starts_on) > 31) throw bad('This card is already paid for the next month', 409);
  if (body.payment_method === 'Wallet') chargeWallet(db, m.phone, price, `Membership ${m.member_no} renewal`, actorOf(user));
  addPeriod(db, m, { kind: 'renewal', starts_on, price, payment_method: body.payment_method, vip_allowed: plan.vip_washes }, actorOf(user));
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

route('PUT', '/api/v1/membership/cancel/:id', ({ db, params, body = {}, user }) => {
  ensure(db);
  if (user && String(user.role || '').trim().toLowerCase() !== 'super_admin') throw httpError(403, 'This endpoint requires one of: super_admin', { error: 'forbidden' });
  const m = cardOf(db, params.id);
  if (m.status === 'cancelled') throw bad('This card is already cancelled', 409);
  Object.assign(m, { status: 'cancelled', cancelled_at: nowIso(), cancelled_by: actorOf(user), cancel_reason: String(body.reason || '').trim() || null });
  return { success: true, message: `Card ${m.member_no || m.plate} cancelled`, data: formatCard(db, m) };
});
