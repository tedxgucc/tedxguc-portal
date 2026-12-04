'use client';
// One-tap Call / WhatsApp / Email buttons for a person's phone and email.
import { Mail, MessageCircle, Phone } from 'lucide-react';

export const telOf = (p: string | null | undefined) => (p && /\d{7,}/.test(p.replace(/\D/g, '')) ? p.replace(/[^\d+]/g, '') : null);
// WhatsApp wants the international number: Egyptian 01… → 201…
export const waOf = (p: string | null | undefined) => { const t = telOf(p); if (!t) return null; const d = t.replace(/\D/g, ''); return d.startsWith('0') ? '2' + d : d; };

export function ContactActions({ name, phone, email }: { name: string; phone?: string | null; email?: string | null }) {
  const tel = telOf(phone), wa = waOf(phone);
  return (
    <span className="flex items-center gap-s1" onClick={(e) => e.stopPropagation()}>
      {tel && <a className="tx-iconbtn" href={`tel:${tel}`} aria-label={`Call ${name}`} title="Call"><Phone size={16} /></a>}
      {wa && <a className="tx-iconbtn" href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${name}`} title="WhatsApp"><MessageCircle size={16} /></a>}
      {email && <a className="tx-iconbtn" href={`mailto:${email}`} aria-label={`Email ${name}`} title="Email"><Mail size={16} /></a>}
    </span>
  );
}
