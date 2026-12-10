'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { PixelCreature } from './pixel-creature';

interface Contact { id: string; displayName: string; status: string; incoming: boolean }
interface Score { rank: number; name: string; score: number; completedAt?: string; character?: string }

export function Friends({ back, join }: { back: () => void; join: (code: string) => void }) {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [blocked, setBlocked] = useState<{ id: string; displayName: string }[]>([]);
  const [invitations, setInvitations] = useState<{ id: string; displayName: string; code: string }[]>([]);
  const [room, setRoom] = useState('');
  const [found, setFound] = useState<{ id: string; displayName: string } | null>();
  const [message, setMessage] = useState('');
  async function load() {
    const response = await fetch('/api/friends');
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    setContacts(data.contacts);
    setBlocked(data.blocked);
    setInvitations(data.invitations);
  }
  useEffect(() => {
    queueMicrotask(() => {
      setRoom(sessionStorage.getItem('abyssiq-pressure-room') ?? '');
      void load().catch((error: Error) => setMessage(error.message));
    });
  }, []);

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const name = String(new FormData(event.currentTarget).get('username'));
      const response = await fetch('/api/friends?username=' + encodeURIComponent(name));
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setFound(data);
      setMessage(data ? '' : 'No matching player.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Search unavailable.'); }
  }

  async function change(action: string, id: string, code?: string) {
    try {
      const response = await fetch('/api/friends', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, id, code }),
      });
      if (!response.ok) throw new Error((await response.json()).error);
      setMessage(action === 'request' ? 'Friend request sent.' : action === 'invite' ? 'Room invitation sent.'
        : action === 'report' ? 'Username report submitted.' : action === 'block' ? 'Player blocked.' : '');
      setFound(undefined);
      await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not update friends.'); }
  }

  return <section className="game-panel secondary-page">
    <button className="plain" onClick={back}>← Menu</button>
    <h1>Friends</h1>
    <p role="status">{message}</p>
    {invitations.length > 0 && <section><h2>Party invitations</h2><ul className="party-roster">
      {invitations.map(({ id, displayName, code }) => <li key={id + code}>
        {displayName} invited you to Pressure Party
        <div className="buttons"><button onClick={() => join(code)}>Join lobby</button>
          <button onClick={() => void change('dismiss', id, code)}>Dismiss</button></div>
      </li>)}
    </ul></section>}
    <form onSubmit={search}>
      <label htmlFor="friend-search">Find by exact username</label>
      <input id="friend-search" name="username" required maxLength={24} />
      <button>Search</button>
    </form>
    {found && <p>{found.displayName} <button onClick={() => void change('request', found.id)}>Send friend request</button></p>}
    <ul className="party-roster">{contacts.map((contact) => <li key={contact.id}>
      <strong>{contact.displayName}</strong>
      <div className="buttons">
        {contact.status === 'accepted' ? <>
          {room && <button onClick={() => void change('invite', contact.id, room)}>Invite to room</button>}
          <button onClick={() => void change('remove', contact.id)}>Remove friend</button>
        </>
          : contact.incoming ? <>
            <button onClick={() => void change('accept', contact.id)}>Accept</button>
            <button onClick={() => void change('remove', contact.id)}>Decline</button>
          </> : <button onClick={() => void change('remove', contact.id)}>Cancel request</button>}
        <button onClick={() => void change('block', contact.id)}>Block</button>
        <button onClick={() => void change('report', contact.id)}>Report username</button>
      </div>
    </li>)}</ul>
    {blocked.length > 0 && <details><summary>Blocked players</summary>
      {blocked.map(({ id, displayName }) => <p key={id}>{displayName} <button onClick={() => void change('unblock', id)}>Unblock</button></p>)}
    </details>}
  </section>;
}

export function Leaderboard({ back, packs }: { back: () => void; packs: string[] }) {
  const [scope, setScope] = useState('daily');
  const [pack, setPack] = useState('');
  const [page, setPage] = useState(0);
  const [scores, setScores] = useState<Score[]>();
  const [error, setError] = useState('');
  useEffect(() => {
    const cancel = new AbortController();
    const params = new URLSearchParams({ scope, page: String(page), pack: scope === 'expedition' ? pack : '' });
    void fetch('/api/leaderboard?' + params, { signal: cancel.signal }).then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setScores(data);
      setError('');
    }).catch((reason: unknown) => {
      if (!cancel.signal.aborted) { setScores(undefined); setError(reason instanceof Error ? reason.message : 'Scores unavailable.'); }
    });
    return () => cancel.abort();
  }, [scope, page, pack]);

  return <section className="game-panel secondary-page">
    <button className="plain" onClick={back}>← Menu</button>
    <h1>Leaderboards</h1>
    <label htmlFor="leaderboard">Leaderboard</label>
    <select id="leaderboard" value={scope} onChange={(event) => {
      setScores(undefined); setError(''); setScope(event.target.value); setPage(0);
    }}>
      {Object.entries({ daily: 'Daily', weekly: 'Weekly', 'all-time': 'All-time', friends: 'Friends',
        endless: 'Endless Ocean', expedition: 'Expeditions', multiplayer: 'Pressure Party' })
        .map(([value, name]) => <option key={value} value={value}>{name}</option>)}
    </select>
    {scope === 'expedition' && <><label htmlFor="league-pack">Expedition</label>
      <select id="league-pack" value={pack} onChange={(event) => {
        setScores(undefined); setPack(event.target.value); setPage(0);
      }}><option value="">All expeditions</option>{packs.map((name) => <option key={name}>{name}</option>)}</select></>}
    {error ? <p role="alert">{error}</p> : !scores ? <p role="status">Loading scores…</p> : scores.length === 0 ?
      <p>No scores on this leaderboard page.</p> : <ol className="party-roster">
        {scores.map((item) => <li key={item.rank}><span className="party-diver">#{item.rank}{item.character && <PixelCreature name={item.character} />} {item.name}</span>
          <strong>{item.score} {scope === 'multiplayer' ? 'wins' : 'pts'}</strong></li>)}
      </ol>}
    <div className="buttons">
      <button disabled={page === 0} onClick={() => setPage(page - 1)}>Previous page</button>
      <button disabled={scores?.length !== 25} onClick={() => setPage(page + 1)}>Next page</button>
    </div>
  </section>;
}
