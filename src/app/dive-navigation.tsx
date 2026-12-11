'use client';

import { useRef } from 'react';

const destinations = [
  ['pressure', 'Pressure Party', '✷'], ['expeditions', 'Expeditions', '◇'], ['archive', 'Dive Log', '◫'],
  ['leaderboard', 'Leaderboards', '≋'], ['characters', 'Characters', '✧'], ['friends', 'Friends', '⋈'],
  ['stats', 'Statistics', '▥'], ['account', 'Account', '◎'], ['settings', 'Settings', '⚙'],
] as const;

export function DiveNavigation({ go, resume, home, sound, muted, inDive, locked = false }: {
  go: (page: string) => void; resume: boolean; home: () => void; sound: () => void; muted: boolean; inDive: boolean; locked?: boolean;
}) {
  const drawer = useRef<HTMLDialogElement>(null);
  return <>
    <header className="game-chrome">
      <button className="chrome-control" aria-label="Open navigation" aria-haspopup="dialog" disabled={locked} onClick={() => drawer.current?.showModal()}>
        <span className="menu-glyph" aria-hidden="true"><i /><i /><i /></span>
      </button>
      {inDive && <button className="chrome-control vessel-audio" disabled={locked} onClick={sound} aria-pressed={muted}
        aria-label={muted ? 'Unmute' : 'Mute'}>{muted ? '♪ ×' : '♪'}</button>}
    </header>
    <dialog ref={drawer} className="game-drawer" aria-labelledby="nav-title" onClick={(event) => {
      if (event.target === event.currentTarget) {
        const bounds = event.currentTarget.getBoundingClientRect();
        if (event.clientX > bounds.right || event.clientY > bounds.bottom) event.currentTarget.close();
      }
    }}>
      <div className="drawer-title"><h2 id="nav-title">Dive console</h2>
        <button className="chrome-control" aria-label="Close navigation" onClick={() => drawer.current?.close()}>×</button></div>
      <nav aria-label="Game destinations">
        <button onClick={() => { home(); drawer.current?.close(); }}><span aria-hidden="true">⌂</span> Title screen</button>
        {resume && <button onClick={() => { go('game'); drawer.current?.close(); }}><span aria-hidden="true">↓</span> Resume dive</button>}
        {destinations.map(([key, title, icon]) => <button key={key} onClick={() => {
          go(key);
          drawer.current?.close();
        }}><span aria-hidden="true">{icon}</span>{title}</button>)}
      </nav>
    </dialog>
  </>;
}

export function DiveInstructions() {
  const instructions = useRef<HTMLDialogElement>(null);
  return <>
    <button className="text-control" aria-haspopup="dialog" onClick={() => instructions.current?.showModal()}>How to play</button>
    <dialog className="dive-instructions" ref={instructions} aria-labelledby="instructions-title">
      <h2 id="instructions-title">How to play</h2>
      <p>Take three seconds to read each question, then answer within 25 seconds. Rejected guesses can be retried while the timer runs.</p>
      <p>Each point takes you ten metres deeper. Surface earns 10 points, Overthought 15, Drift 30, Twilight 60, Abyssal 85, and Uncharted 100.</p>
      <form method="dialog"><button className="primary">Ready to dive</button></form>
    </dialog>
  </>;
}
