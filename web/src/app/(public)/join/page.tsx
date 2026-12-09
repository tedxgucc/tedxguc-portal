'use client';
// Recruitment is QR-only: the page opens with ?r=<round id> from the code at
// the booth or on Instagram. Without it (or after the round closes) it shows
// a short note instead of the form. Not listed in the menu or the sitemap.
import { Instagram } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { PageTitle } from '@/components/Brand';
import { DataNotice } from '@/components/public/DataNotice';
import { api } from '@/lib/api';
import { recruitmentApi } from '@/lib/api/phase2b';
import { INSTAGRAM_URL } from '@/lib/env';
import { fmtDate } from '@/lib/format';
import { PageLoading } from '@/lib/useLoad';
import { usePublicData } from '@/lib/usePublicData';
import type { Position } from '@/lib/types';
import { ApplyForm } from './ApplyForm';

export default function JoinPage() {
  return <Suspense fallback={<PageLoading />}><JoinInner /></Suspense>;
}

function JoinInner() {
  const round = useSearchParams().get('r') ?? '';
  const { data: d, error, loading, reload } = usePublicData(async () => {
    if (!round) return null;
    const [teams, cycles, cycleId] = await Promise.all([api.listTeams(), recruitmentApi.listCycles(), recruitmentApi.resolveJoin(round)]);
    const now = Date.now();
    const open = cycles.find((c) => c.id === cycleId && c.kind === 'associates' && Date.parse(c.opens_at) <= now && Date.parse(c.closes_at) >= now) ?? null;
    // Every team can be a second preference; only teams with free interview times can be the first choice.
    const openIds = open ? await recruitmentApi.openTeams(open.id).catch(() => [] as string[]) : [];
    const positions: Position[] = open ? teams.map((t) => ({ id: t.id, cycle_id: open.id, team_id: t.id, seats: null, description: null, questions: [], is_open: true })) : [];
    return { teams, open, positions, openIds };
  });
  if (round && !d && error) return <div className="public-container pt-s7"><DataNotice message={error} retry={reload} loading={loading} /></div>;
  if (round && !d) return <PageLoading />;
  const open = d?.open && d.openIds.length ? d.open : null;

  return (
    <div className="mx-auto max-w-[880px] px-s4 md:px-s6 pt-s7 grid gap-s6">
      <PageTitle label={open ? `Recruitment · closes ${fmtDate(open.closes_at)}` : 'Recruitment'} title="Join TEDxGUC" />
      {open && d ? (
        <ApplyForm cycle={open} positions={d.positions} teams={d.teams} full={d.teams.filter((t) => !d.openIds.includes(t.id)).map((t) => t.id)} />
      ) : (
        <div className="tx-card tx-card--outline grid gap-s3 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
          <div>
            <h2 className="h3 uppercase">{d?.open ? 'Interview times open soon' : round ? 'This round is closed' : 'Scan the QR code to apply'}</h2>
            <p className="text-ink-2">{d?.open ? 'All interview times are taken or not open yet. Check again soon.' : round ? 'Applications for this round are closed. Follow us to hear when the next one opens.' : 'Applications open from the TEDxGUC recruitment QR code, at our booth or on our Instagram.'}</p>
          </div>
          <a href={INSTAGRAM_URL} target="_blank" rel="noopener noreferrer" className="tx-btn tx-btn--secondary"><Instagram aria-hidden="true" />Follow us</a>
        </div>
      )}
    </div>
  );
}
