'use client';
// Interview questions, set once per team and round. Every applicant to the
// team shows the same list in their interview sheet.
import { ClipboardList, Pencil, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { usePortal } from '@/components/portal/PortalContext';
import { useToast } from '@/components/Toast';
import { Button, Select, TextArea } from '@/components/ui';
import { recruitmentApi } from '@/lib/api/phase2b';
import { readQuestionsFile } from '@/lib/sheetQuestions';
import type { Cycle } from '@/lib/types';

export function TeamQuestions({ cycles, teamIds }: { cycles: Cycle[]; teamIds: string[] }) {
  const { team } = usePortal();
  const toast = useToast();
  const [cycleId, setCycleId] = useState(cycles[0]?.id ?? '');
  const [teamId, setTeamId] = useState(teamIds[0] ?? '');
  const [questions, setQuestions] = useState<string[] | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => { if (!cycleId && cycles[0]) setCycleId(cycles[0].id); }, [cycles, cycleId]);
  useEffect(() => { if (!teamId && teamIds[0]) setTeamId(teamIds[0]); }, [teamIds, teamId]);
  useEffect(() => {
    if (!cycleId || !teamId) return;
    setQuestions(null); setEditing(false);
    recruitmentApi.getQuestions(cycleId, teamId).then(setQuestions).catch(() => setQuestions([]));
  }, [cycleId, teamId]);

  if (!cycles.length || !teamIds.length) return null;

  const save = async (qs: string[]) => {
    setBusy(true);
    try { await recruitmentApi.saveQuestions(cycleId, teamId, qs); setQuestions(qs); setEditing(false); toast('ok', `${qs.length} questions saved.`, `Every ${team(teamId)?.name ?? ''} applicant now shows them.`); }
    catch (e) { toast('bad', 'Couldn’t save the questions.', (e as Error).message); }
    finally { setBusy(false); }
  };
  const upload = async (f: File | undefined) => {
    if (!f) return;
    try {
      const qs = await readQuestionsFile(f);
      if (!qs.length) { toast('bad', 'No questions found.', 'Put one question per row in the first column.'); return; }
      await save(qs);
    } catch (e) { toast('bad', 'Couldn’t read that file.', (e as Error).message); }
    finally { if (fileRef.current) fileRef.current.value = ''; }
  };

  return (
    <section className="tx-card grid gap-s4" aria-labelledby="team-questions">
      <div className="grid gap-s1">
        <h2 id="team-questions" className="h4 flex items-center gap-s2"><ClipboardList size={18} aria-hidden="true" />Interview questions</h2>
        <p className="text-body-sm text-ink-3">Upload once. They show in the interview sheet of every applicant to this team.</p>
      </div>
      {(cycles.length > 1 || teamIds.length > 1) && (
        <div className="grid gap-s3 sm:grid-cols-2">
          {cycles.length > 1 && <Select label="Round" value={cycleId} onChange={(e) => setCycleId(e.target.value)}>{cycles.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>}
          {teamIds.length > 1 && <Select label="Team" value={teamId} onChange={(e) => setTeamId(e.target.value)}>{teamIds.map((id) => <option key={id} value={id}>{team(id)?.name}</option>)}</Select>}
        </div>
      )}
      <div className="flex flex-wrap gap-s2">
        <input ref={fileRef} type="file" hidden accept=".xlsx,.csv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,text/plain" onChange={(e) => upload(e.target.files?.[0])} />
        <Button small loading={busy} onClick={() => fileRef.current?.click()}><Upload size={16} aria-hidden="true" />{questions?.length ? 'Replace from Excel' : 'Upload Excel'}</Button>
        <Button small variant="secondary" onClick={() => { setDraft((questions ?? []).join('\n')); setEditing((x) => !x); }}><Pencil size={16} aria-hidden="true" />{questions?.length ? 'Edit' : 'Type them'}</Button>
      </div>
      {editing ? (
        <div className="grid gap-s3">
          <TextArea label="One question per line" rows={8} value={draft} onChange={(e) => setDraft(e.target.value)} />
          <div className="flex gap-s2"><Button small loading={busy} onClick={() => save(draft.split(/\r?\n/).map((q) => q.trim()).filter(Boolean).slice(0, 100))}>Save questions</Button><Button small variant="secondary" onClick={() => setEditing(false)}>Cancel</Button></div>
        </div>
      ) : questions === null ? null : questions.length ? (
        <ol className="grid gap-s1 list-decimal pl-s5 text-body-sm">{questions.map((q) => <li key={q}>{q}</li>)}</ol>
      ) : (
        <p className="text-body-sm text-ink-3">No questions yet. In Excel, put one question per row in the first column.</p>
      )}
    </section>
  );
}
