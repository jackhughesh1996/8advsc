/**
 * Plug-in Registry for SRS Arcade Games
 *
 * Every game added here implements the decoupled plugin contract:
 *  { id, title, tagline, genre, badge, controlsHint, create({ stageEl, host }) }
 */

import { quickDrillPlugin } from './quick-drill.js';
import { minesweeperPlugin } from './minesweeper.js';
import { tetrisPlugin } from './tetris.js';
import { icyTowerPlugin } from './icy-tower.js';

export const ARCADE_GAMES = [quickDrillPlugin, minesweeperPlugin, tetrisPlugin, icyTowerPlugin];

export const DEFAULT_GAME_ID = 'quick-drill';

export function getArcadeGame(gameId = '') {
  return ARCADE_GAMES.find((g) => g.id === gameId) || ARCADE_GAMES[0] || null;
}
