'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  MessageSquareHeart, RefreshCw, AlertCircle, Search, Loader2, ChevronLeft, ChevronRight, Settings, CheckCircle2,
  Phone, MessageCircle, Send, X,
} from 'lucide-react';
import Sidebar from '../components/Sidebar';
import Header from '../components/Header';
import Toast from '../components/Toast';
import Stars from '../components/Stars';
import WhatsAppPreview from '../components/WhatsAppPreview';
import { useAuth } from '../contexts/AuthContext';
import { feedbackService, broadcastService } from '../../utils/axiosInstance';
import { getWhatsAppUrl, toWhatsAppNumber } from '../../utils/location';
import {
  SOURCE_LABEL, feedbackWhen, FEEDBACK_TEMPLATE_NAME, feedbackTemplateBody, FEEDBACK_BUTTON_TEXT, feedbackButtonUrl,
} from '../../utils/feedback';

/**
 * Customer Feedback: every rating (from the WhatsApp feedback page and the
 * customer app) with an average, low ratings in red so the team can call back,
 * and (Super Admin) the settings for the WhatsApp request sent after a car is
 * collected: Google review link + a private feedback link.
 */

const PAGE_SIZE = 25;
const STAR_TABS = [
  { key: '', label: 'All' },
  { key: '5', label: '5 ★' },
  { key: '4', label: '4 ★' },
  { key: '3', label: '3 ★' },
  { key: '2', label: '2 ★' },
  { key: '1', label: '1 ★' },
  { key: 'low', label: 'Low (1-2)' },
];
const RANGES = [
  { key: '7', label: 'Last 7 days' },
  { key: '30', label: 'Last 30 days' },
  { key: '90', label: 'Last 90 days' },
  { key: 'all', label: 'All time' },
];
const DELAYS = [0, 10, 15, 30, 60, 120, 180];
const REPEATS = [0, 3, 7, 14, 30];
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const delayText = (m) => (m === 0 ? 'Right away' : m < 60 ? `${m} minutes after` : `${m / 60} hour${m > 60 ? 's' : ''} after`);
const repeatText = (d) => (d === 0 ? 'Every order' : `Once every ${d} days`);

/** Average of the three quick questions that have answers, or a dash. */
function questionsAverage(sum) {
  const parts = [sum.quality, sum.staff, sum.time].filter((v) => v != null);
  return parts.length ? Math.round((parts.reduce((a, b) => a + b, 0) / parts.length) * 10) / 10 : '—';
}

function SummaryCard({ label, value, sub, children }) {
  return (
    <div className="border border-gray-200 bg-white px-4 py-3">
      <div className="text-[11px] uppercase tracking-wide font-semibold text-gray-500">{label}</div>
      <div className="mt-1 text-2xl font-bold text-gray-900 tabular-nums">{value}</div>
      {children}
      {sub && <div className="text-[11px] text-gray-500 mt-0.5">{sub}</div>}
    </div>
  );
}

function SettingsPanel({ onClose, onSaved, setToast }) {
  const [s, setS] = useState(null);
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [working, setWorking] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await feedbackService.getSettings();
      const d = res.data.data;
      setS(d);
      setForm({ auto: d.auto, delay_minutes: d.delay_minutes, repeat_days: d.repeat_days, google_review_url: d.google_review_url || '' });
      setError('');
    } catch (err) {
      setError(err?.status === 404 ? 'The server is not updated for feedback yet. This works once the backend update is live.' : err?.message || 'Could not load the settings.');
    }
  }, []);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await feedbackService.saveSettings({ ...form, delay_minutes: Number(form.delay_minutes), repeat_days: Number(form.repeat_days) });
      setS(res.data.data);
      setToast({ message: res.data.message || 'Saved', type: res.data.data.ready || !form.auto ? 'success' : 'error' });
      onSaved();
    } catch (err) {
      setError(err?.message || 'Could not save.');
    } finally {
      setSaving(false);
    }
  };

  // Create the WhatsApp message with our suggested text and send it to Meta for approval
  const createTemplate = async () => {
    if (!window.confirm('Create the feedback message and send it to Meta for approval now? You can change the text later under WhatsApp Broadcast > Message templates.')) return;
    setWorking('create');
    try {
      const res = await broadcastService.addTemplate({
        name: s.template_name || FEEDBACK_TEMPLATE_NAME,
        language: 'en',
        category: 'MARKETING',
        body: feedbackTemplateBody(form.google_review_url),
        button_text: FEEDBACK_BUTTON_TEXT,
        button_url: feedbackButtonUrl(),
        sample_name: 'Ahmed',
      });
      const id = res.data?.data?.id;
      await broadcastService.submitTemplate(id);
      setToast({ message: 'Sent to Meta for approval. This usually takes a few minutes to 2 days.', type: 'success' });
      await load();
    } catch (err) {
      setError(err?.message || 'Could not create the message.');
      await load();
    } finally {
      setWorking('');
    }
  };

  const submitTemplate = async () => {
    setWorking('submit');
    try {
      await broadcastService.submitTemplate(s.template.id);
      setToast({ message: 'Sent to Meta for approval.', type: 'success' });
      await load();
    } catch (err) {
      setError(err?.message || 'Could not send it to Meta.');
    } finally {
      setWorking('');
    }
  };

  const checkMeta = async () => {
    setWorking('sync');
    try {
      await broadcastService.syncTemplates();
      await load();
    } catch (err) {
      setError(err?.message || 'Could not check with Meta.');
    } finally {
      setWorking('');
    }
  };

  const tpl = s?.template;
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} aria-hidden="true" />
      <aside className="relative w-full max-w-[560px] bg-white h-full flex flex-col shadow-2xl" role="dialog" aria-modal="true" aria-label="Feedback settings">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
          <h2 className="text-base font-semibold text-gray-900">WhatsApp feedback request</h2>
          <button onClick={onClose} className="w-8 h-8 flex items-center justify-center text-gray-400 hover:text-gray-700 hover:bg-gray-100" aria-label="Close settings">
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {error && (
            <div className="px-3 py-2 flex items-start gap-2 text-sm bg-red-50 border border-red-200 text-red-700" role="alert">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" /> <span>{error}</span>
            </div>
          )}
          {!s && !error && <p className="py-10 text-center text-gray-500"><Loader2 className="w-5 h-5 animate-spin inline" aria-hidden="true" /> Loading…</p>}

          {s && form && (
            <>
              <p className="text-sm text-gray-600">
                After a car is marked <b>Collected</b>, the customer gets one WhatsApp message with our Google review link and a
                button to rate our service. Ratings show on this page and on the order.
              </p>

              <div className={`border px-4 py-3 text-sm ${s.ready ? 'border-green-300 bg-green-50 text-green-800' : 'border-amber-300 bg-amber-50 text-amber-900'}`}>
                {s.ready ? (
                  <p className="flex items-center gap-2 font-semibold"><CheckCircle2 className="w-4 h-4" aria-hidden="true" /> Ready to send</p>
                ) : (
                  <>
                    <p className="font-semibold">Not ready to send yet</p>
                    <ul className="mt-1 list-disc ps-5 space-y-0.5">{s.problems.map((p) => <li key={p}>{p}</li>)}</ul>
                  </>
                )}
                <div className="mt-2 flex flex-wrap gap-2">
                  {!tpl && (
                    <button type="button" onClick={createTemplate} disabled={!!working} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[var(--primary)] text-white hover:bg-[var(--primary-hover)] disabled:opacity-60">
                      {working === 'create' ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <Send className="w-3.5 h-3.5" aria-hidden="true" />}
                      Create the message and send to Meta
                    </button>
                  )}
                  {tpl && ['draft', 'rejected'].includes(tpl.status) && (
                    <button type="button" onClick={submitTemplate} disabled={!!working} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[var(--primary)] text-white hover:bg-[var(--primary-hover)] disabled:opacity-60">
                      {working === 'submit' ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <Send className="w-3.5 h-3.5" aria-hidden="true" />}
                      Send to Meta for approval
                    </button>
                  )}
                  {tpl && tpl.status === 'pending' && (
                    <button type="button" onClick={checkMeta} disabled={!!working} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 disabled:opacity-60">
                      <RefreshCw className={`w-3.5 h-3.5 ${working === 'sync' ? 'animate-spin' : ''}`} aria-hidden="true" /> Check Meta approval
                    </button>
                  )}
                  {tpl && (
                    <Link href="/broadcast" className="inline-flex items-center px-3 py-1.5 text-xs font-semibold border border-gray-300 bg-white text-gray-700 hover:bg-gray-50">
                      Edit the message text
                    </Link>
                  )}
                </div>
              </div>

              <form onSubmit={save} className="space-y-4">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input type="checkbox" checked={form.auto} onChange={(e) => setForm({ ...form, auto: e.target.checked })} className="mt-1 w-4 h-4" />
                  <span>
                    <span className="block text-sm font-semibold text-gray-900">Send automatically</span>
                    <span className="block text-xs text-gray-500">Only orders collected from now on. Sent at any time of day. Staff can always send it from the order.</span>
                  </span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="fb-delay">When</label>
                    <select id="fb-delay" value={form.delay_minutes} onChange={(e) => setForm({ ...form, delay_minutes: Number(e.target.value) })}>
                      {[...new Set([...DELAYS, form.delay_minutes])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{delayText(m)}{m ? ' collected' : ''}</option>)}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="fb-repeat">Same customer</label>
                    <select id="fb-repeat" value={form.repeat_days} onChange={(e) => setForm({ ...form, repeat_days: Number(e.target.value) })}>
                      {[...new Set([...REPEATS, form.repeat_days])].sort((a, b) => a - b).map((d) => <option key={d} value={d}>{repeatText(d)}</option>)}
                    </select>
                  </div>
                </div>
                <div>
                  <label htmlFor="fb-google">Google review link</label>
                  <input id="fb-google" dir="ltr" value={form.google_review_url} onChange={(e) => setForm({ ...form, google_review_url: e.target.value.trim() })} placeholder="https://g.page/r/…/review" />
                  <p className="mt-1 text-[11px] text-gray-500">
                    Shown on the feedback page after the customer rates. Best: the &quot;Ask for reviews&quot; link from your Google Business Profile, it opens the review box straight away.
                    The link in the WhatsApp message itself is part of the approved text.
                  </p>
                </div>
                <button type="submit" disabled={saving} className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium bg-[var(--primary)] text-white hover:bg-[var(--primary-hover)] disabled:opacity-60">
                  {saving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />} Save settings
                </button>
              </form>

              <div>
                <div className="text-[11px] uppercase tracking-wide font-semibold text-gray-500 mb-2">The message customers get</div>
                <WhatsAppPreview
                  body={tpl?.body || feedbackTemplateBody(form.google_review_url)}
                  sampleName="Ahmed"
                  buttonText={tpl?.button_text || FEEDBACK_BUTTON_TEXT}
                  emptyText="Open WhatsApp Broadcast > Message templates to see the approved text."
                />
                {tpl && <p className="mt-1 text-[11px] text-gray-500">Message template: {tpl.name} ({tpl.status}).</p>}
              </div>

              <p className="text-[11px] text-gray-500">
                Google&apos;s rules: every customer gets the same message, and we don&apos;t ask for 5 stars or offer anything for a review.
              </p>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}

export default function FeedbackPage() {
  const { hasPermission } = useAuth();
  const canSettings = hasPermission('canManageBroadcasts'); // Super Admin
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [stars, setStars] = useState('');
  const [source, setSource] = useState('');
  const [service, setService] = useState('');
  const [range, setRange] = useState('30');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState(null);

  const toggleSidebar = useCallback(() => setSidebarOpen((v) => !v), []);

  useEffect(() => {
    const t = setTimeout(() => { setQuery(search.trim()); setPage(1); }, 350);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page, limit: PAGE_SIZE };
      if (stars) params.stars = stars;
      if (source) params.source = source;
      if (service) params.service = service;
      if (query) params.search = query;
      if (range !== 'all') {
        const from = new Date();
        from.setDate(from.getDate() - Number(range) + 1);
        params.from = ymd(from);
        params.to = ymd(new Date());
      }
      const res = await feedbackService.list(params);
      setData(res.data?.data || null);
      setLoadError(null);
    } catch (err) {
      console.error('Load feedback error:', err);
      setLoadError(err?.status === 404
        ? 'The server is not updated for feedback yet. This page works once the backend update is live.'
        : err?.message || 'Could not load the feedback.');
    } finally {
      setLoading(false);
    }
  }, [page, stars, source, service, query, range]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const rows = data?.rows || [];
  const sum = data?.summary;
  const total = data?.total || 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const maxBar = sum ? Math.max(1, ...Object.values(sum.stars)) : 1;
  const byService = data?.by_service || [];
  // Keep the chosen service in the list even when the date range has none
  const serviceOptions = service && !byService.some((s) => s.service === service)
    ? [{ service, count: 0 }, ...byService]
    : byService;
  const pickService = (name) => { setService(name); setPage(1); };

  return (
    <div className="flex min-h-screen bg-gray-50 overflow-x-hidden">
      <Sidebar isOpen={sidebarOpen} toggleSidebar={toggleSidebar} />
      {sidebarOpen && <div className="fixed inset-0 bg-black/50 z-40 lg:hidden" onClick={toggleSidebar} aria-hidden="true" />}

      <div className="flex-1 flex flex-col min-h-screen lg:ml-[240px] w-full lg:w-auto overflow-x-hidden">
        <div className="px-4 md:px-6 pt-4 md:pt-6">
          <Header title="Customer Feedback" toggleSidebar={toggleSidebar} />
        </div>

        <main className="flex-1 px-4 md:px-6 pb-6 overflow-x-hidden space-y-4">
          <div className="bg-white rounded-xl shadow-sm border border-gray-100">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-5 py-4 border-b border-gray-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-[var(--primary)]/10 flex items-center justify-center shrink-0">
                  <MessageSquareHeart className="w-5 h-5 text-[var(--primary)]" aria-hidden="true" />
                </div>
                <div>
                  <h1 className="text-base font-semibold text-gray-900">Customer Feedback</h1>
                  <p className="text-xs text-gray-500">Ratings after each visit, from the customer app and the WhatsApp feedback page</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 self-start sm:self-auto">
                <select value={range} onChange={(e) => { setRange(e.target.value); setPage(1); }} aria-label="Date range" className="!w-auto !py-2 text-sm">
                  {RANGES.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
                </select>
                <button onClick={load} disabled={loading} className="flex items-center gap-1.5 px-3 py-2 border border-gray-300 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors disabled:opacity-60">
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" /> Refresh
                </button>
                {canSettings && (
                  <button onClick={() => setSettingsOpen(true)} className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium bg-[var(--primary)] text-white hover:bg-[var(--primary-hover)] transition-colors">
                    <Settings className="w-4 h-4" aria-hidden="true" /> WhatsApp request
                  </button>
                )}
              </div>
            </div>

            {loadError && (
              <div className="mx-5 mt-4 px-3 py-2 flex items-center gap-2 text-sm bg-red-50 border border-red-200 text-red-700" role="alert">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="mr-auto">{loadError}</span>
                <button onClick={load} className="text-xs font-semibold underline">Try again</button>
              </div>
            )}

            {sum && (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 px-5 pt-4">
                <SummaryCard label="Average rating" value={sum.average ?? '—'} sub={`${sum.count} rating${sum.count === 1 ? '' : 's'}`}>
                  {sum.average != null && <Stars value={sum.average} size="w-4 h-4" />}
                </SummaryCard>
                <SummaryCard
                  label="Quick questions"
                  value={questionsAverage(sum)}
                  sub={`Wash ${sum.quality ?? '—'} · Staff ${sum.staff ?? '—'} · Waiting ${sum.time ?? '—'}`}
                />
                <SummaryCard
                  label="WhatsApp requests"
                  value={sum.requests_sent}
                  sub={`${sum.requests_opened} opened · ${sum.requests_rated} rated${sum.response_rate != null ? ` (${sum.response_rate}%)` : ''}`}
                />
                <div className="border border-gray-200 bg-white px-4 py-3">
                  <div className="text-[11px] uppercase tracking-wide font-semibold text-gray-500 mb-1">Stars</div>
                  {[5, 4, 3, 2, 1].map((n) => (
                    <div key={n} className="flex items-center gap-2 text-[11px] text-gray-600">
                      <span className="w-3 tabular-nums">{n}</span>
                      <div className="flex-1 h-2 bg-gray-100">
                        <div className={`h-2 ${n <= 2 ? 'bg-red-400' : 'bg-amber-400'}`} style={{ width: `${(sum.stars[n] / maxBar) * 100}%` }} />
                      </div>
                      <span className="w-6 text-right tabular-nums">{sum.stars[n]}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {byService.length > 0 && (
              <div className="px-5 pt-4">
                <div className="border border-gray-200 bg-white">
                  <div className="flex items-center justify-between px-4 py-2 border-b border-gray-100">
                    <h2 className="text-[11px] uppercase tracking-wide font-semibold text-gray-500">Rating per service</h2>
                    {service && (
                      <button type="button" onClick={() => pickService('')} className="text-xs font-semibold text-[var(--primary)] hover:underline">Show all services</button>
                    )}
                  </div>
                  <div className="overflow-x-auto max-h-64 overflow-y-auto">
                    <table className="w-full text-sm">
                      <thead className="sticky top-0 bg-white">
                        <tr className="text-left text-xs font-semibold text-gray-500">
                          <th className="px-4 py-2">Service</th>
                          <th className="px-3 py-2">Average</th>
                          <th className="px-3 py-2 text-right">Ratings</th>
                          <th className="px-4 py-2 text-right">Low (1-2)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {byService.map((s) => (
                          <tr
                            key={s.service}
                            className={`border-t border-gray-50 cursor-pointer hover:bg-gray-50 ${service === s.service ? 'bg-[var(--primary-light)]' : ''}`}
                            onClick={() => pickService(service === s.service ? '' : s.service)}
                          >
                            <td className="px-4 py-2">
                              <button type="button" className="text-left text-gray-900 hover:underline" aria-pressed={service === s.service}>{s.service}</button>
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap">
                              <span className="inline-flex items-center gap-2">
                                <span className={`font-semibold tabular-nums ${s.average < 3 ? 'text-red-700' : 'text-gray-900'}`}>{s.average}</span>
                                <Stars value={s.average} size="w-3.5 h-3.5" />
                              </span>
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums text-gray-700">{s.count}</td>
                            <td className={`px-4 py-2 text-right tabular-nums ${s.low ? 'text-red-700 font-semibold' : 'text-gray-400'}`}>{s.low}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-col md:flex-row md:items-center gap-3 px-5 py-4 border-b border-gray-100">
              <div role="tablist" aria-label="Stars" className="flex gap-1 overflow-x-auto">
                {STAR_TABS.map((t) => (
                  <button
                    key={t.key || 'all'}
                    type="button"
                    role="tab"
                    aria-selected={stars === t.key}
                    onClick={() => { setStars(t.key); setPage(1); }}
                    className={`px-3 py-1.5 text-sm font-medium whitespace-nowrap border transition-colors ${
                      stars === t.key ? 'border-[var(--primary)] bg-[var(--primary-light)] text-[var(--primary-dark)]' : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <select value={source} onChange={(e) => { setSource(e.target.value); setPage(1); }} aria-label="Where the rating came from" className="!w-auto !py-1.5 text-sm">
                <option value="">Feedback page + app</option>
                <option value="link">Feedback page only</option>
                <option value="app">Customer app only</option>
              </select>
              <select value={service} onChange={(e) => pickService(e.target.value)} aria-label="Service" className="!w-auto !py-1.5 text-sm max-w-[220px]">
                <option value="">All services</option>
                {serviceOptions.map((s) => <option key={s.service} value={s.service}>{s.service}</option>)}
              </select>
              <div className="relative md:ml-auto md:max-w-xs w-full">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Customer, phone, order, plate, comment" aria-label="Search feedback" className="!pl-9" />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100 text-left text-xs font-semibold text-gray-500">
                    <th className="px-5 py-3">Date</th>
                    <th className="px-3 py-3">Order</th>
                    <th className="px-3 py-3">Customer</th>
                    <th className="px-3 py-3">Service</th>
                    <th className="px-3 py-3">Plate</th>
                    <th className="px-3 py-3">Rating</th>
                    <th className="px-5 py-3">Comment</th>
                  </tr>
                </thead>
                <tbody>
                  {loading && rows.length === 0 ? (
                    <tr><td colSpan={7} className="py-12 text-center text-gray-500"><Loader2 className="w-5 h-5 animate-spin inline" aria-hidden="true" /> Loading…</td></tr>
                  ) : rows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-gray-500">
                        <MessageSquareHeart className="w-7 h-7 mx-auto mb-2 text-gray-300" aria-hidden="true" />
                        No ratings {query || stars || source || service ? 'match these filters' : 'yet in this period'}.
                      </td>
                    </tr>
                  ) : rows.map((r) => {
                    const low = r.star <= 2;
                    return (
                      <tr key={r.id} className={`border-b border-gray-50 align-top ${low ? 'bg-red-50/70' : ''}`}>
                        <td className="px-5 py-3 whitespace-nowrap text-gray-700">
                          {feedbackWhen(r.created_at)}
                          <span className="block text-[11px] text-gray-500">{SOURCE_LABEL[r.source]}</span>
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap font-semibold text-gray-900">#{r.order.number}</td>
                        <td className="px-3 py-3">
                          <span className="block text-gray-900">{r.order.customer || '—'}</span>
                          {r.order.phone && (
                            <span className="flex items-center gap-2 mt-0.5">
                              <span className="text-[11px] text-gray-500" dir="ltr">{r.order.phone}</span>
                              <a href={`tel:${r.order.phone}`} aria-label={`Call ${r.order.customer || 'customer'}`} className="text-gray-400 hover:text-[var(--primary)]"><Phone className="w-3.5 h-3.5" aria-hidden="true" /></a>
                              <a href={getWhatsAppUrl('', toWhatsAppNumber(r.order.phone) || r.order.phone)} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${r.order.customer || 'customer'}`} className="text-gray-400 hover:text-green-600"><MessageCircle className="w-3.5 h-3.5" aria-hidden="true" /></a>
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-gray-700 max-w-[220px]">{r.order.services.join(', ') || <span className="text-gray-400">—</span>}</td>
                        <td className="px-3 py-3 whitespace-nowrap text-gray-700" dir="ltr">{r.order.plate || <span className="text-gray-400">—</span>}</td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <Stars value={r.star} />
                          {(r.quality || r.staff || r.time) && (
                            <span className="block mt-0.5 text-[11px] text-gray-500">
                              {[r.quality && `Wash ${r.quality}`, r.staff && `Staff ${r.staff}`, r.time && `Waiting ${r.time}`].filter(Boolean).join(' · ')}
                            </span>
                          )}
                          {low && <span className="block mt-0.5 text-[11px] font-semibold text-red-700">Call back</span>}
                        </td>
                        <td className="px-5 py-3 text-gray-800 max-w-[360px] whitespace-pre-line">{r.comment || <span className="text-gray-400">—</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {total > PAGE_SIZE && (
              <div className="flex items-center justify-between gap-3 px-5 py-3 border-t border-gray-100 text-sm text-gray-600">
                <span>{total} ratings · page {page} of {pages}</span>
                <div className="flex gap-1">
                  <button type="button" onClick={() => setPage((p) => p - 1)} disabled={page <= 1 || loading} aria-label="Previous page" className="p-2 border border-gray-300 hover:bg-gray-50 disabled:opacity-40">
                    <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button type="button" onClick={() => setPage((p) => p + 1)} disabled={page >= pages || loading} aria-label="Next page" className="p-2 border border-gray-300 hover:bg-gray-50 disabled:opacity-40">
                    <ChevronRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </main>
      </div>

      {settingsOpen && <SettingsPanel onClose={() => setSettingsOpen(false)} onSaved={load} setToast={setToast} />}
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
