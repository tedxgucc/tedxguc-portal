'use client';
// Pick and upload one photo, with a preview.
import { ImagePlus } from 'lucide-react';
import { useRef, useState } from 'react';
import { useToast } from '@/components/Toast';
import { adminApi } from '@/lib/api/admin';
import { assetUrl } from '@/lib/env';
import { usePhotoAdjust } from './PhotoAdjust';

export function PhotoPicker({ url, onChange, label, folder, round }: { url: string | null; onChange: (u: string | null) => void; label: string; folder: 'events' | 'speakers' | 'announcements' | 'partners'; round?: boolean }) {
  const toast = useToast();
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const { adjust, dialog } = usePhotoAdjust();
  const pick = async (picked: File | undefined) => {
    if (!picked) return;
    const f = await adjust(picked, { round, aspect: folder === 'partners' ? null : round ? 1 : 16 / 9 });
    if (!f) return;
    setBusy(true);
    try { onChange(await adminApi.uploadImage(f, folder)); } catch (e) { toast('bad', 'Photo not added.', (e as Error).message); } finally { setBusy(false); }
  };
  // Re-open the current photo in the adjust step (drag, zoom, rotate) and save the result.
  const reAdjust = async () => {
    if (!url) return;
    try {
      const blob = await (await fetch(assetUrl(url))).blob();
      await pick(new File([blob], 'photo.' + (blob.type.split('/')[1] || 'jpg'), { type: blob.type || 'image/jpeg' }));
    } catch { toast('bad', 'Couldn’t open that photo.', 'Use Change to upload it again.'); }
  };
  const size = round ? 'w-[96px] h-[96px]' : 'w-full aspect-[16/9]';
  return (
    <div className="grid gap-s2">
      <span className="tx-label">{label}</span>
      <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
      <div className={`relative ${size} bg-surface-2 border border-dashed border-line-strong overflow-hidden grid place-items-center ${round ? 'rounded-full' : ''}`}>
        {url ? <img src={assetUrl(url)} alt="" className={`absolute inset-0 w-full h-full ${folder === 'partners' ? 'object-contain' : 'object-cover'}`} /> /* eslint-disable-line @next/next/no-img-element */
          : <button type="button" onClick={() => ref.current?.click()} className="grid justify-items-center gap-s1 text-ink-3 bg-transparent border-0 cursor-pointer p-s3" disabled={busy}>
              <ImagePlus aria-hidden="true" />{!round && <span className="text-caption">{busy ? 'Uploading…' : 'Add a photo'}</span>}
            </button>}
      </div>
      {url && (
        <div className={`flex flex-wrap gap-x-s3 gap-y-s1 ${round ? 'flex-col items-start' : ''}`}>
          <button type="button" className="tx-link text-body-sm bg-transparent border-0 p-0 cursor-pointer" onClick={reAdjust} disabled={busy}>{busy ? 'Saving…' : 'Adjust'}</button>
          <button type="button" className="tx-link text-body-sm bg-transparent border-0 p-0 cursor-pointer" onClick={() => ref.current?.click()} disabled={busy}>Change</button>
          <button type="button" className="text-body-sm text-ink-3 underline bg-transparent border-0 p-0 cursor-pointer" onClick={() => onChange(null)} disabled={busy}>Remove</button>
        </div>
      )}
      {dialog}
    </div>
  );
}
