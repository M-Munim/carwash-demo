'use client';

import { useEffect, useState } from 'react';
import { X, CalendarPlus, Loader2, AlertCircle } from 'lucide-react';
import { useFocusTrap } from '@/app/hooks/useFocusTrap';
import { membershipService } from '../../utils/axiosInstance';

const whenText = (v) => new Date(v).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true });

/**
 * Policy 8: when Magic Track can't give the service for more than 2 days in a
 * row, every active card gets the lost days added. Super Admin only.
 * `onDone(message)` after the days are added.
 */
export default function MembershipExtendModal({ onClose, onDone }) {
  const modalRef = useFocusTrap(true, onClose);
  const [days, setDays] = useState('3');
  const [reason, setReason] = useState('');
  const [history, setHistory] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    membershipService.extensions().then((res) => setHistory(res.data.data || [])).catch(() => setHistory([]));
  }, []);

  const n = Number(days);
  const valid = Number.isInteger(n) && n >= 1 && n <= 60 && reason.trim();

  const submit = async (e) => {
    e.preventDefault();
    if (!valid || busy) return;
    if (!window.confirm(`Add ${n} day${n === 1 ? '' : 's'} to every active membership card? Members get a notification.`)) return;
    setBusy(true);
    setError('');
    try {
      const res = await membershipService.extendAll(n, reason.trim());
      onDone?.(res.data?.message || 'Days added');
    } catch (err) {
      setError(err?.message || 'Could not add the days.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/40 modal-backdrop z-50 flex items-center justify-center p-4">
      <div ref={modalRef} role="dialog" aria-modal="true" aria-labelledby="extend-title" className="bg-white shadow-xl w-full max-w-lg max-h-[92vh] overflow-y-auto animate-fade-in-scale">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[var(--primary)]/10 flex items-center justify-center shrink-0">
              <CalendarPlus className="w-5 h-5 text-[var(--primary)]" aria-hidden="true" />
            </div>
            <div>
              <h2 id="extend-title" className="text-base font-semibold text-gray-900">Add days to all cards</h2>
              <p className="text-xs text-gray-500">Service stopped for more than 2 days in a row</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="btn-icon p-1.5 hover:bg-gray-100 text-gray-400 hover:text-gray-600">
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={submit} className="p-6 space-y-4">
          <p className="text-sm text-gray-600">
            The policy: if Magic Track can&apos;t give the service for more than 2 days in a row (for example a closure or a water cut),
            every active card is extended by the days lost. Cards that are paid in advance move too.
          </p>
          <div className="grid grid-cols-[110px_1fr] gap-3">
            <div>
              <label htmlFor="extend-days">Days</label>
              <input id="extend-days" type="number" min="1" max="60" step="1" value={days} onChange={(e) => setDays(e.target.value)} />
            </div>
            <div>
              <label htmlFor="extend-reason">Reason (members see it)</label>
              <input id="extend-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={255} placeholder="e.g. Branch closed 14–17 Dec for repairs" />
            </div>
          </div>
          {error && <div className="flex items-start gap-2 px-3 py-2 text-sm bg-red-50 border border-red-200 text-red-700" role="alert"><AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />{error}</div>}
          <div className="flex gap-2">
            <button type="submit" disabled={!valid || busy} className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-[var(--primary)] text-white hover:bg-[var(--primary-hover)] disabled:opacity-60">
              {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />} Add days to all active cards
            </button>
            <button type="button" onClick={onClose} className="px-4 py-2 text-sm font-medium border border-gray-300 text-gray-700">Close</button>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-gray-900 mb-2">Added before</h3>
            {history === null ? <Loader2 className="w-4 h-4 animate-spin text-gray-400" aria-label="Loading" />
              : history.length ? (
                <ul className="divide-y divide-gray-100 border border-gray-100 text-sm">
                  {history.map((h) => (
                    <li key={h.id} className="px-3 py-2">
                      <span className="font-medium">+{h.days} day{h.days === 1 ? '' : 's'}</span> to {h.cards} card{h.cards === 1 ? '' : 's'} · {h.reason}
                      <span className="block text-xs text-gray-500">{whenText(h.created_at)} · {h.created_by}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-gray-500">Never.</p>}
          </div>
        </form>
      </div>
    </div>
  );
}
