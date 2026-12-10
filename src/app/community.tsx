'use client';

import { useEffect, useState, type FormEvent } from 'react';

interface Contact { id: string; displayName: string; status: string; incoming: boolean }
interface Score { rank: number; name: string; score: number; completedAt?: string }

export function Friends({ back }: { back: () => void }) {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [found, setFound] = useState<{ id: string; displayName: string } | null>();
  const [message, setMessage] = useState('');
  async function load() {
    const response = await fetch('/api/friends');
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    setContacts(data);
  }
  useEffect(() => { queueMicrotask(() => void load().catch((error: Error) => setMessage(error.message))); }, []);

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

  async function change(action: string, id: string) {
    try {
      const response = await fetch('/api/friends', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, id }),
      });
      if (!response.ok) throw new Error((await response.json()).error);
      setMessage(action === 'request' ? 'Friend request sent.' : '');
      setFound(undefined);
      await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not update friends.'); }
  }

  return <section className="game-panel secondary-page">
    <button className="plain" onClick={back}>← Menu</button>
    <h1>Friends</h1>
    <p role="status">{message}</p>
    <form onSubmit={search}>
      <label htmlFor="friend-search">Find by exact username</label>
      <input id="friend-search" name="username" required maxLength={24} />
      <button>Search</button>
    </form>
    {found && <p>{found.displayName} <button onClick={() => void change('request', found.id)}>Send friend request</button></p>}
    <ul className="party-roster">{contacts.map((contact) => <li key={contact.id}>
      <strong>{contact.displayName}</strong>
      <div className="buttons">
        {contact.status === 'accepted' ? <button onClick={() => void change('remove', contact.id)}>Remove friend</button>
          : contact.incoming ? <>
            <button onClick={() => void change('accept', contact.id)}>Accept</button>
            <button onClick={() => void change('remove', contact.id)}>Decline</button>
          </> : <button onClick={() => void change('remove', contact.id)}>Cancel request</button>}
      </div>
    </li>)}</ul>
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
        {scores.map((item) => <li key={item.rank}><span>#{item.rank} · {item.name}</span>
          <strong>{item.score} {scope === 'multiplayer' ? 'wins' : 'pts'}</strong></li>)}
      </ol>}
    <div className="buttons">
      <button disabled={page === 0} onClick={() => setPage(page - 1)}>Previous page</button>
      <button disabled={scores?.length !== 25} onClick={() => setPage(page + 1)}>Next page</button>
    </div>
  </section>;
}
