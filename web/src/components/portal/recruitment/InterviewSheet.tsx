'use client';
// Interview sheet in the applicant panel. Each team keeps its own question
// list for the round (uploaded from Excel/CSV or typed). Each interviewer
// writes the applicant's answers, rates each one 1-5, gives an overall score,
// a verdict and the reason, and can come back to it later.
import { ClipboardList, Pencil, Star, Upload } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePortal } from '@/components/portal/PortalContext';
import { useToast } from '@/components/Toast';
import { Button, Chip, Select, TextArea, TextInput } from '@/components/ui';
import { recruitmentApi } from '@/lib/api/phase2b';
import { fmtRelative } from '@/lib/format';
import { canManageTeam } from '@/lib/roles';
import { readQuestionsFile } from '@/lib/sheetQuestions';
import type { Application, InterviewScore, SheetAnswer, Verdict } from '@/lib/types';

const VERDICTS: { v: Verdict; label: string; kind: 'ok' | 'pending' | 'bad' }[] = [
  { v: 'accept', label: 'Accept', kind: 'ok' }, { v: 'maybe', label: 'Maybe', kind: 'pending' }, { v: 'reject', label: 'Reject', kind: 'bad' },
];
const verdictChip = (v: Verdict | null) => { const x = VERDICTS.find((d) => d.v === v); return x ? <Chip kind={x.kind}>{x.label}</Chip> : null; };

export function InterviewSheet({ app, scores, onSaved }: { app: Application; scores: InterviewScore[]; onSaved: () => void }) {
  const { me, team, memberName } = usePortal();
  const toast = useToast();
  const teamIds = [...new Set([app.accepted_team_id, ...app.team_choices].filter(Boolean) as string[])];
  const [teamId, setTeamId] = useState(() => teamIds.find((id) => canManageTeam(me, team(id))) ?? teamIds[0] ?? '');
  const manages = canManageTeam(me, team(teamId));
  const [questions, setQuestions] = useState<string[]>([]);
  const [editing, setEditing] = useState(false);
  const [draftQs, setDraftQs] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const mine = scores.find((s) => s.interviewer_id === me.id);
  const [answers, setAnswers] = useState<Record<string, SheetAnswer>>({});
  const [score, setScore] = useState('');
  const [verdict, setVerdict] = useState<Verdict | ''>('');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!teamId) return;
    recruitmentApi.getQuestions(app.cycle_id, teamId).then(setQuestions).catch(() => setQuestions([]));
  }, [app.cycle_id, teamId]);
  useEffect(() => {
    setAnswers(Object.fromEntries((mine?.answers ?? []).map((a) => [a.q, a])));
    setScore(mine ? String(mine.score) : '');
    setVerdict(mine?.verdict ?? '');
    setReason(mine?.reason ?? '');
    setNotes(mine?.notes ?? '');
  }, [mine]);

  const saveQuestions = useCallback(async (qs: string[]) => {
    try { await recruitmentApi.saveQuestions(app.cycle_id, teamId, qs); setQuestions(qs); setEditing(false); toast('ok', `${qs.length} questions saved for ${team(teamId)?.name}.`); }
    catch (e) { toast('bad', 'Couldn’t save the questions.', (e as Error).message); }
  }, [app.cycle_id, teamId, team, toast]);
  const upload = async (f: File | undefined) => {
    if (!f) return;
    try {
      const qs = await readQuestionsFile(f);
      if (!qs.length) { toast('bad', 'No questions found.', 'Put one question per row in the first column.'); return; }
      await saveQuestions(qs);
    } catch (e) { toast('bad', 'Couldn’t read that file.', (e as Error).message); }
    finally { if (fileRef.current) fileRef.current.value = ''; }
  };

  const setAns = (q: string, patch: Partial<SheetAnswer>) => setAnswers((m) => ({ ...m, [q]: { ...(m[q] ?? { q, a: '', r: null }), ...patch } }));
  const rated = questions.map((q) => answers[q]?.r).filter((r): r is number => typeof r === 'number');
  const suggested = rated.length ? Math.round((rated.reduce((a, b) => a + b, 0) / rated.length) * 2 * 2) / 2 : null;
  // Answers to questions that were later removed from the list stay saved.
  const extra = Object.values(answers).filter((a) => !questions.includes(a.q) && (a.a || a.r));

  const save = async () => {
    const n = score === '' && suggested !== null ? suggested : Number(score);
    if (score === '' && suggested === null) { toast('bad', 'Give an overall score from 0 to 10.'); return; }
    if (!(n >= 0 && n <= 10)) { toast('bad', 'Score from 0 to 10.'); return; }
    setSaving(true);
    try {
      const list = [...questions.map((q) => answers[q] ?? { q, a: '', r: null }), ...extra].filter((a) => a.a.trim() || a.r);
      await recruitmentApi.saveScore(app.id, { score: n, notes: notes.trim(), answers: list.map((a) => ({ ...a, a: a.a.trim() })), verdict: verdict || null, reason: reason.trim() });
      toast('ok', 'Interview saved.'); onSaved();
    } catch (e) { toast('bad', 'That didn’t save.', (e as Error).message); }
    finally { setSaving(false); }
  };

  const others = scores.filter((s) => s.interviewer_id !== me.id);
  const avg = scores.length ? Math.round((scores.reduce((a, s) => a + s.score, 0) / scores.length) * 10) / 10 : null;

  return (
    <section className="grid gap-s4 border-t border-line pt-s4" aria-labelledby="sheet">
      <div className="flex flex-wrap items-center justify-between gap-s2">
        <h3 id="sheet" className="tx-label flex items-center gap-s1"><ClipboardList size={14} aria-hidden="true" />Interview sheet {avg !== null && <b>(avg {avg}/10 from {scores.length})</b>}</h3>
        {teamIds.length > 1 && (
          <div className="w-[200px]"><Select label="Questions of" value={teamId} onChange={(e) => setTeamId(e.target.value)}>{teamIds.map((id) => <option key={id} value={id}>{team(id)?.name}</option>)}</Select></div>
        )}
      </div>

      {manages && (
        <div className="flex flex-wrap gap-s2">
          <input ref={fileRef} type="file" hidden accept=".xlsx,.csv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,text/plain" onChange={(e) => upload(e.target.files?.[0])} />
          <Button small variant="secondary" onClick={() => fileRef.current?.click()}><Upload size={16} aria-hidden="true" />{questions.length ? 'Replace questions from Excel' : 'Upload questions (Excel)'}</Button>
          <Button small variant="secondary" onClick={() => { setDraftQs(questions.join('\n')); setEditing((x) => !x); }}><Pencil size={16} aria-hidden="true" />Edit questions</Button>
        </div>
      )}
      {editing && (
        <div className="tx-card tx-card--outline grid gap-s3">
          <TextArea label={`Questions for ${team(teamId)?.name ?? 'this team'} (one per line)`} rows={8} value={draftQs} onChange={(e) => setDraftQs(e.target.value)} />
          <div className="flex gap-s2"><Button small onClick={() => saveQuestions(draftQs.split(/\r?\n/).map((q) => q.trim()).filter(Boolean).slice(0, 100))}>Save questions</Button><Button small variant="secondary" onClick={() => setEditing(false)}>Cancel</Button></div>
        </div>
      )}
      {!questions.length && !editing && (
        <p className="text-body-sm text-ink-3">{manages ? 'No questions yet. Upload an Excel sheet with one question per row in the first column, or type them.' : 'This team has no interview questions yet.'}</p>
      )}

      {questions.length > 0 && (
        <ol className="grid gap-s4">
          {questions.map((q, i) => (
            <li key={q} className="grid gap-s2">
              <p className="text-body-sm font-semibold">{i + 1}. {q}</p>
              <TextArea label="Their answer" rows={2} maxLength={4000} value={answers[q]?.a ?? ''} onChange={(e) => setAns(q, { a: e.target.value })} />
              <Rating value={answers[q]?.r ?? null} onChange={(r) => setAns(q, { r })} label={`Rating for question ${i + 1}`} />
            </li>
          ))}
        </ol>
      )}

      <div className="tx-card tx-card--outline grid gap-s3">
        <div className="grid gap-s3 sm:grid-cols-[140px_minmax(0,1fr)]">
          <TextInput label="Overall score /10" type="number" min={0} max={10} step={0.5} value={score} placeholder={suggested !== null ? String(suggested) : ''} help={suggested !== null ? `From ratings: ${suggested}` : undefined} onChange={(e) => setScore(e.target.value)} />
          <div className="grid gap-s1">
            <span className="tx-label">Your verdict</span>
            <div className="flex flex-wrap gap-s2" role="group" aria-label="Your verdict">
              {VERDICTS.map((d) => (
                <button key={d.v} type="button" aria-pressed={verdict === d.v} onClick={() => setVerdict(verdict === d.v ? '' : d.v)}
                  className={`px-s3 py-s1 text-body-sm border rounded-full ${verdict === d.v ? (d.v === 'accept' ? 'bg-ok text-white border-ok' : d.v === 'reject' ? 'bg-accent text-on-accent border-accent' : 'bg-surface-2 border-ink font-semibold') : 'border-line-strong hover:bg-surface-2'}`}>{d.label}</button>
              ))}
            </div>
          </div>
        </div>
        <TextArea label={verdict === 'reject' ? 'Rejection reason' : verdict === 'accept' ? 'Acceptance reason' : 'Reason'} rows={3} maxLength={4000} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why this decision? Others on the team see this." />
        <TextInput label="Other notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
        <div className="flex flex-wrap items-center gap-s3">
          <Button small loading={saving} onClick={save}>Save my interview</Button>
          {mine?.updated_at && <span className="caption text-ink-3">Saved {fmtRelative(mine.updated_at)}</span>}
        </div>
      </div>

      {others.length > 0 && (
        <div className="grid gap-s2">
          <h4 className="tx-label flex items-center gap-s1"><Star size={14} aria-hidden="true" />Other interviewers</h4>
          {others.map((s) => (
            <details key={s.id} className="tx-card tx-card--outline">
              <summary className="cursor-pointer flex flex-wrap items-center gap-s2 text-body-sm"><b>{s.score}/10</b> · {memberName(s.interviewer_id)} {verdictChip(s.verdict)}</summary>
              <div className="grid gap-s2 pt-s3 text-body-sm">
                {s.reason && <p><span className="tx-label">Reason</span><br /><span className="whitespace-pre-line">{s.reason}</span></p>}
                {s.answers.map((a, i) => (
                  <div key={i} className="grid gap-[2px]">
                    <p className="font-semibold">{a.q}{a.r ? <span className="text-ink-3 font-normal"> · {a.r}/5</span> : null}</p>
                    {a.a && <p className="text-ink-2 whitespace-pre-line">{a.a}</p>}
                  </div>
                ))}
                {s.notes && <p className="text-ink-2">Notes: {s.notes}</p>}
              </div>
            </details>
          ))}
        </div>
      )}
    </section>
  );
}

function Rating({ value, onChange, label }: { value: number | null; onChange: (r: number | null) => void; label: string }) {
  return (
    <div className="flex items-center gap-s1" role="group" aria-label={label}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" aria-pressed={value === n} aria-label={`${n} out of 5`} onClick={() => onChange(value === n ? null : n)}
          className={`w-[34px] h-[34px] text-body-sm border rounded-full tx-num ${value !== null && n <= value ? 'bg-accent text-on-accent border-accent font-semibold' : 'border-line-strong hover:bg-surface-2'}`}>{n}</button>
      ))}
      <span className="caption text-ink-3 ml-s2">{value ? `${value}/5` : 'Not rated'}</span>
    </div>
  );
}
