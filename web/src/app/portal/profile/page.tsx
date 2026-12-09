'use client';
// Profile (FR-2.5) and session controls (FR-2.4).
import { Camera, Image as ImageIcon, KeyRound, LogOut, MonitorSmartphone } from 'lucide-react';
import { AccountSecurity } from '@/components/portal/AccountSecurity';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { usePortal } from '@/components/portal/PortalContext';
import { usePhotoAdjust } from '@/components/portal/PhotoAdjust';
import { ThemeToggle } from '@/components/ThemeToggle';
import { useToast } from '@/components/Toast';
import { Avatar, Button, DivTag, TextArea, TextInput } from '@/components/ui';
import { api } from '@/lib/api';
import { roleLabel } from '@/lib/roles';

export default function ProfilePage() {
  const { me, reload } = usePortal();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState(me.name);
  const [major, setMajor] = useState('');
  const [semester, setSemester] = useState('');
  const [phone, setPhone] = useState('');
  const [bio, setBio] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  // Fill the form with what is already saved.
  useEffect(() => {
    api.getMyDetails().then((d) => { setMajor(d.major ?? ''); setSemester(d.semester ? String(d.semester) : ''); setPhone(d.phone ?? ''); setBio(d.bio ?? ''); }).catch(() => {});
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('save');
    try {
      await api.updateProfile({
        name: name.trim() || undefined,
        major: major.trim() || null,
        semester: semester ? Number(semester) : null,
        phone: phone.trim() || null,
        ...(me.role && me.role !== 'associate' ? { bio: bio.trim() || null } : {}),
      });
      reload();
      toast('ok', 'Profile saved.');
    } catch (x) {
      toast('bad', "That didn't save.", (x as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const { adjust, dialog: adjustDialog } = usePhotoAdjust();
  const pickPhoto = async (picked: File | undefined) => {
    if (!picked) return;
    const file = await adjust(picked, { round: true, title: 'Adjust your photo' });
    if (!file) return;
    setBusy('photo');
    try {
      const url = await api.uploadAvatar(file);
      await api.updateProfile({ photo_url: url });
      reload();
      toast('ok', 'Photo updated.', 'Everyone in the portal sees it now.');
    } catch (x) { toast('bad', 'Photo not changed.', (x as Error).message); } finally { setBusy(null); }
  };
  const coverRef = useRef<HTMLInputElement>(null);
  const pickCover = async (picked: File | undefined) => {
    if (!picked) return;
    const file = await adjust(picked, { aspect: 4, title: 'Adjust your cover' });
    if (!file) return;
    setBusy('cover');
    try { await api.updateProfile({ cover_url: await api.uploadAvatar(file, 1600) }); reload(); toast('ok', 'Cover updated.'); }
    catch (x) { toast('bad', 'Cover not changed.', (x as Error).message); } finally { setBusy(null); }
  };
  const removeCover = async () => {
    setBusy('cover');
    try { await api.updateProfile({ cover_url: null }); reload(); toast('ok', 'Cover removed.'); }
    catch (x) { toast('bad', 'Cover not removed.', (x as Error).message); } finally { setBusy(null); }
  };
  const removePhoto = async () => {
    setBusy('photo');
    try { await api.updateProfile({ photo_url: null }); reload(); toast('ok', 'Photo removed.'); }
    catch (x) { toast('bad', 'Photo not removed.', (x as Error).message); } finally { setBusy(null); }
  };
  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw.length < 8) { toast('bad', 'Use at least 8 characters.'); return; }
    if (pw !== pw2) { toast('bad', 'The two passwords don’t match.'); return; }
    setBusy('pw');
    try { await api.changePassword(pw); setPw(''); setPw2(''); toast('ok', 'Password changed.', 'Use the new one next time you log in.'); }
    catch (x) { toast('bad', 'Password not changed.', (x as Error).message); } finally { setBusy(null); }
  };
  const signOut = async (everywhere: boolean) => {
    setBusy(everywhere ? 'all' : 'out');
    await api.signOut(everywhere);
    router.replace('/login');
  };

  const isBoard = !!me.role && me.role !== 'associate';
  const scopeName = me.team_name ?? me.division_name;

  return (
    <div className="grid gap-s5 max-w-[1080px]">
      {/* Header: cover, big photo, who you are */}
      <section className="tx-card !p-0 overflow-hidden">
        <div className="profile-cover" style={me.cover_url ? { backgroundImage: `url(${me.cover_url})` } : undefined}>
          <div className="absolute right-s3 top-s3 flex gap-s2 z-[1]">
            <input ref={coverRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { pickCover(e.target.files?.[0]); e.target.value = ''; }} />
            <button type="button" className="profile-cover__btn" onClick={() => coverRef.current?.click()} disabled={busy === 'cover'}><ImageIcon size={16} aria-hidden="true" />{busy === 'cover' ? 'Saving…' : me.cover_url ? 'Change cover' : 'Add cover'}</button>
            {me.cover_url && <button type="button" className="profile-cover__btn" onClick={removeCover} disabled={busy === 'cover'}>Remove</button>}
          </div>
        </div>
        <div className="px-s4 md:px-s6 pb-s5 pt-s3 flex flex-wrap items-end gap-s4">
          <div className="relative shrink-0 -mt-[72px]">
            <button type="button" onClick={() => fileRef.current?.click()} className="relative block bg-transparent border-0 p-0 cursor-pointer rounded-full profile-avatar" aria-label="Change profile photo" disabled={busy === 'photo'}>
              <Avatar name={me.name} photo={me.photo_url} size={112} />
              <span className="absolute right-[4px] bottom-[4px] w-[34px] h-[34px] rounded-full bg-accent text-on-accent grid place-items-center profile-avatar__cam"><Camera size={16} aria-hidden="true" /></span>
            </button>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { pickPhoto(e.target.files?.[0]); e.target.value = ''; }} />
            {adjustDialog}
          </div>
          <div className="min-w-0 flex-1 grid gap-s1 pb-s1">
            <h1 className="h2 [overflow-wrap:anywhere]">{me.name}</h1>
            <div className="flex flex-wrap items-center gap-s2">
              {me.role && <span className="tx-chip tx-chip--soft">{roleLabel[me.role]}</span>}
              {scopeName && <DivTag kind={me.division_kind}>{scopeName}</DivTag>}
              <span className="text-body-sm text-ink-3 [overflow-wrap:anywhere]">{me.email}</span>
            </div>
          </div>
          <div className="flex gap-s2 pb-s1">
            <Button small variant="secondary" onClick={() => fileRef.current?.click()} loading={busy === 'photo'}><Camera size={16} aria-hidden="true" />{me.photo_url ? 'New photo' : 'Add photo'}</Button>
            {me.photo_url && <Button small variant="ghost" onClick={removePhoto}>Remove</Button>}
          </div>
        </div>
      </section>

      <div className="grid gap-s5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="grid gap-s5">
          <form className="tx-card grid gap-s4" onSubmit={save} aria-labelledby="about-me">
            <div><h2 id="about-me" className="h4">About you</h2><p className="text-body-sm text-ink-3">How the team sees you in the portal.</p></div>
            <TextInput label="Name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
            <div className="grid gap-s4 sm:grid-cols-[minmax(0,1fr)_140px]">
              <TextInput label="Major" value={major} onChange={(e) => setMajor(e.target.value)} placeholder="e.g. Computer Science" />
              <TextInput label="Semester" type="number" min={1} max={12} value={semester} onChange={(e) => setSemester(e.target.value)} />
            </div>
            <TextInput label="Phone / WhatsApp" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+20"
              help="Only you, executives and curators can see it." />
            {isBoard && (
              <div className="grid gap-s3 pt-s2 border-t border-line">
                <TextArea label="Board intro" rows={4} maxLength={400} value={bio} onChange={(e) => setBio(e.target.value)}
                  placeholder="A line or two about you: what you study, what you lead, what you love about TEDxGUC."
                  help={`Shown on the public Board page. ${400 - bio.length} characters left.`} />
                <div className="profile-preview" aria-label="Preview on the Board page">
                  <span className="tx-label">Preview on the Board page</span>
                  <div className="flex gap-s3 items-start mt-s2">
                    <Avatar name={name || me.name} photo={me.photo_url} size={48} />
                    <div className="min-w-0"><div className="font-semibold">{name || me.name}</div><div className="text-caption text-ink-3">{me.role ? roleLabel[me.role] : ''}{scopeName ? ` · ${scopeName}` : ''}</div>
                      <p className="text-body-sm text-ink-2 mt-s1 whitespace-pre-line">{bio.trim() || 'Your intro shows here.'}</p></div>
                  </div>
                </div>
              </div>
            )}
            <Button type="submit" loading={busy === 'save'} className="justify-self-start">Save changes</Button>
          </form>

          <form id="password" className="tx-card grid gap-s4 scroll-mt-[88px]" onSubmit={changePassword} aria-labelledby="pw-h">
            <div><h2 id="pw-h" className="h4 flex items-center gap-s2"><KeyRound size={18} aria-hidden="true" />Password</h2><p className="text-body-sm text-ink-3">At least 8 characters.</p></div>
            <div className="grid gap-s4 grid-cols-1 sm:grid-cols-2">
              <TextInput label="New password" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
              <TextInput label="Repeat it" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
            </div>
            <Button type="submit" variant="secondary" loading={busy === 'pw'} className="justify-self-start">Change password</Button>
          </form>
          <AccountSecurity email={me.email} role={me.role} />
        </div>

        <aside className="grid gap-s5">
          <section className="tx-card grid gap-s3" aria-labelledby="look">
            <h2 id="look" className="h4">Appearance</h2>
            <div className="flex items-center justify-between gap-s3"><span className="text-body-sm text-ink-2">Light or dark</span><ThemeToggle /></div>
          </section>
          <section className="tx-card grid gap-s3" aria-labelledby="sess">
            <h2 id="sess" className="h4">Sessions</h2>
            <Button variant="secondary" onClick={() => signOut(false)} loading={busy === 'out'}><LogOut aria-hidden="true" />Sign out</Button>
            <Button variant="danger" onClick={() => signOut(true)} loading={busy === 'all'}><MonitorSmartphone aria-hidden="true" />Sign out everywhere</Button>
            <p className="text-caption text-ink-3">Lost your phone? “Sign out everywhere” ends every session on every device.</p>
          </section>
        </aside>
      </div>
    </div>
  );
}
