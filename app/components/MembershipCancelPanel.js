'use client';

import { useEffect, useState } from 'react';
import { Loader2, Ban, CheckCircle2, XCircle, RefreshCw, PauseCircle, PlayCircle, Car, MessageCircle, AlertTriangle, Wallet } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { membershipService } from '../../utils/axiosInstance';
import { CANCEL_KINDS, CANCEL_RULES, MEMBERSHIP_PAY_METHODS, SEDAN_TYPES, SUV_TYPES, dayText, qar } from '../../utils/membership';

const whenText = (v) => new Date(v).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
const CAR_TYPES = [...SEDAN_TYPES, ...SUV_TYPES];

/** wa.me link to the member with the written confirmation the policy asks for. */
function whatsappLink(phone, text) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return null;
  return `https://wa.me/${digits.length === 8 ? `974${digits}` : digits}?text=${encodeURIComponent(text)}`;
}

function confirmationText(card, c) {
  const head = `Magic Track: membership ${card.member_no || ''} (${card.plate})`.replace('  ', ' ');
  if (c.status === 'declined') return `${head}\nWe could not cancel your membership: ${c.decision_note}`;
  const ends = c.ends_on && c.ends_on > new Date().toISOString().slice(0, 10)
    ? `It stays active until ${dayText(c.ends_on)} and won't renew.`
    : 'It is cancelled.';
  const refund = Number(c.refund_amount) > 0
    ? ` Refund: ${qar(c.refund_amount)}${c.refund_method === 'Wallet' ? ', added to your wallet' : c.refund_status === 'paid' ? ` by ${c.refund_method}` : `, paid back by ${c.refund_method} within 14 days`}.`
    : '';
  const why = c.kind !== 'customer' && c.reason ? ` Reason: ${c.reason}. You may reply to us.` : '';
  return `${head}\nYour cancellation is confirmed (asked on ${new Date(c.requested_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}). ${ends}${refund}${why}`;
}

/** Refund amount, how it is paid back, and whether it is paid now. */
function RefundFields({ quote, value, onChange }) {
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-1 sm:grid-cols-[160px_1fr] gap-2 items-end">
        <div>
          <label htmlFor="refund-amount">Refund (QAR)</label>
          <input id="refund-amount" type="number" min="0" max={quote.max_refund} step="0.5" inputMode="decimal" value={value.amount}
            onChange={(e) => onChange({ ...value, amount: e.target.value })} />
        </div>
        <div>
          <span className="block text-xs font-medium text-gray-700 mb-1">Paid back by</span>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Paid back by">
            {MEMBERSHIP_PAY_METHODS.map((m) => (
              <button key={m} type="button" onClick={() => onChange({ ...value, method: m })} aria-pressed={value.method === m}
                className={`px-3 py-1.5 text-sm font-medium border ${value.method === m ? 'border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--primary-dark)]' : 'border-gray-300 text-gray-700 hover:bg-gray-50'}`}>
                {m === 'Wallet' ? 'Wallet credit' : m}{m === quote.original_method ? ' (paid by)' : ''}
              </button>
            ))}
          </div>
        </div>
      </div>
      <p className="text-[11px] text-gray-500">
        Up to {qar(quote.max_refund)}. The policy pays back the way the customer paid, within 14 days. Wallet credit only if the customer agrees.
      </p>
      {value.method !== 'Wallet' && Number(value.amount) > 0 && (
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" checked={value.paidNow} onChange={(e) => onChange({ ...value, paidNow: e.target.checked })} className="w-4 h-4" />
          Paid back now (otherwise it waits in &quot;Refunds due&quot;)
        </label>
      )}
    </div>
  );
}

function QuoteBox({ quote }) {
  return (
    <div className="bg-gray-50 border border-gray-200 px-3 py-2 text-sm space-y-1">
      <div className="font-medium text-gray-900">{CANCEL_RULES[quote.rule] || quote.rule}</div>
      <div className="text-gray-700">{quote.explain}</div>
      {quote.vip_price_missing && quote.rule === 'less_washes' && (
        <div className="text-xs text-amber-700">There is no walk-in price for a VIP wash yet, so VIP washes count at the regular wash price.</div>
      )}
    </div>
  );
}

const refundBody = (r) => ({ refund_amount: r.amount === '' ? undefined : Number(r.amount), refund_method: r.method, paid_now: r.paidNow });

/**
 * Cancellation policy tools for one card: requests from the app, refunds,
 * renewal on / off, suspend for misuse, move to another car, cancel.
 * `run(key, fn)` comes from the card window: it shows the result and reloads.
 */
export default function MembershipCancelPanel({ card, busy, run }) {
  const { hasPermission } = useAuth();
  const isSuper = hasPermission('canCancelMembership');
  const cancellations = card.cancellations || [];
  const pending = cancellations.find((c) => c.status === 'pending') || null;
  const due = cancellations.filter((c) => c.refund_status === 'due');
  const lastDecided = cancellations.find((c) => c.status === 'approved' || c.status === 'declined') || null;
  const endsOnDate = card.renew_off && cancellations.some((c) => c.status === 'approved');

  // quote for the waiting request, or for the cancel form's kind
  const [mode, setMode] = useState(null); // null | 'cancel' | 'decline' | 'suspend' | 'car'
  const [kind, setKind] = useState('customer');
  const [quote, setQuote] = useState(null);
  const [quoteError, setQuoteError] = useState('');
  const [refund, setRefund] = useState({ amount: '', method: 'Cash', paidNow: false });
  const [text, setText] = useState('');
  const [car, setCar] = useState({ plate: card.plate, vehicle_type: card.vehicle_type });

  const quoteKind = pending && mode !== 'cancel' ? 'customer' : mode === 'cancel' ? kind : null;
  useEffect(() => {
    if (!quoteKind || card.state === 'cancelled') return undefined;
    let live = true;
    membershipService.cancelPreview(card.id, quoteKind)
      .then((res) => {
        if (!live) return;
        const q = res.data.data;
        setQuote(q);
        setQuoteError('');
        setRefund({ amount: String(q.refund), method: MEMBERSHIP_PAY_METHODS.includes(q.original_method) ? q.original_method : 'Cash', paidNow: false });
      })
      .catch((err) => live && setQuoteError(err?.message || 'Could not work out the refund.'));
    return () => { live = false; };
  }, [card.id, card.state, quoteKind, pending?.id]);

  const close = () => { setMode(null); setText(''); };
  const after = (ok) => { if (ok) close(); };

  if (card.state === 'cancelled' && !due.length && !lastDecided) return null;

  return (
    <div className="space-y-4">
      {card.state === 'suspended' && (
        <div className="flex items-start gap-2 px-3 py-2 text-sm bg-orange-50 border border-orange-200 text-orange-900" role="status">
          <PauseCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <div className="font-semibold">Suspended: no washes until the suspension is lifted</div>
            <div>Reason told to the member: {card.suspend_reason} · by {card.suspended_by}, {whenText(card.suspended_at)}</div>
          </div>
        </div>
      )}

      {card.family_alone && card.state !== 'cancelled' && (
        <div className="flex items-start gap-2 px-3 py-2 text-sm bg-amber-50 border border-amber-200 text-amber-900">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>This is the only car left on the family card. With the customer&apos;s agreement, it renews at the single-car price of {qar(card.individual_price)} a month.</span>
        </div>
      )}

      {/* A request from the app, waiting for a decision */}
      {pending && (
        <section id="cancel-request" className="border-2 border-amber-300 bg-amber-50/40 p-4 space-y-3 scroll-mt-20">
          <div>
            <h3 className="text-sm font-semibold text-gray-900">Customer asked to cancel</h3>
            <p className="text-xs text-gray-600">
              {pending.source === 'app' ? 'In the app' : `By ${pending.requested_by}`} on {whenText(pending.requested_at)} (this is the cancellation date).
              {pending.reason ? ` Reason: "${pending.reason}"` : ''}
            </p>
          </div>
          {quoteError && <p className="text-sm text-red-700" role="alert">{quoteError}</p>}
          {!quote && !quoteError && <Loader2 className="w-4 h-4 animate-spin text-gray-400" aria-label="Loading" />}
          {quote && quoteKind === 'customer' && (
            <>
              <QuoteBox quote={quote} />
              {isSuper ? (
                mode === 'decline' ? (
                  <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
                    <div className="flex-1">
                      <label htmlFor="decline-note">Why is it declined? The member is told.</label>
                      <input id="decline-note" value={text} onChange={(e) => setText(e.target.value)} maxLength={255} placeholder="e.g. Only the main account holder can cancel" />
                    </div>
                    <button type="button" disabled={!text.trim() || !!busy} onClick={() => run('decline', () => membershipService.declineCancel(pending.id, text.trim())).then(after)}
                      className="px-4 py-2 text-sm font-medium bg-gray-900 text-white hover:bg-black disabled:opacity-50">Decline request</button>
                    <button type="button" onClick={close} className="px-4 py-2 text-sm font-medium border border-gray-300 text-gray-700">Back</button>
                  </div>
                ) : (
                  <>
                    {quote.max_refund > 0 && <RefundFields quote={quote} value={refund} onChange={setRefund} />}
                    <div className="flex flex-wrap gap-2">
                      <button type="button" disabled={!!busy} onClick={() => run('approve', () => membershipService.approveCancel(pending.id, refundBody(refund)))}
                        className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-red-600 text-white hover:bg-red-700 disabled:opacity-60">
                        {busy === 'approve' ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="w-4 h-4" aria-hidden="true" />}
                        {quote.ends_now ? 'Confirm cancellation' : `Confirm: ends ${dayText(quote.ends_on)}`}
                      </button>
                      <button type="button" disabled={!!busy} onClick={() => { setMode('decline'); setText(''); }}
                        className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium border border-gray-300 text-gray-700 hover:bg-gray-50">
                        <XCircle className="w-4 h-4" aria-hidden="true" /> Decline
                      </button>
                    </div>
                  </>
                )
              ) : (
                <p className="text-xs text-gray-600">A Super Admin confirms or declines the request.</p>
              )}
            </>
          )}
        </section>
      )}

      {/* Refunds waiting to be paid back */}
      {due.map((c) => (
        <section key={c.id} className="flex flex-col sm:flex-row sm:items-center gap-2 border border-blue-200 bg-blue-50/50 px-4 py-3 text-sm">
          <Wallet className="w-4 h-4 text-blue-700 shrink-0" aria-hidden="true" />
          <span className="flex-1">
            Refund due: <strong>{qar(c.refund_amount)}</strong> by {c.refund_method}, cancelled {whenText(c.decided_at)}. Pay it back within 14 days.
          </span>
          <button type="button" disabled={!!busy} onClick={() => run(`paid${c.id}`, () => membershipService.refundPaid(c.id))}
            className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-60">
            {busy === `paid${c.id}` && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />} Refund paid
          </button>
        </section>
      ))}

      {/* Written confirmation (policy: WhatsApp, SMS or email) */}
      {lastDecided && !pending && whatsappLink(card.phone, '') && (
        <a href={whatsappLink(card.phone, confirmationText(card, lastDecided))} target="_blank" rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-green-700 hover:underline">
          <MessageCircle className="w-4 h-4" aria-hidden="true" /> Send the {lastDecided.status === 'declined' ? 'answer' : 'cancellation confirmation'} on WhatsApp
        </a>
      )}

      {card.state !== 'cancelled' && (
        <section className="border border-gray-200 p-4 space-y-3">
          <h3 className="text-sm font-semibold text-gray-900">{card.state === 'requested' ? 'Car and cancellation' : 'Renewal, car and cancellation'}</h3>

          {(card.state === 'active' || card.state === 'suspended') && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-gray-600">Renewal:</span>
              <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${card.renew_off ? 'bg-gray-100 text-gray-700' : 'bg-green-100 text-green-700'}`}>
                {card.renew_off ? `Off, ends ${dayText(card.valid_until)}` : 'On'}
              </span>
              {!(endsOnDate && card.renew_off) && (
                <button type="button" disabled={!!busy} onClick={() => run('renewal', () => membershipService.renewal(card.id, !!card.renew_off))}
                  className="flex items-center gap-1 text-xs font-medium text-[var(--primary)] hover:underline disabled:opacity-60">
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> {card.renew_off ? 'Turn renewal on' : 'Turn renewal off'}
                </button>
              )}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => { setMode(mode === 'car' ? null : 'car'); setCar({ plate: card.plate, vehicle_type: card.vehicle_type }); }}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium border border-gray-300 text-gray-700 hover:bg-gray-50">
              <Car className="w-4 h-4" aria-hidden="true" /> Car sold or changed
            </button>
            {isSuper && card.state === 'active' && (
              <button type="button" onClick={() => { setMode(mode === 'suspend' ? null : 'suspend'); setText(''); }}
                className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium border border-orange-300 text-orange-800 hover:bg-orange-50">
                <PauseCircle className="w-4 h-4" aria-hidden="true" /> Suspend for misuse
              </button>
            )}
            {isSuper && card.state === 'suspended' && (
              <button type="button" disabled={!!busy} onClick={() => run('unsuspend', () => membershipService.unsuspend(card.id))}
                className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium border border-green-300 text-green-800 hover:bg-green-50 disabled:opacity-60">
                <PlayCircle className="w-4 h-4" aria-hidden="true" /> Lift suspension
              </button>
            )}
            {isSuper && !pending && (
              <button type="button" onClick={() => { setMode(mode === 'cancel' ? null : 'cancel'); setKind('customer'); setText(''); setQuote(null); }}
                className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium border border-red-300 text-red-700 hover:bg-red-50">
                <Ban className="w-4 h-4" aria-hidden="true" /> Cancel this card
              </button>
            )}
          </div>

          {mode === 'car' && (
            <form className="border-t border-gray-100 pt-3 space-y-2"
              onSubmit={(e) => { e.preventDefault(); run('car', () => membershipService.changeCar(card.id, car.plate.trim(), car.vehicle_type)).then(after); }}>
              <p className="text-xs text-gray-500">Check the new car&apos;s papers first. The card moves to the new plate. A different price (sedan / SUV) starts from the next renewal.</p>
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2 items-end">
                <div>
                  <label htmlFor="new-plate">New plate</label>
                  <input id="new-plate" value={car.plate} onChange={(e) => setCar({ ...car, plate: e.target.value })} maxLength={20} />
                </div>
                <div>
                  <label htmlFor="new-type">Car type</label>
                  <select id="new-type" value={car.vehicle_type} onChange={(e) => setCar({ ...car, vehicle_type: e.target.value })}>
                    {CAR_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <button type="submit" disabled={!!busy || !car.plate.trim() || (car.plate.trim() === card.plate && car.vehicle_type === card.vehicle_type)}
                  className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-[var(--primary)] text-white hover:bg-[var(--primary-hover)] disabled:opacity-60">
                  {busy === 'car' && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />} Move card
                </button>
              </div>
            </form>
          )}

          {mode === 'suspend' && (
            <div className="border-t border-gray-100 pt-3 flex flex-col sm:flex-row gap-2 sm:items-end">
              <div className="flex-1">
                <label htmlFor="suspend-reason">Why? The member is told and may reply.</label>
                <input id="suspend-reason" value={text} onChange={(e) => setText(e.target.value)} maxLength={255} placeholder="e.g. Card used for a car not on the card" />
              </div>
              <button type="button" disabled={!text.trim() || !!busy} onClick={() => run('suspend', () => membershipService.suspend(card.id, text.trim())).then(after)}
                className="px-4 py-2 text-sm font-medium bg-orange-600 text-white hover:bg-orange-700 disabled:opacity-50">Suspend card</button>
              <button type="button" onClick={close} className="px-4 py-2 text-sm font-medium border border-gray-300 text-gray-700">Back</button>
            </div>
          )}

          {mode === 'cancel' && (
            <div className="border-t border-gray-100 pt-3 space-y-3">
              <fieldset>
                <legend className="text-xs font-medium text-gray-700 mb-1">Why is it cancelled?</legend>
                <div className="space-y-1.5">
                  {Object.entries(CANCEL_KINDS).map(([k, v]) => (
                    <label key={k} className="flex items-start gap-2 text-sm cursor-pointer">
                      <input type="radio" name="cancel-kind" value={k} checked={kind === k} onChange={() => { setKind(k); setQuote(null); }} className="mt-0.5 w-4 h-4" />
                      <span><span className="font-medium text-gray-900">{v.label}</span><span className="block text-xs text-gray-500">{v.hint}</span></span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <div>
                <label htmlFor="cancel-reason">{kind === 'customer' ? 'Note (optional)' : 'Reason (the member is told)'}</label>
                <input id="cancel-reason" value={text} onChange={(e) => setText(e.target.value)} maxLength={255}
                  placeholder={kind === 'customer' ? 'e.g. Asked at the counter' : kind === 'misuse' ? 'e.g. Card shared with another car' : 'e.g. Branch closing'} />
              </div>
              {quoteError && <p className="text-sm text-red-700" role="alert">{quoteError}</p>}
              {quote && quote.kind === kind ? (
                <>
                  <QuoteBox quote={quote} />
                  {quote.max_refund > 0 && <RefundFields quote={quote} value={refund} onChange={setRefund} />}
                  <div className="flex gap-2">
                    <button type="button" disabled={!!busy || (kind !== 'customer' && !text.trim())}
                      onClick={() => run('cancel', () => membershipService.cancel(card.id, { kind, reason: text.trim() || undefined, ...refundBody(refund) })).then(after)}
                      className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-red-600 text-white hover:bg-red-700 disabled:opacity-50">
                      {busy === 'cancel' && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                      {quote.ends_now ? 'Cancel card' : `Stop renewal: ends ${dayText(quote.ends_on)}`}
                    </button>
                    <button type="button" onClick={close} className="px-4 py-2 text-sm font-medium border border-gray-300 text-gray-700">Keep it</button>
                  </div>
                </>
              ) : !quoteError && <Loader2 className="w-4 h-4 animate-spin text-gray-400" aria-label="Loading" />}
            </div>
          )}
        </section>
      )}

      {cancellations.length > 0 && (
        <section>
          <h3 className="text-sm font-semibold text-gray-900 mb-2">Cancellation history</h3>
          <ul className="divide-y divide-gray-100 border border-gray-100 text-sm">
            {cancellations.map((c) => (
              <li key={c.id} className="px-3 py-2">
                <span className="font-medium capitalize">{c.status}</span>
                {' · '}{CANCEL_KINDS[c.kind]?.label || c.kind} · asked {whenText(c.requested_at)}
                {c.rule ? ` · ${CANCEL_RULES[c.rule] || c.rule}` : ''}
                {c.status === 'approved' && Number(c.refund_amount) > 0 ? ` · refund ${qar(c.refund_amount)} by ${c.refund_method} (${c.refund_status})` : ''}
                {c.decision_note ? ` · "${c.decision_note}"` : ''}
                {c.decided_by ? <span className="text-gray-500"> · {c.decided_by}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
