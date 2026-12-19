'use client';

import { MessageSquareHeart, Loader2 } from 'lucide-react';
import Stars from './Stars';
import { feedbackWhen, SOURCE_LABEL } from '../../utils/feedback';

/**
 * Feedback in the order drawer: the WhatsApp request (Google review link +
 * feedback link) and the customer's rating. Staff can send it, or send it again.
 */
export default function OrderFeedback({ order, onSend, busy }) {
  const fb = order.feedback;
  const rating = fb?.rating;
  const collected = order.stage === 'collected';
  const low = rating && rating.star <= 2;

  let note = null;
  if (fb?.status === 'sent') {
    note = `Sent ${feedbackWhen(fb.sent_at)}${fb.sent_by ? ` by ${fb.sent_by}` : ''}${fb.send_count > 1 ? ` (${fb.send_count} times)` : ''}${fb.opened_at && !rating ? '. Opened, not rated yet.' : ''}`;
  } else if (fb?.status === 'failed') {
    note = `Not sent: ${fb.error || 'WhatsApp refused it.'}`;
  } else if (fb?.status === 'skipped') {
    note = `Not sent: ${fb.error || 'skipped.'}`;
  }

  return (
    <div className={`border rounded-lg px-3 py-2.5 space-y-2 ${low ? 'border-red-300 bg-red-50' : 'border-gray-200'}`}>
      {rating ? (
        <div>
          <div className="flex items-center justify-between gap-2">
            <Stars value={rating.star} size="w-4 h-4" />
            <span className="text-[10.5px] text-gray-500">{SOURCE_LABEL[rating.source] || ''}</span>
          </div>
          {(rating.quality || rating.staff || rating.time) && (
            <p className="mt-1 text-[11px] text-gray-600">
              {[rating.quality && `Wash ${rating.quality}/5`, rating.staff && `Staff ${rating.staff}/5`, rating.time && `Waiting ${rating.time}/5`].filter(Boolean).join(' · ')}
            </p>
          )}
          {rating.comment && <p className="mt-1 text-[12.5px] text-gray-800 whitespace-pre-line">&ldquo;{rating.comment}&rdquo;</p>}
          {low && <p className="mt-1 text-[11px] font-semibold text-red-700">Low rating: please call the customer.</p>}
        </div>
      ) : (
        <p className="text-[12px] text-gray-500">No rating yet.</p>
      )}

      {note && <p className={`text-[11px] ${fb.status === 'sent' ? 'text-gray-500' : 'text-amber-700'}`}>{note}</p>}

      {collected && !rating && (
        <button
          type="button"
          onClick={() => onSend(order)}
          disabled={busy}
          className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-[12.5px] font-semibold border border-[var(--primary)] text-[var(--primary-dark)] bg-white hover:bg-[var(--primary-light)] transition-colors disabled:opacity-60"
        >
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <MessageSquareHeart className="w-3.5 h-3.5" aria-hidden="true" />}
          {fb?.status === 'sent' ? 'Send feedback request again' : 'Send feedback request'}
        </button>
      )}
      {!collected && !rating && (
        <p className="text-[11px] text-gray-500">The WhatsApp feedback request (Google review + rate us) goes after the car is collected.</p>
      )}
    </div>
  );
}
