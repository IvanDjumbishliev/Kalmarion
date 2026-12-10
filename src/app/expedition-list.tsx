'use client';

import { useState } from 'react';

const marks: Record<string, { group: string; color: string; shape: string }> = {
  'Around the World': { group: 'Places', color: '#53d8ed', shape: 'M12 3h16v3h6v6h3v16h-3v6h-6v3H12v-3H6v-6H3V12h3V6h6z M8 18h24v4H8z M18 7h4v26h-4z' },
  'Ancient Civilizations': { group: 'Culture', color: '#ffc389', shape: 'M20 3 38 14v4H2v-4z M6 21h5v12H6z M18 21h5v12h-5z M29 21h5v12h-5z M3 35h34v3H3z' },
  'Animal Kingdom': { group: 'Science', color: '#8af0ac', shape: 'M4 13h8v9H4z M12 5h6v10h-6z M22 5h6v10h-6z M29 13h7v9h-7z M12 25h5v-6h7v6h5v10H12z' },
  'Scientific Frontier': { group: 'Science', color: '#64ecde', shape: 'M14 4h12v4h-3v11l10 13v5H7v-5l10-13V8h-3z M14 29h12v-3H14z' },
  'Movie Universe': { group: 'Culture', color: '#ffac90', shape: 'M4 4h32v10H4z M4 17h32v19H4z M15 20v12l11-6z M9 5v8h4V5z M22 5v8h4V5z' },
  'Gaming Legends': { group: 'Culture', color: '#cfb4ff', shape: 'M11 11h18v3h5v5h3v10h-9l-5-5h-6l-5 5H3V19h3v-5h5z M10 16v9h3v-9z M7 19v3h9v-3z M25 17v4h4v-4z M31 21v4h4v-4z' },
  'Sporting History': { group: 'Culture', color: '#f5dc8e', shape: 'M11 5h18v5h8v9l-8 6h-5v7h7v4H9v-4h7v-7h-5l-8-6v-9h8z M7 14v4l4 3v-7z M29 14v7l4-3v-4z' },
  'Cosmic Depths': { group: 'Science', color: '#bda3ff', shape: 'M19 3h3v9h-3z M8 8h4v4H8z M16 12h10v4h4v10h-4v4H16v-4h-4V16h4z M29 29h4v4h-4z M3 19h9v3H3z M30 19h8v3h-8z M19 30h3v8h-3z' },
  'Language Lab': { group: 'Culture', color: '#c4e7fd', shape: 'M4 6h32v24H20l-8 8v-8H4z M10 14v4h20v-4z M10 21v4h12v-4z' },
  'Musical Odyssey': { group: 'Culture', color: '#f6aeee', shape: 'M15 9 35 4v24h-4v4H20v-8h8V12l-9 2v17h-4v4H4v-8h8z' },
  'Flags and Borders': { group: 'Places', color: '#ffb578', shape: 'M6 4h4v34H6z M10 6h24v17H10z M17 10v9h5v-9z M26 10v9h4v-9z' },
  'Random Knowledge': { group: 'Variety', color: '#79e9dc', shape: 'M13 5h14v4h5v9h-5v5h-5v5h-6v-9h6v-5h5v-3H13v4H7V9h6z M16 32h6v6h-6z' },
  'Number Sequences': { group: 'Science', color: '#95e3ff', shape: 'M4 9h6v6H4z M15 9h10v6H15z M29 9h7v6h-7z M4 25h10v6H4z M18 25h6v6h-6z M28 25h8v6h-8z' },
};

export function ExpeditionList({ packs, pending, play }: {
  packs: { name: string; count: number; completed: number; best: number }[] | undefined;
  pending: boolean;
  play: (pack: string) => void;
}) {
  const [filter, setFilter] = useState('All');
  return <>
    <h1>Expeditions</h1>
    <p>Pick a field of discovery. Every dive has seven questions.</p>
    <label htmlFor="expedition-filter">Filter by category</label>
    <select id="expedition-filter" value={filter} onChange={(event) => setFilter(event.target.value)}>
      {['All', 'Places', 'Culture', 'Science', 'Variety'].map((group) => <option key={group}>{group}</option>)}
    </select>
    {!packs && <p role="status">Loading expeditions…</p>}
    <div className="expedition-list">
      {packs?.filter(({ name }) => filter === 'All' || marks[name]?.group === filter)
        .map(({ name, count, completed, best }) => {
          const mark = marks[name] ?? marks['Random Knowledge'];
          return <button key={name} disabled={pending} onClick={() => play(name)}
            className="expedition-tile" style={{ '--pack-color': mark.color } as React.CSSProperties}>
            <svg viewBox="0 0 40 40" shapeRendering="crispEdges" aria-hidden="true">
              <path d={mark.shape} fill="currentColor" fillRule="evenodd" />
            </svg>
            <strong>{name}</strong>
            <small>{count} prompts · {completed ? `Best ${best} / 700 · ${completed} completed` : 'New expedition'}</small>
          </button>;
        })}
    </div>
  </>;
}
