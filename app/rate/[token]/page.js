'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Image from 'next/image';
import { Loader2, AlertCircle, Star, CheckCircle2, MapPin, MessageCircle } from 'lucide-react';
import logo from '../../../public/washdesk-logo.png';
import { API_PATHS } from '../../../utils/apiPaths';
import { api } from '../../../utils/axiosInstance';
import { CHAT_LINK, CHAT_NUMBER_TEXT } from '../../../utils/broadcastText';
import { RATE_TEXT } from '../../../utils/feedback';

const MAX_COMMENT = 1000;

/** Big tappable stars (the overall rating) or small ones (the quick questions). */
function StarPicker({ value, onChange, label, big = false, names }) {
  const size = big ? 'w-11 h-11' : 'w-7 h-7';
  return (
    <div role="radiogroup" aria-label={label} className="flex items-center gap-1" dir="ltr">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={names ? `${n} – ${names[n - 1]}` : `${n}`}
          onClick={() => onChange(value === n && !big ? null : n)}
          className="p-0.5 rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--primary)]"
        >
          <Star className={`${size} transition-colors ${n <= (value || 0) ? 'text-amber-400 fill-amber-400' : 'text-gray-300'}`} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

/**
 * The customer's feedback page (opened from the WhatsApp button after the
 * service). The long random token in the URL is the key. One rating per visit.
 */
export default function RatePage() {
  const { token } = useParams();
  const [lang, setLang] = useState('en');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [star, setStar] = useState(0);
  const [answers, setAnswers] = useState({ quality: null, staff: null, time: null });
  const [comment, setComment] = useState('');
  const [formError, setFormError] = useState('');
  const [sending, setSending] = useState(false);
  const [justRated, setJustRated] = useState(false);
  const t = RATE_TEXT[lang];

  // Arabic first for a phone set to Arabic
  useEffect(() => {
    if (typeof navigator !== 'undefined' && /^ar\b/i.test(navigator.language || '')) setLang('ar');
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        // Demo: the in-browser demo API answers through axios (no server)
        const res = await api.get(API_PATHS.FEEDBACK.PUBLIC(token));
        if (alive) setData(res.data.data);
      } catch (err) {
        if (alive) setError(err?.status === 404 ? 'invalid' : 'offline');
      }
    })();
    return () => { alive = false; };
  }, [token]);

  const submit = async (e) => {
    e.preventDefault();
    if (!star) { setFormError(t.pickStar); return; }
    setFormError('');
    setSending(true);
    try {
      const res = await api.post(API_PATHS.FEEDBACK.PUBLIC(token), { star, ...answers, comment: comment.trim() });
      setData(res.data.data);
      setJustRated(true);
    } catch (err) {
      if (err?.status === 409) {
        // Rated already: show what was saved
        const again = await api.get(API_PATHS.FEEDBACK.PUBLIC(token)).catch(() => null);
        if (again?.data?.data) setData(again.data.data);
      } else {
        setFormError(err?.message || t.offline);
      }
    } finally {
      setSending(false);
    }
  };

  const rating = data?.rating;
  const googleButton = data?.google_review_url && (
    <a
      href={data.google_review_url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex w-full items-center justify-center gap-2 px-4 py-3 text-base font-semibold bg-white border-2 border-[#4285F4] text-[#1a56c4] hover:bg-blue-50"
    >
      <MapPin className="w-5 h-5" aria-hidden="true" /> {t.google}
    </a>
  );

  return (
    <main className="min-h-screen bg-gray-50" dir={t.dir} lang={lang}>
      <header className="bg-[#1f1f1f] border-b-4 border-[var(--primary)]">
        <div className="mx-auto max-w-xl px-4 py-4 flex items-center justify-between gap-3">
          <Image src={logo} alt="WashDesk Car Wash and Auto Care" className="h-12 w-auto" priority />
          <button
            type="button"
            onClick={() => setLang(lang === 'en' ? 'ar' : 'en')}
            className="px-3 py-1.5 text-sm font-semibold text-white border border-white/40 hover:bg-white/10"
            lang={lang === 'en' ? 'ar' : 'en'}
          >
            {t.switchTo}
          </button>
        </div>
      </header>

      <div className="mx-auto max-w-xl px-4 py-6 space-y-5">
        {!data && !error && (
          <p className="py-16 text-center text-gray-500"><Loader2 className="w-6 h-6 animate-spin inline" aria-hidden="true" /></p>
        )}

        {error && (
          <div className="bg-white border border-gray-200 p-6 text-center space-y-2">
            <AlertCircle className="w-8 h-8 text-gray-400 mx-auto" aria-hidden="true" />
            <p className="text-gray-800">{error === 'offline' ? t.offline : t.invalid}</p>
            <p className="text-sm text-gray-500">{t.contact} <a href={CHAT_LINK} className="text-[var(--primary-dark)] underline" dir="ltr">{CHAT_NUMBER_TEXT}</a></p>
          </div>
        )}

        {data && data.rated && (
          <section className="bg-white border border-gray-200 p-6 text-center space-y-4">
            <CheckCircle2 className="w-12 h-12 text-green-600 mx-auto" aria-hidden="true" />
            <h1 className="text-xl font-bold text-gray-900">{justRated ? t.thanks : t.alreadyRated}</h1>
            {rating && (
              <div className="flex flex-col items-center gap-1">
                <span className="text-xs text-gray-500">{t.yourRating}</span>
                <span className="inline-flex gap-0.5" dir="ltr" role="img" aria-label={`${rating.star} / 5`}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Star key={n} className={`w-7 h-7 ${n <= rating.star ? 'text-amber-400 fill-amber-400' : 'text-gray-300'}`} aria-hidden="true" />
                  ))}
                </span>
              </div>
            )}
            {justRated && rating && <p className="text-gray-700">{rating.star >= 4 ? t.thanksHigh : t.thanksLow}</p>}
            {googleButton}
          </section>
        )}

        {data && !data.rated && (
          <form onSubmit={submit} className="space-y-5" noValidate>
            <section className="bg-white border border-gray-200 p-5">
              <h1 className="text-xl font-bold text-gray-900">{t.title(data.customer_name)}</h1>
              <p className="mt-1 text-sm text-gray-600">{t.intro}</p>
              <p className="mt-2 text-xs text-gray-500">
                {[`${t.order} #${data.order_number}`, data.services.join(', '), data.plate].filter(Boolean).join(' · ')}
              </p>
            </section>

            <section className="bg-white border border-gray-200 p-5 space-y-2 text-center">
              <h2 className="font-semibold text-gray-900">{t.overall}</h2>
              <div className="flex justify-center"><StarPicker value={star} onChange={(n) => { setStar(n); setFormError(''); }} label={t.overall} big names={t.stars} /></div>
              <p className="text-sm text-gray-600 h-5" aria-live="polite">{star ? t.stars[star - 1] : t.tapStar}</p>
            </section>

            <section className="bg-white border border-gray-200 p-5 space-y-3">
              <h2 className="font-semibold text-gray-900">{t.questions}</h2>
              {['quality', 'staff', 'time'].map((key) => (
                <div key={key} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm text-gray-800">{t[key]}</span>
                  <StarPicker value={answers[key]} onChange={(n) => setAnswers((a) => ({ ...a, [key]: n }))} label={t[key]} names={t.stars} />
                </div>
              ))}
            </section>

            <section className="bg-white border border-gray-200 p-5 space-y-2">
              <label htmlFor="rate-comment" className="font-semibold text-gray-900 block">{t.comment}</label>
              <textarea
                id="rate-comment"
                dir="auto"
                rows={4}
                maxLength={MAX_COMMENT}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder={t.commentPlaceholder}
                className="w-full border border-gray-300 p-3 text-base focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
              />
            </section>

            {formError && <p className="text-sm text-red-700 bg-red-50 border border-red-200 px-3 py-2" role="alert">{formError}</p>}

            <button
              type="submit"
              disabled={sending}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-base font-semibold bg-[var(--primary)] text-white hover:bg-[var(--primary-hover)] disabled:opacity-60"
            >
              {sending && <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />} {sending ? t.sending : t.send}
            </button>

            {googleButton}
          </form>
        )}

        <div className="text-center space-y-1 pt-2">
          <a href={CHAT_LINK} className="inline-flex items-center gap-1.5 text-sm text-green-700 hover:underline">
            <MessageCircle className="w-4 h-4" aria-hidden="true" /> {t.contact} <span dir="ltr">{CHAT_NUMBER_TEXT}</span>
          </a>
          <p className="text-xs text-gray-400">WashDesk Car Wash &amp; Auto Care · Doha, Qatar · @washdesk.demo</p>
          <p className="text-[10px] text-gray-400">Powered by One Bridge Technologies</p>
        </div>
      </div>
    </main>
  );
}
