'use client';
// Announcement billboard: a big scrolling banner of the latest announcements
// with photos, at the top of the portal home. Slides move on their own every
// few seconds (not when reduced motion is on), pause on hover or focus, and
// can be swiped or stepped through.
import { ChevronLeft, ChevronRight, Pin } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { announcementLive } from '@/lib/announcements';
import { BASE_PATH } from '@/lib/env';
import { fmtRelative } from '@/lib/format';
import type { Announcement } from '@/lib/types';

const SLIDE_MS = 6000;

export function Billboard({ items }: { items: Announcement[] }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 15000); return () => clearInterval(timer); }, []);
  const slides = items.filter((a) => announcementLive(a, now))
    .sort((a, b) => Number(!!b.image_url) - Number(!!a.image_url) || Number(b.pinned) - Number(a.pinned) || b.created_at.localeCompare(a.created_at))
    .slice(0, 6);
  const track = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const [paused, setPaused] = useState(false);

  const go = useCallback((i: number) => {
    const el = track.current;
    if (!el || !slides.length) return;
    const n = (i + slides.length) % slides.length;
    el.scrollTo({ left: n * el.clientWidth, behavior: 'smooth' });
    setAt(n);
  }, [slides.length]);

  useEffect(() => {
    if (paused || slides.length < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => go(at + 1), SLIDE_MS);
    return () => clearInterval(t);
  }, [at, paused, go, slides.length]);

  if (!slides.length) return null;
  return (
    <section className={`story ${paused ? 'is-paused' : ''}`} aria-roledescription="carousel" aria-label="Announcements" style={{ ['--story-ms' as string]: `${SLIDE_MS}ms` }}
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
      {slides.length > 1 && (
        <div className="story__bars" role="tablist" aria-label="Choose an announcement">
          {slides.map((a, i) => (
            <button key={`${a.id}-${i === at ? at : 'x'}`} type="button" role="tab" aria-selected={i === at} aria-label={`Show ${a.title}`} onClick={() => go(i)}
              className={`story__bar ${i < at ? 'is-done' : i === at ? 'is-on' : ''}`}><i /></button>
          ))}
        </div>
      )}
      <div className="story__head" aria-hidden="true">
        <span className="story__avatar"><img src={`${BASE_PATH}/brand/portal-mark-red.svg`} alt="" /></span>{/* eslint-disable-line @next/next/no-img-element */}
        <span>TEDxGUC</span><span className="story__time">{fmtRelative(slides[at]?.created_at ?? slides[0].created_at)}</span>
        {slides[at]?.pinned && <span className="story__pin"><Pin size={12} />Pinned</span>}
      </div>
      <div ref={track} className="story__track" onScroll={(e) => { const el = e.currentTarget; const i = Math.round(el.scrollLeft / el.clientWidth); if (i !== at) setAt(i); }}>
        {slides.map((a, i) => (
          <Link key={a.id} href="/portal/news" aria-roledescription="slide" aria-label={`${i + 1} of ${slides.length}: ${a.title}`} className="story__slide" tabIndex={i === at ? 0 : -1}>
            {a.image_url
              ? <img src={a.image_url} alt="" className="story__bg" /> /* eslint-disable-line @next/next/no-img-element */
              : <span className="story__bg story__bg--plain" aria-hidden="true" />}
            <span className="story__shade" aria-hidden="true" />
            <span className="story__title">{a.title}</span>
            {a.body && <span className="story__body">{a.body}</span>}
          </Link>
        ))}
      </div>
      {slides.length > 1 && (
        <>
          <button type="button" className="story__nav story__nav--prev" aria-label="Previous announcement" onClick={() => go(at - 1)}><ChevronLeft size={20} /></button>
          <button type="button" className="story__nav story__nav--next" aria-label="Next announcement" onClick={() => go(at + 1)}><ChevronRight size={20} /></button>
        </>
      )}
    </section>
  );
}
