'use client';

import { useState } from 'react';
import { X, CreditCard, Plus, Trash2, Loader2, AlertCircle } from 'lucide-react';
import { useFocusTrap } from '@/app/hooks/useFocusTrap';
import { membershipService } from '../../utils/axiosInstance';
import { MEMBERSHIP_PLANS, MEMBERSHIP_PAY_METHODS, findPlan, priceFor, qar } from '../../utils/membership';

const emptyCar = (type = '') => ({ plate: '', car_name: '', vehicle_type: type, holder_name: '', member_phone: '' });

/**
 * Sell membership cards at the counter: card type, member, the car(s) and how
 * it is paid. Each car gets its own card, active from today for 1 month.
 * `onSold(result)` gets { cards, total }.
 */
export default function MembershipSellModal({ onClose, onSold, initial = {} }) {
  const modalRef = useFocusTrap(true, onClose);
  const [planKey, setPlanKey] = useState(initial.plan || 'sedan');
  const [name, setName] = useState(initial.name || '');
  const [phone, setPhone] = useState(initial.phone || '');
  const [cars, setCars] = useState([emptyCar('Sedan')]);
  const [method, setMethod] = useState('Cash');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const plan = findPlan(planKey);
  const isFamily = planKey === 'family';
  const total = cars.reduce((s, c) => s + (priceFor(plan, c.vehicle_type) || 0), 0);

  const pickPlan = (key) => {
    const p = findPlan(key);
    setPlanKey(key);
    // Keep typed plates; fix car types that don't fit the new card
    setCars((list) => {
      const next = list.map((c) => (p.vehicle_types.includes(c.vehicle_type) ? c : { ...c, vehicle_type: p.vehicle_types[0] }));
      while (next.length < p.min_cars) next.push(emptyCar(p.vehicle_types[0]));
      return key === 'family' ? next : next.slice(0, 1);
    });
  };
  const setCar = (i, field, value) => setCars((list) => list.map((c, j) => (j === i ? { ...c, [field]: value } : c)));

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (!name.trim()) return setError("Enter the member's name.");
    if (String(phone).replace(/\D/g, '').length < 8) return setError('Enter the mobile number.');
    if (cars.some((c) => !c.plate.trim())) return setError('Enter every plate number.');
    if (cars.length < plan.min_cars) return setError(`The ${plan.name} needs at least ${plan.min_cars} cars.`);
    setSaving(true);
    try {
      const res = await membershipService.sell({
        plan: planKey,
        name: name.trim(),
        phone,
        payment_method: method,
        note: note.trim() || undefined,
        cars: cars.map((c) => ({
          plate: c.plate.trim(),
          vehicle_type: c.vehicle_type,
          car_name: c.car_name.trim() || undefined,
          holder_name: isFamily ? c.holder_name.trim() || undefined : undefined,
          member_phone: isFamily ? c.member_phone.trim() || undefined : undefined,
        })),
      });
      onSold(res.data.data);
    } catch (err) {
      setError(err?.message || 'Could not sell the card.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/40 modal-backdrop z-50 flex items-center justify-center p-4">
      <div ref={modalRef} role="dialog" aria-modal="true" aria-labelledby="sell-title" className="bg-white shadow-xl w-full max-w-2xl max-h-[92vh] overflow-y-auto animate-fade-in-scale">
        <div className="sticky top-0 z-10 bg-white flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[var(--primary)]/10 flex items-center justify-center shrink-0">
              <CreditCard className="w-5 h-5 text-[var(--primary)]" aria-hidden="true" />
            </div>
            <div>
              <h2 id="sell-title" className="text-base font-semibold text-gray-900">Sell membership card</h2>
              <p className="text-xs text-gray-500 mt-0.5">Active from today for 1 month: unlimited regular wash + 2 VIP washes.</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="btn-icon p-1.5 hover:bg-gray-100 transition-colors text-gray-400 hover:text-gray-600">
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={submit} className="p-6 space-y-5" noValidate>
          <fieldset>
            <legend className="text-sm font-medium text-gray-700 mb-2">Card type</legend>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {MEMBERSHIP_PLANS.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => pickPlan(p.key)}
                  aria-pressed={planKey === p.key}
                  className={`text-left border px-3 py-2.5 transition-colors ${planKey === p.key ? 'border-[var(--primary)] bg-[var(--primary)]/5' : 'border-gray-200 hover:border-gray-300'}`}
                >
                  <div className="text-sm font-semibold text-gray-900">{p.name}</div>
                  <div className="text-xs text-gray-500 mt-0.5">
                    {p.key === 'family' ? `Sedan ${p.prices.sedan} · SUV ${p.prices.suv} QAR per car, min 2 cars` : `${Object.values(p.prices)[0]} QAR / month`}
                  </div>
                </button>
              ))}
            </div>
          </fieldset>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="ms-name">{isFamily ? 'Main account holder' : 'Member name'}<span className="text-red-500" aria-hidden="true"> *</span></label>
              <input id="ms-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={150} autoComplete="off" />
            </div>
            <div>
              <label htmlFor="ms-phone">Mobile number<span className="text-red-500" aria-hidden="true"> *</span></label>
              <input id="ms-phone" type="tel" dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="5512 3456" autoComplete="off" />
              <p className="text-[11px] text-gray-500 mt-1">The card shows in the app of this number.</p>
            </div>
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-gray-700 mb-1">{isFamily ? 'Family cars (each gets its own card)' : 'Car'}</legend>
            {cars.map((c, i) => (
              <div key={i} className="border border-gray-200 p-3 space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_1fr_auto] gap-2 items-end">
                  <div>
                    <label htmlFor={`ms-plate-${i}`}>Plate number</label>
                    <input id={`ms-plate-${i}`} value={c.plate} onChange={(e) => setCar(i, 'plate', e.target.value.toUpperCase())} maxLength={30} autoComplete="off" />
                  </div>
                  <div>
                    <label htmlFor={`ms-car-${i}`}>Car name <span className="text-gray-400 font-normal">(optional)</span></label>
                    <input id={`ms-car-${i}`} value={c.car_name} onChange={(e) => setCar(i, 'car_name', e.target.value)} placeholder="e.g. Toyota Camry" maxLength={100} autoComplete="off" />
                  </div>
                  <div>
                    <label htmlFor={`ms-type-${i}`}>Car type</label>
                    <select id={`ms-type-${i}`} value={c.vehicle_type} onChange={(e) => setCar(i, 'vehicle_type', e.target.value)}>
                      {plan.vehicle_types.map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </div>
                  <div className="flex items-center gap-2 pb-2">
                    <span className="text-sm font-semibold text-gray-900 whitespace-nowrap">{qar(priceFor(plan, c.vehicle_type))}</span>
                    {isFamily && cars.length > plan.min_cars && (
                      <button type="button" onClick={() => setCars((l) => l.filter((_, j) => j !== i))} aria-label={`Remove car ${i + 1}`} className="p-1.5 text-red-600 hover:bg-red-50">
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
                {isFamily && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label htmlFor={`ms-holder-${i}`}>Name on this card <span className="text-gray-400 font-normal">(optional)</span></label>
                      <input id={`ms-holder-${i}`} value={c.holder_name} onChange={(e) => setCar(i, 'holder_name', e.target.value)} placeholder={name || 'Main holder'} maxLength={150} />
                    </div>
                    <div>
                      <label htmlFor={`ms-mphone-${i}`}>Family member&apos;s mobile <span className="text-gray-400 font-normal">(optional)</span></label>
                      <input id={`ms-mphone-${i}`} type="tel" dir="ltr" value={c.member_phone} onChange={(e) => setCar(i, 'member_phone', e.target.value)} placeholder="Also sees this card in the app" />
                    </div>
                  </div>
                )}
              </div>
            ))}
            {isFamily && cars.length < 10 && (
              <button type="button" onClick={() => setCars((l) => [...l, emptyCar('Sedan')])} className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-gray-700 border border-gray-300 hover:bg-gray-50">
                <Plus className="w-4 h-4" aria-hidden="true" /> Add another car
              </button>
            )}
          </fieldset>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <fieldset>
              <legend className="text-sm font-medium text-gray-700 mb-2">Paid by</legend>
              <div className="flex flex-wrap gap-1.5">
                {MEMBERSHIP_PAY_METHODS.map((m) => (
                  <button key={m} type="button" onClick={() => setMethod(m)} aria-pressed={method === m}
                    className={`px-3 py-1.5 text-sm font-medium border ${method === m ? 'border-[var(--primary)] bg-[var(--primary)] text-white' : 'border-gray-300 text-gray-700 hover:bg-gray-50'}`}>
                    {m}
                  </button>
                ))}
              </div>
              {method === 'Wallet' && <p className="text-[11px] text-gray-500 mt-1">Taken from this customer&apos;s wallet balance.</p>}
            </fieldset>
            <div>
              <label htmlFor="ms-note">Note <span className="text-gray-400 font-normal">(optional)</span></label>
              <input id="ms-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={255} />
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2 px-3 py-2 text-sm bg-red-50 border border-red-200 text-red-700" role="alert">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" /><span>{error}</span>
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 pt-2 border-t border-gray-100">
            <div className="text-sm text-gray-600">
              Total <span className="text-xl font-extrabold text-gray-900 tabular-nums ml-1">{qar(total)}</span>
              <span className="text-xs text-gray-500 ml-1">for {cars.length} card{cars.length === 1 ? '' : 's'}, 1 month</span>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={onClose} className="px-4 py-2 text-sm font-medium text-gray-700 border border-gray-300 hover:bg-gray-50">Cancel</button>
              <button type="submit" disabled={saving} className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-[var(--primary)] text-white hover:bg-[var(--primary-hover)] disabled:opacity-60">
                {saving ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <CreditCard className="w-4 h-4" aria-hidden="true" />} Sell {cars.length > 1 ? `${cars.length} cards` : 'card'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
