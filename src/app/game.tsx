'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Ocean } from './ocean';
import { StreakCalendar } from './streak-calendar';
import { PixelCreature } from './pixel-creature';
import { ExpeditionList } from './expedition-list';
import { Party } from './party';
import { Account } from './account';
import { Friends, Leaderboard } from './community';
import { applyAudio, cue, defaultAudio, prepareAudio, rarityCue, type AudioSettings } from '../lib/audio';
import { CHARACTERS, unlockedCharacter } from '../lib/characters';
import { challengeNumber, TIERS, ZONES, zoneIndex } from '../lib/scoring';
import type { DiveView, Mode } from '../lib/dives';

interface Profile {
  today: string;
  character: string;
  history: { id: string; mode: string; day: string | null; pack: string | null; score: number; competitive: boolean }[];
  archive: string[];
  packs: string[];
  expeditions: { name: string; count: number; completed: number; best: number }[];
  days: string[];
  streak: number;
  longest: number;
  games: number;
  best: number;
  average: number;
  points: number;
  answered: number;
  correct: number;
  accuracy: number;
  rarity: Record<string, number>;
  favorite?: string;
  strongest?: string;
  dailyScore?: number;
  percentile: number | null;
  multiplayer: { games: number; wins: number };
}

const modes = { daily: 'Daily Descent', endless: 'Endless Ocean', archive: 'Dive Log', expedition: 'Expedition' };
const activeKey = 'abyssiq-active';

export function Game() {
  const [game, setGame] = useState<DiveView | null>(null);
  const [profile, setProfile] = useState<Profile>();
  const [page, setPage] = useState('menu');
  const [invitedCode, setInvitedCode] = useState('');
  const [answer, setAnswer] = useState('');
  const [seconds, setSeconds] = useState(25);
  const [reset, setReset] = useState('');
  const [archiveQuery, setArchiveQuery] = useState('');
  const [archiveFilter, setArchiveFilter] = useState('all');
  const [highContrast, setHighContrast] = useState(false);
  const [textScale, setTextScale] = useState('normal');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reviewLast, setReviewLast] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [creature, setCreature] = useState('Pip');
  const [audio, setAudio] = useState(defaultAudio);
  const audioRef = useRef(defaultAudio);
  const requestLock = useRef(false);
  const expiredRound = useRef('');
  const clockOffset = useRef(0);
  const field = useRef<HTMLInputElement>(null);
  const longestSeen = useRef<number | null>(null);
  const outgoingDrafts = useRef(Promise.resolve());
  const queuedDraft = useRef<{ action: string; id: string; roundId: string; answer: string } | null>(null);
  const draftTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function flushDraft() {
    if (draftTimer.current) clearTimeout(draftTimer.current);
    const command = queuedDraft.current;
    queuedDraft.current = null;
    if (command) {
      outgoingDrafts.current = outgoingDrafts.current.then(async () => { await send(command); })
        .catch(() => undefined);
    }
    return outgoingDrafts.current;
  }

  async function send(command: object) {
    const response = await fetch('/api/dive', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    return data as DiveView;
  }

  async function refreshProfile() {
    const response = await fetch('/api/profile');
    if (!response.ok) throw new Error('Player data is unavailable.');
    const state: Profile = await response.json();
    const previous = longestSeen.current;
    if (previous !== null) {
      const unlocked = CHARACTERS.find(({ days }) => days > previous && days <= state.longest);
      if (unlocked) {
        setNotice(`${unlocked.name} unlocked.`);
        cue('unlock', audioRef.current);
      }
    }
    longestSeen.current = state.longest;
    setProfile(state);
    setCreature(state.character);
  }

  function show(state: DiveView) {
    clockOffset.current = state.now - Date.now();
    setSeconds(state.active ? Math.max(0, Math.ceil((state.active.deadline - state.now) / 1000)) : 0);
    setGame(state);
    setAnswer(state.active?.draft ?? '');
    setPage('game');
    if (state.completed) {
      localStorage.removeItem(activeKey);
      void refreshProfile().catch(() => undefined);
    } else {
      localStorage.setItem(activeKey, state.id);
    }
  }

  async function act(command: object) {
    if (requestLock.current) return;
    requestLock.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if ('action' in command && command.action === 'resume') await flushDraft();
      const state = await send(command);
      setReviewLast(state.completed && !!game?.active);
      if (game?.active && !state.active && state.id === game.id) {
        const points = state.results.at(-1)?.points;
        cue(rarityCue[points ?? 0], audioRef.current);
      }
      show(state);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Connection lost. Try again.');
    } finally {
      requestLock.current = false;
      setBusy(false);
    }
  }

  useEffect(() => {
    const active = localStorage.getItem(activeKey);
    try {
      const saved = JSON.parse(localStorage.getItem('abyssiq-audio') ?? 'null') as AudioSettings | null;
      if (saved && typeof saved.muted === 'boolean' &&
        [saved.master, saved.music, saved.effects].every((level) => Number.isFinite(level) && level >= 0 && level <= 1)) {
        audioRef.current = saved;
        queueMicrotask(() => setAudio(saved));
      }
    } catch { /* Use default preferences when storage is invalid. */ }
    const savedContrast = localStorage.getItem('abyssiq-contrast') === 'true';
    const savedScale = localStorage.getItem('abyssiq-text') === 'large' ? 'large' : 'normal';
    document.documentElement.dataset.contrast = String(savedContrast);
    document.documentElement.dataset.text = savedScale;
    queueMicrotask(() => { setHighContrast(savedContrast); setTextScale(savedScale); });
    if (localStorage.getItem('abyssiq-reduced') === 'true') queueMicrotask(() => setReduced(true));
    queueMicrotask(() => {
      void refreshProfile().then(() => active ? send({ action: 'resume', id: active }) : null)
        .then((state) => { if (state) show(state); })
        .catch(() => setError('Could not connect to AbyssIQ. Reload to try again.'));
    });
  // Restore a saved dive once on page load.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const update = () => {
      const remaining = Math.max(0, Math.ceil((Date.parse(new Date().toISOString().slice(0, 10)) + 86_400_000 - Date.now()) / 1000));
      setReset([Math.floor(remaining / 3600), Math.floor(remaining / 60) % 60, remaining % 60]
        .map((value) => String(value).padStart(2, '0')).join(':'));
    };
    queueMicrotask(update);
    const interval = setInterval(update, 1000);
    return () => clearInterval(interval);
  }, []);

  const round = game?.active;
  useEffect(() => {
    if (!round || !game) return;
    if (window.matchMedia('(pointer: fine)').matches) field.current?.focus();
    const id = game.id;
    let last = 25;
    function tick() {
      if (!round) return;
      const remaining = Math.max(0, Math.ceil((round.deadline - Date.now() - clockOffset.current) / 1000));
      setSeconds(remaining);
      if (remaining === 5 && last > 5) cue('warning', audioRef.current);
      last = remaining;
      if (!remaining && expiredRound.current !== round.id && !requestLock.current) {
        expiredRound.current = round.id;
        void act({ action: 'resume', id });
      }
    }
    const timer = window.setInterval(tick, 100);
    return () => clearInterval(timer);
  // A new server round has its own absolute deadline.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game?.id, round?.id, round?.deadline]);

  function draft(value: string) {
    setAnswer(value);
    if (!game || !round) return;
    queuedDraft.current = { action: 'draft', id: game.id, roundId: round.id, answer: value };
    if (draftTimer.current) clearTimeout(draftTimer.current);
    draftTimer.current = setTimeout(() => void flushDraft(), seconds <= 2 ? 0 : 125);
  }

  function updateAudio(settings: AudioSettings) {
    audioRef.current = settings;
    setAudio(settings);
    localStorage.setItem('abyssiq-audio', JSON.stringify(settings));
    applyAudio(settings);
  }

  function play(mode: Mode, pack?: string, date?: string) {
    prepareAudio(audioRef.current);
    cue('start', audioRef.current);
    setNotice('');
    void act({ action: 'start', mode, pack, date });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (round && game && answer.trim()) {
      prepareAudio(audioRef.current);
      cue('submit', audioRef.current);
      void act({ action: 'submit', id: game.id, roundId: round.id, answer });
    }
  }

  function menu() {
    localStorage.removeItem(activeKey);
    setGame(null);
    setPage('menu');
    setInvitedCode('');
    setError('');
    setNotice('');
  }

  const latest = game?.results.at(-1);
  const archive = profile?.archive.filter((day) => {
    const complete = profile.days.includes(day);
    const matchesStatus = archiveFilter === 'all' || complete === (archiveFilter === 'complete');
    return matchesStatus && (day.includes(archiveQuery.trim()) || String(challengeNumber(day)).includes(archiveQuery.trim()));
  });
  const score = game?.score ?? 0;
  const currentTitle = game?.pack ?? (game ? modes[game.mode as Mode] : '');
  const summary = game && `ABYSSIQ — ${currentTitle}${game.day ? ' #' + challengeNumber(game.day) : ''}\n\n🌊 ${score}/700\n${game.results.map((result) => TIERS[result.points].symbol).join(' ')}\n\nDepth: ${ZONES[zoneIndex(score)]}\n\nThink rarer. Dive deeper.`;

  async function share(native: boolean) {
    if (!summary) return;
    try {
      if (native && navigator.share) await navigator.share({ text: summary });
      else {
        await navigator.clipboard.writeText(summary);
        setNotice('Results copied.');
      }
    } catch (reason) {
      if (!(reason instanceof DOMException && reason.name === 'AbortError')) setNotice('Sharing is unavailable in this browser.');
    }
  }

  return <>
    <header className="bar">
      <button className="wordmark" onClick={menu} disabled={busy}>ABYSS<span>IQ</span></button>
      <nav aria-label="Main navigation">
        <button onClick={() => setPage('account')} disabled={busy || page === 'game'}>Account</button>
        <button onClick={() => setPage('stats')} disabled={busy || page === 'game'}>Stats</button>
        <button onClick={() => setPage('settings')} disabled={busy || page === 'game'}>Settings</button>
      </nav>
    </header>
    <main>
      {error && <p role="alert" className="error">{error}</p>}
      {page === 'menu' && <>
        <section className="hero">
          <Ocean hero score={0} reduced={reduced} creature={unlockedCharacter(creature, profile?.longest ?? 0).name} />
          <div className="hero-copy">
            <h1>Think rarer.<br />Dive deeper.</h1>
            <p>Find uncommon answers to seven timed questions. Play as often as you like, for free.</p>
            <div className="buttons">
              <button className="primary" disabled={busy} onClick={() => play('daily')}>Daily Descent</button>
              <button disabled={busy} onClick={() => play('endless')}>Endless Ocean</button>
            </div>
            {profile && <p className="daily-meta">Daily #{challengeNumber(profile.today)} · Resets in {reset}
              {profile.dailyScore !== undefined && ` · Your score ${profile.dailyScore}/700`}</p>}
          </div>
        </section>
        <nav className="mode-list" aria-label="Explore AbyssIQ">
          <button onClick={() => setPage('pressure')}>Pressure Party <span>↗</span></button>
          <button onClick={() => setPage('expeditions')}>Expeditions <span>↗</span></button>
          <button onClick={() => setPage('archive')}>Dive Log <span>↗</span></button>
          <button onClick={() => setPage('leaderboard')}>Leaderboards <span>↗</span></button>
          <button onClick={() => setPage('characters')}>Characters <span>↗</span></button>
          <button onClick={() => setPage('friends')}>Friends <span>↗</span></button>
        </nav>
      </>}
      {page === 'game' && game && <>
        <div className="game-top"><p className="eyebrow">{currentTitle}{game.day && ` #${challengeNumber(game.day)}`}</p>
          <div className="buttons"><strong>{score} / 700 pts</strong><button className="plain" aria-pressed={audio.muted} onClick={() => {
            prepareAudio(audioRef.current);
            updateAudio({ ...audio, muted: !audio.muted });
          }}>{audio.muted ? 'Unmute' : 'Mute'}</button><button className="plain" disabled={busy} onClick={menu}>Exit</button></div>
        </div>
        <div className="game-grid">
          <section className="game-panel">
            {round ? <>
              <div className="round-meta"><span>QUESTION {round.number} / 7</span><strong data-time={seconds <= 5 ? 'urgent' : seconds <= 10 ? 'warning' : 'normal'}>{seconds}s</strong></div>
              <progress max="25" value={seconds} aria-label="Seconds remaining" />
              <p className="eyebrow">{round.category}</p>
              <h1>{round.prompt}</h1>
              <form onSubmit={submit}>
                <label htmlFor="answer">Your answer</label>
                <input ref={field} id="answer" value={answer} maxLength={160} autoComplete="off" disabled={busy || seconds === 0}
                  onChange={(event) => draft(event.target.value)} />
                <div className="buttons">
                  <button className="primary" disabled={busy || !answer.trim() || !seconds}>Submit</button>
                  <button type="button" disabled={busy} onClick={() => void act(seconds
                    ? { action: 'submit', id: game.id, roundId: round.id, answer: '' }
                    : { action: 'resume', id: game.id })}>{seconds ? 'Skip' : 'Check result'}</button>
                </div>
              </form>
            </> : game.completed && !reviewLast ? <>
              <p className="eyebrow">Dive complete {game.competitive ? '· Ranked daily' : game.mode === 'daily' ? '· Practice' : ''}</p>
              <h1>{score} <small>/ 700</small></h1>
              <p>{ZONES[zoneIndex(score)]} · {game.results.filter((result) => result.points).length} correct · {game.results.filter((result) => !result.points).length} incorrect</p>
              <p>Average rarity score {Math.round(score / 7)} pts · Best answer {Math.max(...game.results.map((result) => result.points))} pts</p>
              {game.competitive && profile?.percentile != null && <p>Scored above {profile.percentile}% of today’s other ranked divers.</p>}
              <div className="symbols" aria-label="Rarity breakdown">{game.results.map((result) => <span key={result.id} aria-label={TIERS[result.points].name}>{TIERS[result.points].symbol}</span>)}</div>
              <div className="buttons">
                <button className="primary" disabled={busy} onClick={() => play(game.mode as Mode, game.pack ?? undefined, game.day ?? undefined)}>Dive Again</button>
                <button onClick={() => void share(true)}>Share results</button>
                <button onClick={() => void share(false)}>Copy results</button>
              </div>
              {game.results.map((result) => <details key={result.id}><summary>{result.prompt} · {result.points} pts</summary>
                <p>{result.submitted || 'No answer'} · {TIERS[result.points].name}</p>
                <p>Uncharted: {result.uncharted}</p>
                {result.fact && <p>{result.fact}</p>}
              </details>)}
            </> : null}
            {!round && (!game.completed || reviewLast) && latest && <>
              <p className="eyebrow">QUESTION {latest.number} / 7 {latest.expired && '· TIME EXPIRED'}</p>
              <h1 style={{ color: TIERS[latest.points].color }}>{TIERS[latest.points].name} <small>+{latest.points}</small></h1>
              <p>{latest.submitted ? `You answered ${latest.submitted}.` : 'No answer submitted.'}</p>
              {latest.canonical && <p>Accepted as <strong>{latest.canonical}</strong></p>}
              {latest.fact && <p>{latest.fact}</p>}
              <p>Other answers: {latest.examples.join(', ')}</p>
              <p>Uncharted: <strong>{latest.uncharted}</strong></p>
              <div className="buttons">
                <button className="primary" disabled={busy} onClick={() => {
                  if (game.completed) setReviewLast(false);
                  else void act({ action: 'next', id: game.id });
                }}>{game.completed ? 'See results' : 'Next question'}</button>
                {latest.points === 0 && latest.submitted && <button onClick={() => {
                  void send({ action: 'report', id: game.id, roundId: latest.id, answer: latest.submitted })
                    .then(() => setNotice('Answer reported.')).catch(() => setNotice('Could not send report.'));
                }}>Report missing answer</button>}
              </div>
            </>}
            {notice && <p role="status">{notice}</p>}
          </section>
          <Ocean score={score} points={latest?.points} reduced={reduced} creature={unlockedCharacter(creature, profile?.longest ?? 0).name} />
        </div>
      </>}
      {page === 'pressure' && <Party back={menu} invitedCode={invitedCode} audio={audio} />}
      {page === 'account' && <Account back={menu} />}
      {page === 'friends' && <Friends back={menu} join={(code) => {
        setInvitedCode(code);
        setPage('pressure');
      }} />}
      {page === 'leaderboard' && <Leaderboard back={menu} packs={profile?.packs ?? []} />}
      {!['menu', 'game', 'pressure', 'account', 'friends', 'leaderboard'].includes(page) && <section className="game-panel secondary-page">
        <button className="plain" onClick={menu}>← Menu</button>
        {page === 'expeditions' && <ExpeditionList packs={profile?.expeditions} pending={busy}
          play={(pack) => play('expedition', pack)} />}
        {page === 'archive' && <><h1>Dive Log</h1>
          <label htmlFor="archive-search">Search by date or challenge number</label>
          <input id="archive-search" value={archiveQuery} onChange={(event) => setArchiveQuery(event.target.value)} />
          <label htmlFor="archive-status">Completion</label>
          <select id="archive-status" value={archiveFilter} onChange={(event) => setArchiveFilter(event.target.value)}>
            <option value="all">All challenges</option><option value="complete">Completed</option><option value="new">Uncompleted</option>
          </select>
          {archive?.length ? <ul>
            {archive.map((day) => {
              const result = profile?.history.find((item) => item.day === day && item.competitive);
              return <li key={day}><button disabled={busy} onClick={() => play('archive', undefined, day)}>
                #{challengeNumber(day)} · {day}{result ? ` · ${result.score} pts` : profile?.days.includes(day) ? ' · Completed' : ''}
              </button></li>;
            })}
          </ul> : <p>No archived challenges match.</p>}</>}
        {page === 'stats' && <><h1>Your dives</h1>{profile && <>
          <dl className="stats">
            <div><dt>Completed</dt><dd>{profile.games}</dd></div><div><dt>Best score</dt><dd>{profile.best}</dd></div>
            <div><dt>Average</dt><dd>{profile.average}</dd></div><div><dt>Daily streak</dt><dd>{profile.streak}</dd></div>
            <div><dt>Longest streak</dt><dd>{profile.longest}</dd></div><div><dt>Total points</dt><dd>{profile.points}</dd></div>
            <div><dt>Correct answers</dt><dd>{profile.correct} / {profile.answered}</dd></div><div><dt>Accuracy</dt><dd>{profile.accuracy}%</dd></div>
            <div><dt>Party wins</dt><dd>{profile.multiplayer.wins} / {profile.multiplayer.games}</dd></div>
          </dl>
          {profile.favorite && <p>Most played: {profile.favorite} · Strongest category: {profile.strongest}</p>}
          {profile.answered > 0 && <><h2>Answer rarity</h2><ul className="rarity-chart">
            {(Object.keys(TIERS).map(Number) as (keyof typeof TIERS)[]).map((points) => <li key={points}>
              <span>{TIERS[points].name}</span><meter min={0} max={profile.answered} value={profile.rarity[points] ?? 0} />
              <strong>{profile.rarity[points] ?? 0}</strong>
            </li>)}
          </ul></>}
          <StreakCalendar days={profile.days} today={profile.today} longest={profile.longest} />
          {profile.history.length > 0 && <><h2>Recent dives</h2><ul>{profile.history.map((item) => <li key={item.id}>
            <button disabled={busy} onClick={() => void act({ action: 'resume', id: item.id })}>{item.pack ?? modes[item.mode as Mode]} · {item.score} pts</button>
          </li>)}</ul></>}
        </>}</>}
        {page === 'characters' && <><h1>Characters</h1>
          <ul className="character-list">{CHARACTERS.map((item) => <li key={item.name}><button
            disabled={item.days > (profile?.longest ?? 0)}
            aria-pressed={unlockedCharacter(creature, profile?.longest ?? 0).name === item.name}
            onClick={() => {
              void fetch('/api/profile', { method: 'PATCH', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ character: item.name }) })
                .then((response) => { if (!response.ok) throw new Error('Could not select this character.'); setCreature(item.name); })
                .catch((reason: Error) => setError(reason.message));
            }}>
            <PixelCreature name={item.name} label={false} />
            <strong>{item.name}</strong>
            <small>{item.days > (profile?.longest ?? 0) ? `Locked · ${item.days}-day streak` : 'Unlocked'}</small>
          </button><p>{item.description}</p></li>)}</ul></>}
        {page === 'settings' && <><h1>Settings</h1><label><input type="checkbox" checked={reduced} onChange={(event) => {
          setReduced(event.target.checked);
          localStorage.setItem('abyssiq-reduced', String(event.target.checked));
        }} /> Reduce motion</label>
          <label><input type="checkbox" checked={highContrast} onChange={(event) => {
            setHighContrast(event.target.checked);
            localStorage.setItem('abyssiq-contrast', String(event.target.checked));
            document.documentElement.dataset.contrast = String(event.target.checked);
          }} /> High contrast</label>
          <label htmlFor="text-size">Text size</label>
          <select id="text-size" value={textScale} onChange={(event) => {
            setTextScale(event.target.value);
            localStorage.setItem('abyssiq-text', event.target.value);
            document.documentElement.dataset.text = event.target.value;
          }}><option value="normal">Default</option><option value="large">Large</option></select>
          <label><input type="checkbox" checked={audio.muted} onChange={(event) => {
            prepareAudio(audioRef.current);
            updateAudio({ ...audio, muted: event.target.checked });
          }} /> Mute audio</label>
          {(['master', 'music', 'effects'] as const).map((setting) => <label key={setting} className="volume">
            {setting[0].toUpperCase() + setting.slice(1)} volume
            <input type="range" min="0" max="1" step=".05" value={audio[setting]} onChange={(event) => {
              prepareAudio(audioRef.current);
              updateAudio({ ...audio, [setting]: Number(event.target.value) });
            }} />
          </label>)}
          <details><summary>How to play</summary>
            <p>Enter one valid answer before the timer expires. The most uncommon accepted answers take you deepest.</p>
            <p>Surface earns 15 points, Drift 35, Twilight 60, Abyssal 85, and Uncharted 100. Press Enter to submit.</p>
          </details></>}
      </section>}
    </main>
    <footer>ABYSSIQ <span>·</span> Curated rarity trivia</footer>
  </>;
}
