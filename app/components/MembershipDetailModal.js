'use client';

import { useCallback, useEffect, useState } from 'react';
import { X, CreditCard, Loader2, AlertCircle, Droplets, Crown, RefreshCw, Ban, Undo2, CheckCircle2, Pencil } from 'lucide-react';
import { useFocusTrap } from '@/app/hooks/useFocusTrap';
import { useAuth } from '../contexts/AuthContext';
import { membershipService } from '../../utils/axiosInstance';
import { MEMBERSHIP_PAY_METHODS, STATE_META, dayText, qar } from '../../utils/membership';
import MembershipCard from './MembershipCard';

const whenText = (v) => new Date(v).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });

/**
 * One membership card: the card itself, free washes left, and what staff do
 * with it (record a free / VIP wash, renew, activate an app request, cancel).
 * `onChanged(message)` reloads the list behind.
 */
export default function MembershipDetailModal({ id, onClose, onChanged }) {
  const modalRef = useFocusTrap(true, onClose);
  const { hasPermission } = useAuth();
  const [card, setCard] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [method, setMethod] = useState('Cash');
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const [editing, setEditing] = useState(null); // { holder_name, car_name, member_phone } while editing

  const load = useCallback(async () => {
    try {
      const res = await membershipService.get(id);
      setCard(res.data.data);
      setLoadError('');
    } catch (err) {
      setLoadError(err?.message || 'Could not load the card.');
    }
  }, [id]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const run = async (key, fn) => {
    setBusy(key);
    setError('');
    setDone('');
    try {
      const res = await fn();
      setDone(res.data?.message || 'Done');
      await load();
      onChanged?.(res.data?.message);
      return true;
    } catch (err) {
      setError(err?.message || 'Something went wrong.');
      return false;
    } finally {
      setBusy('');
    }
  };

  const state = card ? STATE_META[card.state] || STATE_META.active : null;

  return (
    <div className="fixed inset-0 bg-black/40 modal-backdrop z-50 flex items-center justify-center p-4">
      <div ref={modalRef} role="dialog" aria-modal="true" aria-labelledby="card-title" className="bg-white shadow-xl w-full max-w-3xl max-h-[92vh] overflow-y-auto animate-fade-in-scale">
        <div className="sticky top-0 z-10 bg-white flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[var(--primary)]/10 flex items-center justify-center shrink-0">
              <CreditCard className="w-5 h-5 text-[var(--primary)]" aria-hidden="true" />
            </div>
            <div>
              <h2 id="card-title" className="text-base font-semibold text-gray-900">{card ? `${card.member_no || 'Requested card'} · ${card.plan_name}` : 'Membership card'}</h2>
              {card && <p className="text-xs text-gray-500 mt-0.5">{card.holder_name} · {card.phone}</p>}
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="btn-icon p-1.5 hover:bg-gray-100 transition-colors text-gray-400 hover:text-gray-600">
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {loadError && <p className="text-sm text-red-700" role="alert">{loadError}</p>}
          {!card && !loadError && <div className="py-10 text-center text-gray-500"><Loader2 className="w-6 h-6 animate-spin mx-auto" aria-hidden="true" /></div>}
          {card && (
            <>
              <div className="grid grid-cols-1 md:grid-cols-[1fr_250px] gap-5 items-start">
                <MembershipCard card={card} />
                <dl className="text-sm space-y-2">
                  <div className="flex justify-between gap-2"><dt className="text-gray-500">Status</dt><dd><span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${state.pill}`}>{state.label}</span></dd></div>
                  <div className="flex justify-between gap-2"><dt className="text-gray-500">Car</dt><dd className="font-medium text-right">{card.plate} · {card.vehicle_type}{card.car_name ? <span className="block text-xs text-gray-500 font-normal">{card.car_name}</span> : null}</dd></div>
                  <div className="flex justify-between gap-2"><dt className="text-gray-500">Price</dt><dd className="font-medium">{qar(card.monthly_price)} / month</dd></div>
                  <div className="flex justify-between gap-2"><dt className="text-gray-500">Valid until</dt><dd className="font-medium">{dayText(card.valid_until)}{card.state === 'active' ? ` (${card.days_left} days)` : ''}</dd></div>
                  <div className="flex justify-between gap-2"><dt className="text-gray-500">VIP washes left</dt><dd className="font-bold text-[var(--primary)]">{card.vip_left} of {card.vip_allowed}</dd></div>
                  <div className="flex justify-between gap-2"><dt className="text-gray-500">Free washes this month</dt><dd className="font-medium">{card.regular_used}</dd></div>
                  {card.reminded_for && card.reminded_for === card.valid_until && <div className="flex justify-between gap-2"><dt className="text-gray-500">Renew reminder</dt><dd className="font-medium">Sent</dd></div>}
                  {card.member_phone && <div className="flex justify-between gap-2"><dt className="text-gray-500">Shared with</dt><dd className="font-medium">{card.member_phone}</dd></div>}
                  {card.state !== 'cancelled' && !editing && (
                    <div className="pt-1">
                      <button type="button" onClick={() => setEditing({ holder_name: card.holder_name || '', car_name: card.car_name || '', member_phone: card.member_phone || '' })}
                        className="flex items-center gap-1 text-xs font-medium text-[var(--primary)] hover:underline">
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" /> Edit name, car or sharing
                      </button>
                    </div>
                  )}
                  {card.cancel_reason && <div className="flex justify-between gap-2"><dt className="text-gray-500">Cancel reason</dt><dd>{card.cancel_reason}</dd></div>}
                </dl>
              </div>

              {editing && card.state !== 'cancelled' && (
                <form
                  className="border border-gray-200 p-4 space-y-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    run('edit', () => membershipService.update(card.id, {
                      holder_name: editing.holder_name.trim(),
                      car_name: editing.car_name.trim(),
                      member_phone: editing.member_phone.trim(),
                    })).then((ok) => ok && setEditing(null));
                  }}
                >
                  <h3 className="text-sm font-semibold text-gray-900">Card details</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <label htmlFor="ed-name">Name on the card</label>
                      <input id="ed-name" value={editing.holder_name} onChange={(e) => setEditing({ ...editing, holder_name: e.target.value })} maxLength={150} />
                    </div>
                    <div>
                      <label htmlFor="ed-car">Car name</label>
                      <input id="ed-car" value={editing.car_name} onChange={(e) => setEditing({ ...editing, car_name: e.target.value })} placeholder="e.g. Toyota Camry" maxLength={100} />
                    </div>
                    <div>
                      <label htmlFor="ed-phone">Shared with (mobile)</label>
                      <input id="ed-phone" type="tel" dir="ltr" value={editing.member_phone} onChange={(e) => setEditing({ ...editing, member_phone: e.target.value })} placeholder="Empty = not shared" />
                    </div>
                  </div>
                  <p className="text-[11px] text-gray-500">The person with the shared mobile sees this card, with its own QR code, in their app.</p>
                  <div className="flex gap-2">
                    <button type="submit" disabled={!!busy || !editing.holder_name.trim()} className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-[var(--primary)] text-white hover:bg-[var(--primary-hover)] disabled:opacity-60">
                      {busy === 'edit' && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />} Save
                    </button>
                    <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 text-sm font-medium border border-gray-300 text-gray-700">Cancel</button>
                  </div>
                </form>
              )}

              {done && <div className="flex items-center gap-2 px-3 py-2 text-sm bg-green-50 border border-green-200 text-green-800" role="status"><CheckCircle2 className="w-4 h-4" aria-hidden="true" />{done}</div>}
              {error && <div className="flex items-start gap-2 px-3 py-2 text-sm bg-red-50 border border-red-200 text-red-700" role="alert"><AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />{error}</div>}

              {card.state === 'active' && (
                <section className="border border-gray-200 p-4">
                  <h3 className="text-sm font-semibold text-gray-900 mb-2">Car is here for a wash</h3>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={!!busy} onClick={() => run('regular', () => membershipService.use(card.id, 'regular'))}
                      className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-[var(--primary)] text-white hover:bg-[var(--primary-hover)] disabled:opacity-60">
                      {busy === 'regular' ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Droplets className="w-4 h-4" aria-hidden="true" />} Free regular wash
                    </button>
                    <button type="button" disabled={!!busy || card.vip_left < 1} onClick={() => run('vip', () => membershipService.use(card.id, 'vip'))}
                      className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-gray-900 bg-amber-300 hover:bg-amber-400 disabled:opacity-50 disabled:cursor-not-allowed">
                      {busy === 'vip' ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Crown className="w-4 h-4" aria-hidden="true" />} VIP wash ({card.vip_left} left)
                    </button>
                  </div>
                </section>
              )}

              {card.state !== 'cancelled' && (
                <section className="border border-gray-200 p-4">
                  <h3 className="text-sm font-semibold text-gray-900 mb-1">{card.state === 'requested' ? 'Customer is paying now' : 'Renew for 1 more month'}</h3>
                  <p className="text-xs text-gray-500 mb-2">
                    {card.state === 'requested'
                      ? `Requested in the app. Take ${qar(card.monthly_price)} and activate: it is valid from today for 1 month.`
                      : card.state === 'active' || card.state === 'upcoming'
                        ? `Still valid until ${dayText(card.valid_until)}. The new month starts the day after, so no days are lost.`
                        : `Expired on ${dayText(card.valid_until)}. The new month starts today.`}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {MEMBERSHIP_PAY_METHODS.map((m) => (
                      <button key={m} type="button" onClick={() => setMethod(m)} aria-pressed={method === m}
                        className={`px-3 py-1.5 text-sm font-medium border ${method === m ? 'border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--primary-dark)]' : 'border-gray-300 text-gray-700 hover:bg-gray-50'}`}>{m}</button>
                    ))}
                    <button type="button" disabled={!!busy}
                      onClick={() => run('pay', () => (card.state === 'requested' ? membershipService.activate(card.id, method) : membershipService.renew(card.id, method)))}
                      className="sm:ml-2 flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-gray-900 text-white hover:bg-black disabled:opacity-60">
                      {busy === 'pay' ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="w-4 h-4" aria-hidden="true" />}
                      {card.state === 'requested' ? 'Activate' : 'Renew'} · {qar(card.monthly_price)}
                    </button>
                  </div>
                </section>
              )}

              <section>
                <h3 className="text-sm font-semibold text-gray-900 mb-2">Paid months</h3>
                {card.periods.length ? (
                  <div className="overflow-x-auto border border-gray-100">
                    <table className="w-full text-sm">
                      <thead><tr className="text-left text-xs text-gray-500 border-b border-gray-100"><th className="px-3 py-2 font-medium">From</th><th className="px-3 py-2 font-medium">To</th><th className="px-3 py-2 font-medium">Price</th><th className="px-3 py-2 font-medium">Paid by</th><th className="px-3 py-2 font-medium">By</th></tr></thead>
                      <tbody>{card.periods.slice().reverse().map((p) => (
                        <tr key={p.id} className="border-b border-gray-50 last:border-0"><td className="px-3 py-2">{dayText(p.starts_on)}</td><td className="px-3 py-2">{dayText(p.ends_on)}</td><td className="px-3 py-2">{qar(p.price)}</td><td className="px-3 py-2">{p.payment_method}</td><td className="px-3 py-2 text-gray-500">{p.created_by}</td></tr>
                      ))}</tbody>
                    </table>
                  </div>
                ) : <p className="text-sm text-gray-500">Not paid yet.</p>}
              </section>

              <section>
                <h3 className="text-sm font-semibold text-gray-900 mb-2">Washes taken</h3>
                {card.uses?.length ? (
                  <ul className="divide-y divide-gray-100 border border-gray-100 text-sm">
                    {card.uses.map((u) => (
                      <li key={u.id} className={`flex items-center justify-between gap-2 px-3 py-2 ${u.undone_at ? 'opacity-50 line-through' : ''}`}>
                        <span>{u.kind === 'vip' ? 'VIP wash' : 'Regular wash'} · {whenText(u.created_at)} · {u.created_by}</span>
                        {!u.undone_at && (
                          <button type="button" disabled={!!busy} onClick={() => run(`undo${u.id}`, () => membershipService.undoUse(u.id))} className="flex items-center gap-1 text-xs font-medium text-gray-600 hover:text-gray-900 no-underline">
                            <Undo2 className="w-3.5 h-3.5" aria-hidden="true" /> Undo
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-sm text-gray-500">No washes yet.</p>}
              </section>

              {hasPermission('canCancelMembership') && card.state !== 'cancelled' && (
                <section className="border-t border-gray-100 pt-4">
                  {!cancelling ? (
                    <button type="button" onClick={() => setCancelling(true)} className="flex items-center gap-1.5 text-sm font-medium text-red-600 hover:text-red-700"><Ban className="w-4 h-4" aria-hidden="true" /> Cancel this card</button>
                  ) : (
                    <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
                      <div className="flex-1">
                        <label htmlFor="cancel-reason">Why is it cancelled?</label>
                        <input id="cancel-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={255} placeholder="e.g. Customer sold the car" />
                      </div>
                      <button type="button" disabled={!reason.trim() || !!busy} onClick={() => run('cancel', () => membershipService.cancel(card.id, reason.trim())).then((ok) => { if (ok) { setCancelling(false); setEditing(null); } })}
                        className="px-4 py-2 text-sm font-medium bg-red-600 text-white hover:bg-red-700 disabled:opacity-50">Cancel card</button>
                      <button type="button" onClick={() => setCancelling(false)} className="px-4 py-2 text-sm font-medium border border-gray-300 text-gray-700">Keep it</button>
                    </div>
                  )}
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
