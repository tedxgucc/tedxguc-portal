'use client';
// One PDF for the university: the SAO Expense Approval form (page 1), the memo
// (page 2), then the fatora of every chosen cash out, in order.
import { FileDown, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { usePortal } from '@/components/portal/PortalContext';
import { useToast } from '@/components/Toast';
import { Button, Modal, TextArea, TextInput } from '@/components/ui';
import { draftMemo } from '@/lib/api/phase2b';
import { financeApi } from '@/lib/api/phase2';
import { BASE_PATH } from '@/lib/env';
import { SAO_ADVISOR, SAO_FORMS, SAO_OFFICE } from '@/lib/sao-forms';
import type { Transaction } from '@/lib/types';

const egp = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

async function addJpg(out: import('pdf-lib').PDFDocument, c: HTMLCanvasElement) {
  const jpg = await new Promise<Blob>((ok) => c.toBlob((b) => ok(b!), 'image/jpeg', 0.88));
  const im = await out.embedJpg(await jpg.arrayBuffer());
  const page = out.addPage([595, 842]);
  const fit = Math.min(515 / im.width, 762 / im.height);
  const w = im.width * fit, h = im.height * fit;
  page.drawImage(im, { x: (595 - w) / 2, y: (842 - h) / 2, width: w, height: h });
}

async function fatoraPages(out: import('pdf-lib').PDFDocument, t: Transaction) {
  const { StandardFonts, rgb } = await import('pdf-lib');
  const note = async (msg: string) => {
    const p = out.addPage([595, 842]);
    const f = await out.embedFont(StandardFonts.Helvetica);
    p.drawText(`Fatora · ${t.doc_number ?? ''} · ${t.item ?? ''}`.slice(0, 90), { x: 50, y: 780, size: 13, font: f, color: rgb(0.1, 0.1, 0.1) });
    p.drawText(msg, { x: 50, y: 755, size: 11, font: f, color: rgb(0.4, 0.4, 0.4) });
  };
  if (!t.fatora_path) return note('No fatora uploaded for this cash out.');
  const url = await financeApi.openFile(t.fatora_path).catch(() => null);
  if (!url) return note('The fatora could not be opened (demo, or the file is missing).');
  const res = await fetch(url);
  if (!res.ok) return note('The fatora could not be downloaded.');
  const bytes = await res.arrayBuffer();
  const type = res.headers.get('content-type') ?? '';
  const head = new Uint8Array(bytes.slice(0, 4));
  const isPdf = type.includes('pdf') || (head[0] === 0x25 && head[1] === 0x50);
  if (isPdf) {
    // Draw each page as an image: copying pages of protected invoices (e.g. Amazon) comes out blank.
    const pdfjs = await import('pdfjs-dist');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
    const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes) }).promise;
    for (let i = 1; i <= doc.numPages; i++) {
      const pg = await doc.getPage(i);
      const vp = pg.getViewport({ scale: 2 });
      const c = document.createElement('canvas');
      c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
      await pg.render({ canvasContext: ctx, viewport: vp }).promise;
      await addJpg(out, c);
    }
    return;
  }
  // Images: draw through a canvas so any format (webp, heic preview…) becomes a JPEG.
  const blob = new Blob([bytes], { type: type || 'image/jpeg' });
  const img = await createImageBitmap(blob).catch(() => null);
  if (!img) return note('The fatora is not a PDF or a readable image.');
  const c = document.createElement('canvas');
  const scale = Math.min(1, 2000 / Math.max(img.width, img.height));
  c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  await addJpg(out, c);
}

export function ExpensePack({ txns, onClose }: { txns: Transaction[]; onClose: () => void }) {
  const { me } = usePortal();
  const toast = useToast();
  const total = txns.reduce((a, t) => a + t.amount_gross, 0);
  const [v, setV] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const set = (k: string, x: string) => setV((o) => ({ ...o, [k]: x }));
  useEffect(() => {
    if (!txns.length) return;
    const lines = txns.map((t) => `${t.doc_number ?? ''} ${t.item ?? 'Cash out'}${t.supplier ? ` (${t.supplier})` : ''}: EGP ${egp(t.amount_gross)}`);
    setV({
      requestedDate: new Date().toISOString().slice(0, 10), requestedBy: me.name, academicAdvisor: SAO_ADVISOR, memoTo: SAO_OFFICE,
      amount: String(Math.round(total * 100) / 100),
      justification: lines.join('\n'),
      memoSubject: txns.length === 1 ? (txns[0].item ?? 'TEDxGUC expense') : `TEDxGUC expenses (${txns.length} items)`,
      memoBody: `TEDxGUC requests approval for the following expenses, with a total of EGP ${egp(total)}:\n\n${lines.join('\n')}\n\nThe fatoras are attached.`,
    });
  }, [txns, me.name, total]);

  const aiDraft = async () => {
    setDrafting(true);
    try { set('memoBody', await draftMemo({ requestedBy: v.requestedBy ?? '', advisor: v.academicAdvisor ?? SAO_ADVISOR, amount: v.amount ?? '', subject: v.memoSubject ?? '', justification: v.justification ?? '', current: v.memoBody ?? '' })); }
    catch (e) { toast('bad', 'Couldn’t draft the memo.', (e as Error).message); } finally { setDrafting(false); }
  };

  const make = async () => {
    if (!v.amount || !v.justification?.trim() || !v.memoSubject?.trim() || !v.memoBody?.trim()) { toast('bad', 'Fill in the amount, justification, subject and memo.'); return; }
    setBusy(true);
    try {
      const [{ saoFormPdf }, { PDFDocument }] = await Promise.all([import('@/lib/sao-pdf'), import('pdf-lib')]);
      const load = (name: string) => fetch(`${BASE_PATH}/paperwork/${name}`).then((r) => { if (!r.ok) throw new Error(`Missing paper: ${name}`); return r.arrayBuffer(); });
      const form = SAO_FORMS.find((f) => f.key === 'expense')!;
      const out = await PDFDocument.load(await saoFormPdf(form, v, load));
      for (const t of txns) await fatoraPages(out, t);
      const bytes = await out.save();
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }));
      const a = document.createElement('a');
      a.href = url; a.download = `TEDxGUC - Expense Approval - ${(v.memoSubject ?? '').replace(/[^\w\- ]+/g, '').trim() || 'expenses'}.pdf`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      toast('ok', 'PDF downloaded.', 'Expense form, memo and fatoras. Print it and collect the signatures.');
      onClose();
    } catch (e) { toast('bad', 'Couldn’t make the PDF.', (e as Error).message); } finally { setBusy(false); }
  };

  const noFatora = txns.filter((t) => !t.fatora_path).length;
  return (
    <Modal open={txns.length > 0} onClose={onClose} title="Expense form + memo" actions={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={make} loading={busy}><FileDown size={16} aria-hidden="true" />Make the PDF</Button></>}>
      <div className="grid gap-s4">
        <p className="text-body-sm text-ink-2">{txns.length} cash out{txns.length > 1 ? 's' : ''} · EGP {egp(total)}. The PDF has the university expense form, the memo, then {txns.length > 1 ? 'each fatora' : 'the fatora'}.{noFatora ? ` ${noFatora} ha${noFatora > 1 ? 've' : 's'} no fatora yet.` : ''}</p>
        <div className="grid gap-s3 sm:grid-cols-2">
          <TextInput label="Requested date" type="date" value={v.requestedDate ?? ''} onChange={(e) => set('requestedDate', e.target.value)} />
          <TextInput label="Requested by" value={v.requestedBy ?? ''} onChange={(e) => set('requestedBy', e.target.value)} />
          <TextInput label="Academic advisor" value={v.academicAdvisor ?? ''} onChange={(e) => set('academicAdvisor', e.target.value)} />
          <TextInput label="Amount (EGP)" inputMode="decimal" value={v.amount ?? ''} onChange={(e) => set('amount', e.target.value)} />
        </div>
        <TextArea label="Justification" rows={3} value={v.justification ?? ''} onChange={(e) => set('justification', e.target.value)} />
        <div className="grid gap-s3 sm:grid-cols-2">
          <TextInput label="Memo to" value={v.memoTo ?? ''} onChange={(e) => set('memoTo', e.target.value)} />
          <TextInput label="Memo subject" value={v.memoSubject ?? ''} onChange={(e) => set('memoSubject', e.target.value)} />
        </div>
        <TextArea label="Memo text" rows={7} value={v.memoBody ?? ''} onChange={(e) => set('memoBody', e.target.value)} />
        <div><Button small variant="secondary" onClick={aiDraft} loading={drafting}><Sparkles size={16} aria-hidden="true" />Improve with AI</Button></div>
      </div>
    </Modal>
  );
}
