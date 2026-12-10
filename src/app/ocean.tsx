'use client';

import { motion, useReducedMotion } from 'motion/react';
import { zoneIndex, ZONES, TIERS, type Points } from '../lib/scoring';

const water = ['#218bb5', '#145a80', '#103750', '#091c35', '#08152a', '#050c1b', '#030714', '#02040c'];

export function Ocean({ score, points = 0, hero = false, reduced = false }: {
  score: number; points?: Points; hero?: boolean; reduced?: boolean;
}) {
  const zone = zoneIndex(score);
  const preference = useReducedMotion();
  const quiet = reduced || preference;
  return <div className={`ocean ${hero ? 'hero-ocean' : ''}`} style={{ backgroundColor: water[zone] }}>
    <div className="rays" aria-hidden="true" />
    <div className="shelf" aria-hidden="true" />
    {[0, 1, 2, 3, 4, 5, 6].map((bubble) => <i className="bubble" key={bubble}
      style={{ left: `${8 + bubble * 13}%`, animationDelay: `-${bubble * 1.77}s`, width: 3 + bubble % 4, opacity: 0.3 + zone * 0.045 }}
      aria-hidden="true" />)}
    <div className="shoal" aria-hidden="true" data-zone={zone}><i /><i /><i /></div>
    <motion.div className="pip-position" animate={{ top: `${hero ? 45 : 12 + 73 * score / 700}%` }}
      transition={{ duration: quiet ? 0 : 0.85, ease: 'easeOut' }}>
      <svg className="pip" viewBox="0 0 56 40" shapeRendering="crispEdges" role="img" aria-label="Pip, a bioluminescent sea creature"
        style={{ filter: `drop-shadow(0 0 ${points >= 85 ? 16 : 8}px ${points ? TIERS[points].color : '#48d9f5'})` }}>
        <path fill="#13394f" d="M4 13h8v4h8V9h8V5h16v4h8v8h4v12h-8v4H28v-4h-8v-4h-8v4H4v-4H0V13z" />
        <path fill="#38b3cf" d="M4 17h8v4h12V13h8V9h12v4h8v12h-8v4H28v-4h-8v-4H8v4H4z" />
        <path fill="#7ef3c9" d="M28 13h8v-4h8v4h4v8h-4v4H28z" />
        <path fill="#dbffee" d="M36 13h8v4h-8zM24 25h4v4h-4z" />
        <path fill="#091c35" d="M44 17h4v8h-4z" />
        <path fill="#47e4ba" d="M28 29h8v4h-4v4h-4zM36 5h4V1h4v4h-4v4h-4z" />
      </svg>
    </motion.div>
    <div className="ocean-label"><span>{ZONES[zone]}</span><strong>{(score * 10).toLocaleString('en')} m</strong></div>
  </div>;
}
