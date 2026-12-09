'use client';

import NextImage from 'next/image';
import { QRCodeSVG } from 'qrcode.react';
import logo from '../../public/washdesk-logo.png';
import { dayText, STATE_META } from '../../utils/membership';

/**
 * The virtual membership card as the customer sees it (client designs, Dec 2026):
 * Sedan = white and orange, SUV = black and orange, Family = blue.
 */
const DESIGN = {
  sedan: { box: 'bg-gradient-to-br from-white via-gray-50 to-orange-50 text-gray-900 border-gray-200', label: 'VIRTUAL MEMBERSHIP CARD', accent: 'text-[#F97316]', muted: 'text-gray-500', stripe: 'from-[#F97316] to-amber-400' },
  suv: { box: 'bg-gradient-to-br from-gray-950 via-gray-900 to-[#3a1d08] text-white border-gray-800', label: 'VIRTUAL MEMBERSHIP CARD', accent: 'text-[#FB923C]', muted: 'text-gray-400', stripe: 'from-[#F97316] to-amber-400' },
  family: { box: 'bg-gradient-to-br from-white via-sky-50 to-blue-100 text-gray-900 border-blue-200', label: 'VIRTUAL FAMILY CARD', accent: 'text-blue-700', muted: 'text-gray-500', stripe: 'from-blue-600 to-sky-400' },
};

export default function MembershipCard({ card }) {
  const d = DESIGN[card.plan] || DESIGN.sedan;
  const state = STATE_META[card.state] || STATE_META.active;
  return (
    <div className={`relative overflow-hidden rounded-2xl border shadow-lg w-full max-w-[420px] aspect-[1.6/1] p-4 flex flex-col ${d.box}`}>
      <div className={`absolute -right-10 -bottom-10 w-48 h-16 rotate-[-20deg] bg-gradient-to-r ${d.stripe} opacity-80`} aria-hidden="true" />
      <div className="relative flex items-start justify-between gap-2">
        <div className="rounded-lg bg-black px-1.5 py-1 shadow-sm">
          <NextImage src={logo} alt="WashDesk" className="h-11 w-auto" />
        </div>
        <div className={`text-right text-[10px] font-extrabold leading-tight tracking-wide ${d.accent}`}>{d.label}</div>
      </div>

      <div className="relative flex-1 flex items-end justify-between gap-3 mt-2">
        <div className="min-w-0 space-y-1.5">
          <div>
            <div className={`text-[9px] font-semibold tracking-wider ${d.muted}`}>MEMBER NAME</div>
            <div className="text-base font-extrabold truncate">{card.holder_name || '—'}</div>
          </div>
          <div className="flex gap-4">
            <div>
              <div className={`text-[9px] font-semibold tracking-wider ${d.muted}`}>MEMBER NO.</div>
              <div className="text-sm font-bold font-mono">{card.member_no || 'Not active yet'}</div>
            </div>
            <div>
              <div className={`text-[9px] font-semibold tracking-wider ${d.muted}`}>VEHICLE PLATE NO.</div>
              <div className="text-sm font-bold font-mono">{card.plate}</div>
              {card.car_name && <div className={`text-[10px] font-medium truncate ${d.muted}`}>{card.car_name}</div>}
            </div>
          </div>
          <div className={`text-[10px] ${d.muted}`}>
            {card.valid_until ? `Valid ${dayText(card.valid_from)} – ${dayText(card.valid_until)}` : state.label}
          </div>
        </div>
        <div className="shrink-0 text-center">
          {card.qr && card.state !== 'requested' ? (
            <div className="bg-white p-1.5 rounded-lg">
              <QRCodeSVG value={card.qr} size={84} level="M" marginSize={0} />
            </div>
          ) : (
            <div className="w-[96px] h-[96px] rounded-lg border-2 border-dashed border-current/30 grid place-items-center text-[10px] p-2 opacity-70">QR after payment</div>
          )}
          <div className={`mt-1 text-[9px] font-bold ${d.accent}`}>Scan for Access</div>
        </div>
      </div>
    </div>
  );
}
