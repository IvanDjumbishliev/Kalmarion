'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { parseQuestionCsv } from '../lib/csv';

interface BankEntry {
  id: string;
  published: boolean;
  category: string;
  subcategory: string;
  difficulty: string;
  versions: { prompt: string; sources: string[]; answers: {
    canonical: string; points: number; fact: string | null; aliases: { normalized: string; precise: string | null }[];
  }[] }[];
}

interface Dashboard {
  completedGames: number;
  usernames: { id: string; displayName: string; count: number }[];
  questions: BankEntry[];
  reports: { id: string; answer: string; round: { version: { prompt: string } } }[];
}

function exportQuestion(entry: BankEntry) {
  const { id, published, category, subcategory, difficulty, versions: [version] } = entry;
  return { id, published, category, subcategory, difficulty, prompt: version.prompt, sources: version.sources,
    answers: version.answers.map(({ canonical, points, fact, aliases }) => ({
      canonical, points, ...(fact ? { fact } : {}), aliases: aliases.map(({ normalized, precise }) => ({ normalized, precise })),
    })) };
}

export function Admin({ back }: { back: () => void }) {
  const [data, setData] = useState<Dashboard>();
  const [message, setMessage] = useState('');
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');

  async function load(query = '') {
    const response = await fetch('/api/admin?search=' + encodeURIComponent(query));
    if (!response.ok) throw new Error('Administration is unavailable.');
    setData(await response.json());
  }

  useEffect(() => {
    queueMicrotask(() => void load().catch((error: Error) => setMessage(error.message)));
  }, []);

  async function send(command: object) {
    setBusy(true);
    try {
      const response = await fetch('/api/admin', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      if (result.frequency) {
        setMessage(result.frequency.length ? result.frequency
          .map(({ canonical, total }: { canonical: string; total: number }) => `${canonical}: ${total}`).join(' · ')
          : 'No accepted submissions for this version.');
        return;
      }
      setMessage(result.ok ? 'Saved.' : result.canonical ? `${result.canonical} · ${result.points} points` : 'No accepted match.');
      await load(search);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not save.'); }
    finally { setBusy(false); }
  }

  function importText(event: FormEvent) {
    event.preventDefault();
    try {
      const questions = draft.trim().startsWith('[') ? JSON.parse(draft) : parseQuestionCsv(draft);
      void send({ action: 'import', questions });
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Import could not be parsed.'); }
  }

  return <section className="game-panel secondary-page">
    <button className="plain" onClick={back}>← Account</button>
    <h1>Administration</h1>
    <p role="status">{message}</p>
    {data && <>
      <p>{data.completedGames} completed dives</p>
      <form onSubmit={importText}>
        <label htmlFor="import">Create, edit, or import questions (JSON or CSV)</label>
        <textarea id="import" rows={10} value={draft} onChange={(event) => setDraft(event.target.value)} />
        <div className="buttons">
          <button className="primary" disabled={busy || !draft.trim()}>Import questions</button>
          <button type="button" onClick={() => {
            const url = URL.createObjectURL(new Blob([JSON.stringify(data.questions.map(exportQuestion), null, 2)], { type: 'application/json' }));
            const link = document.createElement('a');
            link.href = url;
            link.download = 'abyssiq-questions.json';
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          }}>Export questions</button>
        </div>
      </form>
      <h2>Question bank</h2>
      <form onSubmit={(event) => {
        event.preventDefault();
        void load(search).catch((error: Error) => setMessage(error.message));
      }}>
        <label htmlFor="find-question">Search by question or ID</label>
        <input id="find-question" value={search} onChange={(event) => setSearch(event.target.value)} />
        <button>Search question bank</button>
      </form>
      {data.questions.map((entry) => <details key={entry.id}><summary>{entry.versions[0].prompt} · {entry.published ? 'Published' : 'Draft'}</summary>
        <p>{entry.id} · {entry.category}</p>
        <div className="buttons">
          <button disabled={busy} onClick={() => void send({ action: 'frequency', question: entry.id })}>Observed answers</button>
          <button onClick={() => setDraft(JSON.stringify([exportQuestion(entry)], null, 2))}>Edit</button>
          <button disabled={busy} onClick={() => void send({ action: 'publish', question: entry.id, published: !entry.published })}>
            {entry.published ? 'Deactivate' : 'Publish'}
          </button>
        </div>
        <form onSubmit={(event) => {
          event.preventDefault();
          void send({ action: 'test', question: entry.id, answer: new FormData(event.currentTarget).get('answer') });
        }}>
          <label htmlFor={`test-${entry.id}`}>Test an answer</label>
          <input id={`test-${entry.id}`} name="answer" required maxLength={160} />
          <button disabled={busy}>Test match</button>
        </form>
      </details>)}
      <h2>Daily schedule</h2>
      <form onSubmit={(event) => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        void send({ action: 'schedule', day: fields.get('day'), ids: String(fields.get('ids')).split(/\s*,\s*/) });
      }}>
        <label htmlFor="admin-day">Challenge date (UTC)</label>
        <input id="admin-day" name="day" type="date" required />
        <label htmlFor="admin-ids">Seven comma-separated question IDs</label>
        <input id="admin-ids" name="ids" required />
        <button disabled={busy}>Schedule challenge</button>
      </form>
      <h2>Username reports</h2>
      {data.usernames.length === 0 && <p>No usernames to review.</p>}
      {data.usernames.map(({ id, displayName, count }) => <p key={id}>{displayName} · {count} reports{' '}
        <button disabled={busy} onClick={() => void send({ action: 'moderate', target: id, hide: true })}>Hide display name</button>{' '}
        <button disabled={busy} onClick={() => void send({ action: 'moderate', target: id, hide: false })}>Dismiss reports</button>
      </p>)}
      <h2>Answer reports</h2>
      {data.reports.length === 0 && <p>No reports to review.</p>}
      {data.reports.map((report) => <p key={report.id}>{report.round.version.prompt} · {report.answer}{' '}
        <button disabled={busy} onClick={() => void send({ action: 'dismiss', report: report.id })}>Dismiss</button></p>)}
    </>}
  </section>;
}
