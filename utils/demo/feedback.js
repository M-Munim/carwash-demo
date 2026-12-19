// Demo: after-service feedback. The WhatsApp request (Google review link +
// a private feedback link) is simulated: nothing is sent anywhere. Ratings,
// the feedback page and the settings work like the real server.

import { route, seeder, httpError, save, nextId, nowIso, helpers } from './core';

const DEFAULT_SETTINGS = {
  auto: false,
  auto_since: null,
  delay_minutes: 10,
  repeat_days: 7,
  template_name: 'service_feedback',
  google_review_url: 'https://maps.google.com/?q=Doha+Qatar',
};
const FEEDBACK_TAG = '{{feedback}}';
const token = () => Array.from({ length: 22 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'[Math.floor(Math.random() * 57)]).join('');
const firstName = (n) => String(n || '').trim().split(/\s+/)[0] || '';
/** The order's services as names: sub_Service is a JSON list in saved orders, or comma text. */
const servicesOf = (b) => {
  const raw = b.sub_Service || b.package || '';
  if (Array.isArray(raw)) return raw.map((s) => String(s).trim()).filter(Boolean);
  const text = String(raw).trim();
  if (text.startsWith('[')) {
    try {
      const list = JSON.parse(text);
      if (Array.isArray(list)) return list.map((s) => String(s?.name ?? s).trim()).filter(Boolean);
    } catch { /* fall through to comma text */ }
  }
  return text.split(',').map((s) => s.trim()).filter(Boolean);
};

// Sample ratings from past visits (order details kept on the rating: those orders are not in the list)
const SAMPLE = [
  [1, 5, 5, 5, 4, 'Excellent job, the car looks brand new. Thank you!', 'link', 'Fatima Hassan', '97455012302', 'Body Wash – In & Out', 'SUV · 731842'],
  [2, 4, 4, 5, 3, 'Good wash, but I waited a bit long.', 'link', 'Omar Khalid', '97455012303', 'Body Polishing', 'Sedan · 615270'],
  [4, 2, 2, 3, 1, 'Waited 50 minutes and the inside was still dusty.', 'link', 'Sara Ibrahim', '97455012304', 'Full Interior Cleaning', 'SUV · 904113'],
  [6, 5, null, null, null, 'Always great service.', 'app', 'Yousef Al-Kuwari', '97455012305', 'Body Wash – In & Out', '7-Seater · 338201'],
  [9, 5, 5, 5, 5, '', 'link', 'Ahmed Al-Mansoori', '97455012301', 'Interior & Exterior Polishing', 'Sedan · 120934'],
  [13, 3, 3, 4, 3, 'OK, the glass had marks.', 'app', 'Omar Khalid', '97455012303', 'Glass Polish', 'Sedan · 615270'],
];

function seedFeedback(d, h) {
  d.feedback_settings = { ...DEFAULT_SETTINGS };
  d.feedback_requests = [];
  d.ratings = [];
  SAMPLE.forEach(([daysAgo, star, quality, staff, time, comment, source, name, phone, service, car], i) => {
    const created = h.isoAt(daysAgo, 11 + (i % 6), 15);
    const [vehicle, plate] = car.split(' · ');
    d.ratings.push({
      id: i + 1, booking_id: null, star, quality, staff, time, comment, source, created_at: created,
      order: { id: null, number: String(1180 + i * 7), customer: name, phone: `+${phone}`, car: vehicle, plate, services: [service] },
    });
    if (source === 'link') {
      d.feedback_requests.push({ id: d.feedback_requests.length + 1, booking_id: null, token: token(), phone, name, status: 'sent', error: null, send_count: 1, sent_by: 'Automatic', sent_at: created, opened_at: created, rated_at: created });
    }
  });
  // The delivered job cards: one rated in the app, one on the feedback page
  const delivered = (d.job_cards || []).filter((j) => j.status === 'delivered' && j.booking_id);
  [[5, 'app', null, null, null, 'Tint looks perfect, thank you.'], [4, 'link', 5, 4, 3, 'Good work, took a bit longer than promised.']]
    .forEach(([star, source, quality, staff, time, comment], i) => {
      const job = delivered[i];
      const b = job && (d.bookings || []).find((x) => x.id === job.booking_id);
      if (!b) return;
      const at = b.updated_at || b.created_at || h.isoAt(1, 18);
      d.ratings.push({ id: d.ratings.length + 1, booking_id: b.id, star, quality, staff, time, comment, source, created_at: at });
      if (source === 'link') {
        d.feedback_requests.push({ id: d.feedback_requests.length + 1, booking_id: b.id, token: token(), phone: String(b.contact_number || '').replace(/\D/g, ''), name: b.passenger_name || '', status: 'sent', error: null, send_count: 1, sent_by: 'Automatic', sent_at: at, opened_at: at, rated_at: at });
      }
    });
  // Two more requests that were sent but not answered (for the response rate)
  [3, 8].forEach((daysAgo) => d.feedback_requests.push({ id: d.feedback_requests.length + 1, booking_id: null, token: token(), phone: '97455012301', name: 'Ahmed Al-Mansoori', status: 'sent', error: null, send_count: 1, sent_by: 'Automatic', sent_at: h.isoAt(daysAgo, 12), opened_at: null, rated_at: null }));
  d._ids.ratings = d.ratings.length;
  d._ids.feedback_requests = d.feedback_requests.length;

  // The approved WhatsApp message for the request (shown under WhatsApp Broadcast > Message templates)
  if (d.whatsapp_templates && !d.whatsapp_templates.some((t) => t.name === 'service_feedback' && !t.is_deleted)) {
    const id = d.whatsapp_templates.reduce((m, t) => Math.max(m, t.id), 0) + 1;
    d.whatsapp_templates.push({
      id, name: 'service_feedback', language: 'en', category: 'MARKETING', footer: null, sample_name: 'Ahmed', sample_values: {},
      body: 'Hi {{name}}, thank you for choosing WashDesk Car Wash & Auto Care. We hope you are happy with your car.\n\nPlease leave us a review on Google. It helps us a lot:\nhttps://maps.google.com/?q=Doha+Qatar\n\nPlease also tell us how we did with the button below, so we can keep getting better.',
      button_text: 'Rate our service', button_url: `https://washdesk-demo.vercel.app/rate/${FEEDBACK_TAG}`,
      status: 'approved', meta_template_id: `90000000000${String(id).padStart(4, '0')}`, rejection_reason: null,
      submitted_at: h.isoAt(20, 9), created_by: 'Demo Owner', updated_by: 'Demo Owner', is_deleted: 0,
      created_at: h.isoAt(20, 9), updated_at: h.isoAt(20, 9),
    });
  }
}
seeder(50, seedFeedback); // after the broadcast data (40)

/** Saved demo data from before this module existed: add the feedback tables. */
function ensureSeeded(d) {
  if (d.feedback_settings && d.feedback_requests && d.ratings) return;
  seedFeedback(d, helpers);
  save();
}

const ratingOut = (r) => (r ? { star: r.star, quality: r.quality, staff: r.staff, time: r.time, comment: r.comment || '', source: r.source, created_at: r.created_at } : null);
const ratingFor = (d, bookingId) => d.ratings.find((r) => r.booking_id === bookingId) || null;

/** For the Orders list: the request + rating of an order, or null. */
export function feedbackFor(d, bookingId) {
  if (!d.feedback_requests) return null;
  const r = d.feedback_requests.find((x) => x.booking_id === bookingId);
  const rating = ratingOut(ratingFor(d, bookingId));
  if (!r && !rating) return null;
  return { status: r?.status || null, error: r?.error || null, sent_at: r?.sent_at || null, sent_by: r?.sent_by || null, send_count: r?.send_count || 0, opened_at: r?.opened_at || null, rating };
}

function templateCheck(d, name) {
  const tpl = (d.whatsapp_templates || []).filter((t) => t.name === name && !t.is_deleted).sort((a, b) => (b.status === 'approved') - (a.status === 'approved'))[0] || null;
  const problems = [];
  const s = d.whatsapp_settings || {};
  if (!(s.business_account_id && s.phone_number_id && s.token_saved)) problems.push('WhatsApp is not connected (WhatsApp Broadcast > Settings).');
  if (!tpl) problems.push(`There is no message template called ${name}. Create it under WhatsApp Broadcast > Message templates.`);
  else {
    if (tpl.status !== 'approved') problems.push(`The message ${name} is ${tpl.status === 'pending' ? "waiting for Meta's approval" : `not approved by Meta (${tpl.status})`}.`);
    if (!String(tpl.button_url || '').endsWith(FEEDBACK_TAG)) problems.push('Its button link must end with {{feedback}} (the customer\'s private feedback link).');
  }
  return { tpl, problems };
}

function settingsOut(d) {
  const s = d.feedback_settings;
  const { tpl, problems } = templateCheck(d, s.template_name);
  return {
    ...s,
    ready: problems.length === 0,
    problems,
    template: tpl ? { id: tpl.id, name: tpl.name, language: tpl.language, status: tpl.status, body: tpl.body, button_text: tpl.button_text, button_url: tpl.button_url } : null,
  };
}

const isSuper = (user) => String(user?.role || '').trim().toLowerCase() === 'super_admin';

route('GET', '/api/v1/feedback/settings', ({ db }) => {
  ensureSeeded(db);
  return { success: true, data: settingsOut(db) };
});

route('PUT', '/api/v1/feedback/settings', ({ db, body = {}, user }) => {
  ensureSeeded(db);
  if (user && !isSuper(user)) throw httpError(403, 'This endpoint requires one of: super_admin', { error: 'forbidden' });
  const s = db.feedback_settings;
  if (body.auto !== undefined) {
    if (body.auto && !s.auto) s.auto_since = nowIso();
    s.auto = Boolean(body.auto);
  }
  if (body.delay_minutes !== undefined) {
    const n = Number(body.delay_minutes);
    if (!Number.isInteger(n) || n < 0 || n > 1440) throw httpError(400, 'delay_minutes must be 0 to 1440 (24 hours)');
    s.delay_minutes = n;
  }
  if (body.repeat_days !== undefined) {
    const n = Number(body.repeat_days);
    if (!Number.isInteger(n) || n < 0 || n > 365) throw httpError(400, 'repeat_days must be 0 to 365');
    s.repeat_days = n;
  }
  if (body.google_review_url !== undefined) {
    const url = String(body.google_review_url || '').trim();
    if (url && !/^https:\/\/\S+\.\S+/.test(url)) throw httpError(400, 'The Google link must start with https://');
    s.google_review_url = url || null;
  }
  const data = settingsOut(db);
  const note = s.auto && !data.ready ? ` Automatic sending is on, but nothing goes out until: ${data.problems[0]}` : '';
  return { success: true, message: `Feedback settings saved.${note}`, data };
});

route('POST', '/api/v1/feedback/send/:bookingId', ({ db, params, user }) => {
  ensureSeeded(db);
  const b = db.bookings.find((x) => x.id === Number(params.bookingId) && !x.is_deleted);
  if (!b) throw httpError(404, 'Order not found');
  if (b.status !== 'collected') throw httpError(400, 'Send the feedback request after the car is collected.');
  const phone = String(b.contact_number || '').replace(/\D/g, '');
  if (!phone) throw httpError(400, 'No WhatsApp number on this order');
  const { problems } = templateCheck(db, db.feedback_settings.template_name);
  if (problems.length) throw httpError(409, problems[0], { code: 'feedback_not_ready' });
  let r = db.feedback_requests.find((x) => x.booking_id === b.id);
  if (!r) {
    r = { id: nextId('feedback_requests'), booking_id: b.id, token: token(), send_count: 0, opened_at: null, rated_at: null };
    db.feedback_requests.push(r);
  }
  Object.assign(r, { phone, name: b.passenger_name || null, status: 'sent', error: null, send_count: r.send_count + 1, sent_by: user?.username || user?.name || 'staff', sent_at: nowIso() });
  return { success: true, message: 'Feedback request sent on WhatsApp (demo: nothing is really sent)', data: feedbackFor(db, b.id) };
});

route('GET', '/api/v1/feedback', ({ db, query = {} }) => {
  ensureSeeded(db);
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const inRange = (iso) => {
    const day = String(iso || '').slice(0, 10);
    return (!query.from || day >= query.from) && (!query.to || day <= query.to);
  };
  const rows = db.ratings.map((r) => {
    if (r.order) return { ...r };
    const b = db.bookings.find((x) => x.id === r.booking_id) || {};
    return { ...r, order: { id: b.id, number: b.booking_number, customer: b.passenger_name || '', phone: b.contact_number || '', car: b.car_name || '', plate: b.car_number || '', services: servicesOf(b) } };
  }).filter((r) => inRange(r.created_at));
  // Average per service for the date range (an order with two services counts for both)
  const namesOf = (r) => (r.order.services.length ? r.order.services : ['Other']);
  const per = new Map();
  rows.forEach((r) => new Set(namesOf(r)).forEach((name) => {
    const s = per.get(name) || { service: name, count: 0, total: 0, low: 0 };
    s.count += 1; s.total += r.star; if (r.star <= 2) s.low += 1;
    per.set(name, s);
  }));
  const by_service = [...per.values()]
    .map((s) => ({ service: s.service, count: s.count, average: Math.round((s.total / s.count) * 10) / 10, low: s.low }))
    .sort((a, b) => b.count - a.count || a.service.localeCompare(b.service));
  const service = String(query.service || '').trim();
  const base = service ? rows.filter((r) => namesOf(r).includes(service)) : [...rows];
  let list = base;
  const starNum = Number(query.stars);
  if (query.stars === 'low') list = list.filter((r) => r.star <= 2);
  else if (query.stars === 'mid') list = list.filter((r) => r.star === 3);
  else if (query.stars === 'high') list = list.filter((r) => r.star >= 4);
  else if (Number.isInteger(starNum) && starNum >= 1 && starNum <= 5) list = list.filter((r) => r.star === starNum);
  if (query.source === 'link' || query.source === 'app') list = list.filter((r) => r.source === query.source);
  if (query.search) {
    const s = String(query.search).toLowerCase();
    list = list.filter((r) => [r.order.customer, r.order.phone, r.order.number, r.order.plate, r.comment].some((v) => String(v || '').toLowerCase().includes(s)));
  }
  list.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || b.id - a.id);
  const avg = (key) => {
    const vals = base.map((r) => r[key]).filter((v) => v != null);
    return vals.length ? Math.round((vals.reduce((a, v) => a + v, 0) / vals.length) * 10) / 10 : null;
  };
  const sent = db.feedback_requests.filter((r) => r.status === 'sent' && inRange(r.sent_at));
  const rated = sent.filter((r) => r.rated_at).length;
  return {
    success: true,
    data: {
      rows: list.slice((page - 1) * limit, page * limit).map((r) => ({ id: r.id, ...ratingOut(r), order: r.order })),
      total: list.length,
      page,
      limit,
      by_service,
      summary: {
        count: base.length,
        average: avg('star'),
        quality: avg('quality'),
        staff: avg('staff'),
        time: avg('time'),
        stars: Object.fromEntries([5, 4, 3, 2, 1].map((n) => [n, base.filter((r) => r.star === n).length])),
        from_link: base.filter((r) => r.source === 'link').length,
        requests_sent: sent.length,
        requests_opened: sent.filter((r) => r.opened_at).length,
        requests_rated: rated,
        response_rate: sent.length ? Math.round((rated / sent.length) * 100) : null,
      },
    },
  };
});

// ── public: the customer's feedback page ──
function publicOut(d, r) {
  const b = d.bookings.find((x) => x.id === r.booking_id && !x.is_deleted);
  if (!b) return null;
  const rating = ratingOut(ratingFor(d, b.id));
  return {
    order_number: b.booking_number,
    date: b.created_at,
    customer_name: firstName(b.passenger_name),
    car: b.car_name || '',
    plate: b.car_number || '',
    services: servicesOf(b),
    google_review_url: d.feedback_settings.google_review_url || null,
    rated: Boolean(rating),
    rating,
  };
}

route('GET', '/api/v1/public/feedback/:token', ({ db, params }) => {
  ensureSeeded(db);
  const r = db.feedback_requests.find((x) => x.token === params.token && x.booking_id);
  const data = r && publicOut(db, r);
  if (!data) throw httpError(404, 'This link is not valid any more');
  if (!r.opened_at) r.opened_at = nowIso();
  return { success: true, data };
});

route('POST', '/api/v1/public/feedback/:token', ({ db, params, body = {} }) => {
  ensureSeeded(db);
  const r = db.feedback_requests.find((x) => x.token === params.token && x.booking_id);
  if (!r || !publicOut(db, r)) throw httpError(404, 'This link is not valid any more');
  const star = Number(body.star);
  if (!Number.isInteger(star) || star < 1 || star > 5) throw httpError(400, 'Please choose 1 to 5 stars');
  const sub = (v) => (v === undefined || v === null || v === '' ? null : Number(v));
  for (const key of ['quality', 'staff', 'time']) {
    const n = sub(body[key]);
    if (n !== null && (!Number.isInteger(n) || n < 1 || n > 5)) throw httpError(400, `${key} must be 1 to 5`);
  }
  if (ratingFor(db, r.booking_id)) throw httpError(409, 'You already rated this visit. Thank you!', { code: 'already_rated' });
  db.ratings.push({
    id: nextId('ratings'), booking_id: r.booking_id, star, quality: sub(body.quality), staff: sub(body.staff), time: sub(body.time),
    comment: String(body.comment || '').trim().slice(0, 1000), source: 'link', created_at: nowIso(),
  });
  r.rated_at = nowIso();
  return { status: 201, data: { success: true, message: 'Thank you for your feedback', data: publicOut(db, r) } };
});
