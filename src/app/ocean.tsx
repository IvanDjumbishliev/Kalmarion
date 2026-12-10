'use client';

import { motion, useReducedMotion } from 'motion/react';
import { zoneIndex, ZONES, TIERS, type Points } from '../lib/scoring';
import { PixelCreature } from './pixel-creature';

const water = ['#218bb5', '#145a80', '#103750', '#091c35', '#08152a', '#050c1b', '#030714', '#02040c'];

export function Ocean({ score, points = 0, hero = false, reduced = false, creature = 'Pip' }: {
  score: number; points?: Points; hero?: boolean; reduced?: boolean; creature?: string;
}) {
  const zone = zoneIndex(score);
  const preference = useReducedMotion();
  const quiet = reduced || preference;

  return <div className={`ocean ${hero ? 'hero-ocean' : ''}`} data-zone={zone} data-points={points} data-reduced={quiet ? "true" : undefined} style={{ backgroundColor: water[zone] }}>
    <div className="rays" aria-hidden="true" />
    <div className="shelf" aria-hidden="true" />
    <svg className="seabed" viewBox="0 0 320 90" preserveAspectRatio="xMidYMax slice" shapeRendering="crispEdges" aria-hidden="true">
      <path className="reef far" d="M0 74h19V61h13V45h9v11h11v18h26V57h11V36h7v21h8v15h45v-9h9V50h6v13h10v9h35V49h8v11h14v13h46V55h13v-9h9v24h21v20H0z" />
      <path className="reef near" d="M0 82h34v-9h15v-8h14v7h18v10h31V66h-6V54h5v8h8V42h5v13h9v-9h4v13h-10v20h40V70h14v-8h12v19h39V67h8V48h6v20h12v14h31v-9h11v-7h20v24H0z" />
      <path className="reef glow" d="M45 77h5v4h-5z M118 57h4v5h-4z M243 69h4v5h-4z M286 79h5v4h-5z" />
    </svg>
    {[0, 1, 2, 3, 4, 5, 6].map((bubble) => <i className="bubble" key={bubble}
      style={{ left: `${8 + bubble * 13}%`, animationDelay: `-${bubble * 1.77}s`, width: 3 + bubble % 4, opacity: 0.3 + zone * 0.045 }}
      aria-hidden="true" />)}
    <div className="shoal" aria-hidden="true" data-zone={zone}><i /><i /><i /></div>
    <motion.div className="pip-position" animate={{ top: `${hero ? 45 : 12 + 73 * score / 700}%` }}
      transition={{ duration: quiet ? 0 : 0.85, ease: 'easeOut' }}>
      <div className="creature-light" style={{ '--glow': points ? TIERS[points].color : '#48d9f5' } as React.CSSProperties}>
        <PixelCreature name={creature} className="pip" />
      </div>
    </motion.div>
    <div className="ocean-label"><span>{ZONES[zone]}</span><strong>{(score * 10).toLocaleString('en')} m</strong></div>
  </div>;
}
