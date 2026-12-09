'use client';
// Mobile "More" tab: every module this role can open, as a settings-style list.
import { ChevronRight, LogOut, Search } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useNav } from '@/components/portal/PortalChrome';
import { usePortal } from '@/components/portal/PortalContext';
import { api } from '@/lib/api';

export default function MorePage() {
  const groups = useNav();
  const { me } = usePortal();
  const router = useRouter();
  const [q, setQ] = useState('');
  const shown = groups.map((g) => ({ ...g, items: g.items.filter((i) => i.label.toLowerCase().includes(q.trim().toLowerCase())) })).filter((g) => g.items.length);
  return (
    <div className="ig-list -mx-s4 md:mx-0">
      <h1 className="h3 text-center px-s4 pb-s3">Menu</h1>
      <label className="ig-search mx-s4">
        <Search size={18} aria-hidden="true" />
        <input type="search" placeholder="Search" aria-label="Search the menu" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      {shown.map((g) => (
        <section key={g.title} aria-label={g.title} className="ig-group">
          <h2 className="ig-group__title">{g.title === 'Account' ? `${me.name.split(' ')[0]}’s account` : g.title}</h2>
          <ul>
            {g.items.map((i) => (
              <li key={i.href}>
                <Link href={i.href} className="ig-row">
                  <i.icon size={26} strokeWidth={1.7} aria-hidden="true" />
                  <span className="flex-1">{i.label}</span>
                  <ChevronRight size={22} className="text-ink-3" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {!shown.length && <p className="text-ink-3 text-center py-s6">Nothing called “{q}”.</p>}
      <section className="ig-group">
        <button type="button" className="ig-row ig-row--danger" onClick={async () => { await api.signOut(); router.replace('/login'); }}>
          <LogOut size={26} strokeWidth={1.7} aria-hidden="true" /><span className="flex-1 text-left">Sign out</span>
        </button>
      </section>
    </div>
  );
}
