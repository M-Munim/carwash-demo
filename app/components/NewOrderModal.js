'use client';

import { useState, useEffect, useMemo } from 'react';
import { Loader, X, User, Droplets, Clock, CreditCard, Tag, AlertCircle, Plus, Trash2, Car } from 'lucide-react';
import { useFocusTrap } from '@/app/hooks/useFocusTrap';
import {
  SERVICE_GROUPS, EXTRAS, OTHER_SERVICES_TITLE, DISCOUNTS, PAYMENT_METHODS, PAYMENT_TYPES, COUPON_RATE,
  vehiclesForServices, servicesPrice, priceFor, applyDiscount, couponApplies,
} from '../../utils/priceList';
import { walletService } from '../../utils/axiosInstance';
import { WALLET_METHOD, REST_METHODS, formatQar } from '../../utils/wallet';

/**
 * Manual order entry — the person running the car wash center enters each
 * customer who comes in. One or more services, the vehicle type and other services follow the
 * WashDesk price list; the total is suggested from it (a coupon takes 50% off)
 * and stays editable.
 *
 * The modal only collects and validates. `onSubmit(values)` saves the order
 * (utils/carWashApi.js) and throws on failure — the error is shown here and the
 * form is kept.
 *
 * "Add another car": the same customer brings more than one car. Each extra car
 * has its own services, vehicle, plate and price, and is saved as its own order
 * (values.moreCars), so every car gets its own booking number, tokens and status.
 */

const pad = (n) => String(n).padStart(2, '0');

/** Today's date (YYYY-MM-DD) and the current time (HH:MM), local time zone. */
const nowLocal = () => {
  const d = new Date();
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
};

const EMPTY_FORM = {
  customerName: '',
  phone: '',
  services: [],
  vehicle: '',
  extras: [],
  numberPlate: '',
  date: '',
  time: '',
  discount: '',
  couponSerial: '',
  paymentMethod: '',
  walletRest: REST_METHODS[0], // how the rest is paid when the wallet doesn't cover the total
  paymentType: '',
  paymentStatus: 'unpaid',
  notes: '',
  total: '',
};

function SectionHeader({ icon: Icon, title }) {
  return (
    <div className="col-span-1 md:col-span-2 flex items-center gap-2 pt-4 mt-2 border-t border-gray-100 first:pt-0 first:mt-0 first:border-0">
      <Icon className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
      <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">{title}</span>
    </div>
  );
}

function FieldError({ id, message }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1 text-xs text-red-600" role="alert">{message}</p>
  );
}

const Required = () => <span className="text-red-500" aria-hidden="true"> *</span>;

/** Service checkboxes, grouped like the price list. */
function ServicePicker({ services, vehicle, onToggle }) {
  return SERVICE_GROUPS.map((group) => (
    <div key={group.key} className="mb-2 last:mb-0">
      <div className="text-[11px] font-semibold text-gray-500 mb-1">{group.title}</div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {group.services.map((svc) => {
          const checked = services.includes(svc.name);
          const price = vehicle ? svc.prices[vehicle] : undefined;
          const unavailable = vehicle && price === undefined;
          return (
            <label
              key={svc.name}
              className={`flex items-center gap-2.5 px-3 py-2 mb-0 border text-sm font-normal cursor-pointer transition-colors ${
                checked ? 'border-[var(--primary)] bg-[var(--primary-light)]' : 'border-gray-200 hover:border-gray-300'
              }`}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => onToggle(svc.name)}
                className="w-4 h-4 accent-[var(--primary)]"
              />
              <span className="flex-1 text-gray-800">{svc.name}</span>
              <span className="text-xs text-gray-500 whitespace-nowrap">
                {unavailable
                  ? `Not for ${vehicle}`
                  : price !== undefined
                  ? `QAR ${price.toLocaleString('en-US')}`
                  : `From QAR ${Math.min(...Object.values(svc.prices)).toLocaleString('en-US')}`}
              </span>
            </label>
          );
        })}
      </div>
    </div>
  ));
}

/** "Other services" checkboxes. */
function ExtrasPicker({ extras, onToggle }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      {EXTRAS.map((extra) => {
        const checked = extras.includes(extra.name);
        return (
          <label
            key={extra.name}
            className={`flex items-center gap-2.5 px-3 py-2 mb-0 border text-sm font-normal cursor-pointer transition-colors ${
              checked ? 'border-[var(--primary)] bg-[var(--primary-light)]' : 'border-gray-200 hover:border-gray-300'
            }`}
          >
            <input
              type="checkbox"
              checked={checked}
              onChange={() => onToggle(extra.name)}
              className="w-4 h-4 accent-[var(--primary)]"
            />
            <span className="flex-1 text-gray-800">{extra.name}</span>
            <span className="text-xs text-gray-500 whitespace-nowrap">
              {extra.from ? 'From ' : ''}QAR {extra.price}
            </span>
          </label>
        );
      })}
    </div>
  );
}

let carKey = 0;
const newCar = () => ({ key: `car-${(carKey += 1)}`, services: [], vehicle: '', numberPlate: '', extras: [], total: '', priceTouched: false });
const toggleIn = (list, name) => (list.includes(name) ? list.filter((x) => x !== name) : [...list, name]);
/** Price of an extra car: the price list, unless staff typed their own. */
const carPrice = (car) => (car.priceTouched ? car.total : (() => {
  const p = priceFor(car.services, car.vehicle, car.extras);
  return p > 0 ? String(p) : '';
})());
const samePlate = (a, b) => a.replace(/\s/g, '').toUpperCase() === b.replace(/\s/g, '').toUpperCase();

export default function NewOrderModal({ onClose, onSubmit }) {
  const modalRef = useFocusTrap(true, onClose);
  const [form, setForm] = useState(() => ({ ...EMPTY_FORM, ...nowLocal() }));
  const [priceTouched, setPriceTouched] = useState(false);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [moreCars, setMoreCars] = useState([]); // cars 2, 3, … of the same customer
  const multi = moreCars.length > 0;

  // Close on Escape is handled by useFocusTrap; lock page scroll while open.
  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; };
  }, []);

  // The customer's wallet, looked up once the phone number is complete (debounced)
  const phoneDigits = form.phone.replace(/D/g, '');
  const [walletFor, setWalletFor] = useState({ key: '', wallet: null });
  useEffect(() => {
    if (phoneDigits.length < 8) return undefined;
    let live = true;
    const timer = setTimeout(() => {
      walletService.get(phoneDigits)
        .then((res) => { if (live) setWalletFor({ key: phoneDigits, wallet: res.data?.data?.wallet || null }); })
        .catch(() => { if (live) setWalletFor({ key: phoneDigits, wallet: null }); });
    }, 400);
    return () => { live = false; clearTimeout(timer); };
  }, [phoneDigits]);
  const wallet = walletFor.key === phoneDigits ? walletFor.wallet : null;
  const walletBalance = Number(wallet?.balance || 0);
  const byWallet = form.paymentMethod === WALLET_METHOD;

  const vehicleOptions = vehiclesForServices(form.services);
  const subtotal = useMemo(
    () => priceFor(form.services, form.vehicle, form.extras),
    [form.services, form.vehicle, form.extras]
  );
  const couponOn = couponApplies(form.discount, form.couponSerial);
  const calculatedTotal = applyDiscount(subtotal, form.discount, form.couponSerial);
  const totalValue = priceTouched ? form.total : (calculatedTotal > 0 ? String(calculatedTotal) : '');
  const hasStartingPrice = form.extras.some((name) => EXTRAS.find((e) => e.name === name)?.from);
  // All cars together (car 1 + the others)
  const allCarsTotal = Math.round((Number(totalValue || 0) + moreCars.reduce((s, c) => s + (Number(carPrice(c)) || 0), 0)) * 100) / 100;
  // Wallet short of the total: the balance from the wallet, the rest by Cash / Card
  // (one car only; with more cars the wallet must cover them all)
  const walletShort = !multi && byWallet && walletBalance > 0 && Number(totalValue) > walletBalance;
  const walletRestAmount = walletShort ? Math.round((Number(totalValue) - walletBalance) * 100) / 100 : 0;

  const clearError = (...names) => {
    if (names.some((n) => errors[n])) {
      setErrors((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => !names.includes(k))));
    }
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => {
      const next = { ...prev, [name]: value };
      if (name === 'discount' && value !== 'Coupon') next.couponSerial = '';
      // Paying from the wallet means paid now, with no payment type
      if (name === 'paymentMethod' && value === WALLET_METHOD) { next.paymentStatus = 'paid'; next.paymentType = ''; }
      return next;
    });
    clearError(name);
  };

  const toggleService = (name) => {
    setForm((prev) => {
      const services = prev.services.includes(name) ? prev.services.filter((x) => x !== name) : [...prev.services, name];
      // PPF and wash services use different vehicle sizes — drop a vehicle the services don't all offer.
      const vehicle = vehiclesForServices(services).includes(prev.vehicle) ? prev.vehicle : '';
      return { ...prev, services, vehicle };
    });
    clearError('service');
  };

  const toggleExtra = (name) => {
    setForm((prev) => ({
      ...prev,
      extras: prev.extras.includes(name) ? prev.extras.filter((x) => x !== name) : [...prev.extras, name],
    }));
    clearError('service');
  };

  const handleTotalChange = (e) => {
    setPriceTouched(true);
    setForm((prev) => ({ ...prev, total: e.target.value }));
    clearError('total');
  };

  // ---- cars 2, 3, … ----
  const updateCar = (key, fn) => setMoreCars((cars) => cars.map((c) => (c.key === key ? { ...c, ...fn(c) } : c)));
  const addCar = () => {
    setMoreCars((cars) => [...cars, newCar()]);
    setSubmitError('');
  };
  const removeCar = (key) => {
    setMoreCars((cars) => cars.filter((c) => c.key !== key));
    clearError(`${key}-service`, `${key}-plate`, `${key}-total`);
  };
  const toggleCarService = (key, name) => {
    updateCar(key, (c) => {
      const services = toggleIn(c.services, name);
      return { services, vehicle: vehiclesForServices(services).includes(c.vehicle) ? c.vehicle : '' };
    });
    clearError(`${key}-service`);
  };

  const resetToCalculatedTotal = () => {
    setPriceTouched(false);
    setForm((prev) => ({ ...prev, total: '' }));
    clearError('total');
  };

  const validate = (values) => {
    const next = {};
    if (!values.customerName) next.customerName = 'Customer name is required';
    if (!values.phone) next.phone = 'Phone number is required';
    else if (values.phone.replace(/\D/g, '').length < 7) next.phone = 'Enter a valid phone number';
    if (values.services.length === 0) next.service = 'Choose at least one service';
    if (!values.numberPlate) next.numberPlate = 'Number plate is required';
    // Client rule (Nov 2026): everything else is optional. A coupon still needs its serial.
    if (values.discount === 'Coupon' && !values.couponSerial) next.couponSerial = 'Coupon serial number is required';
    if (totalValue !== '' && (!Number.isFinite(Number(totalValue)) || Number(totalValue) < 0)) {
      next.total = 'Enter a valid total of 0 or more';
    }
    // Cars 2, 3, …: each needs a service and its own plate
    const plates = [values.numberPlate].filter(Boolean);
    moreCars.forEach((car, i) => {
      const plate = car.numberPlate.trim();
      if (car.services.length === 0) next[`${car.key}-service`] = `Choose at least one service for car ${i + 2}`;
      if (!plate) next[`${car.key}-plate`] = 'Number plate is required';
      else if (plates.some((p) => samePlate(p, plate))) next[`${car.key}-plate`] = 'This plate is already in this order';
      if (plate) plates.push(plate);
      const price = carPrice(car);
      if (price !== '' && (!Number.isFinite(Number(price)) || Number(price) < 0)) next[`${car.key}-total`] = 'Enter a valid price of 0 or more';
    });
    if (values.paymentMethod === WALLET_METHOD) {
      if (!wallet) next.paymentMethod = 'This phone number has no wallet';
      else if (!(Number(totalValue) > 0)) next.paymentMethod = 'The total must be more than 0 to pay from the wallet';
      else if (!(walletBalance > 0)) next.paymentMethod = 'The wallet is empty. Add balance in Customer Data first.';
      else if (multi && allCarsTotal > walletBalance) next.paymentMethod = `The wallet has ${formatQar(walletBalance)} but the ${moreCars.length + 1} cars cost ${formatQar(allCarsTotal)}. Choose Cash or Card, or remove a car.`;
      else if (multi && moreCars.some((c) => !(Number(carPrice(c)) > 0))) next.paymentMethod = 'Every car needs a price more than 0 to pay from the wallet';
      else if (Number(totalValue) > walletBalance && !REST_METHODS.includes(values.walletRest)) next.paymentMethod = 'Choose how the rest is paid';
    }
    return next;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;

    const values = Object.fromEntries(
      Object.entries(form).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v])
    );
    const nextErrors = validate(values);
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    setSaving(true);
    setSubmitError('');
    try {
      // Date and time are optional now: an emptied field means "now".
      const now = nowLocal();
      await onSubmit({
        ...values,
        date: values.date || now.date,
        time: values.time || now.time,
        subtotal,
        total: Number(totalValue || 0),
        // Wallet short of the total: only the balance comes from the wallet
        ...(walletShort ? { walletAmount: walletBalance, walletRest: values.walletRest } : {}),
        moreCars: moreCars.map((car) => ({
          services: car.services,
          vehicle: car.vehicle,
          numberPlate: car.numberPlate.trim(),
          extras: car.extras,
          subtotal: priceFor(car.services, car.vehicle, car.extras),
          total: Number(carPrice(car) || 0),
        })),
      });
    } catch (err) {
      console.error('Create car wash order error', err);
      setSubmitError(err?.message || 'Could not create the order. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const fieldProps = (name) => ({
    id: `new-order-${name}`,
    name,
    value: form[name],
    onChange: handleChange,
    'aria-invalid': !!errors[name],
    'aria-describedby': errors[name] ? `new-order-${name}-error` : undefined,
  });

  return (
    <div className="fixed inset-0 bg-black/40 modal-backdrop z-50 flex items-center justify-center p-4">
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-order-modal-title"
        className="bg-white shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto animate-fade-in-scale"
      >
        {/* Header */}
        <div className="sticky top-0 z-10 bg-white flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <div>
            <h2 id="new-order-modal-title" className="text-base font-semibold text-gray-900">New Car Wash Order</h2>
            <p className="text-xs text-gray-500 mt-0.5">Enter the details of the customer at the center.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="btn-icon p-1.5 hover:bg-gray-100 transition-colors text-gray-400 hover:text-gray-600">
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6" noValidate>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-3">
            {/* Customer */}
            <SectionHeader icon={User} title="Customer" />
            <div>
              <label htmlFor="new-order-customerName">Customer Name<Required /></label>
              <input {...fieldProps('customerName')} placeholder="Full name" autoComplete="off" />
              <FieldError id="new-order-customerName-error" message={errors.customerName} />
            </div>
            <div>
              <label htmlFor="new-order-phone">Phone Number<Required /></label>
              <input {...fieldProps('phone')} type="tel" placeholder="+974 XXXX XXXX" autoComplete="off" />
              <FieldError id="new-order-phone-error" message={errors.phone} />
            </div>

            {/* Service */}
            <SectionHeader icon={multi ? Car : Droplets} title={multi ? 'Car 1' : 'Service'} />
            <fieldset className="md:col-span-2" aria-describedby={errors.service ? 'new-order-service-error' : 'new-order-service-hint'}>
              <legend className="block text-[13px] font-medium text-gray-700 mb-1.5">Services<Required /></legend>
              <ServicePicker services={form.services} vehicle={form.vehicle} onToggle={toggleService} />
              <FieldError id="new-order-service-error" message={errors.service} />
              {!errors.service && (
                <p id="new-order-service-hint" className="mt-1 text-[11px] text-gray-500">
                  Tick one or more.
                </p>
              )}
            </fieldset>
            <div>
              <label htmlFor="new-order-vehicle">Vehicle Type <span className="text-gray-400 font-normal">(optional)</span></label>
              <select {...fieldProps('vehicle')}>
                <option value="">Select vehicle type</option>
                {vehicleOptions.map((v) => {
                  const price = servicesPrice(form.services, v);
                  return (
                    <option key={v} value={v}>{v}{price !== undefined ? ` — QAR ${price.toLocaleString('en-US')}` : ''}</option>
                  );
                })}
              </select>
              <FieldError id="new-order-vehicle-error" message={errors.vehicle} />
            </div>
            <div>
              <label htmlFor="new-order-numberPlate">Number Plate<Required /></label>
              <input {...fieldProps('numberPlate')} placeholder="e.g. 123456" autoComplete="off" />
              <FieldError id="new-order-numberPlate-error" message={errors.numberPlate} />
            </div>
            <div className="md:col-span-2">
              <span className="block text-[13px] font-medium text-gray-700 mb-1.5">{OTHER_SERVICES_TITLE}</span>
              <ExtrasPicker extras={form.extras} onToggle={toggleExtra} />
            </div>

            {/* Cars 2, 3, … of the same customer: each becomes its own order */}
            {moreCars.map((car, i) => {
              const n = i + 2;
              const id = (f) => `new-order-${car.key}-${f}`;
              const price = carPrice(car);
              const listPrice = priceFor(car.services, car.vehicle, car.extras);
              return (
                <section key={car.key} className="md:col-span-2 mt-3 border border-gray-200 bg-gray-50/60 p-4" aria-label={`Car ${n}`}>
                  <div className="flex items-center justify-between mb-3">
                    <span className="flex items-center gap-2 text-xs font-semibold text-gray-500 uppercase tracking-wider">
                      <Car className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" /> Car {n}
                    </span>
                    <button type="button" onClick={() => removeCar(car.key)} className="flex items-center gap-1 text-xs font-medium text-red-600 hover:text-red-700">
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" /> Remove car {n}
                    </button>
                  </div>
                  <fieldset aria-describedby={errors[`${car.key}-service`] ? id('service-error') : undefined}>
                    <legend className="block text-[13px] font-medium text-gray-700 mb-1.5">Services<Required /></legend>
                    <ServicePicker services={car.services} vehicle={car.vehicle} onToggle={(name) => toggleCarService(car.key, name)} />
                    <FieldError id={id('service-error')} message={errors[`${car.key}-service`]} />
                  </fieldset>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-3 mt-3">
                    <div>
                      <label htmlFor={id('vehicle')}>Vehicle Type <span className="text-gray-400 font-normal">(optional)</span></label>
                      <select id={id('vehicle')} value={car.vehicle} onChange={(e) => updateCar(car.key, () => ({ vehicle: e.target.value }))}>
                        <option value="">Select vehicle type</option>
                        {vehiclesForServices(car.services).map((v) => {
                          const p = servicesPrice(car.services, v);
                          return <option key={v} value={v}>{v}{p !== undefined ? ` — QAR ${p.toLocaleString('en-US')}` : ''}</option>;
                        })}
                      </select>
                    </div>
                    <div>
                      <label htmlFor={id('plate')}>Number Plate<Required /></label>
                      <input
                        id={id('plate')}
                        value={car.numberPlate}
                        onChange={(e) => { updateCar(car.key, () => ({ numberPlate: e.target.value })); clearError(`${car.key}-plate`); }}
                        placeholder="e.g. 123456"
                        autoComplete="off"
                        aria-invalid={!!errors[`${car.key}-plate`]}
                        aria-describedby={errors[`${car.key}-plate`] ? id('plate-error') : undefined}
                      />
                      <FieldError id={id('plate-error')} message={errors[`${car.key}-plate`]} />
                    </div>
                  </div>
                  <div className="mt-3">
                    <span className="block text-[13px] font-medium text-gray-700 mb-1.5">{OTHER_SERVICES_TITLE}</span>
                    <ExtrasPicker extras={car.extras} onToggle={(name) => updateCar(car.key, (c) => ({ extras: toggleIn(c.extras, name) }))} />
                  </div>
                  <div className="mt-3 max-w-[50%] min-w-[180px]">
                    <label htmlFor={id('total')}>Price for car {n} (QAR)</label>
                    <input
                      id={id('total')}
                      type="number"
                      min="0"
                      step="any"
                      inputMode="decimal"
                      value={price}
                      onChange={(e) => { updateCar(car.key, () => ({ total: e.target.value, priceTouched: true })); clearError(`${car.key}-total`); }}
                      placeholder="0"
                      aria-invalid={!!errors[`${car.key}-total`]}
                    />
                    <FieldError id={id('total-error')} message={errors[`${car.key}-total`]} />
                    {!errors[`${car.key}-total`] && car.priceTouched && listPrice > 0 && Number(price) !== listPrice && (
                      <p className="mt-1 text-[11px] text-gray-500">
                        Edited manually.{' '}
                        <button type="button" onClick={() => updateCar(car.key, () => ({ total: '', priceTouched: false }))} className="text-[var(--primary)] font-medium underline">
                          Use QAR {listPrice.toLocaleString('en-US')}
                        </button>
                      </p>
                    )}
                  </div>
                </section>
              );
            })}
            <div className="md:col-span-2">
              <button
                type="button"
                onClick={addCar}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 border border-dashed border-[var(--primary)] text-sm font-medium text-[var(--primary)] hover:bg-[var(--primary-light)] transition-colors"
              >
                <Plus className="w-4 h-4" aria-hidden="true" /> Add another car
              </button>
              <p className="mt-1 text-[11px] text-gray-500">Same customer, more cars: each car is saved as its own order with its own number and token.</p>
            </div>

            {/* Date & time */}
            <SectionHeader icon={Clock} title="Date & Time" />
            <div>
              <label htmlFor="new-order-date">Date</label>
              <input {...fieldProps('date')} type="date" />
              <FieldError id="new-order-date-error" message={errors.date} />
            </div>
            <div>
              <label htmlFor="new-order-time">Time</label>
              <input {...fieldProps('time')} type="time" />
              <FieldError id="new-order-time-error" message={errors.time} />
            </div>

            {/* Discount */}
            <SectionHeader icon={Tag} title="Discount" />
            <div>
              <label htmlFor="new-order-discount">Discount</label>
              <select {...fieldProps('discount')}>
                <option value="">No discount</option>
                {DISCOUNTS.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            {form.discount === 'Coupon' && (
              <div>
                <label htmlFor="new-order-couponSerial">Coupon Serial Number<Required /></label>
                <input {...fieldProps('couponSerial')} placeholder="e.g. MT-2041" autoComplete="off" />
                <FieldError id="new-order-couponSerial-error" message={errors.couponSerial} />
                {!errors.couponSerial && (
                  <p className="mt-1 text-[11px] text-gray-500">
                    {couponOn ? `Coupon applied: ${COUPON_RATE * 100}% off the total.` : `Enter the serial number to get ${COUPON_RATE * 100}% off.`}
                  </p>
                )}
              </div>
            )}

            {/* Payment */}
            <SectionHeader icon={CreditCard} title="Payment" />
            <div>
              <label htmlFor="new-order-paymentMethod">Payment Method <span className="text-gray-400 font-normal">(optional)</span></label>
              <select {...fieldProps('paymentMethod')}>
                <option value="">Select payment method</option>
                {PAYMENT_METHODS.map((p) => <option key={p} value={p}>{p}</option>)}
                {(wallet && walletBalance > 0) || byWallet ? (
                  <option value={WALLET_METHOD}>Wallet (balance {formatQar(walletBalance)})</option>
                ) : null}
              </select>
              <FieldError id="new-order-paymentMethod-error" message={errors.paymentMethod} />
              {!errors.paymentMethod && wallet && walletBalance > 0 && !byWallet && (
                <p className="mt-1 text-[11px] text-gray-500">This customer has {formatQar(walletBalance)} in their wallet.</p>
              )}
              {!errors.paymentMethod && byWallet && !walletShort && (
                <p className="mt-1 text-[11px] text-gray-500">{multi ? 'Every car is paid from the wallet when the orders are saved.' : 'The total is taken from the wallet when the order is saved.'}</p>
              )}
              {!errors.paymentMethod && walletShort && (
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[12px] text-gray-700" role="radiogroup" aria-label="How the rest is paid">
                  <span>{formatQar(walletBalance)} from the wallet, the rest {formatQar(walletRestAmount)} by</span>
                  {REST_METHODS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      role="radio"
                      aria-checked={form.walletRest === m}
                      onClick={() => setForm((prev) => ({ ...prev, walletRest: m }))}
                      className={`px-2.5 py-1 text-[12px] font-semibold border ${form.walletRest === m ? 'border-[var(--primary)] bg-[var(--primary)] text-white' : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'}`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div>
              <label htmlFor="new-order-paymentType">Payment Type <span className="text-gray-400 font-normal">(optional)</span></label>
              <select {...fieldProps('paymentType')} disabled={byWallet}>
                <option value="">None</option>
                {PAYMENT_TYPES.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
              <FieldError id="new-order-paymentType-error" message={errors.paymentType} />
            </div>
            <fieldset>
              <legend className="text-[13px] font-medium text-gray-700 mb-1.5">Payment Status<Required /></legend>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { value: 'paid', label: 'Paid', on: 'border-green-600 bg-green-50 text-green-700' },
                  { value: 'unpaid', label: 'Unpaid', on: 'border-red-500 bg-red-50 text-red-700' },
                ].map((opt) => {
                  const checked = form.paymentStatus === opt.value;
                  return (
                    <label
                      key={opt.value}
                      className={`flex items-center justify-center gap-2 px-3 py-2 mb-0 border text-sm font-semibold cursor-pointer transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--primary)] ${
                        checked ? opt.on : 'border-gray-200 text-gray-600 hover:border-gray-300'
                      }`}
                    >
                      <input
                        type="radio"
                        name="paymentStatus"
                        value={opt.value}
                        checked={checked}
                        onChange={handleChange}
                        disabled={byWallet}
                        className="sr-only"
                      />
                      {opt.label}
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <div>
              <label htmlFor="new-order-total">{multi ? 'Price for car 1 (QAR)' : 'Total (QAR)'}</label>
              <input
                id="new-order-total"
                name="total"
                type="number"
                min="0"
                step="any"
                inputMode="decimal"
                value={totalValue}
                onChange={handleTotalChange}
                placeholder="0"
                aria-invalid={!!errors.total}
                aria-describedby={errors.total ? 'new-order-total-error' : 'new-order-total-hint'}
              />
              <FieldError id="new-order-total-error" message={errors.total} />
              {!errors.total && (
                <p id="new-order-total-hint" className="mt-1 text-[11px] text-gray-500">
                  {priceTouched && calculatedTotal > 0 && Number(totalValue) !== calculatedTotal ? (
                    <>
                      Edited manually.{' '}
                      <button type="button" onClick={resetToCalculatedTotal} className="text-[var(--primary)] hover:text-[var(--primary-hover)] font-medium underline">
                        Use QAR {calculatedTotal.toLocaleString('en-US')}
                      </button>
                    </>
                  ) : couponOn && subtotal > 0 ? (
                    `Coupon ${COUPON_RATE * 100}% off: QAR ${subtotal.toLocaleString('en-US')} → QAR ${calculatedTotal.toLocaleString('en-US')}${hasStartingPrice ? ' (includes a starting price)' : ''}`
                  ) : hasStartingPrice ? (
                    'Includes a starting price (Floor Mat / Seat Cover) — change the total if needed.'
                  ) : calculatedTotal > 0 ? (
                    'From the price list. Change it for a discount if needed.'
                  ) : (
                    'Filled in from the price list once you pick a service and vehicle.'
                  )}
                </p>
              )}
            </div>
            {multi && (
              <div className="md:col-span-2 flex flex-wrap items-baseline justify-between gap-2 px-3 py-2 bg-[var(--primary-light)] text-sm" aria-live="polite">
                <span className="text-gray-700">
                  {moreCars.length + 1} cars, {moreCars.length + 1} separate orders
                  {form.discount === 'Coupon' ? ' · the coupon is used on car 1 only' : ''}
                </span>
                <span className="font-semibold text-gray-900">All cars: {formatQar(allCarsTotal)}</span>
              </div>
            )}

            <div className="md:col-span-2 pt-3 mt-2 border-t border-gray-100">
              <label htmlFor="new-order-notes">Notes</label>
              <textarea {...fieldProps('notes')} placeholder="Any special requests…" />
            </div>
          </div>

          {submitError && (
            <div className="mt-4 flex items-start gap-2 px-3 py-2 text-xs bg-red-50 border border-red-200 text-red-700" role="alert">
              <AlertCircle className="w-4 h-4 shrink-0 mt-px" aria-hidden="true" />
              <span>{submitError}</span>
            </div>
          )}

          {/* Footer */}
          <div className="form-footer">
            <button type="button" onClick={onClose} className="px-5 py-2 text-sm font-medium text-gray-600 bg-gray-100 hover:bg-gray-200 transition-colors">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-5 py-2 text-sm font-medium bg-[var(--primary)] text-white hover:bg-[var(--primary-hover)] transition-colors flex items-center gap-2 disabled:opacity-50">
              {saving && <Loader className="w-4 h-4 animate-spin" aria-hidden="true" />}
              {saving ? 'Saving…' : multi ? `Create ${moreCars.length + 1} Orders` : 'Create Order'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
