// Customer wallet: a prepaid balance in QAR, one per phone number.

/** How a top-up is paid (and a refund paid back). */
export const WALLET_PAY_METHODS = ['Cash', 'Card', 'Fawran'];

/** Statement wording for each kind of wallet change. */
export const TXN_META = {
  topup: { label: 'Top-up' },
  bonus: { label: 'Bonus' },
  payment: { label: 'Paid for an order' },
  reversal: { label: 'Order payment returned' },
  refund: { label: 'Refunded to customer' },
  credit: { label: 'Membership refund' },
};

/** "QAR 1,250" or "QAR 12.50" */
export const formatQar = (n) => {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  return `QAR ${v.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 })}`;
};

/** Last 8 digits: matches a Qatar number however it was typed (wallets store 974…). */
export const phoneKey = (phone) => String(phone || '').replace(/\D/g, '').slice(-8);

/** phoneKey → wallet, for looking up a customer's balance. */
export const walletsByPhone = (wallets) => new Map((wallets || []).map((w) => [phoneKey(w.phone), w]));

/** An order paid from a wallet has this payment method (set by the server, never typed). */
export const WALLET_METHOD = 'Wallet';

/** How the rest of a part-wallet order is paid at the counter. */
export const REST_METHODS = ['Cash', 'Card'];

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/**
 * QAR of a paid order that came from the wallet: the whole total when its
 * method is Wallet, else the wallet part of a part-wallet order (client,
 * 30 Nov 2026: 300 bill = 200 from the wallet + 100 Cash). 0 when none.
 */
export const walletPart = (order) => {
  if (order?.status !== 'paid') return 0;
  if (order.paymentMethod === WALLET_METHOD) return round2(order.total);
  return round2(Math.min(Number(order.walletPaid) || 0, Number(order.total) || 0));
};

/** True when any of the order was paid from the customer's wallet. */
export const paidFromWallet = (order) => walletPart(order) > 0;

/** True when part was paid from the wallet and the rest by Cash / Card. */
export const partWallet = (order) => paidFromWallet(order) && order.paymentMethod !== WALLET_METHOD;

/** "Wallet" or "Wallet QAR 200 + Cash QAR 100", for tables and receipts. */
export function walletPaymentText(order) {
  if (!partWallet(order)) return 'Wallet';
  const w = walletPart(order);
  return `Wallet ${formatQar(w)} + ${order.paymentMethod} ${formatQar(round2(Number(order.total) - w))}`;
}
