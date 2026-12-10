'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { signIn, signOut } from 'next-auth/react';
import { Admin } from './admin';

export function Account({ back }: { back: () => void }) {
  const [profile, setProfile] = useState<{ username: string; admin: boolean; discoverable: boolean } | null>();
  const [register, setRegister] = useState(false);
  const [migrate, setMigrate] = useState(true);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [admin, setAdmin] = useState(false);
  const [remove, setRemove] = useState(false);
  useEffect(() => {
    void fetch('/api/account').then((response) => response.json()).then(setProfile)
      .catch(() => { setProfile(null); setError('Account service unavailable.'); });
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError('');
    const form = new FormData(event.currentTarget);
    const username = String(form.get('username') ?? '');
    const password = String(form.get('password') ?? '');
    try {
      if (remove) {
        const response = await fetch('/api/account', {
          method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }),
        });
        if (!response.ok) throw new Error((await response.json()).error);
        await signOut({ redirect: false });
      } else {
        if (register) {
          const response = await fetch('/api/account', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password, migrate }),
          });
          if (!response.ok) throw new Error((await response.json()).error);
        }
        const result = await signIn('credentials', { username, password, redirect: false });
        if (!result?.ok) throw new Error('Could not sign in with those credentials.');
      }
      localStorage.removeItem('abyssiq-active');
      sessionStorage.removeItem('abyssiq-pressure-room');
      window.location.reload();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Account service unavailable.'); }
    finally { setPending(false); }
  }

  if (admin) return <Admin back={() => setAdmin(false)} />;
  return <section className="game-panel secondary-page">
    <button className="plain" onClick={back}>← Menu</button>
    <h1>{profile ? profile.username : register ? 'Create account' : 'Sign in'}</h1>
    {error && <p className="error" role="alert">{error}</p>}
    {profile && !remove && <>
      <label className="privacy-control"><input type="checkbox" checked={profile.discoverable} onChange={(event) => {
        const discoverable = event.target.checked;
        void fetch('/api/account', { method: 'PATCH', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ discoverable }) }).then((response) => {
            if (!response.ok) throw new Error('Privacy setting could not be saved.');
            setProfile({ ...profile, discoverable });
          }).catch((reason: Error) => setError(reason.message));
      }} /> Let players find me by exact username</label>
      <div className="buttons">
      <button onClick={() => {
        localStorage.removeItem('abyssiq-active');
        sessionStorage.removeItem('abyssiq-pressure-room');
        void signOut({ callbackUrl: '/' });
      }}>Sign out</button>
      {profile.admin && <button onClick={() => setAdmin(true)}>Administration</button>}
      <button onClick={() => {
        void fetch('/api/account/export').then(async (response) => {
          if (!response.ok) throw new Error('Data export is unavailable.');
          const url = URL.createObjectURL(await response.blob());
          const link = document.createElement('a');
          link.href = url;
          link.download = 'abyssiq-account.json';
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        }).catch((reason: Error) => setError(reason.message));
      }}>Export data</button>
      <button onClick={() => setRemove(true)}>Delete account</button>
    </div></>}
    {(profile === null || remove) && <form onSubmit={submit}>
      {!remove && <><label htmlFor="account-name">Username</label>
        <input id="account-name" name="username" required minLength={3} maxLength={24} autoComplete="username" /></>}
      <label htmlFor="account-password">{remove ? 'Enter your password to permanently delete your account' : 'Password'}</label>
      <input id="account-password" name="password" type="password" required minLength={12} maxLength={128}
        autoComplete={register ? 'new-password' : 'current-password'} />
      {register && <label><input type="checkbox" checked={migrate} onChange={(event) => setMigrate(event.target.checked)} /> Keep my guest dive history</label>}
      <div className="buttons">
        <button className="primary" disabled={pending}>{remove ? 'Permanently delete account' : register ? 'Create account' : 'Sign in'}</button>
        <button type="button" onClick={() => { if (remove) setRemove(false); else setRegister(!register); }}>
          {remove ? 'Cancel' : register ? 'I already have an account' : 'Create an account'}
        </button>
      </div>
    </form>}
  </section>;
}
