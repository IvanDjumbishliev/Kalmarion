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
    canonical: string; points: number; fact: string | null; aliases: { normalized: string }[];
  }[] }[];
}

interface Dashboard {
  completedGames: number;
  questions: BankEntry[];
  reports: { id: string; answer: string; round: { version: { prompt: string } } }[];
}

function exportQuestion(entry: BankEntry) {
  const { id, published, category, subcategory, difficulty, versions: [version] } = entry;
  return { id, published, category, subcategory, difficulty, prompt: version.prompt, sources: version.sources,
    answers: version.answers.map(({ canonical, points, fact, aliases }) => ({
      canonical, points, ...(fact ? { fact } : {}), aliases: aliases.map(({ normalized }) => normalized),
    })) };
}

export function Admin({ back }: { back: () => void }) {
  const [data, setData] = useState<Dashboard>();
  const [message, setMessage] = useState('');
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    const response = await fetch('/api/admin');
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
      setMessage(result.ok ? 'Saved.' : result.canonical ? `${result.canonical} · ${result.points} points` : 'No accepted match.');
      await load();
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
      {data.questions.map((entry) => <details key={entry.id}><summary>{entry.versions[0].prompt} · {entry.published ? 'Published' : 'Draft'}</summary>
        <p>{entry.id} · {entry.category}</p>
        <div className="buttons">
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
      <h2>Answer reports</h2>
      {data.reports.length === 0 && <p>No reports to review.</p>}
      {data.reports.map((report) => <p key={report.id}>{report.round.version.prompt} · {report.answer}{' '}
        <button disabled={busy} onClick={() => void send({ action: 'dismiss', report: report.id })}>Dismiss</button></p>)}
    </>}
  </section>;
}
