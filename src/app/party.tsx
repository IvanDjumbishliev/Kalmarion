'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { PixelCreature } from './pixel-creature';
import { cue, defaultAudio, prepareAudio, type AudioSettings } from '../lib/audio';
import type { RoomView } from '../lib/pressure';

const roomKey = 'abyssiq-pressure-room';

export function Party({ back, invitedCode = '', audio = defaultAudio }: { back: () => void; invitedCode?: string; audio?: AudioSettings }) {
  const [code, setCode] = useState(invitedCode);
  const [name, setName] = useState('');
  const [answer, setAnswer] = useState('');
  const [room, setRoom] = useState<RoomView>();
  const [watch, setWatch] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState(false);
  const [connected, setConnected] = useState(false);
  const sending = useRef(false);
  const previousRoom = useRef<RoomView | undefined>(undefined);

  useEffect(() => {
    const saved = sessionStorage.getItem(roomKey);
    if (saved && !invitedCode) queueMicrotask(() => setWatch(saved));
  }, [invitedCode]);

  useEffect(() => {
    if (!watch) return;
    const stream = new EventSource('/api/pressure/stream?code=' + watch);
    stream.onmessage = (event) => {
      setConnected(true);
      setRoom(JSON.parse(event.data) as RoomView);
    };
    stream.onerror = () => setConnected(false);
    stream.addEventListener('unavailable', () => {
      sessionStorage.removeItem(roomKey);
      stream.close();
      setConnected(false);
      setWatch('');
      setRoom(undefined);
      setError('That room is no longer available.');
    });
    return () => stream.close();
  }, [watch]);

  useEffect(() => {
    const previous = previousRoom.current;
    if (room && previous?.code === room.code) {
      if (room.turn !== previous.turn || room.phase !== previous.phase) setAnswer('');
      if (room.phase === 'finished' && previous.phase !== 'finished') cue('partyEnd', audio);
      else if (room.players.some(({ id, lives }) => (previous.players.find((player) => player.id === id)?.lives ?? lives) > lives)) {
        cue('pressureLoss', audio);
      } else if (room.yourTurn && room.turn !== previous.turn) cue('partyTurn', audio);
    }
    previousRoom.current = room;
  }, [room, audio]);

  async function send(action: string) {
    if (sending.current) return;
    sending.current = true;
    prepareAudio(audio);
    setPending(true);
    setError('');
    try {
      const result = await fetch('/api/pressure', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, code: room?.code ?? code, name, answer, turn: room?.turn }),
      });
      const data = await result.json();
      if (!result.ok) throw new Error(data.error);
      setConnected(true);
      if (action === 'leave') {
        sessionStorage.removeItem(roomKey);
        setWatch('');
        setRoom(undefined);
        return;
      }
      setRoom(data);
      setWatch(data.code);
      sessionStorage.setItem(roomKey, data.code);
      if (action === 'answer') setAnswer('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Connection lost.');
    } finally { sending.current = false; setPending(false); }
  }

  return <section className="party-play">
    <div className="game-panel">
      <button className="plain" onClick={back}>← Menu</button>
      <h1>Pressure Party</h1>
      {error && <p className="error" role="alert">{error}</p>}
      {watch && (!room || !connected) && <p role="status">Reconnecting to your room…</p>}
      {!room && !watch && <form onSubmit={(event) => { event.preventDefault(); void send('join'); }}>
        <p>Pass the pressure with a correct answer. The countdown is hidden.</p>
        <label htmlFor="party-name">Display name</label>
        <input id="party-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={24} required />
        <label htmlFor="party-code">Room code</label>
        <input id="party-code" value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} maxLength={6} />
        <div className="buttons">
          <button type="button" className="primary" disabled={!name.trim() || pending} onClick={() => void send('create')}>Create room</button>
          <button disabled={!name.trim() || code.length !== 6 || pending}>Join room</button>
        </div>
      </form>}
      {room && <>
        <div className="buttons"><p className="eyebrow">Room {room.code}</p>
          {room.phase === 'lobby' && <button className="plain" onClick={() => {
            void Promise.resolve().then(() => navigator.clipboard.writeText(room.code))
              .then(() => setNotice('Room code copied.')).catch(() => setNotice(`Share room code ${room.code}.`));
          }}>Copy room code</button>}</div>
        {notice && <p role="status">{notice}</p>}
        <ol className="party-roster">{room.players.map((player) => <li key={player.id}>
          <strong className="party-diver"><PixelCreature name={player.character} />
            {player.name}{player.you && ' (you)'}</strong>
          <span>{room.phase === 'lobby' ? (player.ready ? 'Ready' : 'Waiting') : `${player.lives} lives`}
          {!player.online ? ' · Offline' : ''}{player.holding && ' · Holding pressure'}{player.winner && ' · Winner'}</span>
        </li>)}</ol>
        {room.phase === 'lobby' && <div className="buttons">
          <button onClick={() => void send('ready')} disabled={pending}>
            {room.players.find(({ you }) => you)?.ready ? 'Unready' : 'Ready'}
          </button>
          {room.host && <button className="primary" onClick={() => void send('start')} disabled={pending}>Start match</button>}
        </div>}
        {room.phase === 'match' && <>
          <h2>{room.prompt}</h2>
          <p role="status">{room.event || (room.yourTurn ? 'Your turn.' : 'Waiting for an answer.')}</p>
          {room.used.length > 0 && <p>Already used: {room.used.join(', ')}</p>}
          {room.players.find(({ you }) => you)?.lives === 0 && <p>You’re spectating the rest of the match.</p>}
          <label htmlFor="party-reward">Your rarity reward</label>
          <meter id="party-reward" min={0} max={180} value={room.players.find(({ you }) => you)?.meter ?? 0} />
          {room.yourTurn && <form onSubmit={(event: FormEvent) => { event.preventDefault(); void send('answer'); }}>
            <label htmlFor="party-answer">Your answer</label>
            <input id="party-answer" value={answer} maxLength={160} onChange={(event) => setAnswer(event.target.value)} disabled={!connected} required />
            <button className="primary" disabled={!connected || !answer.trim() || pending}>Pass the pressure</button>
          </form>}
        </>}
        {room.phase === 'finished' && <>
          <p role="status">{room.event}</p>
          {room.host && <button className="primary" onClick={() => void send('rematch')} disabled={pending}>Rematch</button>}
        </>}
        {room.phase !== 'match' && <button className="plain" onClick={() => void send('leave')} disabled={pending}>Leave room</button>}
      </>}
    </div>
    <div className="party-companion">
      <PixelCreature name={room?.players.find(({ holding }) => holding)?.character ??
        room?.players.find(({ you }) => you)?.character ?? 'Pip'} />
    </div>
  </section>;
}
