'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CreditCard, Plus, RefreshCw, Search, ScanLine, AlertCircle, Loader2, Camera, CalendarPlus } from 'lucide-react';
import Sidebar from '../components/Sidebar';
import Header from '../components/Header';
import Toast from '../components/Toast';
import MembershipSellModal from '../components/MembershipSellModal';
import MembershipDetailModal from '../components/MembershipDetailModal';
import QrCameraScanner from '../components/QrCameraScanner';
import MembershipExtendModal from '../components/MembershipExtendModal';
import { useAuth } from '../contexts/AuthContext';
import { membershipService } from '../../utils/axiosInstance';
import { STATE_META, dayText, qar } from '../../utils/membership';

/**
 * Membership cards: sell and renew cards at the counter, scan a customer's
 * card (QR scanner or typed member number / plate) to record a free wash,
 * and see which cards are active, expiring or expired.
 */

const PAGE_SIZE = 20;
const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'expiring', label: 'Expiring in 5 days' },
  { key: 'expired', label: 'Expired' },
  { key: 'requested', label: 'Requested in app' },
  { key: 'cancel_requests', label: 'Cancel requests' },
  { key: 'refunds_due', label: 'Refunds due' },
  { key: 'suspended', label: 'Suspended' },
  { key: 'cancelled', label: 'Cancelled' },
];

export default function MembershipsPage() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState([]);
  const [pagination, setPagination] = useState({ total: 0, total_pages: 1 });
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [selling, setSelling] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [scan, setScan] = useState('');
  const [scanning, setScanning] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const [extending, setExtending] = useState(false);
  const scanBox = useRef(null);
  const { hasPermission } = useAuth();

  const toggleSidebar = useCallback(() => setSidebarOpen((v) => !v), []);

  // Search after typing stops
  useEffect(() => {
    const t = setTimeout(() => { setQuery(search.trim()); setPage(1); }, 350);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    const results = await Promise.allSettled([
      membershipService.list({ state: filter, search: query || undefined, page, limit: PAGE_SIZE }),
      membershipService.summary(),
    ]);
    const [list, sum] = results;
    if (list.status === 'fulfilled') {
      setRows(list.value.data?.data || []);
      setPagination(list.value.data?.pagination || { total: 0, total_pages: 1 });
    }
    if (sum.status === 'fulfilled') setSummary(sum.value.data?.data || null);
    const failed = results.find((r) => r.status === 'rejected');
    setLoadError(failed ? (failed.reason?.status === 404 ? 'The server is not updated for membership cards yet.' : failed.reason?.message || 'Could not load the cards.') : null);
    setLoading(false);
  }, [filter, query, page]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const findCard = useCallback(async (text) => {
    const q = String(text || '').trim();
    if (!q) return;
    setScanning(true);
    try {
      const res = await membershipService.lookup(q);
      const card = res.data?.data;
      if (card) { setOpenId(card.id); setScan(''); } else setToast({ message: `No card found for "${q}"`, type: 'error' });
    } catch (err) {
      setToast({ message: err?.message || 'Could not look up the card.', type: 'error' });
    } finally {
      setScanning(false);
    }
  }, []);

  // A USB / Bluetooth QR scanner types the code and presses Enter
  const lookup = (e) => {
    e.preventDefault();
    findCard(scan);
  };

  // The camera read a QR code
  const onCameraResult = useCallback((text) => {
    setCameraOpen(false);
    findCard(text);
  }, [findCard]);

  const tiles = [
    { key: 'active', label: 'Active cards', value: summary?.active },
    { key: 'expiring', label: 'Expiring in 5 days', value: summary?.expiring },
    { key: 'expired', label: 'Expired', value: summary?.expired },
    { key: 'requested', label: 'Requested in app', value: summary?.requested },
    { key: 'cancel_requests', label: 'Cancel requests', value: summary?.cancel_requests, alert: summary?.cancel_requests > 0 },
    { key: 'refunds_due', label: 'Refunds due', value: summary?.refunds_due, sub: summary?.refunds_due ? qar(summary.refunds_due_amount) : null, alert: summary?.refunds_due > 0 },
  ];

  return (
    <div className="flex min-h-screen bg-gray-50 overflow-x-hidden">
      <Sidebar isOpen={sidebarOpen} toggleSidebar={toggleSidebar} />
      {sidebarOpen && <div className="fixed inset-0 bg-black/50 z-40 lg:hidden" onClick={toggleSidebar} aria-hidden="true" />}

      <div className="flex-1 flex flex-col min-h-screen lg:ml-[240px] w-full lg:w-auto overflow-x-hidden">
        <div className="px-4 md:px-6 pt-4 md:pt-6">
          <Header title="Membership Cards" toggleSidebar={toggleSidebar} />
        </div>

        <main className="flex-1 px-4 md:px-6 pb-6 overflow-x-hidden space-y-4">
          {/* Scan a card */}
          <form onSubmit={lookup} className="bg-white border border-gray-200 px-5 py-4 flex flex-col md:flex-row md:items-center gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-[var(--primary)]/10 flex items-center justify-center shrink-0">
                <ScanLine className="w-5 h-5 text-[var(--primary)]" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-gray-900">Customer has a card?</h2>
                <p className="text-xs text-gray-500">Scan the QR on their phone (scanner or camera), or type the member number or plate.</p>
              </div>
            </div>
            <div className="flex flex-1 gap-2">
              <input ref={scanBox} value={scan} onChange={(e) => setScan(e.target.value)} placeholder="Scan QR · MT-100123 · plate" aria-label="Scan or type the card" autoFocus autoComplete="off" className="flex-1" />
              <button type="submit" disabled={scanning || !scan.trim()} className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-gray-900 text-white hover:bg-black disabled:opacity-50">
                {scanning ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Search className="w-4 h-4" aria-hidden="true" />} Find card
              </button>
              <button type="button" onClick={() => setCameraOpen(true)} className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium border border-gray-300 text-gray-700 hover:bg-gray-50 whitespace-nowrap">
                <Camera className="w-4 h-4" aria-hidden="true" /> Camera
              </button>
            </div>
          </form>

          <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">
            {tiles.map((t) => (
              <button key={t.key} type="button" onClick={() => { setFilter(filter === t.key ? 'all' : t.key); setPage(1); }} aria-pressed={filter === t.key}
                className={`border px-4 py-3.5 text-left transition-colors ${filter === t.key ? 'border-[var(--primary)] bg-[var(--primary)]/5' : t.alert ? 'bg-amber-50 border-amber-300 hover:border-amber-400' : 'bg-white border-gray-200 hover:border-gray-300'}`}>
                <div className="text-xs font-semibold text-gray-500">{t.label}</div>
                <div className="text-2xl font-extrabold mt-1 tabular-nums text-gray-900">{t.value ?? '–'}</div>
                {t.sub && <div className="text-[11px] text-gray-600">{t.sub}</div>}
              </button>
            ))}
            <div className="border px-4 py-3.5 bg-[var(--primary)] text-white border-[var(--primary)] md:col-span-1">
              <div className="text-xs font-semibold text-white/85">Sold this month</div>
              <div className="text-2xl font-extrabold mt-1 tabular-nums">{qar(summary?.sales_this_month)}</div>
              <div className="text-[11px] text-white/80">{summary?.sold_this_month ?? 0} {summary?.sold_this_month === 1 ? 'month' : 'months'} paid</div>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-sm border border-gray-100">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-5 py-4 border-b border-gray-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-[var(--primary)]/10 flex items-center justify-center shrink-0">
                  <CreditCard className="w-5 h-5 text-[var(--primary)]" aria-hidden="true" />
                </div>
                <div>
                  <h1 className="text-base font-semibold text-gray-900">Membership cards</h1>
                  <p className="text-xs text-gray-500">Sedan 99 · SUV 149 · Family 80 / 120 per car. Unlimited regular wash + 2 VIP washes a month.</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 self-start sm:self-auto">
                {hasPermission('canCancelMembership') && (
                  <button onClick={() => setExtending(true)} title="Service stopped for more than 2 days: add the lost days to every active card" className="flex items-center gap-1.5 px-3 py-2 border border-gray-300 text-sm font-medium text-gray-700 hover:bg-gray-50">
                    <CalendarPlus className="w-3.5 h-3.5" aria-hidden="true" /> Add days to all
                  </button>
                )}
                <button onClick={load} disabled={loading} className="flex items-center gap-1.5 px-3 py-2 border border-gray-300 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60">
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" /> Refresh
                </button>
                <button onClick={() => setSelling(true)} className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium bg-[var(--primary)] text-white hover:bg-[var(--primary-hover)]">
                  <Plus className="w-4 h-4" aria-hidden="true" /> Sell card
                </button>
              </div>
            </div>

            {loadError && (
              <div className="mx-5 mt-4 px-3 py-2 flex items-center gap-2 text-sm bg-red-50 border border-red-200 text-red-700" role="alert">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" /><span className="mr-auto">{loadError}</span>
                <button onClick={load} className="text-xs font-semibold underline">Try again</button>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 px-5 py-4 border-b border-gray-100">
              <div className="flex flex-wrap gap-1">
                {FILTERS.map((f) => (
                  <button key={f.key} type="button" onClick={() => { setFilter(f.key); setPage(1); }}
                    className={`px-3 py-2 text-xs font-medium border transition-colors ${filter === f.key ? 'border-[var(--primary)] bg-[var(--primary)]/5 text-[var(--primary-dark)]' : 'border-gray-300 text-gray-600 hover:bg-gray-50'}`}>
                    {f.label}
                  </button>
                ))}
              </div>
              <div className="relative flex-1 min-w-[180px] max-w-xs ml-auto">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, phone, plate or MT-…" aria-label="Search cards" className="!pl-9" />
              </div>
            </div>

            {rows.length === 0 ? (
              <div className="py-14 text-center text-gray-500 text-sm">
                <CreditCard className="w-8 h-8 mx-auto mb-3 text-gray-300" aria-hidden="true" />
                {loading ? 'Loading cards…' : query || filter !== 'all' ? 'No cards match.' : 'No membership cards yet. Click "Sell card" to sell the first one.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-gray-500 border-b border-gray-100">
                      <th className="px-5 py-3 font-medium">Member</th>
                      <th className="px-3 py-3 font-medium">Car</th>
                      <th className="px-3 py-3 font-medium">Card</th>
                      <th className="px-3 py-3 font-medium">Status</th>
                      <th className="px-3 py-3 font-medium">Valid until</th>
                      <th className="px-3 py-3 font-medium">VIP left</th>
                      <th className="px-5 py-3 font-medium"><span className="sr-only">Open</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((c) => {
                      const st = STATE_META[c.state] || STATE_META.active;
                      return (
                        <tr key={c.id} className="border-b border-gray-50 last:border-0 hover:bg-gray-50 cursor-pointer" onClick={() => setOpenId(c.id)}>
                          <td className="px-5 py-3">
                            <div className="font-medium text-gray-900">{c.holder_name || '—'}</div>
                            <div className="text-xs text-gray-500 font-mono">{c.member_no || 'not active yet'} · {c.phone}</div>
                          </td>
                          <td className="px-3 py-3"><div className="font-mono font-medium">{c.plate}</div><div className="text-xs text-gray-500">{c.car_name ? `${c.car_name} · ` : ''}{c.vehicle_type}</div></td>
                          <td className="px-3 py-3">{c.plan_name}{c.family_id ? <div className="text-xs text-gray-500">Family #{c.family_id}</div> : null}</td>
                          <td className="px-3 py-3"><span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${st.pill}`}>{st.label}</span></td>
                          <td className="px-3 py-3 whitespace-nowrap">{dayText(c.valid_until)}{c.state === 'active' && <div className="text-xs text-gray-500">{c.days_left} days left</div>}</td>
                          <td className="px-3 py-3 tabular-nums">{c.state === 'active' ? `${c.vip_left} / ${c.vip_allowed}` : '—'}</td>
                          <td className="px-5 py-3 text-right">
                            <button type="button" onClick={(e) => { e.stopPropagation(); setOpenId(c.id); }} className="px-2.5 py-1.5 text-xs font-medium text-gray-700 border border-gray-300 hover:bg-gray-50">Open</button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {pagination.total > 0 && (
              <nav className="px-5 py-3 flex items-center justify-between border-t border-gray-100 text-sm" aria-label="Cards pages">
                <span className="text-gray-500">{(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, pagination.total)} of {pagination.total}</span>
                <div className="flex gap-1">
                  <button type="button" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} className="px-3 py-1.5 border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-40">Previous</button>
                  <span className="px-3 py-1.5 text-gray-600">Page {page} of {pagination.total_pages}</span>
                  <button type="button" onClick={() => setPage((p) => Math.min(pagination.total_pages, p + 1))} disabled={page >= pagination.total_pages} className="px-3 py-1.5 border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-40">Next</button>
                </div>
              </nav>
            )}
          </div>
        </main>
      </div>

      {selling && (
        <MembershipSellModal
          onClose={() => setSelling(false)}
          onSold={(result) => {
            setSelling(false);
            setToast({ message: `${result.cards.length} card${result.cards.length === 1 ? '' : 's'} sold · ${qar(result.total)}`, type: 'success' });
            load();
            if (result.cards[0]) setOpenId(result.cards[0].id);
          }}
        />
      )}
      {openId && <MembershipDetailModal id={openId} onClose={() => { setOpenId(null); scanBox.current?.focus(); }} onChanged={() => load()} />}
      {extending && (
        <MembershipExtendModal
          onClose={() => setExtending(false)}
          onDone={(message) => { setExtending(false); setToast({ message, type: 'success' }); load(); }}
        />
      )}
      {cameraOpen && <QrCameraScanner onResult={onCameraResult} onClose={() => setCameraOpen(false)} title="Scan membership card" />}
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
