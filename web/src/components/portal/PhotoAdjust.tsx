'use client';
// "Adjust photo" step before any photo upload: drag to position, zoom, rotate,
// pick a shape, then approve. Usage: const { adjust, dialog } = usePhotoAdjust();
//   const f = await adjust(file, { aspect: 16 / 9 }); if (f) upload(f);  …  {dialog}
import { RotateCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Modal } from '@/components/ui';

type Opts = { aspect?: number | null; round?: boolean; title?: string };
type Job = Opts & { file: File; resolve: (f: File | null) => void };

export function usePhotoAdjust() {
  const [job, setJob] = useState<Job | null>(null);
  const adjust = useCallback((file: File, opts: Opts = {}) => new Promise<File | null>((resolve) => setJob({ ...opts, file, resolve })), []);
  const dialog = job ? <AdjustDialog job={job} done={(f) => { job.resolve(f); setJob(null); }} /> : null;
  return { adjust, dialog };
}

const SHAPES: { label: string; v: number | null }[] = [{ label: 'Wide', v: 16 / 9 }, { label: 'Square', v: 1 }, { label: 'Portrait', v: 4 / 5 }, { label: 'Original', v: null }];
const VIEW_W = 520;

function AdjustDialog({ job, done }: { job: Job; done: (f: File | null) => void }) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [aspect, setAspect] = useState<number | null>(job.round ? 1 : job.aspect ?? null);
  const [rot, setRot] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [busy, setBusy] = useState(false);
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  // Fit the preview to the dialog's real width (not the window's).
  const box = useRef<HTMLDivElement>(null);
  const [boxW, setBoxW] = useState(0);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => setBoxW(el.clientWidth));
    ro.observe(el); setBoxW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const url = URL.createObjectURL(job.file);
    const i = new Image();
    i.onload = () => setImg(i);
    i.onerror = () => done(job.file); // unreadable here (e.g. HEIC): upload as is
    i.src = url;
    return () => URL.revokeObjectURL(url);
  }, [job.file]); // eslint-disable-line react-hooks/exhaustive-deps

  // Rotated source size, the frame size and the scale that makes the photo cover the frame.
  const sw = img ? (rot % 180 ? img.naturalHeight : img.naturalWidth) : 1;
  const sh = img ? (rot % 180 ? img.naturalWidth : img.naturalHeight) : 1;
  const a = aspect ?? sw / sh;
  const vw = Math.min(VIEW_W, boxW || 300);
  const vh = Math.min(vw / a, typeof window !== 'undefined' ? Math.max(200, Math.min(400, window.innerHeight - 360)) : 400);
  const fw = vh * a;
  const base = Math.max(fw / sw, vh / sh);
  const scale = base * zoom;
  const maxX = Math.max(0, (sw * scale - fw) / 2), maxY = Math.max(0, (sh * scale - vh) / 2);
  const clamp = (p: { x: number; y: number }) => ({ x: Math.max(-maxX, Math.min(maxX, p.x)), y: Math.max(-maxY, Math.min(maxY, p.y)) });
  const p = clamp(pos);

  const use = async () => {
    if (!img) return;
    setBusy(true);
    // Output at the photo's own resolution (the upload shrinks it afterwards).
    const k = 1 / scale;
    const outW = Math.round(fw * k), outH = Math.round(vh * k);
    const c = document.createElement('canvas'); c.width = outW; c.height = outH;
    const x = c.getContext('2d')!;
    x.translate(outW / 2 + p.x * k, outH / 2 + p.y * k);
    x.rotate((rot * Math.PI) / 180);
    x.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    const png = job.file.type === 'image/png';
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, png ? 'image/png' : 'image/jpeg', 0.92));
    setBusy(false);
    done(blob ? new File([blob], job.file.name.replace(/\.\w+$/, png ? '.png' : '.jpg'), { type: blob.type }) : job.file);
  };

  return (
    <Modal open onClose={() => done(null)} title={job.title ?? 'Adjust photo'}
      actions={<><Button variant="secondary" onClick={() => done(null)}>Cancel</Button><Button onClick={use} loading={busy} disabled={!img}>Use photo</Button></>}>
      <div ref={box} className="grid gap-s4 justify-items-center w-full min-w-0">
        <div
          className="relative overflow-hidden bg-black touch-none select-none cursor-grab active:cursor-grabbing"
          style={{ width: fw, height: vh, borderRadius: job.round ? '50%' : 12 }}
          onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, px: p.x, py: p.y }; }}
          onPointerMove={(e) => { const d = drag.current; if (d) setPos(clamp({ x: d.px + e.clientX - d.x, y: d.py + e.clientY - d.y })); }}
          onPointerUp={() => { drag.current = null; }}
          onWheel={(e) => setZoom((z) => Math.max(1, Math.min(4, z - e.deltaY * 0.002)))}
        >
          {img && <img src={img.src} alt="" draggable={false} className="absolute max-w-none pointer-events-none"
            style={{ width: img.naturalWidth * scale, height: img.naturalHeight * scale, left: '50%', top: '50%',
              transform: `translate(-50%, -50%) translate(${p.x}px, ${p.y}px) rotate(${rot}deg)` }} />}
        </div>
        <p className="text-caption text-ink-3">Drag to move. Zoom with the slider or the mouse wheel.</p>
        <label className="w-full max-w-[420px] grid gap-s1">
          <span className="tx-label">Zoom</span>
          <input type="range" min={1} max={4} step={0.01} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} />
        </label>
        <div className="flex flex-wrap gap-s2 justify-center w-full">
          {!job.round && SHAPES.map((s) => (
            <Button key={s.label} small variant={aspect === s.v ? 'primary' : 'secondary'} onClick={() => { setAspect(s.v); setPos({ x: 0, y: 0 }); }}>{s.label}</Button>
          ))}
          <Button small variant="ghost" onClick={() => { setRot((r) => (r + 90) % 360); setPos({ x: 0, y: 0 }); }}><RotateCw size={16} aria-hidden="true" />Rotate</Button>
        </div>
      </div>
    </Modal>
  );
}
