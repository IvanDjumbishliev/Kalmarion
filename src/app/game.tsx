'use client';

import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { OceanWorld } from './ocean-world';
import { PipSprite, TitleMark } from './dive-art';
import { DiveInstructions, DiveNavigation } from './dive-navigation';
import { depthAt, metres, metresPerPoint, oceanZone, type Descent } from '../lib/depth';
import { StreakCalendar } from './streak-calendar';
import { PixelCreature } from './pixel-creature';
import { ExpeditionList } from './expedition-list';
import { Party } from './party';
import { Account } from './account';
import { Friends, Leaderboard } from './community';
import { applyAudio, cue, defaultAudio, prepareAudio, rarityCue, type AudioSettings } from '../lib/audio';
import { CHARACTERS, unlockedCharacter } from '../lib/characters';
import { challengeNumber, TIERS, rarityFor } from '../lib/scoring';
import type { DiveView, Mode } from '../lib/dives';

type DiveSequence = Descent & { round: DiveView['results'][number] };
type ExplorerAnswer = { canonical: string; points: DiveView['results'][number]['points']; fact: string | null; aliases: string[]; uncharted: boolean };
type ExplorerState = { status: 'loading' | 'ready' | 'error'; answers: ExplorerAnswer[] };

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
const pendingDraftKey = 'abyssiq-pending-draft';

function QuestionText({ prompt }: { prompt: string }) {
  // Emphasize one constraint without rewriting the prompt or exposing answers.
  const key = /"[^"]+"|\bletter [A-Za-z]\b|\b[A-Z][a-z]+(?: [A-Z][a-z]+)*(?=[.?!]?$)|\b\d+(?:–\d+)?\b/.exec(prompt);
  if (!key) return <h1>{prompt}</h1>;
  const end = key.index + key[0].length;
  return <h1>{prompt.slice(0, key.index)}<em>{key[0]}</em>{prompt.slice(end)}</h1>;
}

function AnswerEntry({ field, answer, feedback, busy, seconds, draft, submit, skip }: {
  field: React.RefObject<HTMLInputElement | null>;
  answer: string;
  feedback: string;
  busy: boolean;
  seconds: number;
  draft: (value: string) => void;
  submit: (event: FormEvent) => void;
  skip: () => void;
}) {
  return <form className="answer-entry" onSubmit={submit}>
    <div className="answer-slot" data-rejected={!!feedback}>
      <input ref={field} id="answer" aria-label="Your answer" placeholder="Type your answer…" enterKeyHint="send"
        autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" value={answer} maxLength={160}
        readOnly={busy || !seconds} aria-invalid={!!feedback} aria-describedby={feedback ? 'answer-feedback' : undefined}
        onChange={(event) => draft(event.target.value)} />
      <button type="submit" aria-label="Submit" disabled={busy || !answer.trim() || !seconds}>
        <svg aria-hidden="true" width="26" height="22" viewBox="0 0 13 11" fill="currentColor">
          <path d="M6 0h2v2h2v2h2v3h-2v2H8v2H6V9h2V7H0V4h8V2H6z" />
        </svg>
      </button>
    </div>
    <div className="entry-footer">
      <span role="status" id={feedback ? 'answer-feedback' : undefined}>{busy ? 'Checking…' : feedback === 'spelling_hint'
        ? 'Check your spelling and try again.' : feedback === 'ambiguous'
          ? 'That answer is ambiguous. Try a more specific answer.' : feedback ? 'Answer not recognized. Try another answer.' : ''}</span>
      <button type="button" className="skip-action" disabled={busy} onClick={skip}>{seconds ? 'Skip' : 'Check result'}</button>
    </div>
  </form>;
}

export function Game() {
  const [game, setGame] = useState<DiveView | null>(null);
  const [sequence, setSequence] = useState<DiveSequence | null>(null);
  const [descending, setDescending] = useState(false);
  const [answering, setAnswering] = useState(false);
  const [readingSeconds, setReadingSeconds] = useState(0);
  const [readingMs, setReadingMs] = useState(0);
  const [remainingMs, setRemainingMs] = useState(25_000);
  const [travelDepth, setTravelDepth] = useState(0);
  const [personalBest, setPersonalBest] = useState(false);
  const bestBefore = useRef<number | null>(null);
  const pageRef = useRef('menu');
  const [profile, setProfile] = useState<Profile>();
  const [page, setPage] = useState('menu');
  const [invitedCode, setInvitedCode] = useState('');
  const [answer, setAnswer] = useState('');
  const [answerFeedback, setAnswerFeedback] = useState('');
  const [seconds, setSeconds] = useState(25);
  const [reset, setReset] = useState('');
  const [archiveQuery, setArchiveQuery] = useState('');
  const [archiveFilter, setArchiveFilter] = useState('all');
  const [highContrast, setHighContrast] = useState(false);
  const [textScale, setTextScale] = useState('normal');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [answerExplorers, setAnswerExplorers] = useState<Record<string, ExplorerState>>({});
  const [explorerQueries, setExplorerQueries] = useState<Record<string, string>>({});
  const [explorerTiers, setExplorerTiers] = useState<Record<string, string>>({});
  const [explorerSorts, setExplorerSorts] = useState<Record<string, 'high' | 'low'>>({});
  const [reviewLast, setReviewLast] = useState(false);
  const [busy, setBusy] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [recoverable, setRecoverable] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [creature, setCreature] = useState('Pip');
  const [audio, setAudio] = useState(defaultAudio);
  const audioRef = useRef(defaultAudio);
  const requestLock = useRef(false);
  const expiredRound = useRef('');
  const clockOffset = useRef(0);
  const field = useRef<HTMLInputElement>(null);
  const label = useRef<HTMLSpanElement>(null);
  const entryOrigin = useRef<DOMRect | undefined>(undefined);

  useLayoutEffect(() => {
    const node = label.current;
    const origin = entryOrigin.current;
    if (!descending || !node || !origin || reduced || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const box = node.getBoundingClientRect();
    const x = origin.left + origin.width / 2 - box.left - box.width / 2;
    const y = origin.top + origin.height / 2 - box.top - box.height / 2;
    const flight = node.animate([
      { transform: `translate(${x}px, ${y}px)`, color: '#92e4bc' },
      { transform: 'translate(0, 0)' },
    ], { duration: 310, easing: 'cubic-bezier(.22,.75,.32,1)' });
    return () => flight.cancel();
  }, [descending, reduced]);
  const continueField = useRef<HTMLButtonElement>(null);
  const failedCommand = useRef<object | null>(null);
  const longestSeen = useRef<number | null>(null);
  const draftInFlight = useRef(false);
  const draftVersion = useRef(0);
  const queuedDraft = useRef<{ action: string; id: string; roundId: string; answer: string; draftVersion: number } | null>(null);
  const draftTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftQueuedAt = useRef(0);
  const explorerRequests = useRef(new Set<string>());
  const explorerGeneration = useRef(0);

  function scheduleDraftFlush(delay?: number) {
    if (draftTimer.current) clearTimeout(draftTimer.current);
    if (!draftQueuedAt.current) draftQueuedAt.current = Date.now();
    const remaining = Math.max(0, 1_600 - (Date.now() - draftQueuedAt.current));
    draftTimer.current = setTimeout(() => void flushDraft(), delay ?? Math.min(450, remaining));
  }

  function flushDraft(): Promise<void> {
    if (draftTimer.current) clearTimeout(draftTimer.current);
    draftTimer.current = null;
    if (draftInFlight.current) return Promise.resolve();
    const command = queuedDraft.current;
    queuedDraft.current = null;
    draftQueuedAt.current = 0;
    if (!command) return Promise.resolve();
    draftInFlight.current = true;
    return send(command).then(() => undefined).catch(() => undefined).finally(() => {
      draftInFlight.current = false;
      if (queuedDraft.current && !draftTimer.current) scheduleDraftFlush(0);
    });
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

  function show(state: DiveView, foreground = true, preserveAnswer = false) {
    clockOffset.current = state.now - Date.now();
    const active = state.active;
    const isAnswering = !!active && state.now >= active.answerStartsAt;
    const answerRemaining = active ? Math.max(0, active.deadline - Math.max(state.now, active.answerStartsAt)) : 0;
    setAnswering(isAnswering);
    setReadingSeconds(active && !isAnswering ? Math.max(0, Math.ceil((active.answerStartsAt - state.now) / 1000)) : 0);
    setReadingMs(active && !isAnswering ? Math.max(0, active.answerStartsAt - state.now) : 0);
    setRemainingMs(answerRemaining);
    setSeconds(Math.ceil(answerRemaining / 1000));
    setGame(state);
    if (!preserveAnswer) setAnswer(state.active?.draft ?? '');
    if (foreground) setPage('game');
    if (state.completed) {
      // Keep the finished dive available so a refresh restores its report.
      localStorage.setItem(activeKey, state.id);
      void refreshProfile().catch(() => undefined);
    } else {
      localStorage.setItem(activeKey, state.id);
    }
  }

  async function act(command: object, preserveAnswer = false) {
    if (requestLock.current) return;
    requestLock.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      entryOrigin.current = 'action' in command && command.action === 'submit' ? field.current?.getBoundingClientRect() : undefined;
      const state = await send(command);
      failedCommand.current = null;
      setRecoverable(false);
      if (state.answerFeedback) {
        cue('reject', audioRef.current);
        setAnswerFeedback(state.answerFeedback);
        localStorage.removeItem(pendingDraftKey);
        show(state, true, true);
        requestAnimationFrame(() => field.current?.focus());
        return;
      }
      setAnswerFeedback('');
      setReviewLast(state.completed && !!game?.active);
      const result = state.results.at(-1);
      const finishedRound = game?.active && result?.id === game.active.id && state.id === game.id;
      if (finishedRound && result) {
        const quiet = reduced || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const duration = quiet ? 0 : result.points ? 630 + result.points * 9 : 360;
        setSequence({ from: game.score * metresPerPoint, to: state.score * metresPerPoint,
          start: performance.now(), duration, round: result });
        setTravelDepth(game.score * metresPerPoint);
        setDescending(duration > 0);
        if (result.points > 0 && duration > 0) cue('descent', audioRef.current);
        if (!duration) cue(result.scoringVersion === 1 && result.points === 15 ? 'surface' : rarityCue[result.points], audioRef.current);
        if (state.completed) setPersonalBest(bestBefore.current !== null && state.score > bestBefore.current);
      } else {
        setSequence(null);
        setDescending(false);
      }
      show(state, !finishedRound || pageRef.current === 'game', preserveAnswer);
      if (preserveAnswer && state.active) requestAnimationFrame(() => field.current?.focus({ preventScroll: true }));
    } catch (reason) {
      failedCommand.current = command;
      setRecoverable(true);
      setError(reason instanceof TypeError
        ? 'Connection interrupted. Reconnect to check your dive.'
        : reason instanceof Error ? reason.message : 'Connection lost. Reconnect to check your dive.');
    } finally {
      requestLock.current = false;
      setBusy(false);
    }
  }

  function recoverDive() {
    const failed = failedCommand.current as { action?: string; id?: string } | null;
    if (!failed) return;
    // Resuming lets the server tell us whether the interrupted action was committed.
    // Keep the locally typed answer in case it still needs to be submitted.
    if (failed.id) void act({ action: 'resume', id: failed.id }, true);
    else void act(failed);
  }

  useEffect(() => { pageRef.current = page; }, [page]);

  useEffect(() => {
    if (!sequence || !descending) return;
    let frame = 0;
    let lastPaint = 0;
    const animateDepth = (now: number) => {
      if (now - lastPaint >= 50 || now >= sequence.start + sequence.duration) {
        setTravelDepth(depthAt(sequence, now));
        lastPaint = now;
      }
      if (now < sequence.start + sequence.duration) frame = requestAnimationFrame(animateDepth);
      else {
        setTravelDepth(sequence.to);
        setDescending(false);
        const { points, scoringVersion } = sequence.round;
        cue(scoringVersion === 1 && points === 15 ? 'surface' : rarityCue[points], audioRef.current);
      }
    };
    frame = requestAnimationFrame(animateDepth);
    return () => cancelAnimationFrame(frame);
  }, [sequence, descending]);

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
      void refreshProfile().then(async () => {
        if (!active) return null;
        let state = await send({ action: 'resume', id: active });
        draftVersion.current = Math.max(draftVersion.current, state.active?.draftVersion ?? 0);
        try {
          const pending = JSON.parse(localStorage.getItem(pendingDraftKey) ?? 'null') as
            { id?: string; roundId?: string; answer?: string; draftVersion?: number } | null;
          if (pending?.id === active && pending.roundId === state.active?.id && typeof pending.answer === 'string') {
            draftVersion.current = Math.max(draftVersion.current, pending.draftVersion ?? 0) + 1;
            const draftState = await send({ action: 'draft', id: active, roundId: pending.roundId, answer: pending.answer,
              draftVersion: draftVersion.current });
            if (draftState.id === active) state = draftState;
            else if (draftState.active?.draft === pending.answer && state.active) {
              state = { ...state, active: { ...state.active, draft: pending.answer,
                draftVersion: draftState.active.draftVersion ?? state.active.draftVersion } };
            } else localStorage.removeItem(pendingDraftKey);
          }
          if (!state.active || pending?.roundId !== state.active.id) localStorage.removeItem(pendingDraftKey);
        } catch { /* Invalid local drafts never replace the server's saved answer. */ }
        return state;
      })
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
    if (answering && !busy) requestAnimationFrame(() => field.current?.focus({ preventScroll: true }));
  }, [answering, busy, round?.id]);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => {
      document.documentElement.style.setProperty('--visual-viewport-height', `${viewport.height}px`);
      setKeyboardOpen(page === 'game' && window.matchMedia('(pointer: coarse)').matches
        && viewport.height < window.screen.height * .78);
    };
    update();
    viewport.addEventListener('resize', update);
    return () => {
      viewport.removeEventListener('resize', update);
      document.documentElement.style.removeProperty('--visual-viewport-height');
      setKeyboardOpen(false);
    };
  }, [page]);

  useEffect(() => {
    const activeRoundId = game?.active?.id;
    const hasResult = (game?.results.length ?? 0) > 0;
    if (!descending && !activeRoundId && hasResult && (!game?.completed || reviewLast)) {
      requestAnimationFrame(() => continueField.current?.focus({ preventScroll: true }));
    }
  }, [descending, game?.active?.id, game?.results.length, game?.completed, reviewLast]);

  useEffect(() => {
    if (!round || !game) return;
    const id = game.id;
    let warned = false;
    function tick() {
      if (!round) return;
      const serverNow = Date.now() + clockOffset.current;
      const readRemaining = round.answerStartsAt - serverNow;
      const reading = readRemaining > 0;
      setAnswering(!reading);
      setReadingSeconds(reading ? Math.ceil(readRemaining / 1000) : 0);
      setReadingMs(reading ? readRemaining : 0);
      const remaining = reading ? 25_000 : Math.max(0, round.deadline - serverNow);
      setRemainingMs(remaining);
      setSeconds(Math.ceil(remaining / 1000));
      if (!reading && remaining <= 3_000 && !warned) { warned = true; cue('warning', audioRef.current); }
      if (!remaining && expiredRound.current !== round.id && !requestLock.current) {
        expiredRound.current = round.id;
        void act({ action: 'resume', id });
      }
    }
    const timer = window.setInterval(tick, 100);
    return () => clearInterval(timer);
  // A new server round has its own absolute deadline.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game?.id, round?.id, round?.deadline, round?.answerStartsAt]);

  function draft(value: string) {
    if (!answering) return;
    setAnswer(value);
    setAnswerFeedback('');
    if (!game || !round) return;
    const version = ++draftVersion.current;
    localStorage.setItem(pendingDraftKey, JSON.stringify({ id: game.id, roundId: round.id, answer: value, draftVersion: version }));
    queuedDraft.current = { action: 'draft', id: game.id, roundId: round.id, answer: value, draftVersion: version };
    scheduleDraftFlush(seconds <= 2 ? 0 : undefined);
  }

  function updateAudio(settings: AudioSettings) {
    audioRef.current = settings;
    setAudio(settings);
    localStorage.setItem('abyssiq-audio', JSON.stringify(settings));
    applyAudio(settings);
  }

  function play(mode: Mode, pack?: string, date?: string) {
    localStorage.removeItem(pendingDraftKey);
    explorerGeneration.current++;
    explorerRequests.current.clear();
    setAnswerExplorers({});
    setExplorerQueries({});
    setExplorerTiers({});
    setExplorerSorts({});
    prepareAudio(audioRef.current);
    cue('start', audioRef.current);
    setNotice('');
    bestBefore.current = profile?.best ?? null;
    setPersonalBest(false);
    void act({ action: 'start', mode, pack, date });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!requestLock.current && answering && round && game && answer.trim()) {
      prepareAudio(audioRef.current);
      cue('submit', audioRef.current);
      if (draftTimer.current) clearTimeout(draftTimer.current);
      draftTimer.current = null;
      queuedDraft.current = null;
      draftQueuedAt.current = 0;
      const version = ++draftVersion.current;
      localStorage.removeItem(pendingDraftKey);
      void act({ action: 'submit', id: game.id, roundId: round.id, answer, draftVersion: version });
    }
  }

  function menu() {
    if (game?.completed) {
      localStorage.removeItem(activeKey);
      localStorage.removeItem(pendingDraftKey);
      setGame(null);
    }
    setPage('menu');
    setInvitedCode('');
    setError('');
    setNotice('');
  }

  const latest = game?.results.at(-1);
  const bestResult = game?.completed ? [...game.results].sort((a, b) => b.points - a.points)[0] : undefined;
  const archive = profile?.archive.filter((day) => {
    const complete = profile.days.includes(day);
    const matchesStatus = archiveFilter === 'all' || complete === (archiveFilter === 'complete');
    return matchesStatus && (day.includes(archiveQuery.trim()) || String(challengeNumber(day)).includes(archiveQuery.trim()));
  });
  const score = game?.score ?? 0;
  const currentTitle = game?.pack ?? (game ? modes[game.mode as Mode] : '');
  const summary = game && `ABYSSIQ — ${currentTitle}${game.day ? ' #' + challengeNumber(game.day) : ''}\n\n🌊 ${score}/700\n${game.results.map((result) => rarityFor(result.points, result.scoringVersion).symbol).join(' ')}\n\nDepth: ${metres.format(score * metresPerPoint)} m · ${oceanZone(score * metresPerPoint)}\n\nThink rarer. Dive deeper.`;
  const reportHistory = game?.results.map((result, index) => ({
    result,
    depth: game.results.slice(0, index + 1).reduce((total, round) => total + round.points * metresPerPoint, 0),
  })) ?? [];

  function loadAnswerExplorer(roundId: string, retry = false) {
    if (!game?.completed || (!retry && (answerExplorers[roundId] || explorerRequests.current.has(roundId)))) return;
    const generation = explorerGeneration.current;
    explorerRequests.current.add(roundId);
    setAnswerExplorers((current) => ({ ...current, [roundId]: { status: 'loading', answers: current[roundId]?.answers ?? [] } }));
    void fetch('/api/dive', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'explore', id: game.id, roundId }),
    }).then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? 'The answer pool could not be loaded.');
      if (generation === explorerGeneration.current) {
        setAnswerExplorers((current) => ({ ...current, [roundId]: { status: 'ready', answers: data.answers as ExplorerAnswer[] } }));
      }
    }).catch(() => {
      if (generation === explorerGeneration.current) {
        setAnswerExplorers((current) => ({ ...current, [roundId]: { status: 'error', answers: [] } }));
      }
    }).finally(() => explorerRequests.current.delete(roundId));
  }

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

  const diver = unlockedCharacter(creature, profile?.longest ?? 0).name;
  const depth = page === 'game' ? score * metresPerPoint : page === 'pressure' ? 350 : 0;
  const visibleDepth = descending ? travelDepth : depth;
  const travelProgress = sequence && descending && sequence.to !== sequence.from
    ? Math.max(0, Math.min(1, (travelDepth - sequence.from) / (sequence.to - sequence.from))) : 0;
  const narration = sequence?.round;
  const rarity = latest && rarityFor(latest.points, latest.scoringVersion);
  const travelLabel = narration?.canonical || narration?.submitted || (narration?.expired ? 'Time expired' : 'No answer');
  const skin = descending ? '#9cd9cb' : rarity?.color ?? '#8ee2c1';
  const phase = descending ? 'descending' : busy ? 'submitting'
    : round ? answering ? 'answering' : 'reading' : game?.completed ? 'report' : 'reveal';

  return <div className="game-shell" data-screen={page} data-quiet={reduced} data-keyboard={keyboardOpen}>
    <OceanWorld depth={depth} descent={page === 'game' && descending ? sequence : null}
      reduced={reduced} instruments={page === 'game'} />
    <DiveNavigation go={setPage} home={menu} resume={!!game && !game.completed} inDive={page === 'game'} locked={busy || descending}
      muted={audio.muted} sound={() => {
        prepareAudio(audioRef.current);
        updateAudio({ ...audio, muted: !audio.muted });
      }} />
    <main>
      {error && <p role="alert" className="error">{error}{recoverable && <button type="button" className="reconnect-action" onClick={recoverDive}>Reconnect</button>}</p>}
      {page === 'menu' && <section className="title-screen">
        <div className="title-lockup">
          <TitleMark />
          <p>Rare-answer diving</p>
        </div>
        <div className="title-mascot">
          {diver === 'Pip' ? <PipSprite pose="swim" /> : <PixelCreature name={diver} />}
          <span className="mascot-ripple" aria-hidden="true" />
        </div>
        <div className="title-actions">
          {game && !game.completed && <button className="dive-action resume-action" onClick={() => setPage('game')}>Resume dive</button>}
          <button className="dive-action primary" disabled={busy} onClick={() => play('daily')}>
            <span aria-hidden="true">▼</span> Daily Descent
          </button>
          <button className="dive-action" disabled={busy} onClick={() => play('endless')}>
            <span aria-hidden="true">∞</span> Endless Ocean
          </button>
          {profile && <p className="daily-meta">Dive {String(challengeNumber(profile.today)).padStart(3, '0')} <span>·</span> Reset {reset}
            {profile.dailyScore !== undefined && ` · Personal ${profile.dailyScore}/700`}</p>}
          <DiveInstructions />
        </div>
      </section>}
      {page === 'game' && game && <>
        <div className={`dive-hud${game.completed && !reviewLast && !round ? ' report-hud' : ''}`} aria-label="Mode and total score">
          <span>{currentTitle}</span>
          <strong>{Math.round(visibleDepth / metresPerPoint)} <small>/ 700</small></strong>
        </div>
        <div className={`dive-play${game.completed && !reviewLast && !round ? ' report-play' : ''}`} style={{ '--rarity': skin } as React.CSSProperties} data-question={!!round} data-tier={descending || round ? undefined : latest?.points} data-phase={phase}>
          <div className="dive-companion" data-descent={descending} style={{ '--descent-y': `${travelProgress * 12}px` } as React.CSSProperties}>
            {diver === 'Pip' ? <PipSprite pose={descending ? 'descent' : latest?.points === 100 ? 'celebrate' : 'idle'} />
              : <PixelCreature name={diver} />}
            {descending && <span ref={label} className="answer-in-water" data-testid="descending-answer">{travelLabel}</span>}
            {!descending && sequence && sequence.round.points > 0 && <span className="rarity-burst" key={sequence.round.id} aria-hidden="true">
              {Array.from({ length: sequence.round.points >= 85 ? 16 : sequence.round.points >= 30 ? 10 : 5 }, (_, i) =>
                <i key={i} style={{ '--ray': `${i * 137.5}deg`, '--distance': `${1.7 + (i % 5) * .75}rem`,
                  '--delay': `${i % 3 * 40}ms` } as React.CSSProperties} />)}
            </span>}
          </div>
          <section className={`dive-readout${game.completed && !reviewLast && !round ? ' report-readout' : ''}`} aria-busy={busy || descending} aria-live="polite">
            {descending && <div className="descent-status" role="status"><span>{narration?.points ? '✓ Accepted' : 'Descent in progress'}</span></div>}
            {!descending && (round ? <>
              <div className="round-meta"><span data-testid="round-counter" aria-label={`Question ${round.number} of 7`}>{String(round.number).padStart(2, '0')} / 07</span>
                <span className="round-pips" aria-hidden="true">{Array.from({ length: 7 }, (_, index) =>
                  <i key={index} data-current={round.number === index + 1} data-past={index + 1 < round.number} />)}</span>
                <strong data-time={answering && remainingMs <= 3_000 ? 'urgent' : answering && remainingMs <= 7_000 ? 'warning' : 'normal'}>
                  {answering ? `${seconds}s` : `READ ${readingSeconds}`}
                </strong></div>
              <div className={`round-clock${answering && remainingMs <= 3_000 ? ' is-urgent' : ''}`} role="progressbar"
                aria-label={answering ? 'Answer time remaining' : 'Question reading time'} aria-valuemin={0}
                aria-valuemax={answering ? 25_000 : 3_000} aria-valuenow={answering ? remainingMs : readingMs}>
                <span style={{ transform: `scaleX(${answering ? remainingMs / 25_000 : readingMs / 3_000})` }} />
              </div>
              <QuestionText prompt={round.prompt} />
              {!answering ? <div className="entry-preview" role="status">
                <span>Get ready<span className="sr-only">. Your 25-second answer window starts next.</span></span>
              </div> : <AnswerEntry field={field} answer={answer} feedback={answerFeedback} busy={busy} seconds={seconds}
                draft={draft} submit={submit} skip={() => {
                    if (draftTimer.current) clearTimeout(draftTimer.current);
                    draftTimer.current = null;
                    queuedDraft.current = null;
                    draftQueuedAt.current = 0;
                    localStorage.removeItem(pendingDraftKey);
                    void act(seconds ? { action: 'skip', id: game.id, roundId: round.id }
                      : { action: 'resume', id: game.id });
                  }} />}
            </> : game.completed && !reviewLast ? <>
              <div className="dive-report">
                <header className="report-heading">
                  <p className="eyebrow">Dive report {game.competitive ? '· Ranked daily' : game.mode === 'daily' ? '· Practice' : ''}</p>
                  <h1 className="report-depth" data-testid="report-depth">{metres.format(score * metresPerPoint)} <small>m</small></h1>
                  <div className="report-scoreline">
                    <p className="report-score">{score} / 700 points {personalBest && <strong>· Personal best</strong>}</p>
                    <p>{oceanZone(score * metresPerPoint)} · {game.results.filter((result) => result.points).length} correct · {game.results.filter((result) => !result.points).length} incorrect</p>
                  </div>
                </header>
                <section className="report-trace" aria-label="Dive highlights">
                  <div className="symbols" aria-label="Rarity breakdown">{game.results.map((result, index) => <span key={result.id} data-points={result.points} aria-label={`${index + 1}: ${rarityFor(result.points, result.scoringVersion).name}`}>{rarityFor(result.points, result.scoringVersion).symbol}</span>)}</div>
                  <div className="report-notes">
                    <p>Average rarity score <strong>{Math.round(score / 7)} pts</strong></p>
                    {bestResult && bestResult.points > 0 && <p>Best answer <strong>{bestResult.canonical ?? bestResult.submitted}</strong> · {bestResult.points} pts</p>}
                    {game.competitive && profile?.percentile != null && <p>Scored above {profile.percentile}% of today’s other ranked divers.</p>}
                  </div>
                </section>
                <div className="buttons report-actions">
                <button className="primary" disabled={busy || descending} onClick={() => play(game.mode as Mode, game.pack ?? undefined, game.day ?? undefined)}>Dive Again</button>
                <button onClick={() => void share(true)}>Share results</button>
                <button onClick={() => void share(false)}>Copy results</button>
                <button type="button" onClick={menu}>Return to Menu</button>
                </div>
                <section className="report-log" aria-label="Dive history and accepted answers">
                  <p className="eyebrow">Depth trail · open a stop to explore accepted answers</p>
                  <ol className="report-history">
                    {reportHistory.map(({ result, depth }, index) => {
                      const tier = rarityFor(result.points, result.scoringVersion);
                      const explorer = answerExplorers[result.id];
                      const query = explorerQueries[result.id] ?? '';
                      const selectedTier = explorerTiers[result.id] ?? 'all';
                      const sort = explorerSorts[result.id] ?? 'high';
                      const rarityOptions = [...new Set(Object.keys(TIERS).map(Number).filter((points) => points > 0)
                        .map((points) => rarityFor(points as DiveView['results'][number]['points'], result.scoringVersion).name))];
                      const visibleAnswers = explorer?.answers.filter((answer) =>
                        (selectedTier === 'all' || rarityFor(answer.points, result.scoringVersion).name === selectedTier) &&
                        `${answer.canonical} ${answer.aliases.join(' ')} ${answer.fact ?? ''}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
                        .sort((a, b) => (sort === 'high' ? b.points - a.points : a.points - b.points) || a.canonical.localeCompare(b.canonical));
                      return <li key={result.id} className="report-stop" style={{ '--stop-color': tier.color } as React.CSSProperties}>
                        <details onToggle={(event) => { if (event.currentTarget.open) loadAnswerExplorer(result.id); }}>
                          <summary>
                            <span className="report-stop-number">{String(index + 1).padStart(2, '0')}</span>
                            <strong className="report-stop-answer">{(result.canonical ?? result.submitted) || 'No answer submitted'}</strong>
                            <span className="report-stop-depth">{metres.format(depth)} m</span>
                            <small className="report-stop-tier">{tier.name} · {result.points} pts</small>
                          </summary>
                          <div className="answer-explorer">
                            <p className="answer-explorer-prompt">{result.prompt}</p>
                            <p>Submitted: <strong>{result.submitted || 'No answer submitted'}</strong>
                              {result.canonical && result.canonical !== result.submitted && <> · accepted as <strong>{result.canonical}</strong></>}</p>
                            {explorer?.status === 'loading' && <p role="status">Sounding the answer pool…</p>}
                            {explorer?.status === 'error' && <p role="alert">Could not load accepted answers. <button type="button" onClick={() => loadAnswerExplorer(result.id, true)}>Try again</button></p>}
                            {explorer?.status === 'ready' && <>
                              <div className="answer-explorer-controls">
                                <label>Search accepted answers
                                  <input type="search" value={query} onChange={(event) => setExplorerQueries((current) => ({ ...current, [result.id]: event.target.value }))} />
                                </label>
                                <label>Rarity
                                  <select value={selectedTier} onChange={(event) => setExplorerTiers((current) => ({ ...current, [result.id]: event.target.value }))}>
                                    <option value="all">All rarities</option>
                                    {rarityOptions.map((name) => <option key={name} value={name}>{name}</option>)}
                                  </select>
                                </label>
                                <label>Sort by points
                                  <select value={sort} onChange={(event) => setExplorerSorts((current) => ({ ...current, [result.id]: event.target.value as 'high' | 'low' }))}>
                                    <option value="high">Highest first</option><option value="low">Lowest first</option>
                                  </select>
                                </label>
                              </div>
                              {result.submitted && !result.canonical && <p className="answer-explorer-own">Your answer “{result.submitted}” was not in the accepted pool.</p>}
                              <p className="answer-explorer-count">{visibleAnswers?.length ?? 0} accepted answers</p>
                              <ul className="answer-explorer-list">
                                {visibleAnswers?.map((answer) => <li key={answer.canonical} data-own-answer={answer.canonical === result.canonical} data-uncharted={answer.uncharted}>
                                  <div className="answer-explorer-entry">
                                    <strong>{answer.canonical}</strong>
                                    <span>{rarityFor(answer.points, result.scoringVersion).name} · {answer.points} pts</span>
                                  </div>
                                  {answer.canonical === result.canonical && <small className="answer-tag">Your answer</small>}
                                  {answer.uncharted && <small className="answer-tag uncharted-tag">Uncharted answer</small>}
                                  {answer.fact && <p className="answer-fact">{answer.fact}</p>}
                                </li>)}
                              </ul>
                              {visibleAnswers?.length === 0 && <p>No accepted answers match these filters.</p>}
                            </>}
                          </div>
                        </details>
                      </li>;
                    })}
                  </ol>
                </section>
              </div>
            </> : null)}
            {!descending && !round && (!game.completed || reviewLast) && latest && <>
              <p className="eyebrow">QUESTION {latest.number} / 7 {latest.expired && '· TIME EXPIRED'}</p>
              <h1 className="rarity-reveal">{rarity?.name} <small>+{latest.points}</small></h1>
              {rarity?.name === 'Overthought' && <p>A clever choice that often comes to mind.</p>}
              {latest.points > 0 && <p className="earned-depth">+{metres.format(latest.points * metresPerPoint)} m</p>}
              {!latest.correction && <p>{latest.submitted ? `You answered ${latest.submitted}.` : latest.rejectedSubmission
                ? `Your unrecognized answer was ${latest.rejectedSubmission}.` : 'No answer submitted.'}</p>}
              {latest.correction ? <p className="answer-correction" role="status">Corrected {latest.correction.from} → {latest.correction.to}</p>
                : latest.canonical && latest.canonical !== latest.submitted && <p>Accepted as <strong>{latest.canonical}</strong></p>}
              {latest.fact && <p>{latest.fact}</p>}
              <p>Other answers: {latest.examples.join(', ')}</p>
              <p>Uncharted: <strong>{latest.uncharted}</strong></p>
              <div className="buttons">
                <button ref={continueField} type="button" className="primary" disabled={busy || descending} onClick={() => {
                  if (game.completed) setReviewLast(false);
                  else void act({ action: 'next', id: game.id });
                }}>{game.completed ? 'See results' : 'Next question'}</button>
                {latest.points === 0 && (latest.submitted || latest.rejectedSubmission) && <button onClick={() => {
                  void send({ action: 'report', id: game.id, roundId: latest.id })
                    .then(() => setNotice('Answer reported.')).catch(() => setNotice('Could not send report.'));
                }}>Report missing answer</button>}
              </div>
            </>}
            {notice && <p role="status">{notice}</p>}
          </section>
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
            <p>Try another answer if yours is not recognized. Skip or let the timer expire to finish the round.</p>
            <p>Surface earns 10 points, Overthought 15, Drift 30, Twilight 60, Abyssal 85, and Uncharted 100. Press Enter to submit.</p>
          </details></>}
      </section>}
    </main>
  </div>;
}
