import { unlockedCharacter } from '../lib/characters';

const details: Record<string, string> = {
  Finley: 'M11 20h8v3h-8zM27 13h8v3h-8zM29 26h8v3h-8z',
  Inkwisp: 'M18 12h20v4H18zM14 25h5v4h-5zM24 25h5v5h-5zM36 25h5v4h-5z',
  Glimmerjaw: 'M29 5h3V1h8v4h-8v4h-3zM37 24h10v3H37z',
  Voidfin: 'M22 14h12v3H22zM15 20h13v3H15zM36 22h7v3h-7z',
  Prism: 'M16 14h4v11h-4zM22 10h6v4h-6zM28 25h8v4h-8z',
  Relic: 'M12 14h23v4H12zM24 9h4v8h-4zM16 18h4v8h-4zM31 17h4v8h-4z',
  Snapclaw: 'M3 9h6v4H3zM47 9h6v4h-6zM21 20h14v5H21z',
  Abysswyrm: 'M8 32h9v3H8zM20 24h12v4H20zM35 14h7v5h-7zM39 3h7v4h-7z',
};

export function PixelCreature({ name, label = true, className = '' }: { name: string; label?: boolean; className?: string }) {
  const creature = unlockedCharacter(name, Infinity);
  return <svg className={`pixel-creature ${className}`} data-creature={creature.name} viewBox="0 0 56 40"
    shapeRendering="crispEdges" role={label ? 'img' : undefined} aria-label={label ? creature.name : undefined}
    aria-hidden={label ? undefined : true}>
    {creature.name === 'Pip' ? <>
      <path fill="#13394f" d={creature.form} />
      <path fill="#38b3cf" d="M4 17h8v4h12V13h8V9h12v4h8v12h-8v4H28v-4h-8v-4H8v4H4z" />
      <path fill="#7ef3c9" d="M28 13h8v-4h8v4h4v8h-4v4H28z" />
      <path fill="#dbffee" d="M36 13h8v4h-8zM24 25h4v4h-4z" />
      <path fill="#091c35" d="M44 17h4v8h-4z" />
      <path fill="#47e4ba" d="M28 29h8v4h-4v4h-4zM36 5h4V1h4v4h-4v4h-4z" />
    </> : <>
      <path fill={creature.color} stroke="#132e43" strokeWidth="2" d={creature.form} />
      <path fill="#12364a" opacity=".62" d={details[creature.name]} />
      <path fill="#eafffb" d={creature.name === 'Abysswyrm' ? 'M44 8h4v3h-4z' : 'M38 17h4v4h-4z'} />
    </>}
  </svg>;
}
