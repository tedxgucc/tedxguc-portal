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
import { ApplyForm } from './ApplyForm';

export default function JoinPage() {
  return <Suspense fallback={<PageLoading />}><JoinInner /></Suspense>;
}

function JoinInner() {
  const round = useSearchParams().get('r') ?? '';
  const { data: d, error, loading, reload } = usePublicData(async () => {
    if (!round) return null;
    const [teams, cycles] = await Promise.all([api.listTeams(), recruitmentApi.listCycles()]);
    const now = Date.now();
    const open = cycles.find((c) => c.id === round && c.kind === 'associates' && Date.parse(c.opens_at) <= now && Date.parse(c.closes_at) >= now) ?? null;
    const positions = open ? (await recruitmentApi.listPositions(open.id)).filter((p) => p.is_open) : [];
    const fill = open ? await recruitmentApi.positionFill(open.id).catch(() => []) : [];
    return { teams, open, positions, fill };
  });
  if (round && !d && error) return <div className="public-container pt-s7"><DataNotice message={error} retry={reload} loading={loading} /></div>;
  if (round && !d) return <PageLoading />;
  const open = d?.open && d.positions.length ? d.open : null;

  return (
    <div className="mx-auto max-w-[880px] px-s4 md:px-s6 pt-s7 grid gap-s6">
      <PageTitle label={open ? `Recruitment · closes ${fmtDate(open.closes_at)}` : 'Recruitment'} title="Join TEDxGUC" />
      {open && d ? (
        <ApplyForm cycle={open} positions={d.positions} teams={d.teams} full={d.fill.filter((x) => x.is_full).map((x) => x.team_id)} />
      ) : (
        <div className="tx-card tx-card--outline grid gap-s3 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
          <div>
            <h2 className="h3 uppercase">{round ? 'This round is closed' : 'Scan the QR code to apply'}</h2>
            <p className="text-ink-2">{round ? 'Applications for this round are closed. Follow us to hear when the next one opens.' : 'Applications open from the TEDxGUC recruitment QR code, at our booth or on our Instagram.'}</p>
          </div>
          <a href={INSTAGRAM_URL} target="_blank" rel="noopener noreferrer" className="tx-btn tx-btn--secondary"><Instagram aria-hidden="true" />Follow us</a>
        </div>
      )}
    </div>
  );
}
