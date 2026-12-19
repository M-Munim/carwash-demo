'use client';

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Search, Phone, X, Clock, Droplets, CheckCircle,
  RefreshCw, ClipboardList, Copy, Trash2, MessageCircle, Plus, CalendarPlus, CalendarDays,
  Loader2, AlertCircle, ChevronLeft, ChevronRight, Wallet as WalletIcon, Wrench,
} from 'lucide-react';
import Sidebar from '../components/Sidebar';
import Header from '../components/Header';
import Toast from '../components/Toast';
import ConfirmationDialog from '../components/ConfirmationDialog';
import NewOrderModal from '../components/NewOrderModal';
import DeleteOrderModal from '../components/DeleteOrderModal';
import AppointmentModal from '../components/AppointmentModal';
import JobCardModal from '../components/JobCardModal';
import OrderFeedback from '../components/OrderFeedback';
import { STATUS_LABEL as JOB_STATUS_LABEL, STATUS_PILL as JOB_STATUS_PILL } from '../../utils/jobCards';
import { useAuth } from '../contexts/AuthContext';
import { copyText, getWhatsAppUrl, toWhatsAppNumber } from '../../utils/location';
import {
  formatQar, couponApplies, COUPON_RATE,
  PAYMENT_METHODS, PAYMENT_TYPES, OTHER_SERVICES_TITLE,
} from '../../utils/priceList';
import {
  fetchCarWashOrders, createCarWashOrder, setOrderPaymentStatus, updateOrderField as saveOrderField,
  deleteOrder, fetchAppointments, createAppointment, cancelAppointment, setOrderStage, STAGES,
  fetchDeletedBookingHistory, saveOrderReceipt, updateOrderPrice as saveOrderPrice, fetchPriceChangeHistory,
  leftOpen, dayText,
} from '../../utils/carWashApi';
import { walletService, jobCardService, feedbackService } from '../../utils/axiosInstance';
import { WALLET_METHOD, REST_METHODS, paidFromWallet, partWallet, walletPart, walletPaymentText } from '../../utils/wallet';

/**
 * The table shows this many orders per page (all orders are loaded; paging is
 * on screen only). Server-side pagination is planned for a later phase.
 */
const ROWS_PER_PAGE = 100;

/** Orders refresh in the background so kiosk orders from any device show up. */
const REFRESH_MS = 30000;

// ─────────────────────────────────────────────────────────────
// Payment status (client revision: replaces Pending → Confirmed → Completed)
// ─────────────────────────────────────────────────────────────
const STATUSES = ['unpaid', 'paid'];

const STATUS_META = {
  unpaid: { label: 'Unpaid', pill: 'bg-red-100 text-red-700' },
  paid:   { label: 'Paid',   pill: 'bg-green-100 text-green-700' },
};

// Wash stage, shown to customers on the queue screen (/queue).
// Inline colours: the global select styles in globals.css are unlayered and win over utility classes.
const STAGE_META = {
  waiting:   { label: 'Waiting',   select: { backgroundColor: '#f3f4f6', color: '#374151', borderColor: '#e5e7eb' } },
  washing:   { label: 'Washing',   select: { backgroundColor: 'var(--primary-light)', color: 'var(--primary-dark)', borderColor: 'var(--primary)' } },
  ready:     { label: 'Ready',     select: { backgroundColor: '#dcfce7', color: '#166534', borderColor: '#86efac' } },
  collected: { label: 'Collected', select: { backgroundColor: '#fff', color: '#6b7280', borderColor: '#e5e7eb' } },
};

// Button tones use the app's design tokens.
const TONE = {
  primary: 'bg-[var(--primary)] text-white border border-transparent hover:bg-[var(--primary-hover)]',
  green:   'bg-green-600 text-white border border-transparent hover:bg-green-700',
  ghost:   'bg-white text-gray-700 border border-gray-300 hover:bg-gray-50',
};

const TABS = [
  { key: 'all',    label: 'All' },
  { key: 'unpaid', label: 'Unpaid' },
  { key: 'paid',   label: 'Paid' },
  { key: 'appointments', label: 'Appointments' },
  { key: 'deleted', label: 'Deletion history' },
  { key: 'prices', label: 'Price changes' },
];
/** Tabs only the Super Admin sees (the activity log is super_admin only). */
const SUPER_ADMIN_TABS = ['deleted', 'prices'];

const APPOINTMENT_PILL = {
  Detailing: 'bg-blue-100 text-blue-700',
  Polishing: 'bg-violet-100 text-violet-700',
  Graphene:  'bg-orange-100 text-orange-800',
};

// ─────────────────────────────────────────────────────────────
// Future appointments (Detailing / Polishing / Graphene)
// ─────────────────────────────────────────────────────────────
/** "Mon, 13 Oct 2026" from YYYY-MM-DD (read as a local date, not UTC). */
const formatDay = (iso) => {
  const [y, m, d] = String(iso).split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
};

/** "4:30 PM" from HH:MM. */
const formatTime = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  return new Date(2000, 0, 1, h, m).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
};

const byDateTime = (a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`);

const getInitial = (name) => (name?.trim()?.[0] || '?').toUpperCase();
const telHref = (phone) => `tel:${(phone || '').replace(/[^\d+]/g, '')}`;
const timeNow = () =>
  new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

const serviceLabel = (order) => order.service || `${OTHER_SERVICES_TITLE} only`;
const discountLabel = (order) =>
  couponApplies(order.discount, order.couponSerial)
    ? `Coupon · ${order.couponSerial} (${COUPON_RATE * 100}% off)`
    : order.discount || '—';

/** Job sheet sent to the cleaner (WhatsApp / copy-paste). */
const buildCleanerMessage = (order) => {
  const lines = [
    `*WashDesk — Car Wash Job #${order.id}*`,
    '',
    `Date & Time: ${order.time}`,
    `Service: ${serviceLabel(order)}`,
    order.extras?.length ? `${OTHER_SERVICES_TITLE}: ${order.extras.join(', ')}` : null,
    `Vehicle: ${order.vehicle}`,
    `Number Plate: ${order.numberPlate || '—'}`,
    '',
    `Customer: ${order.customer.name}`,
    `Contact: ${order.customer.phone}`,
    '',
    `Amount: ${formatQar(order.total)} (${[order.paymentMethod, order.paymentType, STATUS_META[order.status].label].filter(Boolean).join(' · ')})`,
    order.discount ? `Discount: ${discountLabel(order)}` : null,
    order.notes ? `Notes: ${order.notes}` : null,
  ];
  return lines.filter((l) => l !== null).join('\n').replace(/\n{3,}/g, '\n\n');
};

/** WhatsApp message to the customer, with the link to their receipt PDF. */
const buildReceiptMessage = (order, receiptUrl) => {
  const name = order.customer.name && order.customer.name !== 'Walk-in customer' ? ` ${order.customer.name}` : '';
  const lines = [
    `*WashDesk — Receipt for Order #${order.id}*`,
    '',
    `Hi${name}, thank you for choosing WashDesk!`,
    '',
    order.tokens?.length ? `Token: *${order.tokens.join(' · ')}*` : null,
    `Car: ${order.vehicle || '—'}${order.numberPlate ? ` (${order.numberPlate})` : ''}`,
    `Services: ${[serviceLabel(order), ...(order.extras || [])].join(', ')}`,
    `Total: ${formatQar(order.total)} (${partWallet(order) ? `Paid: ${walletPaymentText(order)}` : paidFromWallet(order) ? 'Paid from your wallet' : order.status === 'paid' ? 'Paid' : 'Unpaid'})`,
    '',
    `Your receipt (PDF): ${receiptUrl}`,
  ];
  return lines.filter((l) => l !== null).join('\n');
};

const buildBookingMessage = (order) => {
  const name = order.customer.name && order.customer.name !== 'Walk-in customer' ? ` ${order.customer.name}` : '';
  const tokens = order.tokens?.length ? order.tokens.join(' · ') : order.queue || order.id;
  // Client asked for the token only — the full details go in the receipt.
  return [
    `*WashDesk*`,
    '',
    `Hi${name}, your token number${order.tokens?.length === 1 ? ' is' : 's are'}: *${tokens}*`,
  ].join('\n');
};

const buildStatusMessage = (order) => {
  const name = order.customer.name && order.customer.name !== 'Walk-in customer' ? ` ${order.customer.name}` : '';
  const tokens = order.tokens?.length ? order.tokens.join(' · ') : order.queue || order.id;
  return [
    `*WashDesk — Service Status Update*`,
    '',
    `Hi${name}, the status of your car service has changed.`,
    `Token number${order.tokens?.length === 1 ? '' : 's'}: *${tokens}*`,
    `Current status: *${STAGE_META[order.stage]?.label || order.stage}*`,
    `Order: #${order.id}`,
  ].join('\n');
};

function SendWhatsAppMessageButton({ order, message, label, disabled = false }) {
  const [error, setError] = useState('');
  const [openLink, setOpenLink] = useState('');
  const [opened, setOpened] = useState(false);

  const send = () => {
    setError('');
    setOpenLink('');
    setOpened(false);

    const phone = order.customer.phone;
    const number = toWhatsAppNumber(phone);
    if (!phone) {
      setError('This order has no phone number, so there is no one to notify.');
      return;
    }
    if (!number) {
      setError(`"${phone}" is not a valid WhatsApp number. Qatar numbers have 8 digits and start with 3, 5, 6 or 7; other countries need their country code.`);
      return;
    }

    const link = getWhatsAppUrl(message, number);
    const tab = window.open('', '_blank');
    if (tab) {
      tab.opener = null;
      tab.location.href = link;
      setOpened(true);
    } else {
      setOpenLink(link);
    }
  };

  return (
    <div>
      <button
        type="button"
        onClick={send}
        disabled={disabled}
        className={`w-full py-2.5 text-[12.5px] font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-70 ${TONE.green}`}
      >
        <MessageCircle className="w-4 h-4" aria-hidden="true" /> {label}
      </button>
      {error ? (
        <div className="mt-2 p-2.5 bg-red-50 border border-red-200 text-[11.5px] text-red-700 flex gap-1.5" role="alert">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-px" aria-hidden="true" /> {error}
        </div>
      ) : openLink ? (
        <a
          href={openLink}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 block text-center p-2.5 bg-green-50 border border-green-200 text-[12px] font-semibold text-green-700 hover:bg-green-100"
        >
          Click here to open WhatsApp
        </a>
      ) : opened ? (
        <p className="text-[10.5px] text-green-700 mt-1.5" role="status">
          WhatsApp opened with the message — press <b>Send</b> there.
        </p>
      ) : (
        <p className="text-[10px] text-gray-500 mt-1.5">
          Opens WhatsApp on {order.customer.phone || 'the customer’s number'} with the message ready. Staff must press Send.
        </p>
      )}
    </div>
  );
}

function BookingTokenWhatsAppLink({ order }) {
  const number = toWhatsAppNumber(order.customer.phone);
  const className = `text-xs font-medium px-2.5 py-1.5 transition-colors ${TONE.green}`;

  if (!number) {
    return (
      <span className="text-[11px] text-gray-400" title="This order has no valid WhatsApp number">
        No WhatsApp
      </span>
    );
  }

  return (
    <a
      href={getWhatsAppUrl(buildBookingMessage(order), number)}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(event) => event.stopPropagation()}
      className={`inline-flex items-center gap-1 ${className}`}
      aria-label={`Send token number to ${order.customer.name} on WhatsApp`}
      title="Open WhatsApp with the booking token ready to send"
    >
      <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" /> Send token
    </a>
  );
}

/**
 * "Send Receipt on WhatsApp": makes the receipt PDF, stores it on the server and
 * opens WhatsApp on the customer's number with the message and the PDF link
 * written — staff only press Send. Messages go from whichever WhatsApp is
 * logged in on this computer (the WashDesk number at reception).
 */
function SendReceiptButton({ order }) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [openLink, setOpenLink] = useState(''); // only when the browser blocked the new tab
  const [sent, setSent] = useState(false);
  const phone = order.customer.phone;

  const send = async () => {
    setError('');
    setOpenLink('');
    setSent(false);
    const number = toWhatsAppNumber(phone);
    if (!phone) {
      setError('This order has no phone number, so there is no one to send the receipt to.');
      return;
    }
    if (!number) {
      setError(`"${phone}" is not a valid WhatsApp number. Qatar numbers have 8 digits and start with 3, 5, 6 or 7; other countries need their country code.`);
      return;
    }

    // Open the tab now, while it still counts as the click, so it isn't blocked as a pop-up.
    const tab = window.open('', '_blank');
    if (tab) {
      tab.opener = null;
      tab.document.title = 'Opening WhatsApp…';
      tab.document.body.innerHTML = '<p style="font:16px sans-serif;padding:24px">Preparing the receipt…</p>';
    }
    setSending(true);
    try {
      const receiptUrl = await saveOrderReceipt(order);
      const link = getWhatsAppUrl(buildReceiptMessage(order, receiptUrl), number);
      if (tab && !tab.closed) tab.location.href = link;
      else setOpenLink(link);
      setSent(true);
    } catch (e) {
      console.error(`Error making the receipt for #${order.id}:`, e);
      tab?.close();
      setError(`Could not make the receipt: ${e.message || 'server error'}. Please try again.`);
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <div className="text-[10px] uppercase tracking-wide text-gray-500 font-semibold mt-4 mb-2">Receipt for Customer</div>
      <button
        type="button"
        onClick={send}
        disabled={sending}
        className={`w-full py-2.5 text-[12.5px] font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-70 ${TONE.green}`}
      >
        {sending
          ? <><Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Preparing receipt…</>
          : <><MessageCircle className="w-4 h-4" aria-hidden="true" /> Send Receipt on WhatsApp</>}
      </button>
      {error ? (
        <div className="mt-2 p-2.5 bg-red-50 border border-red-200 text-[11.5px] text-red-700 flex gap-1.5" role="alert">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-px" aria-hidden="true" /> {error}
        </div>
      ) : openLink ? (
        <a
          href={openLink}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 block text-center p-2.5 bg-green-50 border border-green-200 text-[12px] font-semibold text-green-700 hover:bg-green-100"
        >
          Receipt ready — click here to open WhatsApp
        </a>
      ) : sent ? (
        <p className="text-[10.5px] text-green-700 mt-1.5" role="status">
          WhatsApp opened with the receipt — press <b>Send</b> there.
        </p>
      ) : (
        <p className="text-[10px] text-gray-500 mt-1.5">
          {phone
            ? `Opens WhatsApp on ${phone} with the receipt ready — just press Send. If this number has no WhatsApp, WhatsApp will say so.`
            : 'No phone number on this order.'}
        </p>
      )}
    </>
  );
}

// ─────────────────────────────────────────────────────────────
// Status pill
// ─────────────────────────────────────────────────────────────
function StatusPill({ status }) {
  const meta = STATUS_META[status] || STATUS_META.unpaid;
  return (
    <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-medium ${meta.pill}`}>
      {meta.label}
    </span>
  );
}

/**
 * Final price with an Edit button. A new price needs a short reason (client
 * request): it is for the WashDesk team only, shown on the order, and the
 * Super Admin sees every change in the "Price changes" tab.
 */
function EditableOrderTotal({ order, busy, onSave }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(String(order.total));
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const save = async (event) => {
    event.stopPropagation();
    const amount = Number(value);
    if (!value.trim() || !Number.isFinite(amount) || amount < 0 || !/^\d+(?:\.\d{1,2})?$/.test(value.trim())) {
      setError('Enter an amount of 0 or more with up to 2 decimal places.');
      return;
    }
    const rounded = Math.round(amount * 100) / 100;
    if (rounded === Number(order.total)) {
      setEditing(false);
      return;
    }
    if (!note.trim()) {
      setError('Add a short note: why is the price changed?');
      return;
    }

    setError('');
    const saved = await onSave(order, rounded, note.trim());
    if (saved) setEditing(false);
  };

  const keys = (event) => {
    if (event.key === 'Enter') save(event);
    if (event.key === 'Escape') { setEditing(false); setError(''); }
  };

  if (!editing) {
    return (
      <div className="whitespace-nowrap">
        <div className="flex items-center gap-2">
        <span className="text-sm font-semibold text-gray-900">{formatQar(order.total)}</span>
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            setValue(String(order.total));
            setNote('');
            setError('');
            setEditing(true);
          }}
          disabled={busy}
          className="text-xs font-medium text-[var(--primary)] hover:underline disabled:opacity-50"
          aria-label={`Edit final price for order ${order.id}`}
        >
          Edit
        </button>
        </div>
        {order.priceNote && (
          <div className="mt-0.5 max-w-[180px] truncate text-[10.5px] text-gray-500" title={`Price note (staff only): ${order.priceNote}`}>
            Note: {order.priceNote}
          </div>
        )}
      </div>
    );
  }

  return (
    <div onClick={(event) => event.stopPropagation()} className="flex flex-wrap items-center gap-1.5 max-w-[240px]">
      <input
        type="number"
        min="0"
        step="0.01"
        value={value}
        onChange={(event) => { setValue(event.target.value); setError(''); }}
        onKeyDown={keys}
        disabled={busy}
        aria-label={`Final price for order ${order.id}`}
        aria-describedby={error ? `order-price-error-${order.id}` : undefined}
        className="w-24 px-2 py-1 text-sm border border-gray-300"
        autoFocus
      />
      <button
        type="button"
        onClick={save}
        disabled={busy}
        className="text-xs font-semibold text-green-700 hover:underline disabled:opacity-50"
      >
        {busy ? 'Saving…' : 'Save'}
      </button>
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          setEditing(false);
          setError('');
        }}
        disabled={busy}
        className="text-xs text-gray-500 hover:underline disabled:opacity-50"
      >
        Cancel
      </button>
      <input
        type="text"
        maxLength={255}
        value={note}
        onChange={(event) => { setNote(event.target.value); setError(''); }}
        onKeyDown={keys}
        disabled={busy}
        placeholder="Reason for the change (staff only)"
        aria-label={`Reason for changing the price of order ${order.id}`}
        className="w-full px-2 py-1 text-xs border border-gray-300"
      />
      {error && <span id={`order-price-error-${order.id}`} className="w-full text-[10px] text-red-600" role="alert">{error}</span>}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Pay from the wallet: all of the bill, or part of it with the rest by Cash /
// Card (client, 30 Nov 2026: a 300 bill with a 200 advance in the wallet).
// Mounted with a key per order and balance, so the amount starts fresh.
// ─────────────────────────────────────────────────────────────
function WalletPay({ order, balance, busy, onPay }) {
  const total = Number(order.total) || 0;
  const max = Math.round(Math.min(balance, total) * 100) / 100;
  const [amount, setAmount] = useState(String(max));
  const [rest, setRest] = useState(REST_METHODS[0]);
  const text = amount.trim();
  const value = Number(text);
  const valid = /^\d+(\.\d{1,2})?$/.test(text) && value > 0 && value <= max;
  const restAmount = valid ? Math.round((total - value) * 100) / 100 : 0;
  const split = valid && restAmount > 0;
  const inputId = `wallet-amount-${order.originalId}`;
  return (
    <div className="border border-[var(--primary)]/40 bg-[var(--primary-light)]/40 p-3 flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2 text-[12px] text-gray-700">
        <span className="flex items-center gap-1 font-semibold"><WalletIcon className="w-3.5 h-3.5" aria-hidden="true" /> Wallet {formatQar(balance)}</span>
        <span>Bill {formatQar(total)}</span>
      </div>
      <div className="flex items-center gap-2 text-[12px] text-gray-700">
        <label htmlFor={inputId} className="!mb-0 font-medium">From the wallet</label>
        <input
          id={inputId}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          inputMode="decimal"
          aria-invalid={!valid}
          className="!w-24 !py-1 text-end"
        />
        <span className="text-gray-500">QAR (up to {max.toLocaleString('en-US')})</span>
      </div>
      {!valid && <p className="text-[11px] text-red-600" role="alert">Type an amount from 0.01 to {max.toLocaleString('en-US')}.</p>}
      {split && (
        <div className="flex flex-wrap items-center gap-2 text-[12px] text-gray-700" role="radiogroup" aria-label="How the rest is paid">
          <span>Rest {formatQar(restAmount)} paid by</span>
          {REST_METHODS.map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={rest === m}
              onClick={() => setRest(m)}
              className={`px-2.5 py-1 text-[12px] font-semibold border ${rest === m ? 'border-[var(--primary)] bg-[var(--primary)] text-white' : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'}`}
            >
              {m}
            </button>
          ))}
        </div>
      )}
      <button
        type="button"
        onClick={() => onPay(order, split ? { amount: value, rest_method: rest } : {})}
        disabled={busy || !valid}
        className="w-full py-2.5 text-[13px] font-semibold flex items-center justify-center gap-2 border border-[var(--primary)] text-[var(--primary)] bg-white hover:bg-[var(--primary-light)] transition-colors disabled:opacity-60"
      >
        <WalletIcon className="w-4 h-4" aria-hidden="true" />
        {split ? `Pay ${formatQar(value)} from wallet + ${formatQar(restAmount)} ${rest}` : `Pay ${formatQar(total)} from wallet`}
      </button>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Order detail drawer
// ─────────────────────────────────────────────────────────────
function OrderDrawer({
  order, onClose, onTogglePaid, onPayWallet, onUndoWallet, onChangeStage, onCopyMessage, canDelete, onDelete, busy,
  onCreateJobCard, onOpenJobCard, onSendFeedback,
}) {
  // The customer's wallet balance (undefined while loading, null when they have none)
  // (loaded again when the phone or the paid status changes)
  const phone = order?.customer.phone;
  const walletKey = phone ? `${phone}|${order?.status}` : null;
  const [walletFor, setWalletFor] = useState({ key: null, wallet: null });
  useEffect(() => {
    if (!phone) return undefined;
    let live = true;
    walletService.get(phone)
      .then((res) => { if (live) setWalletFor({ key: walletKey, wallet: res.data?.data?.wallet || null }); })
      .catch(() => { if (live) setWalletFor({ key: walletKey, wallet: null }); });
    return () => { live = false; };
  }, [phone, walletKey]);
  const wallet = !phone ? null : walletFor.key === walletKey ? walletFor.wallet : undefined;

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  if (!order) return null;

  const isPaid = order.status === 'paid';
  const kv = [
    ...(order.source === 'kiosk' ? [['Placed from', `Kiosk · Queue ${order.queue}`]] : []),
    ...(order.source === 'app' ? [['Placed from', `Customer app · Queue ${order.queue}`]] : []),
    ['Token number', order.tokens?.join(' · ') || order.queue || '—'],
    ['Service', serviceLabel(order)],
    ['Vehicle', order.vehicle],
    [OTHER_SERVICES_TITLE, order.extras?.length ? order.extras.join(', ') : '—'],
    ['Number Plate', order.numberPlate || '—'],
    ['Date & Time', order.time],
    ['Discount', discountLabel(order)],
    ['Payment Method', order.paymentMethod || '—'],
    ['Payment Type', order.paymentType || '—'],
    ...(couponApplies(order.discount, order.couponSerial) && order.subtotal
      ? [['Subtotal', formatQar(order.subtotal)], [`Coupon (${COUPON_RATE * 100}% off)`, `− ${formatQar(order.subtotal - order.total)}`]]
      : []),
    ['Total', formatQar(order.total)],
    ...(order.priceNote ? [['Price note (staff only)', order.priceNote]] : []),
    ...(order.notes ? [['Notes', order.notes]] : []),
  ];
  const cleanerMessage = buildCleanerMessage(order);

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/40 modal-backdrop"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Drawer */}
      <aside
        className="relative w-full max-w-[380px] bg-white h-full flex flex-col shadow-2xl animate-slide-in-right"
        role="dialog"
        aria-modal="true"
        aria-label={`Order ${order.id}`}
      >
        {/* Head */}
        <div className="flex items-start justify-between px-5 py-4 border-b border-gray-200">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[15px] font-bold text-gray-900">#{order.id}</span>
              <StatusPill status={order.status} />
            </div>
            <div className="text-[11px] text-gray-500 mt-0.5">Booked {order.bookedAt}</div>
          </div>
          <button
            onClick={onClose}
            className="btn-icon w-8 h-8 flex items-center justify-center text-gray-400 hover:text-gray-700 hover:bg-gray-100"
            aria-label="Close order details"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {/* Customer */}
          <div className="text-[10px] uppercase tracking-wide text-gray-500 font-semibold mb-2">Customer</div>
          <div className="bg-gray-50 border border-gray-100 rounded-lg p-3 flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-[var(--primary)]/10 text-[var(--primary)] font-bold text-sm flex items-center justify-center">
              {getInitial(order.customer.name)}
            </div>
            <div className="min-w-0">
              <div className="text-[13px] font-semibold text-gray-900 truncate">{order.customer.name}</div>
              <div className="text-[11px] text-gray-500">{order.customer.phone}</div>
            </div>
            <a
              href={telHref(order.customer.phone)}
              className="ml-auto w-8 h-8 rounded-full bg-[var(--primary)] text-white flex items-center justify-center shrink-0 hover:bg-[var(--primary-hover)] transition-colors"
              aria-label={`Call ${order.customer.name}`}
            >
              <Phone className="w-4 h-4" aria-hidden="true" />
            </a>
          </div>

          {/* Wash stage */}
          <div className="text-[10px] uppercase tracking-wide text-gray-500 font-semibold mt-4 mb-2">
            Queue {order.queue} · Stage
          </div>
          <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Wash stage">
            {STAGES.map((stage) => {
              const on = order.stage === stage;
              return (
                <button
                  key={stage}
                  type="button"
                  onClick={() => !on && onChangeStage(order, stage)}
                  disabled={busy}
                  aria-pressed={on}
                  className={`py-2 text-[11.5px] font-semibold border transition-colors disabled:opacity-60 ${
                    on ? 'bg-[var(--primary)] border-[var(--primary)] text-white' : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  {STAGE_META[stage].label}
                </button>
              );
            })}
          </div>
          {leftOpen(order) && (
            <p className="mt-2 px-3 py-2 text-[12px] bg-red-50 border border-red-200 text-red-800" role="note">
              Not closed: this order is from {dayText(order.date)} and is still {STAGE_META[order.stage].label}.
              It no longer shows on the queue screen. Set it to Collected (or delete it if the car never came).
            </p>
          )}

          {/* Job card: the workshop work order behind this order (tint, coating, PPF, or any order) */}
          <div className="text-[10px] uppercase tracking-wide text-gray-500 font-semibold mt-4 mb-2">Job Card</div>
          {order.jobCard ? (
            <div className="flex items-center justify-between gap-3 border border-gray-200 rounded-lg px-3 py-2">
              <div className="min-w-0">
                <div className="text-[13px] font-semibold text-gray-900">{order.jobCard.job_number}</div>
                <span className={`inline-block mt-0.5 px-2 py-0.5 rounded-full text-[10px] font-semibold ${JOB_STATUS_PILL[order.jobCard.status] || ''}`}>
                  {JOB_STATUS_LABEL[order.jobCard.status] || order.jobCard.status}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onOpenJobCard(order.jobCard.id)}
                className={`text-xs font-medium px-3 py-1.5 transition-colors ${TONE.ghost}`}
              >
                Open job card
              </button>
            </div>
          ) : order.stage !== 'collected' ? (
            <div>
              <button
                type="button"
                onClick={() => onCreateJobCard(order)}
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-[12.5px] font-semibold border border-[var(--primary)] text-[var(--primary-dark)] bg-white hover:bg-[var(--primary-light)] transition-colors disabled:opacity-60"
              >
                <Wrench className="w-3.5 h-3.5" aria-hidden="true" /> Create job card
              </button>
              <p className="mt-1.5 text-[11px] text-gray-500">
                Copies the customer, phone, plate, car and services. The order&apos;s stage then follows the job card, and Invoice and deliver closes this order.
              </p>
            </div>
          ) : (
            <p className="text-[12px] text-gray-500">No job card. This order is already collected.</p>
          )}

          {/* After-service feedback: WhatsApp request (Google review + rate us) and the rating */}
          <div className="text-[10px] uppercase tracking-wide text-gray-500 font-semibold mt-4 mb-2">Customer Feedback</div>
          <OrderFeedback order={order} onSend={onSendFeedback} busy={busy} />

          {/* Order details */}
          <div className="text-[10px] uppercase tracking-wide text-gray-500 font-semibold mt-4 mb-2">Order Details</div>
          <div>
            {kv.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 text-[12px] py-1.5 border-b border-dashed border-gray-200 last:border-0">
                <span className="text-gray-500 shrink-0">{k}</span>
                <span className="font-semibold text-gray-900 text-right">{v}</span>
              </div>
            ))}
          </div>

          <div className="text-[10px] uppercase tracking-wide text-gray-500 font-semibold mt-4 mb-2">Customer WhatsApp</div>
          <div className="space-y-2">
            <SendWhatsAppMessageButton
              order={order}
              message={buildBookingMessage(order)}
              label="Send booking token on WhatsApp"
            />
            <SendWhatsAppMessageButton
              order={order}
              message={buildStatusMessage(order)}
              label="Send service status on WhatsApp"
              disabled={busy}
            />
          </div>

          {/* Cleaner */}
          <div className="text-[10px] uppercase tracking-wide text-gray-500 font-semibold mt-4 mb-2">Cleaner Assigned</div>
          {order.cleaner ? (
            <div className="bg-gray-50 border border-gray-100 rounded-lg p-3 flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-[var(--primary)]/10 text-[var(--primary)] font-bold text-sm flex items-center justify-center">
                {getInitial(order.cleaner.name)}
              </div>
              <div className="min-w-0">
                <div className="text-[13px] font-semibold text-gray-900 truncate">{order.cleaner.name}</div>
                <div className="text-[11px] text-gray-500">{order.cleaner.phone}</div>
              </div>
              <a
                href={telHref(order.cleaner.phone)}
                className="ml-auto w-8 h-8 rounded-full bg-[var(--primary)] text-white flex items-center justify-center shrink-0 hover:bg-[var(--primary-hover)] transition-colors"
                aria-label={`Call ${order.cleaner.name}`}
              >
                <Phone className="w-4 h-4" aria-hidden="true" />
              </a>
            </div>
          ) : (
            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3 text-[11.5px] text-yellow-700">
              No cleaner assigned yet.
            </div>
          )}

          <SendReceiptButton key={order.id} order={order} />

          {/* Job sheet for the cleaner */}
          <div className="text-[10px] uppercase tracking-wide text-gray-500 font-semibold mt-4 mb-2">Send to Cleaner</div>
          <pre className="bg-gray-50 border border-gray-100 rounded-lg p-3 text-[11px] leading-relaxed text-gray-700 whitespace-pre-wrap break-words font-sans">
            {cleanerMessage}
          </pre>
          <div className="grid grid-cols-2 gap-2 mt-2">
            <button
              type="button"
              onClick={() => onCopyMessage(order)}
              className={`py-2 text-[12px] font-semibold flex items-center justify-center gap-1.5 transition-colors ${TONE.ghost}`}
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" /> Copy Job
            </button>
            <a
              href={getWhatsAppUrl(cleanerMessage, order.cleaner?.phone || '')}
              target="_blank"
              rel="noopener noreferrer"
              className="py-2 text-[12px] font-semibold flex items-center justify-center gap-1.5 bg-green-600 text-white hover:bg-green-700 transition-colors"
            >
              <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" /> WhatsApp
            </a>
          </div>
          <p className="text-[10px] text-gray-500 mt-1.5">
            {order.cleaner
              ? `WhatsApp opens a chat with ${order.cleaner.name}.`
              : 'No cleaner assigned — WhatsApp will ask who to send it to.'}
          </p>

          {canDelete && (
            <button
              type="button"
              onClick={() => onDelete([order])}
              className="w-full mt-5 py-2 text-[12px] font-semibold flex items-center justify-center gap-1.5 text-red-600 border border-red-200 hover:bg-red-50 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" /> Delete Order
            </button>
          )}
        </div>

        {/* Actions */}
        <div className="px-5 py-4 border-t border-gray-200 flex flex-col gap-2">
          {isPaid && paidFromWallet(order) ? (
            <>
              <div className="w-full py-3 text-[13px] font-semibold flex items-center justify-center gap-2 bg-green-50 text-green-700 rounded">
                <WalletIcon className="w-4 h-4" aria-hidden="true" /> {partWallet(order) ? `Paid: ${walletPaymentText(order)}` : 'Paid from wallet'}
                {wallet ? <span className="font-normal text-green-800">· balance left {formatQar(wallet.balance)}</span> : null}
              </div>
              <button
                type="button"
                onClick={() => onUndoWallet(order)}
                disabled={busy}
                className="text-[12px] text-gray-500 hover:text-gray-800 underline disabled:opacity-50"
              >
                {partWallet(order)
                  ? `Undo payment (${formatQar(walletPart(order))} goes back to the wallet, the order becomes unpaid)`
                  : 'Undo wallet payment (money goes back to the wallet)'}
              </button>
            </>
          ) : isPaid ? (
            <>
              <div className="w-full py-3 text-[13px] font-semibold flex items-center justify-center gap-2 bg-green-50 text-green-700 rounded">
                <CheckCircle className="w-4 h-4" aria-hidden="true" /> Paid{order.paidAt ? ` at ${order.paidAt}` : ''}
              </div>
              <button
                type="button"
                onClick={() => onTogglePaid(order)}
                disabled={busy}
                className="text-[12px] text-gray-500 hover:text-gray-800 underline disabled:opacity-50"
              >
                Mark as Unpaid
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => onTogglePaid(order)}
                disabled={busy}
                className={`w-full py-3 text-[13px] font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 ${TONE.green}`}
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <CheckCircle className="w-4 h-4" aria-hidden="true" />} Mark as Paid
              </button>
              {wallet && Number(wallet.balance) > 0 && Number(order.total) > 0 && (
                <WalletPay
                  key={`${order.originalId}|${wallet.balance}|${order.total}`}
                  order={order}
                  balance={Number(wallet.balance)}
                  busy={busy}
                  onPay={onPayWallet}
                />
              )}
            </>
          )}
          <a
            href={telHref(order.customer.phone)}
            className={`w-full py-3 text-[13px] font-semibold flex items-center justify-center gap-2 transition-colors ${TONE.ghost}`}
          >
            <Phone className="w-4 h-4" aria-hidden="true" /> Call Customer
          </a>
        </div>
      </aside>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Main page
// ─────────────────────────────────────────────────────────────
export default function OrdersPage() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [busyIds, setBusyIds] = useState(() => new Set()); // orders with a save in progress
  const knownOrderIds = useRef(null);
  const [activeTab, setActiveTab] = useState('all');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [toast, setToast] = useState(null);
  const [checkedIds, setCheckedIds] = useState(() => new Set());
  const [pendingDelete, setPendingDelete] = useState(null); // orders awaiting confirmation
  const [showNewOrder, setShowNewOrder] = useState(false);
  const [appointments, setAppointments] = useState([]);
  const [showAppointment, setShowAppointment] = useState(false);
  const [pendingCancel, setPendingCancel] = useState(null); // appointment awaiting confirmation
  const [deletedHistory, setDeletedHistory] = useState([]);
  const [deletedHistoryLoading, setDeletedHistoryLoading] = useState(false);
  const [deletedHistoryError, setDeletedHistoryError] = useState('');
  const [priceHistory, setPriceHistory] = useState([]);
  const [priceHistoryLoading, setPriceHistoryLoading] = useState(false);
  const [priceHistoryError, setPriceHistoryError] = useState('');
  const { hasPermission } = useAuth();
  const canDelete = hasPermission('canDeleteBookings');
  const canViewDeletionHistory = hasPermission('canManageUsers');
  const canCreate = hasPermission('canManageBookings');

  const toggleSidebar = useCallback(() => setSidebarOpen((v) => !v), []);
  const closeNewOrder = useCallback(() => setShowNewOrder(false), []);
  const closeAppointment = useCallback(() => setShowAppointment(false), []);
  const isAppointmentsTab = activeTab === 'appointments';
  const isDeletionHistoryTab = activeTab === 'deleted';
  const isPriceHistoryTab = activeTab === 'prices';

  const setBusy = useCallback((id, on) => {
    setBusyIds((prev) => {
      const next = new Set(prev);
      if (on) next.add(id); else next.delete(id);
      return next;
    });
  }, []);

  /**
   * Loads orders + appointments from the backend. `background` = the 30s
   * refresh: no spinner, and a toast when a new kiosk order arrives.
   */
  const loadData = useCallback(async ({ background = false } = {}) => {
    const [ordersResult, appointmentsResult] = await Promise.allSettled([fetchCarWashOrders(), fetchAppointments()]);

    if (ordersResult.status === 'fulfilled') {
      const list = ordersResult.value;
      if (background && knownOrderIds.current) {
        const fresh = list.filter((o) => !knownOrderIds.current.has(o.id));
        const kiosk = fresh.filter((o) => o.source === 'kiosk' || o.source === 'app');
        if (kiosk.length === 1) {
          const from = kiosk[0].source === 'app' ? 'app' : 'kiosk';
          setToast({ message: `New ${from} order — queue ${kiosk[0].queue} (${serviceLabel(kiosk[0])}, ${formatQar(kiosk[0].total)})`, type: 'success' });
        } else if (fresh.length > 0) {
          setToast({ message: `${fresh.length} new order${fresh.length === 1 ? '' : 's'} received`, type: 'success' });
        }
      }
      knownOrderIds.current = new Set(list.map((o) => o.id));
      setOrders(list);
      setLoadError(null);
    } else if (!background) {
      console.error('Error loading car wash orders:', ordersResult.reason);
      setLoadError(ordersResult.reason?.message || 'Could not load orders from the server.');
    }

    if (appointmentsResult.status === 'fulfilled') {
      setAppointments(appointmentsResult.value);
    } else if (!background) {
      console.error('Error loading appointments:', appointmentsResult.reason);
    }
    if (!background) setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') loadData({ background: true });
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [loadData]);

  const refreshNow = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setSelectedId(null);
    setCheckedIds(new Set());
    await loadData();
  }, [loadData]);

  const counts = useMemo(() => {
    const c = { all: orders.length, appointments: appointments.length, deleted: deletedHistory.length, prices: priceHistory.length };
    for (const s of STATUSES) c[s] = 0;
    for (const o of orders) c[o.status] = (c[o.status] || 0) + 1;
    return c;
  }, [orders, appointments, deletedHistory, priceHistory]);

  const visibleOrders = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders.filter((o) => {
      if (activeTab !== 'all' && o.status !== activeTab) return false;
      if (!q) return true;
      return [
        o.id, o.customer.name, o.customer.phone, serviceLabel(o), o.vehicle,
        o.numberPlate, o.discount, o.couponSerial, o.paymentMethod, o.paymentType,
      ].some((v) => (v || '').toLowerCase().includes(q));
    });
  }, [orders, activeTab, query]);

  const visibleDeletionHistory = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return deletedHistory;
    return deletedHistory.filter((entry) => [
      entry.booking_id,
      entry.old_values?.booking_number,
      entry.old_values?.passenger_name,
      entry.old_values?.Service,
      entry.old_values?.package,
      entry.new_values?.delete_reason,
      entry.actor_name,
      entry.actor_role,
    ].some((value) => String(value || '').toLowerCase().includes(q)));
  }, [deletedHistory, query]);

  const loadDeletedHistory = useCallback(async () => {
    setDeletedHistoryLoading(true);
    setDeletedHistoryError('');
    try {
      const result = await fetchDeletedBookingHistory();
      setDeletedHistory(result.results);
    } catch (error) {
      console.error('Error loading deleted booking history:', error);
      setDeletedHistoryError(error.message || 'Could not load deletion history.');
    } finally {
      setDeletedHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isDeletionHistoryTab && canViewDeletionHistory) loadDeletedHistory();
  }, [isDeletionHistoryTab, canViewDeletionHistory, loadDeletedHistory]);

  const visiblePriceHistory = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return priceHistory;
    return priceHistory.filter((entry) => [
      entry.booking_id,
      entry.old_values?.booking_number,
      entry.old_values?.passenger_name,
      entry.old_values?.car_number,
      entry.new_values?.price_note,
      entry.actor_name,
      entry.actor_role,
    ].some((value) => String(value || '').toLowerCase().includes(q)));
  }, [priceHistory, query]);

  const loadPriceHistory = useCallback(async () => {
    setPriceHistoryLoading(true);
    setPriceHistoryError('');
    try {
      const result = await fetchPriceChangeHistory();
      setPriceHistory(result.results);
    } catch (error) {
      console.error('Error loading price change history:', error);
      setPriceHistoryError(error.message || 'Could not load the price change history.');
    } finally {
      setPriceHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isPriceHistoryTab && canViewDeletionHistory) loadPriceHistory();
  }, [isPriceHistoryTab, canViewDeletionHistory, loadPriceHistory]);

  // Page of the table. It goes back to page 1 whenever the tab or search
  // changes (kept with its tab + search, so no effect is needed).
  const pageKey = `${activeTab}|${query}`;
  const [pageState, setPageState] = useState({ key: '', n: 1 });
  const pageCount = Math.max(1, Math.ceil(visibleOrders.length / ROWS_PER_PAGE));
  const currentPage = Math.min(pageState.key === pageKey ? pageState.n : 1, pageCount);
  const pageOrders = useMemo(
    () => visibleOrders.slice((currentPage - 1) * ROWS_PER_PAGE, currentPage * ROWS_PER_PAGE),
    [visibleOrders, currentPage],
  );
  const tableRef = useRef(null);
  const goToPage = (n) => {
    setPageState({ key: pageKey, n });
    if (tableRef.current) tableRef.current.scrollTop = 0;
  };

  const visibleAppointments = useMemo(() => {
    const q = query.trim().toLowerCase();
    return appointments
      .filter((a) => !q || [a.id, a.type, a.customer.name, a.customer.phone, a.notes]
        .some((v) => (v || '').toLowerCase().includes(q)))
      .sort(byDateTime);
  }, [appointments, query]);

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedId) || null,
    [orders, selectedId]
  );

  const checkedOrders = useMemo(
    () => orders.filter((o) => checkedIds.has(o.id)),
    [orders, checkedIds]
  );
  const allVisibleChecked = pageOrders.length > 0 && pageOrders.every((o) => checkedIds.has(o.id));

  const toggleChecked = useCallback((id) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);

  const toggleAllVisible = useCallback(() => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleChecked) pageOrders.forEach((o) => next.delete(o.id));
      else pageOrders.forEach((o) => next.add(o.id));
      return next;
    });
  }, [allVisibleChecked, pageOrders]);

  const handleCopyMessage = useCallback(async (list) => {
    const items = Array.isArray(list) ? list : [list];
    if (items.length === 0) return;
    const text = items.map(buildCleanerMessage).join('\n\n────────────\n\n');
    const ok = await copyText(text);
    setToast(ok
      ? { message: items.length === 1 ? `Job #${items[0].id} copied — paste it to the cleaner` : `${items.length} jobs copied — paste them to the cleaner`, type: 'success' }
      : { message: 'Could not copy — please copy it manually.', type: 'error' });
  }, []);

  const handleShareSelected = useCallback(() => {
    if (checkedOrders.length === 0) return;
    const text = checkedOrders.map(buildCleanerMessage).join('\n\n────────────\n\n');
    window.open(getWhatsAppUrl(text), '_blank', 'noopener,noreferrer');
  }, [checkedOrders]);

  // Every action below saves to the backend (utils/carWashApi.js).
  const confirmDelete = useCallback(async (reason) => {
    const list = pendingDelete || [];
    if (list.length === 0 || !canDelete) return;
    const deleted = [];
    let lastError = null;
    for (const order of list) {
      try {
        await deleteOrder(order, reason);
        deleted.push(order.id);
      } catch (error) {
        console.error(`Error deleting order #${order.id}:`, error);
        lastError = error;
      }
    }
    if (deleted.length > 0) {
      setOrders((prev) => prev.filter((o) => !deleted.includes(o.id)));
      setCheckedIds((prev) => {
        const next = new Set(prev);
        deleted.forEach((id) => next.delete(id));
        return next;
      });
      if (deleted.includes(selectedId)) setSelectedId(null);
    }
    setPendingDelete(null);
    if (!lastError) {
      setToast({ message: deleted.length === 1 ? `Order #${deleted[0]} deleted` : `${deleted.length} orders deleted`, type: 'success' });
    } else {
      setToast({ message: `${list.length - deleted.length} of ${list.length} order(s) could not be deleted: ${lastError.message || 'server error'}`, type: 'error' });
    }
  }, [pendingDelete, canDelete, selectedId]);

  // New order: saved on the server first; throws so the form keeps the data and shows why.
  // Wallet: the order is saved unpaid, then paid from the wallet on the server.
  // More than one car (values.moreCars): each car is its own order, with its own
  // booking number, plate, tokens and status, so the queue counts every car.
  const handleCreateOrder = useCallback(async (input) => {
    const { moreCars = [], ...values } = input;
    const count = 1 + moreCars.length;
    const carNote = (v, n) => (count > 1 ? { ...v, notes: [v.notes, `Car ${n} of ${count} (same customer)`].filter(Boolean).join(' · ') } : v);
    const byWallet = values.paymentMethod === WALLET_METHOD;
    const unpaidFirst = (v) => (byWallet ? { ...v, paymentMethod: '', paymentType: '', paymentStatus: 'unpaid' } : v);
    let created = await createCarWashOrder(unpaidFirst(carNote(values, 1)));
    let walletNote = '';
    let walletError = '';
    if (byWallet && created) {
      try {
        // Wallet short of the total: the balance from the wallet, the rest by Cash / Card
        const split = values.walletAmount !== undefined ? { amount: values.walletAmount, rest_method: values.walletRest } : {};
        const res = await walletService.payOrder(created.originalId, split);
        const paid = res.data?.data || {};
        created = paid.rest > 0
          ? { ...created, status: 'paid', paymentMethod: paid.rest_method, walletPaid: paid.paid, hasPaymentStatus: true }
          : { ...created, status: 'paid', paymentMethod: WALLET_METHOD, walletPaid: paid.paid, hasPaymentStatus: true };
        walletNote = paid.rest > 0
          ? ` and paid: ${formatQar(paid.paid)} from the wallet + ${formatQar(paid.rest)} ${paid.rest_method} · balance left ${formatQar(paid.wallet?.balance)}`
          : ` and paid from the wallet · balance left ${formatQar(paid.wallet?.balance)}`;
      } catch (error) {
        walletError = `#${created.id}: ${error.message || 'server error'}`;
      }
    }

    // The other cars: same customer, date, discount and payment; each its own order.
    // (A coupon serial is used once, on car 1 only.)
    const others = [];
    let carError = '';
    for (const [i, car] of moreCars.entries()) {
      const v = carNote({
        ...values,
        ...car,
        walletAmount: undefined,
        walletRest: undefined,
        discount: values.discount === 'Coupon' ? '' : values.discount,
        couponSerial: '',
      }, i + 2);
      let order;
      try {
        order = await createCarWashOrder(unpaidFirst(v));
      } catch (error) {
        // Car 1 (and any before this one) are saved: don't keep the form, or a retry would save them twice.
        carError = `Car ${i + 2} (plate ${car.numberPlate}) was NOT saved: ${error.message || 'server error'}. Add it as a new order.`;
        break;
      }
      if (byWallet && order) {
        try {
          const res = await walletService.payOrder(order.originalId, {});
          const paid = res.data?.data || {};
          order = { ...order, status: 'paid', paymentMethod: WALLET_METHOD, walletPaid: paid.paid, hasPaymentStatus: true };
          walletNote = ` and paid from the wallet · balance left ${formatQar(paid.wallet?.balance)}`;
        } catch (error) {
          walletError = [walletError, `#${order.id}: ${error.message || 'server error'}`].filter(Boolean).join('; ');
        }
      }
      if (order) others.push(order);
    }

    const saved = [created, ...others].filter(Boolean);
    if (saved.length === count) {
      const ids = new Set(saved.map((o) => o.id));
      setOrders((prev) => [...[...saved].reverse(), ...prev.filter((o) => !ids.has(o.id))]);
    } else {
      await loadData();
    }
    setShowNewOrder(false);
    setActiveTab('all');
    setQuery('');
    // Open the new order, so staff can send the customer their receipt straight away.
    if (created) setSelectedId(created.id);
    const numbers = saved.map((o) => `#${o.id}`).join(', ');
    if (carError) {
      setToast({ message: `Saved ${numbers || 'car 1'}. ${carError}`, type: 'error' });
    } else if (walletError) {
      setToast({ message: `Order${saved.length > 1 ? 's' : ''} ${numbers} saved but NOT paid from the wallet: ${walletError}`, type: 'error' });
    } else if (count > 1) {
      setToast({ message: `${count} orders for ${values.customerName} saved: ${numbers}${walletNote}`, type: 'success' });
    } else {
      setToast({ message: `Order${created ? ` #${created.id}` : ''} for ${values.customerName} saved${walletNote}`, type: 'success' });
    }
  }, [loadData]);

  // Payment method / type changed from the table: shown at once, undone if the save fails.
  const updateOrderField = useCallback(async (order, field, value, label) => {
    const previous = order[field];
    setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, [field]: value } : o)));
    setBusy(order.id, true);
    let saved = false;
    try {
      await saveOrderField(order, field, value);
      setToast({ message: `#${order.id} ${label}: ${field === 'total' ? formatQar(value) : value}`, type: 'success' });
      saved = true;
    } catch (error) {
      console.error(`Error updating ${field} for #${order.id}:`, error);
      setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, [field]: previous } : o)));
      setToast({ message: `Could not save the ${label} for #${order.id}: ${error.message || 'server error'}`, type: 'error' });
    } finally {
      setBusy(order.id, false);
    }
    return saved;
  }, [setBusy]);

  // Final price edited with a reason; shown at once, undone if the save fails.
  const updatePrice = useCallback(async (order, total, note) => {
    const previous = { total: order.total, priceNote: order.priceNote };
    setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, total, priceNote: note } : o)));
    setBusy(order.id, true);
    try {
      await saveOrderPrice(order, total, note);
      setToast({ message: `#${order.id} final price: ${formatQar(total)}`, type: 'success' });
      return true;
    } catch (error) {
      console.error(`Error updating the price for #${order.id}:`, error);
      setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, ...previous } : o)));
      setToast({ message: `Could not save the price for #${order.id}: ${error.message || 'server error'}`, type: 'error' });
      return false;
    } finally {
      setBusy(order.id, false);
    }
  }, [setBusy]);

  // Future appointment (saved as a booking with Service = 'appointment').
  const handleCreateAppointment = useCallback(async (values) => {
    const created = await createAppointment(values);
    if (created) setAppointments((prev) => [...prev, created]);
    else await loadData();
    setShowAppointment(false);
    setActiveTab('appointments');
    setQuery('');
    setToast({ message: `${values.type} appointment booked for ${values.customerName} — ${formatDay(values.date)}, ${formatTime(values.time)}`, type: 'success' });
  }, [loadData]);

  const confirmCancelAppointment = useCallback(async () => {
    const appointment = pendingCancel;
    if (!appointment) return;
    try {
      await cancelAppointment(appointment);
      setAppointments((prev) => prev.filter((a) => a.id !== appointment.id));
      setToast({ message: `Appointment for ${appointment.customer.name} cancelled`, type: 'success' });
    } catch (error) {
      console.error('Error cancelling appointment:', error);
      setToast({ message: `Could not cancel the appointment: ${error.message || 'server error'}`, type: 'error' });
    }
  }, [pendingCancel]);

  // Wash stage: shown at once (and on the queue screen after its next refresh), undone if the save fails.
  // The job card opened over this page (from an order's badge or its details)
  const [jobCardOpenId, setJobCardOpenId] = useState(null);

  /** "Create job card": made from the order on the server (or a hand-made one for the car is linked). */
  const createJobCard = useCallback(async (order) => {
    if (busyIds.has(order.id)) return;
    setBusy(order.id, true);
    try {
      const res = await jobCardService.fromOrder(order.originalId);
      const job = res.data?.data;
      const jobCard = { id: job.id, job_number: job.job_number, status: job.status };
      setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, jobCard } : o)));
      setToast({ message: res.data?.message || `Job card ${job.job_number} created`, type: 'success' });
      setJobCardOpenId(job.id);
    } catch (error) {
      console.error(`Create job card for #${order.id} error:`, error);
      const existing = error?.data?.job_card_id || error?.response?.data?.job_card_id;
      setToast({ message: error.message || 'Could not create the job card.', type: 'error' });
      if (existing) setJobCardOpenId(existing);
    } finally {
      setBusy(order.id, false);
    }
  }, [busyIds, setBusy]);

  const sendFeedback = useCallback(async (order) => {
    if (busyIds.has(order.id)) return;
    if (order.feedback?.status === 'sent' && !window.confirm('This customer already got the feedback request. Send it again?')) return;
    setBusy(order.id, true);
    try {
      const res = await feedbackService.send(order.originalId);
      const feedback = res.data?.data || null;
      setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, feedback } : o)));
      setToast({ message: res.data?.message || 'Feedback request sent', type: 'success' });
    } catch (error) {
      console.error(`Send feedback request for #${order.id} error:`, error);
      setToast({ message: error.message || 'Could not send the feedback request.', type: 'error' });
    } finally {
      setBusy(order.id, false);
    }
  }, [busyIds, setBusy]);

  const changeStage = useCallback(async (order, stage) => {
    if (busyIds.has(order.id) || order.stage === stage) return;
    setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, stage, hasPaymentStatus: true } : o)));
    setBusy(order.id, true);
    try {
      await setOrderStage(order, stage);
      setSelectedId(order.id);
      setToast({ message: `${order.queue} is now ${STAGE_META[stage].label} — open WhatsApp in the order details to notify the customer`, type: 'success' });
    } catch (error) {
      console.error(`Error updating stage for #${order.id}:`, error);
      setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, stage: order.stage } : o)));
      setToast({ message: `Could not move ${order.queue} to ${STAGE_META[stage].label}: ${error.message || 'server error'}`, type: 'error' });
    } finally {
      setBusy(order.id, false);
    }
  }, [busyIds, setBusy]);

  const togglePaid = useCallback(async (order) => {
    if (busyIds.has(order.id)) return;
    const next = order.status === 'paid' ? 'unpaid' : 'paid';
    const changes = { status: next, paidAt: next === 'paid' ? timeNow() : undefined };
    setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, ...changes } : o)));
    setBusy(order.id, true);
    try {
      await setOrderPaymentStatus(order, next);
      setToast({ message: `#${order.id} marked as ${STATUS_META[next].label}`, type: 'success' });
    } catch (error) {
      console.error(`Error updating status for #${order.id}:`, error);
      setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, status: order.status, paidAt: order.paidAt } : o)));
      setToast({ message: `Could not mark #${order.id} as ${STATUS_META[next].label}: ${error.message || 'server error'}`, type: 'error' });
    } finally {
      setBusy(order.id, false);
    }
  }, [busyIds, setBusy]);

  // Pay from the customer's wallet: the whole order, or { amount, rest_method } with the
  // rest by Cash / Card (the server takes the balance and marks it paid together)
  const payWithWallet = useCallback(async (order, split = {}) => {
    if (busyIds.has(order.id)) return;
    setBusy(order.id, true);
    try {
      const res = await walletService.payOrder(order.originalId, split);
      const left = res.data?.data?.wallet?.balance;
      const rest = res.data?.data?.rest;
      const paidNow = res.data?.data || {};
      setOrders((prev) => prev.map((o) => (o.id === order.id
        ? (rest > 0
          ? { ...o, status: 'paid', paymentMethod: paidNow.rest_method, paymentType: '', walletPaid: paidNow.paid, hasPaymentStatus: true }
          : { ...o, status: 'paid', paymentMethod: WALLET_METHOD, paymentType: '', walletPaid: paidNow.paid, hasPaymentStatus: true })
        : o)));
      const how = rest > 0 ? `paid: ${formatQar(res.data.data.paid)} from the wallet + ${formatQar(rest)} ${res.data.data.rest_method}` : 'paid from the wallet';
      setToast({ message: `#${order.id} ${how}${left !== undefined ? ` · balance left ${formatQar(left)}` : ''}`, type: 'success' });
    } catch (error) {
      setToast({ message: `Could not pay #${order.id} from the wallet: ${error.message || 'server error'}`, type: 'error' });
    } finally {
      setBusy(order.id, false);
    }
  }, [busyIds, setBusy]);

  const undoWalletPayment = useCallback(async (order) => {
    if (busyIds.has(order.id)) return;
    setBusy(order.id, true);
    try {
      const res = await walletService.undoPayment(order.originalId);
      const returned = res.data?.data?.returned;
      setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, status: 'unpaid', paymentMethod: '', walletPaid: 0, paidAt: undefined } : o)));
      setToast({ message: `#${order.id} is unpaid again · ${formatQar(returned ?? walletPart(order))} returned to the wallet`, type: 'success' });
    } catch (error) {
      setToast({ message: `Could not undo the wallet payment of #${order.id}: ${error.message || 'server error'}`, type: 'error' });
    } finally {
      setBusy(order.id, false);
    }
  }, [busyIds, setBusy]);

  return (
    <div className="flex min-h-screen bg-gray-50 overflow-x-hidden">
      <Sidebar isOpen={sidebarOpen} toggleSidebar={toggleSidebar} />

      {sidebarOpen && (
        <div className="fixed inset-0 bg-black/50 z-40 lg:hidden" onClick={toggleSidebar} aria-hidden="true" />
      )}

      <div className="flex-1 flex flex-col min-h-screen lg:ml-[240px] w-full lg:w-auto overflow-x-hidden">
        <div className="px-4 md:px-6 pt-4 md:pt-6">
          <Header title="Car Wash Orders" toggleSidebar={toggleSidebar} />
        </div>

        <main className="flex-1 px-4 md:px-6 pb-6 overflow-x-hidden">
          <div>
            <div className="bg-white rounded-xl shadow-sm border border-gray-100">
              {/* Panel header */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-5 py-4 border-b border-gray-100">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-[var(--primary)]/10 flex items-center justify-center shrink-0">
                    <Droplets className="w-5 h-5 text-[var(--primary)]" aria-hidden="true" />
                  </div>
                  <div>
                    <h1 className="text-base font-semibold text-gray-900">Orders</h1>
                    <p className="text-xs text-gray-500">Enter each customer at the center and track who has paid</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[180px] sm:flex-none">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" aria-hidden="true" />
                    <input
                      type="text"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Search order, customer, phone…"
                      className="pl-9 pr-3 py-2 text-sm w-full sm:w-[240px] border border-gray-300"
                      aria-label="Search orders"
                    />
                  </div>
                  <button
                    onClick={refreshNow}
                    disabled={loading}
                    className="flex items-center gap-1.5 px-3 py-2 border border-gray-300 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors whitespace-nowrap disabled:opacity-60"
                    title="Load the latest orders from the server"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" /> Refresh
                  </button>
                  {canCreate && (
                    <button
                      onClick={() => setShowAppointment(true)}
                      className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap bg-white text-[var(--primary)] border border-[var(--primary)] hover:bg-[var(--primary-light)]"
                    >
                      <CalendarPlus className="w-4 h-4" aria-hidden="true" /> Take Appointment
                    </button>
                  )}
                  {canCreate && (
                    <button
                      onClick={() => setShowNewOrder(true)}
                      className={`flex items-center gap-1.5 px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${TONE.primary}`}
                    >
                      <Plus className="w-4 h-4" aria-hidden="true" /> New Order
                    </button>
                  )}
                </div>
              </div>

              {/* Tabs */}
              <div className="flex gap-2 px-5 pt-4 pb-1 overflow-x-auto">
                {TABS.filter((tab) => !SUPER_ADMIN_TABS.includes(tab.key) || canViewDeletionHistory).map((tab) => {
                  const active = activeTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      onClick={() => setActiveTab(tab.key)}
                      className={`text-xs font-medium px-3.5 py-1.5 rounded-full whitespace-nowrap border transition-colors ${
                        active
                          ? 'bg-[var(--primary)] text-white border-[var(--primary)]'
                          : 'bg-white text-gray-600 border-gray-300 hover:border-gray-400'
                      }`}
                      aria-pressed={active}
                    >
                      {tab.label} <span className={active ? 'opacity-80' : 'text-gray-400'}>{counts[tab.key] ?? 0}</span>
                    </button>
                  );
                })}
              </div>

              {/* Bulk actions */}
              {!isAppointmentsTab && checkedOrders.length > 0 && (
                <div className="mx-5 mt-3 px-3 py-2 flex flex-wrap items-center gap-2 bg-[var(--primary)]/5 border border-[var(--primary)]/20 text-sm">
                  <span className="font-medium text-gray-800 mr-auto">{checkedOrders.length} selected</span>
                  <button
                    onClick={() => handleCopyMessage(checkedOrders)}
                    className={`text-xs font-medium px-3 py-1.5 flex items-center gap-1.5 ${TONE.ghost}`}
                  >
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" /> Copy Jobs
                  </button>
                  <button
                    onClick={handleShareSelected}
                    className="text-xs font-medium px-3 py-1.5 flex items-center gap-1.5 bg-green-600 text-white hover:bg-green-700"
                  >
                    <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" /> WhatsApp
                  </button>
                  {canDelete && (
                    <button
                      onClick={() => setPendingDelete(checkedOrders)}
                      className="text-xs font-medium px-3 py-1.5 flex items-center gap-1.5 text-red-600 bg-white border border-red-200 hover:bg-red-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" /> Delete
                    </button>
                  )}
                  <button
                    onClick={() => setCheckedIds(new Set())}
                    className="text-xs text-gray-500 hover:text-gray-800 px-2"
                  >
                    Clear
                  </button>
                </div>
              )}

              {loadError && (
                <div className="mx-5 mt-3 px-3 py-2 flex flex-wrap items-center gap-2 text-sm bg-red-50 border border-red-200 text-red-700" role="alert">
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="mr-auto">Could not load orders from the server: {loadError}</span>
                  <button onClick={refreshNow} className="text-xs font-semibold underline">Try again</button>
                </div>
              )}

              {/* Table */}
              <div className="p-4 sm:p-5">
                {isPriceHistoryTab ? (
                  <div className="overflow-x-auto border border-gray-200 rounded-lg">
                    <div className="flex items-center justify-between gap-3 px-4 py-3 bg-gray-50 border-b border-gray-200">
                      <p className="text-xs text-gray-600">
                        Most recent {priceHistory.length} price changes, with the reason staff gave. Only you (Super Admin) can see this list.
                      </p>
                      <button
                        type="button"
                        onClick={loadPriceHistory}
                        disabled={priceHistoryLoading}
                        className={`text-xs font-medium px-3 py-1.5 disabled:opacity-60 ${TONE.ghost}`}
                      >
                        {priceHistoryLoading ? 'Loading…' : 'Refresh'}
                      </button>
                    </div>
                    {priceHistoryError ? (
                      <div className="p-5 text-sm text-red-700" role="alert">
                        {priceHistoryError}
                      </div>
                    ) : (
                      <table className="w-full border-collapse min-w-[860px]">
                        <thead>
                          <tr>
                            {['Order', 'Customer', 'Old price', 'New price', 'Reason', 'Changed by', 'Changed at'].map((heading) => (
                              <th key={heading} className="text-left text-[10px] uppercase tracking-wide text-gray-500 font-semibold bg-white px-3.5 py-2.5 border-b border-gray-200 whitespace-nowrap">
                                {heading}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {visiblePriceHistory.map((entry) => {
                            const before = entry.old_values || {};
                            const after = entry.new_values || {};
                            const changedAt = entry.created_at ? new Date(entry.created_at) : null;
                            return (
                              <tr key={entry.id} className="border-b border-gray-100 last:border-0 align-top">
                                <td className="px-3.5 py-3 text-sm font-semibold text-gray-900 whitespace-nowrap">
                                  #{before.booking_number || entry.booking_id}
                                </td>
                                <td className="px-3.5 py-3 text-sm text-gray-700">
                                  {before.passenger_name || '—'}
                                  {before.car_number && <span className="block text-[11px] text-gray-500">Plate {before.car_number}</span>}
                                </td>
                                <td className="px-3.5 py-3 text-sm text-gray-500 whitespace-nowrap line-through">
                                  {before.price != null && before.price !== '' ? formatQar(before.price) : '—'}
                                </td>
                                <td className="px-3.5 py-3 text-sm font-semibold text-gray-900 whitespace-nowrap">
                                  {after.price != null && after.price !== '' ? formatQar(after.price) : '—'}
                                </td>
                                <td className="px-3.5 py-3 text-sm text-gray-700 max-w-[260px]">
                                  {after.price_note || <span className="text-gray-400">No reason given</span>}
                                </td>
                                <td className="px-3.5 py-3 text-sm text-gray-700 whitespace-nowrap">
                                  {[entry.actor_name, entry.actor_role].filter(Boolean).join(' · ') || '—'}
                                </td>
                                <td className="px-3.5 py-3 text-sm text-gray-700 whitespace-nowrap">
                                  {changedAt && !Number.isNaN(changedAt.getTime()) ? changedAt.toLocaleString() : entry.created_at || '—'}
                                </td>
                              </tr>
                            );
                          })}
                          {!priceHistoryLoading && visiblePriceHistory.length === 0 && (
                            <tr>
                              <td colSpan={7} className="px-4 py-10 text-center text-sm text-gray-500">
                                {priceHistory.length ? 'No price changes match your search.' : 'No price changes recorded yet.'}
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    )}
                  </div>
                ) : isDeletionHistoryTab ? (
                  <div className="overflow-x-auto border border-gray-200 rounded-lg">
                    <div className="flex items-center justify-between gap-3 px-4 py-3 bg-gray-50 border-b border-gray-200">
                      <p className="text-xs text-gray-600">
                        Most recent {deletedHistory.length} booking deletions. The log records who deleted each order and when.
                      </p>
                      <button
                        type="button"
                        onClick={loadDeletedHistory}
                        disabled={deletedHistoryLoading}
                        className={`text-xs font-medium px-3 py-1.5 disabled:opacity-60 ${TONE.ghost}`}
                      >
                        {deletedHistoryLoading ? 'Loading…' : 'Refresh'}
                      </button>
                    </div>
                    {deletedHistoryError ? (
                      <div className="p-5 text-sm text-red-700" role="alert">
                        {deletedHistoryError}
                      </div>
                    ) : (
                      <table className="w-full border-collapse min-w-[760px]">
                        <thead>
                          <tr>
                            {['Order', 'Customer', 'Service', 'Final price', 'Reason', 'Deleted by', 'Deleted at'].map((heading) => (
                              <th key={heading} className="text-left text-[10px] uppercase tracking-wide text-gray-500 font-semibold bg-white px-3.5 py-2.5 border-b border-gray-200 whitespace-nowrap">
                                {heading}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {visibleDeletionHistory.map((entry) => {
                            const deleted = entry.old_values || {};
                            const deletedAt = entry.created_at ? new Date(entry.created_at) : null;
                            return (
                              <tr key={entry.id} className="border-b border-gray-100 last:border-0">
                                <td className="px-3.5 py-3 text-sm font-semibold text-gray-900 whitespace-nowrap">
                                  #{deleted.booking_number || entry.booking_id}
                                </td>
                                <td className="px-3.5 py-3 text-sm text-gray-700">
                                  {deleted.passenger_name || '—'}
                                </td>
                                <td className="px-3.5 py-3 text-sm text-gray-700">
                                  {[deleted.Service, deleted.package].filter(Boolean).join(' · ') || '—'}
                                </td>
                                <td className="px-3.5 py-3 text-sm text-gray-700 whitespace-nowrap">
                                  {deleted.price != null && deleted.price !== '' ? formatQar(deleted.price) : '—'}
                                </td>
                                <td className="px-3.5 py-3 text-sm text-gray-700 max-w-[260px]">
                                  {entry.new_values?.delete_reason || <span className="text-gray-400">No reason given</span>}
                                </td>
                                <td className="px-3.5 py-3 text-sm text-gray-700 whitespace-nowrap">
                                  {[entry.actor_name, entry.actor_role].filter(Boolean).join(' · ') || '—'}
                                </td>
                                <td className="px-3.5 py-3 text-sm text-gray-700 whitespace-nowrap">
                                  {deletedAt && !Number.isNaN(deletedAt.getTime()) ? deletedAt.toLocaleString() : entry.created_at || '—'}
                                </td>
                              </tr>
                            );
                          })}
                          {!deletedHistoryLoading && visibleDeletionHistory.length === 0 && (
                            <tr>
                              <td colSpan={7} className="px-4 py-10 text-center text-sm text-gray-500">
                                {deletedHistory.length ? 'No deletions match your search.' : 'No booking deletions recorded yet.'}
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    )}
                  </div>
                ) : isAppointmentsTab ? (
                  <div className="overflow-x-auto border border-gray-200 rounded-lg">
                    <table className="w-full border-collapse min-w-[860px]">
                      <thead>
                        <tr>
                          {['Appointment', 'Customer', 'Date', 'Time', 'Notes', ''].map((h, i) => (
                            <th
                              key={i}
                              className="text-left text-[10px] uppercase tracking-wide text-gray-500 font-semibold bg-gray-50 px-3.5 py-2.5 border-b border-gray-200 whitespace-nowrap"
                            >
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {visibleAppointments.map((a) => (
                          <tr key={a.id} className="hover:bg-gray-50 border-b border-gray-100 last:border-0">
                            <td className="px-3.5 py-3 whitespace-nowrap">
                              <span className={`inline-flex px-3 py-1 rounded-full text-xs font-semibold ${APPOINTMENT_PILL[a.type] || 'bg-gray-100 text-gray-700'}`}>
                                {a.type}
                              </span>
                              <div className="text-[11px] text-gray-400 mt-1">#{a.id}</div>
                            </td>
                            <td className="px-3.5 py-3">
                              <div className="text-sm font-medium text-gray-900 whitespace-nowrap">{a.customer.name}</div>
                              <div className="text-[11px] text-gray-500 whitespace-nowrap">{a.customer.phone}</div>
                            </td>
                            <td className="px-3.5 py-3 text-sm text-gray-700 whitespace-nowrap">{formatDay(a.date)}</td>
                            <td className="px-3.5 py-3 text-sm font-medium text-gray-900 whitespace-nowrap">{formatTime(a.time)}</td>
                            <td className="px-3.5 py-3 text-sm text-gray-600">
                              <div className="max-w-[280px] truncate" title={a.notes}>{a.notes || '—'}</div>
                            </td>
                            <td className="px-3.5 py-3 text-right whitespace-nowrap">
                              <a
                                href={telHref(a.customer.phone)}
                                className={`inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 mr-1.5 align-middle transition-colors ${TONE.ghost}`}
                                aria-label={`Call ${a.customer.name}`}
                              >
                                <Phone className="w-3.5 h-3.5" aria-hidden="true" /> Call
                              </a>
                              {canCreate && (
                                <button
                                  onClick={() => setPendingCancel(a)}
                                  className="text-xs font-medium px-3 py-1.5 align-middle text-red-600 bg-white border border-red-200 hover:bg-red-50 transition-colors"
                                >
                                  Cancel
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>

                    {visibleAppointments.length === 0 && (
                      <div className="text-center py-14 text-gray-500">
                        <CalendarDays className="w-10 h-10 mx-auto mb-3 text-gray-300" aria-hidden="true" />
                        <p className="text-sm">{loading ? 'Loading appointments…' : `No appointments${query.trim() ? ' match your search' : ' booked yet'}`}</p>
                      </div>
                    )}
                  </div>
                ) : (
                <div ref={tableRef} className="overflow-auto max-h-[70vh] border border-gray-200 rounded-lg">
                  <table className="w-full border-collapse min-w-[1440px]">
                    <thead>
                      <tr>
                        <th className="sticky top-0 z-10 bg-gray-50 pl-3.5 pr-1 py-2.5 border-b border-gray-200 w-8">
                          <input
                            type="checkbox"
                            checked={allVisibleChecked}
                            onChange={toggleAllVisible}
                            className="w-4 h-4 accent-[var(--primary)]"
                            aria-label="Select all orders on this page"
                          />
                        </th>
                        {['Order', 'Customer', 'Service', 'Number Plate', 'Stage', 'Discount', 'Payment Method', 'Payment Type', 'Total', 'Time', 'Status', ''].map((h, i) => (
                          <th
                            key={i}
                            className="sticky top-0 z-10 text-left text-[10px] uppercase tracking-wide text-gray-500 font-semibold bg-gray-50 px-3.5 py-2.5 border-b border-gray-200 whitespace-nowrap"
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {pageOrders.map((o) => (
                        <tr
                          key={o.id}
                          onClick={() => setSelectedId(o.id)}
                          className="cursor-pointer hover:bg-gray-50 border-b border-gray-100 last:border-0"
                        >
                          <td className="pl-3.5 pr-1 py-3" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              checked={checkedIds.has(o.id)}
                              onChange={() => toggleChecked(o.id)}
                              className="w-4 h-4 accent-[var(--primary)]"
                              aria-label={`Select order ${o.id}`}
                            />
                          </td>
                          <td className="px-3.5 py-3 text-sm font-semibold text-gray-900 whitespace-nowrap">
                            #{o.id}
                            {o.source !== 'kiosk' && o.source !== 'app' && o.stage !== 'collected' && (
                              <span className="block text-[11px] font-medium text-gray-400 mt-0.5">Queue {o.queue}</span>
                            )}
                            {o.source === 'kiosk' && (
                              <span className="block mt-1 w-fit px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--primary-light)] text-[var(--primary-dark)]">
                                Kiosk · {o.queue}
                              </span>
                            )}
                            {o.source === 'app' && (
                              <span className="block mt-1 w-fit px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-50 text-sky-700">
                                App · {o.queue}
                              </span>
                            )}
                            {o.jobCard && (
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); setJobCardOpenId(o.jobCard.id); }}
                                className={`flex items-center gap-1 mt-1 w-fit px-2 py-0.5 rounded-full text-[10px] font-semibold hover:underline ${JOB_STATUS_PILL[o.jobCard.status] || 'bg-gray-100 text-gray-700'}`}
                                title={`Job card ${o.jobCard.job_number}: ${JOB_STATUS_LABEL[o.jobCard.status] || o.jobCard.status}. Click to open.`}
                              >
                                <Wrench className="w-2.5 h-2.5" aria-hidden="true" /> {o.jobCard.job_number} · {JOB_STATUS_LABEL[o.jobCard.status] || o.jobCard.status}
                              </button>
                            )}
                          </td>
                          <td className="px-3.5 py-3">
                            <div className="text-sm font-medium text-gray-900 whitespace-nowrap">{o.customer.name}</div>
                            <div className="text-[11px] text-gray-500 whitespace-nowrap">{o.customer.phone}</div>
                          </td>
                          <td className="px-3.5 py-3 text-sm text-gray-700">
                            <div className="max-w-[240px] truncate" title={`${serviceLabel(o)} · ${o.vehicle}`}>
                              {serviceLabel(o)} <span className="text-gray-400">· {o.vehicle}</span>
                            </div>
                            {o.extras?.length > 0 && (
                              <div className="text-[11px] text-gray-500 max-w-[240px] truncate" title={o.extras.join(', ')}>
                                + {o.extras.join(', ')}
                              </div>
                            )}
                          </td>
                          <td className="px-3.5 py-3 text-sm text-gray-700 whitespace-nowrap font-medium">{o.numberPlate || '—'}</td>
                          <td className="px-3.5 py-3" onClick={(e) => e.stopPropagation()}>
                            <select
                              value={o.stage}
                              onChange={(e) => changeStage(o, e.target.value)}
                              disabled={busyIds.has(o.id)}
                              className="text-[13px] font-semibold min-w-[112px]"
                              style={{ paddingTop: 4, paddingBottom: 4, ...STAGE_META[o.stage].select }}
                              aria-label={`Stage for order ${o.id}`}
                            >
                              {STAGES.map((stage) => <option key={stage} value={stage}>{STAGE_META[stage].label}</option>)}
                            </select>
                            {leftOpen(o) && (
                              <span className="block mt-1 w-fit px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-100 text-red-700 whitespace-nowrap" title="This order is from an earlier day and was never closed. It no longer shows on the queue screen. Set it to Collected.">
                                Not closed · from {dayText(o.date)}
                              </span>
                            )}
                          </td>
                          <td className="px-3.5 py-3 text-sm text-gray-700 whitespace-nowrap">{discountLabel(o)}</td>
                          <td className="px-3.5 py-3" onClick={(e) => e.stopPropagation()}>
                            {paidFromWallet(o) ? (
                              <span className="inline-flex items-center gap-1 text-[13px] font-medium text-[var(--primary)]" title={partWallet(o) ? `${walletPaymentText(o)}. Undo it in the order details.` : "Paid from the customer's wallet. Undo it in the order details."}>
                                <WalletIcon className="w-3.5 h-3.5" aria-hidden="true" /> {partWallet(o) ? `Wallet + ${o.paymentMethod}` : 'Wallet'}
                              </span>
                            ) : (
                            <select
                              value={o.paymentMethod}
                              onChange={(e) => updateOrderField(o, 'paymentMethod', e.target.value, 'payment method')}
                              disabled={busyIds.has(o.id)}
                              className="text-[13px] min-w-[100px]"
                              style={{ paddingTop: 4, paddingBottom: 4 }}
                              aria-label={`Payment method for order ${o.id}`}
                            >
                              {!o.paymentMethod && <option value="">—</option>}
                              {PAYMENT_METHODS.map((p) => <option key={p}>{p}</option>)}
                            </select>
                            )}
                          </td>
                          <td className="px-3.5 py-3" onClick={(e) => e.stopPropagation()}>
                            <select
                              value={o.paymentType}
                              onChange={(e) => updateOrderField(o, 'paymentType', e.target.value, 'payment type')}
                              disabled={busyIds.has(o.id)}
                              className="text-[13px] min-w-[140px]"
                              style={{ paddingTop: 4, paddingBottom: 4 }}
                              aria-label={`Payment type for order ${o.id}`}
                            >
                              {!o.paymentType && <option value="">—</option>}
                              {PAYMENT_TYPES.map((p) => <option key={p}>{p}</option>)}
                            </select>
                          </td>
                          <td className="px-3.5 py-3" onClick={(e) => e.stopPropagation()}>
                            {paidFromWallet(o) ? (
                              <span className="text-sm font-semibold text-gray-900 whitespace-nowrap" title="Paid from the wallet: undo the wallet payment to change the price.">{formatQar(o.total)}</span>
                            ) : (
                              <EditableOrderTotal
                                order={o}
                                busy={busyIds.has(o.id)}
                                onSave={updatePrice}
                              />
                            )}
                          </td>
                          <td className="px-3.5 py-3 text-sm text-gray-700 whitespace-nowrap">{o.time}</td>
                          <td className="px-3.5 py-3"><StatusPill status={o.status} /></td>
                          <td className="px-3.5 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <BookingTokenWhatsAppLink order={o} />
                              {o.status === 'unpaid' ? (
                                <button
                                  onClick={(e) => { e.stopPropagation(); togglePaid(o); }}
                                  disabled={busyIds.has(o.id)}
                                  className={`text-xs font-medium px-3 py-1.5 transition-colors disabled:opacity-60 ${TONE.green}`}
                                >
                                  {busyIds.has(o.id) ? 'Saving…' : 'Mark Paid'}
                                </button>
                              ) : (
                                <button
                                  onClick={(e) => { e.stopPropagation(); setSelectedId(o.id); }}
                                  className={`text-xs font-medium px-3 py-1.5 transition-colors ${TONE.ghost}`}
                                >
                                  View
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  {visibleOrders.length === 0 && (
                    <div className="text-center py-14 text-gray-500">
                      {loading ? (
                        <>
                          <Loader2 className="w-8 h-8 mx-auto mb-3 text-[var(--primary)] animate-spin" aria-hidden="true" />
                          <p className="text-sm">Loading orders…</p>
                        </>
                      ) : (
                        <>
                          <ClipboardList className="w-10 h-10 mx-auto mb-3 text-gray-300" aria-hidden="true" />
                          <p className="text-sm">{orders.length === 0 && !loadError ? 'No orders yet — add one with New Order' : 'No orders in this view'}</p>
                        </>
                      )}
                    </div>
                  )}
                </div>
                )}

                {!isAppointmentsTab && visibleOrders.length > ROWS_PER_PAGE && (
                  <nav className="flex flex-wrap items-center justify-between gap-3 mt-3" aria-label="Orders pages">
                    <span className="text-xs text-gray-500">
                      Showing <b className="text-gray-800">{(currentPage - 1) * ROWS_PER_PAGE + 1}–{Math.min(currentPage * ROWS_PER_PAGE, visibleOrders.length)}</b> of <b className="text-gray-800">{visibleOrders.length}</b> orders
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => goToPage(currentPage - 1)}
                        disabled={currentPage === 1}
                        className={`flex items-center gap-1 text-xs font-medium px-2.5 py-1.5 transition-colors disabled:opacity-40 ${TONE.ghost}`}
                      >
                        <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" /> Previous
                      </button>
                      {Array.from({ length: pageCount }, (_, i) => i + 1).map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => goToPage(n)}
                          aria-current={n === currentPage ? 'page' : undefined}
                          className={`min-w-[32px] text-xs font-semibold px-2 py-1.5 transition-colors ${n === currentPage ? TONE.primary : TONE.ghost}`}
                        >
                          {n}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => goToPage(currentPage + 1)}
                        disabled={currentPage === pageCount}
                        className={`flex items-center gap-1 text-xs font-medium px-2.5 py-1.5 transition-colors disabled:opacity-40 ${TONE.ghost}`}
                      >
                        Next <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </nav>
                )}

                <div className="flex items-center gap-1.5 text-[11px] text-gray-400 mt-3">
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  {isAppointmentsTab
                    ? 'Future appointments, soonest first · use Take Appointment to book one'
                    : isDeletionHistoryTab
                    ? 'Deletion history is visible to the Super Admin and records the deleted order, the reason, the staff member and the time'
                    : isPriceHistoryTab
                    ? 'Every manual price edit, with the old and new price, the reason, the staff member and the time'
                    : `Tap a row to open the order · move each car Waiting → Washing → Ready → Collected (customers see it on the queue screen) · Mark Paid when the customer pays${canDelete ? ' · tick orders to send or delete them' : ''}`}
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>

      {selectedOrder && (
        <OrderDrawer
          order={selectedOrder}
          onClose={() => setSelectedId(null)}
          onTogglePaid={togglePaid}
          onPayWallet={payWithWallet}
          onUndoWallet={undoWalletPayment}
          onChangeStage={changeStage}
          onCopyMessage={handleCopyMessage}
          canDelete={canDelete}
          onDelete={setPendingDelete}
          busy={busyIds.has(selectedOrder.id)}
          onCreateJobCard={createJobCard}
          onOpenJobCard={setJobCardOpenId}
          onSendFeedback={sendFeedback}
        />
      )}

      {jobCardOpenId && (
        <JobCardModal
          key={jobCardOpenId}
          id={jobCardOpenId}
          onClose={() => setJobCardOpenId(null)}
          onChanged={(job, message) => {
            setToast({ message: message || `${job.job_number} saved`, type: 'success' });
            loadData({ background: true });
          }}
        />
      )}

      {showNewOrder && (
        <NewOrderModal onClose={closeNewOrder} onSubmit={handleCreateOrder} />
      )}

      {showAppointment && (
        <AppointmentModal onClose={closeAppointment} onSubmit={handleCreateAppointment} />
      )}

      <ConfirmationDialog
        isOpen={!!pendingCancel}
        onClose={() => setPendingCancel(null)}
        onConfirm={confirmCancelAppointment}
        type="warning"
        title="Cancel appointment?"
        message={pendingCancel
          ? `Cancel the ${pendingCancel.type} appointment for ${pendingCancel.customer.name} on ${formatDay(pendingCancel.date)} at ${formatTime(pendingCancel.time)}?`
          : ''}
        confirmText="Cancel Appointment"
        cancelText="Keep"
      />

      {pendingDelete?.length > 0 && (
        <DeleteOrderModal
          orders={pendingDelete}
          onClose={() => setPendingDelete(null)}
          onSubmit={confirmDelete}
        />
      )}

      {toast && (
        <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />
      )}
    </div>
  );
}
