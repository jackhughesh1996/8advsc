/**
 * Plug-in Registry for SRS Arcade Games
 *
 * Metadata is kept lightweight so Student Arcade catalogues render without
 * eagerly downloading all 9 game engines/renderers (~666 KB). Individual
 * game plugins are dynamically imported on launch via loadArcadeGamePlugin().
 */

export const ARCADE_GAMES = [
  {
    id: 'quick-drill',
    title: 'Quick Drill',
    tagline:
      'Untimed study-need-first drill. Answer due & new items to clear your queue, then keep rolling in schedule-safe Free Play.',
    genre: 'Arcade Harness',
    badge: 'Untimed · Plug-in',
    controlsHint: 'Keyboard / Mouse',
  },
  {
    id: 'minesweeper',
    title: 'Minesweeper',
    tagline:
      'Sweep safe tiles and answer a spaced-practice question to flag each mine. Flag every mine accurately to win the board.',
    genre: 'Logic Puzzle',
    badge: '3 Shields · Flag to Win',
    controlsHint: 'Left-click reveal · Right-click or Flag Mode',
  },
  {
    id: 'tetris',
    title: 'Tetris',
    tagline:
      'Answer a spaced-practice question for every row you clear — wrong answers brick the row. Go too long without a clear and a surprise check threatens a center drop.',
    genre: 'Block Puzzle',
    badge: 'Row Gate · Brick Risk',
    controlsHint: 'Arrow keys · Space drop · C hold',
  },
  {
    id: 'icy-tower',
    title: 'Icy Tower',
    tagline:
      'Climb wide tower floors using momentum jumps and wall bounces. Answer spaced-practice questions at every 15th-floor Level Gate to advance.',
    genre: 'Vertical Climber',
    badge: 'Level Gates · Combos',
    controlsHint: '← → / A D move · Space / ↑ jump',
  },
  {
    id: 'space-invaders',
    title: 'Space Invaders',
    tagline:
      'Defend against marching neon invaders. Correct answers drop Threat to slow alien speed and upgrade your cannon; misses surge the fleet faster.',
    genre: 'Neon CRT Shooter',
    badge: 'Threat Meter · Upgrades',
    controlsHint: '← → / A D move · Space / ↑ fire',
  },
  {
    id: 'pacman',
    title: 'Pac-Man',
    tagline:
      'Outsmart 4 neon ghosts across a classic arcade maze. Answer questions to charge Power Pellets, trigger Ghost Rescues, and earn Level Clear bonuses.',
    genre: 'Neon Maze Arcade',
    badge: 'Power Pellets · Rescue',
    controlsHint: 'Arrows / WASD move · Swipe',
  },
  {
    id: 'pong',
    title: 'Pong',
    tagline:
      'Battle an escalating neon AI in first-to-5 sets. Catch mid-court Power-Up Orbs, pull off Goal-Line Saves, and answer checks for Set Clear bonuses.',
    genre: 'Neon CRT Arcade',
    badge: 'Power Orbs · Save Shield',
    controlsHint: '↑ ↓ / W S or Drag · P pause',
  },
  {
    id: 'soccer',
    title: 'Neon Soccer',
    tagline:
      'Outscore your rival across two floodlit halves. Trigger Halftime bonuses, blazing Super Shots, and VAR goal saves.',
    genre: 'Neon Sports Arcade',
    badge: '2 Halves · VAR · Super Shot',
    controlsHint: 'WASD / Arrows move · Space kick/tackle · E Super Shot',
  },
  {
    id: 'basketball',
    title: 'Neon Hoops',
    tagline:
      '1v1 midnight streetball vs AI. Drain 3s and slams, claim Gold Money Balls, ignite Fire Mode, and win Clutch moments.',
    genre: 'Neon Sports Arcade',
    badge: '1v1 Streetball · Fire · Clutch',
    controlsHint: 'A/D move · W jump · Hold Space shoot · E Fire Mode',
  },
];

const PLUGIN_LOADERS = {
  'quick-drill': () => import('./quick-drill.js').then((m) => m.quickDrillPlugin),
  minesweeper: () => import('./minesweeper.js').then((m) => m.minesweeperPlugin),
  tetris: () => import('./tetris.js').then((m) => m.tetrisPlugin),
  'icy-tower': () => import('./icy-tower.js').then((m) => m.icyTowerPlugin),
  'space-invaders': () => import('./space-invaders.js').then((m) => m.spaceInvadersPlugin),
  pacman: () => import('./pacman.js').then((m) => m.pacmanPlugin),
  pong: () => import('./pong.js').then((m) => m.pongPlugin),
  soccer: () => import('./soccer.js').then((m) => m.soccerPlugin),
  basketball: () => import('./basketball.js').then((m) => m.basketballPlugin),
};

export const DEFAULT_GAME_ID = 'quick-drill';

export function getArcadeGame(gameId = '') {
  return ARCADE_GAMES.find((g) => g.id === gameId) || ARCADE_GAMES[0] || null;
}

export async function loadArcadeGamePlugin(gameId = '') {
  const meta = getArcadeGame(gameId);
  if (!meta) return null;
  const loader = PLUGIN_LOADERS[meta.id] || PLUGIN_LOADERS[DEFAULT_GAME_ID];
  return loader ? loader() : null;
}

