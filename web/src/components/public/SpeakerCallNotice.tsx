'use client';
// Homepage announcement while a call for speakers is open on the site.
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { talksApi, type SpeakerCall } from '@/lib/api/talks';
import { fmtDate } from '@/lib/format';

export function SpeakerCallNotice() {
  const [call, setCall] = useState<SpeakerCall | null>(null);
  useEffect(() => { talksApi.openCall().then(setCall).catch(() => {}); }, []);
  if (!call) return null;
  return (
    <section className="home-orient-wrap" aria-label="Call for speakers">
      <Link href="/speak" className="home-orient">
        <span className="home-orient__dot" aria-hidden="true" />
        <span className="home-orient__t"><b>Call for speakers</b><span><span className="home-orient__x">Have an idea worth spreading? </span>Open until {fmtDate(call.closes_at)}</span></span>
        <span className="home-orient__go"><span className="home-orient__gl">Apply to speak</span><ArrowRight size={16} aria-hidden="true" /></span>
      </Link>
    </section>
  );
}
