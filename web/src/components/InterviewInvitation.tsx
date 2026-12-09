'use client';
import { Download } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui';
import { BASE_PATH } from '@/lib/env';
import { fmtDate, fmtTime } from '@/lib/format';
import type { ApplicationView } from '@/lib/types';

export function InterviewInvitation({ application }: { application: ApplicationView }) {
  const ref = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const interview = application.interview;
  if (!interview) return null;
  const reference = application.application_id.slice(0, 8).toUpperCase();
  const download = async () => {
    if (!ref.current) return;
    setBusy(true); setError(null);
    try {
      const { downloadTicketPng } = await import('@/lib/download-ticket');
      await downloadTicketPng(ref.current, `TEDxGUC-interview-${reference}`, { requireQr: false });
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const label: React.CSSProperties = { fontSize: 11, letterSpacing: '0.12em', color: '#635f5c', fontWeight: 600, textTransform: 'uppercase' };
  const day = new Date(interview.starts_at).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'Africa/Cairo' });
  return <section className="grid gap-s3" aria-label="Your interview invitation">
    <div ref={ref} style={{ background: '#fff', color: '#171717', borderRadius: 16, overflow: 'hidden', boxShadow: '0 12px 40px rgba(0,0,0,.35)' }}>
      <div style={{ background: '#171717', color: '#fff', borderBottom: '4px solid #eb0028', padding: '18px 22px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`${BASE_PATH}/brand/tedxguc-lockup-white.png`} alt="TEDxGUC" width={150} height={24} style={{ width: 150, height: 24, objectFit: 'contain' }} />
        <span style={{ fontSize: 11, letterSpacing: '0.14em', fontWeight: 800, border: '1.5px solid #fff', borderRadius: 999, padding: '4px 10px' }}>INTERVIEW</span>
      </div>
      <div style={{ padding: '22px', display: 'grid', gap: 18 }}>
        <div><p style={label}>Applicant</p><p style={{ fontSize: 26, lineHeight: 1.15, fontWeight: 800, marginTop: 4, overflowWrap: 'anywhere' }}>{application.applicant_name}</p></div>
        <div style={{ background: '#f4f1ee', borderRadius: 12, padding: '16px 18px', display: 'grid', gap: 2 }}>
          <p style={label}>{day} · Cairo time</p>
          <p style={{ fontSize: 22, fontWeight: 800 }}>{fmtDate(interview.starts_at, { year: true })}</p>
          <p style={{ fontSize: 18, fontWeight: 700, color: '#eb0028' }}>{fmtTime(interview.starts_at)} – {fmtTime(interview.ends_at)}</p>
        </div>
        <dl style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          <div><dt style={label}>Team</dt><dd style={{ fontWeight: 700, marginTop: 4 }}>{interview.team}</dd></div>
          <div><dt style={label}>Place</dt><dd style={{ fontWeight: 700, marginTop: 4, overflowWrap: 'anywhere' }}>{interview.location || 'Shared by the team'}</dd></div>
        </dl>
      </div>
      <div style={{ padding: '14px 22px', borderTop: '2px dashed #dedbd8', display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 12, color: '#635f5c' }}>
        <span>Ref <b style={{ color: '#171717', letterSpacing: '0.08em' }}>{reference}</b></span><span>{application.cycle}</span>
      </div>
    </div>
    <Button block loading={busy} onClick={download}><Download size={18} aria-hidden="true" />Save invitation</Button>
    {error && <p className="tx-help" role="alert">{error}</p>}
  </section>;
}
