'use client';
// Call for speakers: shown while the Talks team has a call open on the site.
// Applications go into the Talks team's speaker database.
import { Instagram, Send } from 'lucide-react';
import { useState } from 'react';
import { PageTitle } from '@/components/Brand';
import { Turnstile } from '@/components/Turnstile';
import { DataNotice } from '@/components/public/DataNotice';
import { Button, Check2, TextArea, TextInput } from '@/components/ui';
import { STANDARD_QUESTIONS, talksApi, type SpeakerCall } from '@/lib/api/talks';
import { INSTAGRAM_URL } from '@/lib/env';
import { fmtDate } from '@/lib/format';
import { PageLoading } from '@/lib/useLoad';
import { usePublicData } from '@/lib/usePublicData';

export default function SpeakPage() {
  const { data, error, loading, reload } = usePublicData(() => talksApi.openCall().then((call) => ({ call })));
  if (!data && error) return <div className="public-container pt-s7"><DataNotice message={error} retry={reload} loading={loading} /></div>;
  if (!data) return <PageLoading />;
  const { call } = data;
  return (
    <div className="mx-auto max-w-[1200px] px-s4 md:px-s6 pt-s7 grid gap-s6">
      <div className="grid gap-s3">
        <PageTitle label={call ? `Call for speakers · closes ${fmtDate(call.closes_at)}` : 'Call for speakers'} title="Speak at TEDxGUC" />
        <p className="body-lg text-ink-2 max-w-[680px]">{call?.intro?.trim() || 'Have an idea worth spreading? Tell us about it. Students, alumni and people from every field are welcome.'}</p>
      </div>
      {call ? <SpeakForm call={call} /> : (
        <div className="tx-card tx-card--outline grid gap-s3 md:grid-cols-[minmax(0,1fr)_auto] md:items-center max-w-[880px]">
          <div><h2 className="h3 uppercase">No open call right now</h2><p className="text-ink-2">We open calls for speakers before each event. Follow us to hear first.</p></div>
          <a href={INSTAGRAM_URL} target="_blank" rel="noopener noreferrer" className="tx-btn tx-btn--secondary"><Instagram aria-hidden="true" />Follow us</a>
        </div>
      )}
    </div>
  );
}

const EMPTY = { name: '', email: '', phone: '+20 ', organization: '', topic: '', video: '' };

function SpeakForm({ call }: { call: SpeakerCall }) {
  const [f, setF] = useState(EMPTY);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [consent, setConsent] = useState(false);
  const [token, setToken] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const questions = [...STANDARD_QUESTIONS, ...call.questions];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const err: Record<string, string> = {};
    if (f.name.trim().length < 2) err.name = 'Enter your full name.';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.trim())) err.email = 'Enter a valid email address.';
    if (f.phone.replace(/\D/g, '').length < 10) err.phone = 'Enter your phone number.';
    if (!f.topic.trim()) err.topic = 'Give your idea a short title.';
    for (const q of questions) if (q.required && !answers[q.id]?.trim()) err[q.id] = 'This one is required.';
    if (!/^https:\/\/(drive|docs)\.google\.com\//i.test(f.video.trim())) err.video = 'Paste a Google Drive link (https://drive.google.com/…). Set sharing to “Anyone with the link”.';
    if (!consent) err.consent = 'Tick the box to continue.';
    setErrors(err);
    if (Object.keys(err).length) return;
    setBusy(true);
    try {
      await talksApi.apply({ call_id: call.id, name: f.name.trim(), email: f.email.trim().toLowerCase(), phone: f.phone.trim(), organization: f.organization.trim(), topic: f.topic.trim(), answers, video_url: f.video.trim(), consent, turnstile_token: token });
      setDone(f.name.trim().split(' ')[0]);
      setF(EMPTY); setAnswers({}); setConsent(false);
    } catch (x) { setErrors({ form: (x as Error).message }); }
    finally { setBusy(false); setToken(undefined); setAttempt((n) => n + 1); }
  };

  return (
    <>
      <form className="tx-card orient-form grid gap-s5" onSubmit={submit} noValidate style={{ maxWidth: 880 }}>
        <fieldset className="grid gap-s3">
          <legend className="orient-step"><span>1</span>About you</legend>
          <div className="grid gap-s4 sm:grid-cols-2">
            <TextInput label="Full name" value={f.name} onChange={set('name')} autoComplete="name" error={errors.name} />
            <TextInput label="Email" type="email" value={f.email} onChange={set('email')} autoComplete="email" error={errors.email} />
            <TextInput label="Phone / WhatsApp" type="tel" value={f.phone} onChange={set('phone')} autoComplete="tel" error={errors.phone} />
            <TextInput label="University or work (optional)" value={f.organization} onChange={set('organization')} />
          </div>
        </fieldset>
        <fieldset className="grid gap-s3">
          <legend className="orient-step"><span>2</span>Your idea</legend>
          <TextInput label="Idea title" value={f.topic} onChange={set('topic')} placeholder="One line, like a talk title" error={errors.topic} />
          {questions.map((q) => <TextArea key={q.id} label={q.label + (q.required ? '' : ' (optional)')} rows={4} value={answers[q.id] ?? ''} onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))} error={errors[q.id]} />)}
        </fieldset>
        <fieldset className="grid gap-s3">
          <legend className="orient-step"><span>3</span>Your video</legend>
          <TextInput label="Google Drive link to a short video of you describing your idea" value={f.video} onChange={set('video')} placeholder="https://drive.google.com/…" error={errors.video}
            help="1–3 minutes, filmed on your phone is fine. In Drive, set sharing to “Anyone with the link”." />
        </fieldset>
        <div className="grid gap-s3">
          <div className={errors.consent ? 'tx-field is-error' : ''}>
            <Check2 checked={consent} onChange={(e) => setConsent(e.target.checked)} label="TEDxGUC may keep my application and contact me about it." />
            {errors.consent && <p className="tx-help mt-s1" role="alert">{errors.consent}</p>}
          </div>
          <Turnstile resetKey={attempt} onToken={setToken} />
          {errors.form && <p className="text-bad" role="alert">{errors.form}</p>}
          <Button type="submit" block loading={busy}><Send aria-hidden="true" />Send my application</Button>
        </div>
      </form>
      {done && (
        <div className="orient-pop" role="dialog" aria-modal="true" aria-labelledby="speak-pop-t" onClick={() => setDone(null)}>
          <div className="orient-pop__card" onClick={(e) => e.stopPropagation()}>
            <div className="orient-pop__dot" aria-hidden="true"><svg viewBox="0 0 24 24" width="44" height="44"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg></div>
            <p className="orient-pop__k">{call.title}</p>
            <h2 id="speak-pop-t" className="orient-pop__t">Thank you, {done}</h2>
            <p className="orient-pop__note">We got your application. The Talks team reviews every idea and will contact you if you’re shortlisted.</p>
            <button type="button" className="orient-pop__btn" onClick={() => setDone(null)} autoFocus>Done</button>
          </div>
        </div>
      )}
    </>
  );
}
