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
        <span className="home-orient__tag">Call for speakers</span>
        <span className="grid gap-[2px]">
          <span className="home-orient__t">Have an idea worth spreading? Apply to speak</span>
          <span className="home-orient__s">Open until {fmtDate(call.closes_at)}. Everyone is welcome.</span>
        </span>
        <span className="home-orient__go">Apply to speak<ArrowRight size={16} aria-hidden="true" /></span>
      </Link>
    </section>
  );
}
