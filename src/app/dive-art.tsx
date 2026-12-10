const letters: Record<string, string[]> = {
  A: ['01110','11011','11011','11111','11011','11011','11011'],
  B: ['11110','11011','11011','11110','11011','11011','11110'],
  Y: ['11011','11011','11011','01110','00100','00100','00100'],
  S: ['01111','11000','11000','01110','00011','00011','11110'],
  I: ['11111','00100','00100','00100','00100','00100','11111'],
  Q: ['01110','11011','11011','11011','11011','01110','00011'],
};

const word = [...'ABYSSIQ'].map((letter, index) => letters[letter].flatMap((column, y) =>
  [...column].map((cell, x) => cell === '1' ? `M${index * 6 + x} ${y}h1v1h-1z` : '')).join(''));

export function TitleMark() {
  return <h1 className="game-title" aria-label="AbyssIQ">
    <svg viewBox="-1 -1 43 10" shapeRendering="crispEdges" aria-hidden="true">
      <path d={word.join('')} fill="#063c43" transform="translate(0 1)" />
      <path d={word.slice(0, 5).join('')} fill="#d9ffe5" />
      <path d={word.slice(5).join('')} fill="#ffc76c" />
    </svg>
  </h1>;
}

const body = [
  '...............##...........',
  '............##.##...........',
  '..........##..##............',
  '...........#..#.............',
  '...........##.#.............',
  '..........#########.........',
  '.........##DDMMMMM###.......',
  '...T....##DMMMMMMMMM###.....',
  '..TT...##DMMMHHMMMMMM###....',
  '..TTT..#DMMMHHMMMMMMMM###...',
  '...TTT##DMMHHMMMMWBBBBM###..',
  '....TT#DMMMHHMMMWBBBBBWM###.',
  '...TTT#DDMMMMMMMWBPPBBWM###.',
  '..TTT##DDMMMMMMMWBPPBBWM###.',
  '..TT.#DDDDMMMMMMWBBBBBWM###.',
  '...T.##DDDDDMMMMMWBBBBM###..',
  '......##DDDMMMMMMMMMMA###...',
  '.......###DDDDDDMMAA###.....',
  '.........###########........',
  '.............F##............',
  '.............FF#............',
  '............FF#.............',
];

const palette: Record<string, string> = {
  '#': '#102331', D: '#18766d', M: '#3eaea0', H: '#75d9b8', W: '#eaffde',
  B: '#183a48', P: '#fbfff0', A: '#f4aa62', T: '#2c9188', F: '#f1a569',
};

const byColor = Object.entries(palette).map(([key, color]) => ({
  key, color, path: body.map((row, y) => [...row].map((cell, x) => cell === key ? `M${x} ${y}h1v1h-1z` : '').join('')).join(''),
}));

export function PipSprite({ pose = 'idle', label = true }: { pose?: 'idle' | 'swim' | 'descent' | 'celebrate'; label?: boolean }) {
  return <svg className="pip-sprite" viewBox="0 -2 29 26" data-pose={pose} shapeRendering="crispEdges"
    role={label ? 'img' : undefined} aria-label={label ? 'Pip' : undefined} aria-hidden={label ? undefined : true}>
    {byColor.map(({ key, color, path }) => <path key={key} fill={color} d={path}
      className={key === 'T' ? 'pip-tail' : key === 'F' ? 'pip-fin' : key === 'P' ? 'pip-eye' : undefined} />)}
    <path d="M16 -1h3v3h-3z" fill="#ffb663" className="lantern-halo" />
    <path d="M16 0h2v1h-2z" fill="#fff3ba" />
    {pose === 'celebrate' && <path d="M3 4h2v2H3z M23 1h2v2h-2z M26 19h2v2h-2z M5 21h2v2H5z" fill="#ffe086" className="pip-sparks" />}
  </svg>;
}
