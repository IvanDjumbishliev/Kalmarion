'use client';

import { useState } from 'react';
import { CHARACTERS } from '../lib/characters';

const heading = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export function StreakCalendar({ days, today, longest }: { days: string[]; today: string; longest: number }) {
  const [offset, setOffset] = useState(0);
  const current = new Date(today + 'T00:00:00Z');
  const year = current.getUTCFullYear();
  const month = current.getUTCMonth() + offset;
  const first = new Date(Date.UTC(year, month, 1));
  const size = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const blanks = (first.getUTCDay() + 6) % 7;
  const completed = new Set(days);
  const next = CHARACTERS.find(({ days }) => days > longest);
  return <section aria-labelledby="streak-title" className="streak-calendar">
    <h2 id="streak-title">Daily streak calendar</h2>
    <p>{next ? `Next unlock: ${next.name} at a ${next.days}-day streak.` : 'All characters unlocked.'}</p>
    <div className="buttons">
      <button onClick={() => setOffset(offset - 1)} aria-label="Previous month">←</button>
      <strong aria-live="polite">{heading.format(first)}</strong>
      <button onClick={() => setOffset(offset + 1)} disabled={offset === 0} aria-label="Next month">→</button>
    </div>
    <div className="calendar-days">
      {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => <span className="calendar-weekday" key={day}>{day}</span>)}
      {Array.from({ length: blanks }, (_, i) => <span key={`blank-${i}`} aria-hidden="true" />)}
      {Array.from({ length: size }, (_, i) => {
        const date = first.toISOString().slice(0, 7) + '-' + String(i + 1).padStart(2, '0');
        const done = completed.has(date);
        return <span key={date} data-done={done} aria-current={date === today ? 'date' : undefined}>
          <span className="sr-only">{date} · {done ? 'Completed' : 'No ranked dive'}</span>
          <span aria-hidden="true">{i + 1}{done ? ' ✓' : ''}</span>
        </span>;
      })}
    </div>
  </section>;
}
