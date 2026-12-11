'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { parseQuestionCsv } from '../lib/csv';

interface BankEntry {
  id: string;
  published: boolean;
  category: string;
  subcategory: string;
  difficulty: string;
  versions: { revision: number; scoringVersion: number; prompt: string; sources: string[]; answers: {
    canonical: string; points: number; fact: string | null; aliases: { normalized: string; precise: string | null }[];
  }[] }[];
}

interface RarityReview {
  question: string;
  revision: number;
  sampleSize: number;
  unmappedSampleSize: number;
  minimumSampleSize: number;
  answers: {
    canonical: string;
    points: number;
    tier: string;
    validSubmissions: number;
    observedFrequency: number | null;
    potentialDisagreement: string | null;
  }[];
}

const rarityTiers = [
  { points: 10, name: 'Surface' }, { points: 15, name: 'Overthought' },
  { points: 30, name: 'Drift' }, { points: 60, name: 'Twilight' },
  { points: 85, name: 'Abyssal' }, { points: 100, name: 'Uncharted' },
];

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
  const [rarityReviews, setRarityReviews] = useState<Record<string, RarityReview>>({});
  const [rarityDrafts, setRarityDrafts] = useState<Record<string, Record<string, number>>>({});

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
      setMessage(result.revision ? `Published scoring revision ${result.revision}. Historical games and schedules are unchanged.`
        : result.ok ? 'Saved.' : result.canonical ? `${result.canonical} · ${result.points} points` : 'No accepted match.');
      if (result.revision) {
        setRarityReviews((current) => { const next = { ...current }; delete next[(command as { question: string }).question]; return next; });
        setRarityDrafts((current) => { const next = { ...current }; delete next[(command as { question: string }).question]; return next; });
      }
      await load(search);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not save.'); }
    finally { setBusy(false); }
  }

  async function reviewRarity(question: string) {
    setBusy(true);
    try {
      const response = await fetch('/api/admin', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'frequency', question }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      const review = result.review as RarityReview | null;
      if (!review) throw new Error('Question version is unavailable.');
      setRarityReviews((current) => ({ ...current, [question]: review }));
      setRarityDrafts((current) => ({ ...current, [question]: Object.fromEntries(review.answers.map((answer) => [answer.canonical, answer.points])) }));
      setMessage('Observed frequency uses each player’s first recorded valid answer for this question.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not load rarity review.'); }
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
          <button disabled={busy} onClick={() => void reviewRarity(entry.id)}>Review observed rarity</button>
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
        {rarityReviews[entry.id] && (() => {
          const review = rarityReviews[entry.id];
          const assignments = rarityDrafts[entry.id] ?? {};
          const changed = review.answers.some((answer) => assignments[answer.canonical] !== answer.points);
          const oneUncharted = review.answers.filter((answer) => assignments[answer.canonical] === 100).length === 1;
          return <section className="rarity-review" aria-label={`Rarity review for ${entry.id}`}>
            <h3>Rarity review · revision {review.revision}</h3>
            <p>
              Sample: {review.sampleSize} distinct players whose first recorded valid answer maps to the current answer list; at least {review.minimumSampleSize} are needed to flag a possible mismatch.
              Frequencies are shares among mapped valid answers. {review.unmappedSampleSize > 0 && `${review.unmappedSampleSize} older answers did not match the current answer list and were excluded. `}
              An answer with no submissions is marked “none observed,” not treated as proven rare.
            </p>
            <div className="table-scroll">
              <table>
                <thead><tr><th>Answer</th><th>Current tier</th><th>Valid submissions</th><th>Observed frequency</th><th>Sample size</th><th>Review signal</th><th>New tier</th></tr></thead>
                <tbody>{review.answers.map((answer) => <tr key={answer.canonical}>
                  <th scope="row">{answer.canonical}</th>
                  <td>{answer.tier}</td>
                  <td>{answer.validSubmissions}</td>
                  <td>{answer.validSubmissions === 0 ? (review.sampleSize ? '0.0% · none observed' : 'No observations') : `${(answer.observedFrequency! * 100).toFixed(1)}%`}</td>
                  <td>{review.sampleSize}</td>
                  <td>{answer.potentialDisagreement ? `Possible mismatch: ${answer.potentialDisagreement}` : '—'}</td>
                  <td><label className="sr-only" htmlFor={`rarity-${entry.id}-${answer.canonical}`}>New rarity for {answer.canonical}</label>
                    <select id={`rarity-${entry.id}-${answer.canonical}`} value={assignments[answer.canonical] ?? answer.points}
                      onChange={(event) => setRarityDrafts((current) => ({
                        ...current, [entry.id]: { ...(current[entry.id] ?? assignments), [answer.canonical]: Number(event.target.value) },
                      }))}>
                      {rarityTiers.map((tier) => <option key={tier.points} value={tier.points}>{tier.name} · {tier.points}</option>)}
                    </select>
                  </td>
                </tr>)}</tbody>
              </table>
            </div>
            <button className="primary" disabled={busy || !changed || !oneUncharted} onClick={() => void send({
              action: 'publish-rarity', question: entry.id, expectedRevision: review.revision,
              assignments: review.answers.map(({ canonical }) => ({ canonical, points: assignments[canonical] })),
            })}>Publish new rarity revision</button>
          </section>;
        })()}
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
