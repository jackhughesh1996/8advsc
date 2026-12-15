/**
 * Minesweeper — Question-Gated Logic Puzzle Plug-In for the Science Arcade
 *
 * Rules:
 *  - Classic Minesweeper revealing, zero-cascade flood fill, and number chording.
 *  - Right-clicking a hidden tile (or clicking in Flag Mode) opens the shared
 *    SRS Question Terminal:
 *      • Correct answer -> places the flag & checks exact-flag victory.
 *      • Incorrect answer -> leaves tile covered (no flag) & spends 1 life shield.
 *  - Unflagging any normal flag is always free (no question required).
 *  - Left-clicking a mine triggers a Mine Recovery question if shields > 0:
 *      • Correct answer -> spends 1 life shield and seals the mine with a flag.
 *      • Incorrect answer (or 0 shields remaining) -> classic Game Over.
 *  - Win by accurately flagging every mine on the board with zero false flags.
 */

import { escapeHtml } from '../../elements-and-compounds/assets/modal.js';
import {
  DEFAULT_MAX_SHIELDS,
  MINESWEEPER_PRESETS,
  PRESET_ORDER,
  createMinesweeperBoard,
  getFlagAudit,
  revealCell,
  chordCell,
  canRequestFlag,
  applyFlagOutcome,
  unflagCell,
  applyMineRecoveryOutcome,
  computeBoardWinBonus,
} from './minesweeper-engine.js';

const SVG_FLAG = `<svg class="ms-icon ms-icon-flag" viewBox="0 0 20 20" aria-hidden="true"><path d="M5 2.5v15" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M5.5 3.5l9.5 3.6-9.5 3.9z" fill="currentColor"/></svg>`;

const SVG_SHIELD_FLAG = `<svg class="ms-icon ms-icon-recovered" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2.2l6.2 2.4v4.7c0 4-2.6 6.9-6.2 8.5-3.6-1.6-6.2-4.5-6.2-8.5V4.6L10 2.2z" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M7.3 10.1l1.9 2 3.7-4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const SVG_MINE = `<svg class="ms-icon ms-icon-mine" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="4.6" fill="currentColor"/><path d="M10 2.2v2.4M10 15.4v2.4M2.2 10h2.4M15.4 10h2.4M4.5 4.5l1.7 1.7M13.8 13.8l1.7 1.7M15.5 4.5l-1.7 1.7M6.2 13.8l-1.7 1.7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="8.5" cy="8.4" r="1.2" fill="#ffffff" fill-opacity="0.7"/></svg>`;

const SVG_WRONG_FLAG = `<svg class="ms-icon ms-icon-wrong" viewBox="0 0 20 20" aria-hidden="true"><path d="M5 2.5v15" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" opacity="0.45"/><path d="M5.5 3.5l8 3-8 3.2z" fill="currentColor" opacity="0.35"/><path d="M4.5 4.5l11 11M15.5 4.5l-11 11" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/></svg>`;

const SVG_SHIELD_HUD = `<svg class="ms-hud-shield-icon" viewBox="0 0 18 18" aria-hidden="true"><path d="M9 1.8l5.6 2.1v4.3c0 3.6-2.3 6.3-5.6 7.8-3.3-1.5-5.6-4.2-5.6-7.8V3.9L9 1.8z" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>`;

function createSoundPlayer() {
  let audioCtx = null;

  function getContext() {
    if (typeof window === 'undefined') return null;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) {
      try {
        audioCtx = new Ctx();
      } catch {
        return null;
      }
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTone({ freq, endFreq = null, duration = 0.08, type = 'sine', gain = 0.06, delay = 0 }) {
    const ctx = getContext();
    if (!ctx) return;
    try {
      const start = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const amp = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), start + duration);
      }
      amp.gain.setValueAtTime(0.0001, start);
      amp.gain.exponentialRampToValueAtTime(gain, start + 0.012);
      amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(amp);
      amp.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.02);
    } catch {
      // Audio playback blocked or unavailable; stay silent cleanly.
    }
  }

  return {
    play(cue, muted) {
      if (muted) return;
      if (cue === 'reveal') {
        playTone({ freq: 440, endFreq: 520, duration: 0.05, type: 'triangle', gain: 0.035 });
      } else if (cue === 'flag') {
        playTone({ freq: 523.25, duration: 0.08, type: 'triangle', gain: 0.055 });
        playTone({ freq: 659.25, duration: 0.11, type: 'triangle', gain: 0.055, delay: 0.065 });
      } else if (cue === 'unflag') {
        playTone({ freq: 340, endFreq: 280, duration: 0.06, type: 'sine', gain: 0.04 });
      } else if (cue === 'shield_loss') {
        playTone({ freq: 210, endFreq: 135, duration: 0.16, type: 'sawtooth', gain: 0.045 });
      } else if (cue === 'detonate') {
        playTone({ freq: 145, endFreq: 58, duration: 0.28, type: 'sawtooth', gain: 0.06 });
      } else if (cue === 'win') {
        playTone({ freq: 523.25, duration: 0.09, type: 'triangle', gain: 0.055, delay: 0 });
        playTone({ freq: 659.25, duration: 0.09, type: 'triangle', gain: 0.055, delay: 0.08 });
        playTone({ freq: 783.99, duration: 0.1, type: 'triangle', gain: 0.055, delay: 0.16 });
        playTone({ freq: 1046.5, duration: 0.2, type: 'triangle', gain: 0.06, delay: 0.24 });
      }
    },
    destroy() {
      if (audioCtx && typeof audioCtx.close === 'function') {
        audioCtx.close().catch(() => {});
      }
      audioCtx = null;
    },
  };
}

export const minesweeperPlugin = {
  id: 'minesweeper',
  title: 'Minesweeper',
  tagline:
    'Sweep safe tiles and answer a spaced-practice question to flag each mine. Flag every mine accurately to win the board.',
  genre: 'Logic Puzzle',
  badge: '3 Shields · Flag to Win',
  controlsHint: 'Left-click reveal · Right-click or Flag Mode',

  create({ stageEl, host }) {
    let destroyed = false;
    let paused = false;
    let asking = false;

    let presetKey = 'small';
    let inputMode = 'reveal'; // 'reveal' | 'flag'
    let muted = false;
    let board = createMinesweeperBoard({ presetKey, maxShields: DEFAULT_MAX_SHIELDS });

    let pendingCellIndex = -1;
    let pendingAction = ''; // 'flag' | 'mine' | ''
    let lastWinBonus = 0;
    let lossReason = ''; // 'detonated' | 'shields_depleted' | ''

    let score = 0;
    let bonusPoints = 0;
    let streak = 0;
    let bestStreak = 0;
    let boardsWon = 0;
    let questionsAnswered = 0;

    let statusTone = 'neutral'; // 'neutral' | 'ok' | 'warn' | 'err'
    let statusMessage =
      'Click any tile to make a safe opening move. Right-click or switch to Flag Mode to answer a question and flag mines.';

    const sound = createSoundPlayer();

    stageEl.innerHTML = `
      <div class="ms-arena" data-ms-arena>
        <div class="ms-toolbar" data-ms-toolbar>
          <div class="ms-control-group" role="group" aria-label="Board size">
            ${PRESET_ORDER.map((key) => {
              const p = MINESWEEPER_PRESETS[key];
              return `<button type="button" class="ms-seg-btn" data-ms-preset="${key}" aria-pressed="${key === presetKey ? 'true' : 'false'}">${escapeHtml(p.label)} ${escapeHtml(p.gridLabel)}</button>`;
            }).join('')}
          </div>

          <div class="ms-control-group" role="group" aria-label="Click action mode">
            <button type="button" class="ms-seg-btn" data-ms-mode="reveal" aria-pressed="true">Reveal</button>
            <button type="button" class="ms-seg-btn" data-ms-mode="flag" aria-pressed="false">Flag</button>
          </div>

          <div class="ms-telemetry" aria-live="polite">
            <span class="ms-metric">
              <span class="ms-metric-label">Mines</span>
              <strong class="ft-tabular" data-ms-mines-left>10</strong>
            </span>
            <span class="ms-sep" aria-hidden="true">·</span>
            <span class="ms-metric ms-metric-shields" data-ms-shields-wrap>
              ${SVG_SHIELD_HUD}
              <span class="ms-metric-label">Shields</span>
              <strong class="ft-tabular" data-ms-shields>3 / 3</strong>
            </span>
            <span class="ms-sep" aria-hidden="true">·</span>
            <span class="ms-metric">
              <span class="ms-metric-label">Cleared</span>
              <strong class="ft-tabular" data-ms-boards-won>0</strong>
            </span>
          </div>

          <div class="ms-toolbar-actions">
            <button type="button" class="sp-hud-btn" data-ms-mute aria-pressed="false">Sound On</button>
            <button type="button" class="sp-hud-btn" data-ms-new-board>New Board</button>
            <button type="button" class="sp-hud-btn" data-ms-rules-toggle aria-expanded="false">Rules</button>
          </div>
        </div>

        <div class="sp-rules-popover ms-rules-panel" data-ms-rules-panel hidden>
          <p><strong>Sweep &amp; Flag:</strong> Left-click to reveal safe tiles or chord numbers. Right-click (or toggle Flag / press <kbd>F</kbd>) to answer a question and earn a flag. Unflagging is free.</p>
          <p><strong>Life Shields:</strong> Hitting a mine or missing a flag question spends 1 shield. Flag every mine accurately to clear the board.</p>
        </div>

        <div class="ms-status-bar" data-ms-status-bar data-tone="neutral" role="status" aria-live="polite"></div>

        <div class="ms-outcome-banner" data-ms-outcome-banner hidden></div>

        <div class="ms-board-viewport" data-ms-board-viewport>
          <div class="ms-grid" role="grid" aria-label="Minesweeper board" data-ms-grid></div>
        </div>
      </div>
    `;

    const arenaEl = stageEl.querySelector('[data-ms-arena]');
    const toolbarEl = stageEl.querySelector('[data-ms-toolbar]');
    const presetButtons = Array.from(stageEl.querySelectorAll('[data-ms-preset]'));
    const modeButtons = Array.from(stageEl.querySelectorAll('[data-ms-mode]'));
    const minesLeftEl = stageEl.querySelector('[data-ms-mines-left]');
    const shieldsWrapEl = stageEl.querySelector('[data-ms-shields-wrap]');
    const shieldsEl = stageEl.querySelector('[data-ms-shields]');
    const boardsWonEl = stageEl.querySelector('[data-ms-boards-won]');
    const muteBtn = stageEl.querySelector('[data-ms-mute]');
    const newBoardBtn = stageEl.querySelector('[data-ms-new-board]');
    const rulesToggleBtn = stageEl.querySelector('[data-ms-rules-toggle]');
    const rulesPanelEl = stageEl.querySelector('[data-ms-rules-panel]');
    const statusBarEl = stageEl.querySelector('[data-ms-status-bar]');
    const outcomeBannerEl = stageEl.querySelector('[data-ms-outcome-banner]');
    const boardViewportEl = stageEl.querySelector('[data-ms-board-viewport]');
    const gridEl = stageEl.querySelector('[data-ms-grid]');

    let cellElements = [];
    let rulesOpen = false;

    function fitBoardToViewport() {
      if (!gridEl || !stageEl) return;
      const cs = window.getComputedStyle(stageEl);
      const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
      const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
      const stageH = Math.max(200, (stageEl.clientHeight || window.innerHeight - 64) - padY);
      const stageW = Math.max(220, (stageEl.clientWidth || window.innerWidth - 32) - padX);
      const toolbarH = toolbarEl?.offsetHeight || 44;
      const statusH = statusBarEl?.offsetHeight || 34;
      const outcomeH = outcomeBannerEl && !outcomeBannerEl.hidden ? outcomeBannerEl.offsetHeight + 10 : 0;
      const rulesH = rulesPanelEl && !rulesPanelEl.hidden ? rulesPanelEl.offsetHeight + 10 : 0;
      const availH = Math.max(200, stageH - toolbarH - statusH - outcomeH - rulesH - 42);
      const availW = Math.max(200, stageW - 24);
      const presetMax = board.presetKey === 'large' ? 760 : board.presetKey === 'medium' ? 620 : 520;
      const boardPx = Math.floor(Math.min(availH, availW, presetMax));
      gridEl.style.setProperty('--ms-board-size', `${boardPx}px`);
      const cellPx = Math.max(16, (boardPx - 16) / Math.max(1, board.cols));
      const fontPx = Math.max(11, Math.min(22, Math.round(cellPx * 0.48)));
      gridEl.style.setProperty('--ms-cell-font', `${fontPx}px`);
    }

    function setStatus(text, tone = 'neutral') {
      statusMessage = text;
      statusTone = tone;
    }

    function syncHostHud() {
      host.updateHud({
        score,
        streak,
        bestStreak,
      });
    }

    function buildGridDom() {
      if (!gridEl) return;
      gridEl.style.setProperty('--ms-cols', String(board.cols));
      gridEl.dataset.msPreset = board.presetKey;
      gridEl.innerHTML = board.cells
        .map(
          (cell) =>
            `<button type="button" class="ms-cell" data-ms-cell="${cell.index}" data-row="${cell.row}" data-col="${cell.col}" aria-label="Row ${cell.row + 1}, Column ${cell.col + 1}, hidden"></button>`
        )
        .join('');
      cellElements = Array.from(gridEl.querySelectorAll('[data-ms-cell]'));
    }

    function getCellVisualState(cell) {
      const isLost = board.status === 'lost';
      const isPending = cell.index === pendingCellIndex;

      if (isPending) {
        return {
          cls: pendingAction === 'mine' ? 'is-pending-mine' : 'is-pending-flag',
          html: pendingAction === 'mine' ? SVG_MINE : SVG_FLAG,
          label:
            pendingAction === 'mine'
              ? `Row ${cell.row + 1}, Column ${cell.col + 1}, mine triggered, answering recovery question`
              : `Row ${cell.row + 1}, Column ${cell.col + 1}, answering question to place flag`,
          num: '',
        };
      }

      if (cell.isDetonated) {
        return {
          cls: 'is-revealed is-detonated',
          html: SVG_MINE,
          label: `Row ${cell.row + 1}, Column ${cell.col + 1}, detonated mine`,
          num: '',
        };
      }

      if (cell.isFlagged) {
        if (isLost && !cell.isMine) {
          return {
            cls: 'is-revealed is-wrong-flag',
            html: SVG_WRONG_FLAG,
            label: `Row ${cell.row + 1}, Column ${cell.col + 1}, misplaced flag`,
            num: '',
          };
        }
        if (cell.isRecovered) {
          return {
            cls: 'is-flagged is-recovered',
            html: SVG_SHIELD_FLAG,
            label: `Row ${cell.row + 1}, Column ${cell.col + 1}, contained mine`,
            num: '',
          };
        }
        return {
          cls: 'is-flagged',
          html: SVG_FLAG,
          label: `Row ${cell.row + 1}, Column ${cell.col + 1}, flagged`,
          num: '',
        };
      }

      if (cell.isRevealed) {
        if (cell.isMine) {
          return {
            cls: 'is-revealed is-mine',
            html: SVG_MINE,
            label: `Row ${cell.row + 1}, Column ${cell.col + 1}, mine`,
            num: '',
          };
        }
        if (cell.adjacentMines > 0) {
          return {
            cls: 'is-revealed is-numbered',
            html: `<span class="ms-num">${cell.adjacentMines}</span>`,
            label: `Row ${cell.row + 1}, Column ${cell.col + 1}, ${cell.adjacentMines} adjacent ${cell.adjacentMines === 1 ? 'mine' : 'mines'}`,
            num: String(cell.adjacentMines),
          };
        }
        return {
          cls: 'is-revealed is-empty',
          html: '',
          label: `Row ${cell.row + 1}, Column ${cell.col + 1}, empty`,
          num: '',
        };
      }

      return {
        cls: 'is-hidden',
        html: '',
        label: `Row ${cell.row + 1}, Column ${cell.col + 1}, hidden`,
        num: '',
      };
    }

    function renderBoardCells() {
      if (!gridEl) return;
      gridEl.dataset.msStatus = board.status;
      gridEl.dataset.msMode = inputMode;

      for (let i = 0; i < board.cells.length; i += 1) {
        const cell = board.cells[i];
        const btn = cellElements[i];
        if (!btn) continue;
        const vis = getCellVisualState(cell);
        btn.className = `ms-cell ${vis.cls}`;
        if (vis.num) btn.dataset.num = vis.num;
        else delete btn.dataset.num;
        btn.dataset.state = cell.isFlagged
          ? cell.isRecovered
            ? 'recovered'
            : 'flagged'
          : cell.isRevealed
            ? cell.isMine
              ? 'mine'
              : 'revealed'
            : 'hidden';
        if (btn.innerHTML !== vis.html) {
          btn.innerHTML = vis.html;
        }
        btn.setAttribute('aria-label', vis.label);
      }
    }

    function renderOutcomeBanner() {
      if (!outcomeBannerEl) return;
      if (board.status !== 'won' && board.status !== 'lost') {
        outcomeBannerEl.hidden = true;
        outcomeBannerEl.innerHTML = '';
        return;
      }

      const isWin = board.status === 'won';
      outcomeBannerEl.hidden = false;
      outcomeBannerEl.dataset.outcome = isWin ? 'won' : 'lost';
      const titleText = isWin
        ? `Board Cleared! All ${board.totalMines} mines flagged.`
        : lossReason === 'shields_depleted'
          ? 'Game Over — No life shields left.'
          : 'Game Over — Mine detonated.';
      const detailText = isWin
        ? `Earned +${lastWinBonus} board-clear bonus pts (${board.shields} ${board.shields === 1 ? 'shield' : 'shields'} intact).`
        : 'All mines are now revealed on the board. Start a fresh board or end your arcade run.';

      outcomeBannerEl.innerHTML = `
        <div class="ms-outcome-copy">
          <strong>${escapeHtml(titleText)}</strong>
          <span>${escapeHtml(detailText)}</span>
        </div>
        <div class="pilot-btn-row">
          <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" data-ms-play-again>Play Again</button>
          <button type="button" class="pilot-btn pilot-btn-sm" data-ms-end-run>End Run</button>
        </div>
      `;

      outcomeBannerEl.querySelector('[data-ms-play-again]')?.addEventListener('click', () => {
        resetBoard(presetKey);
      });
      outcomeBannerEl.querySelector('[data-ms-end-run]')?.addEventListener('click', () => {
        finishArcadeRun();
      });
    }

    function renderAll() {
      if (destroyed) return;

      for (const btn of presetButtons) {
        const active = btn.dataset.msPreset === presetKey;
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        btn.classList.toggle('is-active', active);
      }
      for (const btn of modeButtons) {
        const active = btn.dataset.msMode === inputMode;
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        btn.classList.toggle('is-active', active);
      }

      const audit = getFlagAudit(board);
      if (minesLeftEl) {
        const remaining = audit.remainingMinesToFlag;
        minesLeftEl.textContent =
          remaining < 0 ? `${remaining} (too many)` : `${remaining}`;
        minesLeftEl.dataset.excess = remaining < 0 ? 'true' : 'false';
      }

      if (shieldsEl && shieldsWrapEl) {
        shieldsEl.textContent =
          board.shields === 0
            ? `0 / ${board.maxShields} · Final warning`
            : `${board.shields} / ${board.maxShields}`;
        shieldsWrapEl.dataset.shieldState =
          board.shields === 0 ? 'empty' : board.shields === 1 ? 'low' : 'ok';
      }

      if (boardsWonEl) {
        boardsWonEl.textContent = String(boardsWon);
      }

      if (muteBtn) {
        muteBtn.textContent = muted ? 'Sound Off' : 'Sound On';
        muteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
      }

      if (statusBarEl) {
        statusBarEl.textContent = statusMessage;
        statusBarEl.dataset.tone = statusTone;
      }

      if (arenaEl) {
        arenaEl.dataset.msStatus = board.status;
        arenaEl.dataset.msPaused = paused ? 'true' : 'false';
      }

      renderBoardCells();
      renderOutcomeBanner();
      fitBoardToViewport();
      syncHostHud();
    }

    function resetBoard(nextPresetKey = presetKey) {
      if (destroyed || asking) return;
      presetKey = MINESWEEPER_PRESETS[nextPresetKey] ? nextPresetKey : 'small';
      board = createMinesweeperBoard({ presetKey, maxShields: DEFAULT_MAX_SHIELDS });
      pendingCellIndex = -1;
      pendingAction = '';
      lastWinBonus = 0;
      lossReason = '';
      setStatus(
        `${board.presetLabel} ${board.gridLabel} (${board.totalMines} mines) ready — click any tile for a safe first reveal.`,
        'neutral'
      );
      buildGridDom();
      renderAll();
    }

    function recordQuestionReward(outcome) {
      questionsAnswered += 1;
      if (outcome.isCorrect) {
        streak += 1;
        bestStreak = Math.max(bestStreak, streak);
        score += Number(outcome.reward?.points || 0);
        bonusPoints += Number(outcome.reward?.bonusPoints || 0);
      } else {
        streak = 0;
      }
    }

    function awardBoardClearBonus() {
      boardsWon += 1;
      lastWinBonus = computeBoardWinBonus(board);
      score += lastWinBonus;
      bonusPoints += lastWinBonus;
      sound.play('win', muted);
    }

    function buildQueueSubtitle(prefix) {
      const status = host.getQueueStatus();
      const queueSuffix = status.isFreePlay
        ? 'Free Play active (schedule unchanged).'
        : `${status.remainingStudyNeed} study-need ${status.remainingStudyNeed === 1 ? 'item' : 'items'} left before Free Play.`;
      return `${prefix} ${queueSuffix}`;
    }

    async function handleMineHitRecovery(cellIndex) {
      if (destroyed || asking) return;
      asking = true;
      pendingCellIndex = cellIndex;
      pendingAction = 'mine';
      setStatus(
        'Mine triggered! Answer the recovery question correctly to spend 1 life shield and seal the mine.',
        'warn'
      );
      renderAll();

      try {
        const outcomes = await host.requestQuestion({
          title: 'Mine Triggered — Emergency Recovery',
          subtitle: buildQueueSubtitle(
            'Answer correctly to spend 1 life shield and seal this mine instead of ending the game.'
          ),
          count: 1,
        });
        pendingCellIndex = -1;
        pendingAction = '';

        if (destroyed) return;
        const outcome = Array.isArray(outcomes) ? outcomes[0] : null;
        if (!outcome) {
          // Run ended or cancelled while modal was open
          renderAll();
          return;
        }

        recordQuestionReward(outcome);
        const result = applyMineRecoveryOutcome(board, cellIndex, {
          isCorrect: outcome.isCorrect,
        });

        if (result.kind === 'recovered_and_won') {
          awardBoardClearBonus();
          setStatus(
            `Mine contained and every mine is now flagged! Board cleared (+${lastWinBonus} bonus pts).`,
            'ok'
          );
        } else if (result.kind === 'recovered') {
          sound.play('shield_loss', muted);
          const shieldNote =
            result.shieldsRemaining === 0
              ? '0 shields remaining — next mistake ends the board.'
              : `${result.shieldsRemaining} ${result.shieldsRemaining === 1 ? 'shield' : 'shields'} remaining.`;
          setStatus(
            `Correct (+${outcome.reward?.points || 0} pts) — mine sealed using 1 life shield. ${shieldNote}`,
            result.shieldsRemaining === 0 ? 'warn' : 'ok'
          );
        } else {
          lossReason = 'detonated';
          sound.play('detonate', muted);
          setStatus('Recovery missed — mine detonated! All mines are revealed.', 'err');
        }
        renderAll();
      } finally {
        pendingCellIndex = -1;
        pendingAction = '';
        asking = false;
      }
    }

    async function handleFlagRequest(cellIndex) {
      if (destroyed || asking || paused) return;
      const cell = board.cells[cellIndex];
      if (!cell) return;

      // Free unflagging for already flagged tiles
      if (cell.isFlagged) {
        const res = unflagCell(board, cellIndex);
        if (res.kind === 'locked_recovered') {
          setStatus('This mine was sealed with a recovery shield and stays flagged.', 'neutral');
          renderAll();
          return;
        }
        if (res.kind === 'won') {
          awardBoardClearBonus();
          setStatus(
            `Extra flag removed — all ${board.totalMines} mines accurately flagged! Board cleared (+${lastWinBonus} bonus pts).`,
            'ok'
          );
          renderAll();
          return;
        }
        if (res.kind === 'unflagged') {
          sound.play('unflag', muted);
          setStatus('Flag removed (free — no question required).', 'neutral');
          renderAll();
        }
        return;
      }

      const check = canRequestFlag(board, cellIndex);
      if (!check.ok) {
        if (check.reason === 'needs_first_reveal') {
          setStatus('Reveal your first tile before flagging mines.', 'warn');
          renderAll();
        }
        return;
      }

      asking = true;
      pendingCellIndex = cellIndex;
      pendingAction = 'flag';
      renderAll();

      try {
        const outcomes = await host.requestQuestion({
          title: 'Earn Flag — Minesweeper',
          subtitle: buildQueueSubtitle(
            'Answer correctly to place this flag. A wrong answer leaves the tile covered and costs 1 life shield.'
          ),
          count: 1,
        });
        pendingCellIndex = -1;
        pendingAction = '';

        if (destroyed) return;
        const outcome = Array.isArray(outcomes) ? outcomes[0] : null;
        if (!outcome) {
          renderAll();
          return;
        }

        recordQuestionReward(outcome);
        const result = applyFlagOutcome(board, cellIndex, {
          isCorrect: outcome.isCorrect,
          salvaged: Boolean(outcome.salvaged),
        });

        if (result.kind === 'won') {
          awardBoardClearBonus();
          setStatus(
            `Flag placed (+${outcome.reward?.points || 0} pts) — all ${board.totalMines} mines flagged! Board cleared (+${lastWinBonus} bonus pts).`,
            'ok'
          );
        } else if (result.kind === 'flagged') {
          sound.play('flag', muted);
          if (result.excessFlags) {
            setStatus(
              `Flag placed (+${outcome.reward?.points || 0} pts). You have more flags than mines — right-click any extra flag to remove it for free.`,
              'warn'
            );
          } else if (result.remainingMinesToFlag === 0) {
            setStatus(
              `Flag placed (+${outcome.reward?.points || 0} pts). All ${board.totalMines} flags are placed, so at least one flag is on a safe tile — inspect your clues!`,
              'warn'
            );
          } else {
            setStatus(
              `Flag placed (+${outcome.reward?.points || 0} pts) — ${result.remainingMinesToFlag} ${result.remainingMinesToFlag === 1 ? 'mine' : 'mines'} left to flag.`,
              'ok'
            );
          }
        } else if (result.kind === 'salvaged') {
          sound.play('flag', muted);
          setStatus('Partial credit — Shield saved! Tile stays covered so you can try again.', 'warn');
        } else if (result.kind === 'shield_lost') {
          sound.play('shield_loss', muted);
          const shieldNote =
            result.shieldsRemaining === 0
              ? '0 shields remaining — next mistake ends the board.'
              : `${result.shieldsRemaining} ${result.shieldsRemaining === 1 ? 'shield' : 'shields'} remaining.`;
          setStatus(
            `Missed — no flag placed and 1 life shield lost. ${shieldNote}`,
            'warn'
          );
        } else if (result.kind === 'shields_depleted_loss') {
          lossReason = 'shields_depleted';
          sound.play('detonate', muted);
          setStatus('Missed with 0 shields remaining — Game Over! All mines are revealed.', 'err');
        }
        renderAll();
      } finally {
        pendingCellIndex = -1;
        pendingAction = '';
        asking = false;
      }
    }

    function handleRevealAction(cellIndex) {
      if (destroyed || asking || paused) return;
      const cell = board.cells[cellIndex];
      if (!cell || board.status === 'won' || board.status === 'lost') return;

      // Clicking a revealed numbered tile performs chording
      if (cell.isRevealed) {
        const chordRes = chordCell(board, cellIndex);
        if (chordRes.kind === 'revealed' && chordRes.revealedIndices.length > 0) {
          sound.play('reveal', muted);
          setStatus(`Cleared ${chordRes.revealedIndices.length} safe adjacent ${chordRes.revealedIndices.length === 1 ? 'tile' : 'tiles'}.`, 'neutral');
          renderAll();
        } else if (chordRes.kind === 'mine_hit') {
          handleMineHitRecovery(chordRes.cellIndex);
        } else if (chordRes.kind === 'detonated') {
          lossReason = 'detonated';
          sound.play('detonate', muted);
          setStatus('Chord hit an unflagged mine with 0 shields left — Game Over!', 'err');
          renderAll();
        }
        return;
      }

      if (cell.isFlagged) {
        setStatus('Tile is flagged. Right-click or use Flag Mode to unflag it first.', 'neutral');
        renderAll();
        return;
      }

      const wasReady = !board.minesPlaced;
      const res = revealCell(board, cellIndex);
      if (res.kind === 'revealed') {
        sound.play('reveal', muted);
        if (wasReady) {
          setStatus(
            `Safe opening cleared! Right-click (or toggle Flag) to answer a question and flag mines.`,
            'neutral'
          );
        } else if (res.revealedIndices.length > 1) {
          setStatus(`Revealed ${res.revealedIndices.length} safe tiles.`, 'neutral');
        }
        renderAll();
      } else if (res.kind === 'mine_hit') {
        handleMineHitRecovery(res.cellIndex);
      } else if (res.kind === 'detonated') {
        lossReason = 'detonated';
        sound.play('detonate', muted);
        setStatus('Mine detonated with 0 shields left — Game Over! All mines are revealed.', 'err');
        renderAll();
      }
    }

    function finishArcadeRun() {
      host.finishRun({
        score,
        bonusPoints,
        outcome: boardsWon > 0 ? 'completed' : 'ended',
      });
    }

    function onGridClick(e) {
      const btn = e.target?.closest?.('[data-ms-cell]');
      if (!btn || destroyed || asking || paused) return;
      const cellIndex = Number.parseInt(btn.dataset.msCell || '-1', 10);
      if (!Number.isInteger(cellIndex) || cellIndex < 0) return;

      const cell = board.cells[cellIndex];
      if (!cell) return;

      if (inputMode === 'flag') {
        // In Flag Mode, tapping an already revealed number still chords cleanly; hidden/flagged cells flag/unflag
        if (cell.isRevealed) {
          handleRevealAction(cellIndex);
        } else {
          handleFlagRequest(cellIndex);
        }
      } else {
        handleRevealAction(cellIndex);
      }
    }

    function onGridContextMenu(e) {
      const btn = e.target?.closest?.('[data-ms-cell]');
      if (!btn) return;
      e.preventDefault();
      if (destroyed || asking || paused) return;
      const cellIndex = Number.parseInt(btn.dataset.msCell || '-1', 10);
      if (!Number.isInteger(cellIndex) || cellIndex < 0) return;
      handleFlagRequest(cellIndex);
    }

    function onGridKeyDown(e) {
      const btn = e.target?.closest?.('[data-ms-cell]');
      if (!btn || destroyed || asking || paused) return;
      const row = Number.parseInt(btn.dataset.row || '0', 10);
      const col = Number.parseInt(btn.dataset.col || '0', 10);
      let nextRow = row;
      let nextCol = col;
      if (e.key === 'ArrowUp') nextRow = Math.max(0, row - 1);
      else if (e.key === 'ArrowDown') nextRow = Math.min(board.rows - 1, row + 1);
      else if (e.key === 'ArrowLeft') nextCol = Math.max(0, col - 1);
      else if (e.key === 'ArrowRight') nextCol = Math.min(board.cols - 1, col + 1);
      else return;

      e.preventDefault();
      const target = cellElements[nextRow * board.cols + nextCol];
      if (target && typeof target.focus === 'function') {
        target.focus();
      }
    }

    function onWindowKeyDown(e) {
      if (destroyed || paused || asking) return;
      const tag = String(e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) {
        return;
      }
      if ((e.key === 'f' || e.key === 'F') && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        inputMode = inputMode === 'flag' ? 'reveal' : 'flag';
        setStatus(
          inputMode === 'flag'
            ? 'Flag Mode active — click or tap a tile to answer a question and place a flag.'
            : 'Reveal Mode active — click or tap a tile to uncover it.',
          'neutral'
        );
        renderAll();
      }
    }

    function onPresetClick(e) {
      const next = e.currentTarget?.dataset?.msPreset;
      if (!next || next === presetKey && board.status === 'ready') return;
      resetBoard(next);
    }

    function onModeClick(e) {
      const next = e.currentTarget?.dataset?.msMode;
      if (!next || next === inputMode) return;
      inputMode = next === 'flag' ? 'flag' : 'reveal';
      setStatus(
        inputMode === 'flag'
          ? 'Flag Mode active — click or tap a hidden tile to answer a question and place a flag.'
          : 'Reveal Mode active — click or tap a tile to uncover it.',
        'neutral'
      );
      renderAll();
    }

    function onMuteClick() {
      muted = !muted;
      renderAll();
    }

    function onNewBoardClick() {
      resetBoard(presetKey);
    }

    function onRulesToggleClick() {
      rulesOpen = !rulesOpen;
      if (rulesPanelEl) rulesPanelEl.hidden = !rulesOpen;
      if (rulesToggleBtn) {
        rulesToggleBtn.setAttribute('aria-expanded', rulesOpen ? 'true' : 'false');
        rulesToggleBtn.classList.toggle('is-active', rulesOpen);
      }
      fitBoardToViewport();
    }

    presetButtons.forEach((btn) => btn.addEventListener('click', onPresetClick));
    modeButtons.forEach((btn) => btn.addEventListener('click', onModeClick));
    muteBtn?.addEventListener('click', onMuteClick);
    newBoardBtn?.addEventListener('click', onNewBoardClick);
    rulesToggleBtn?.addEventListener('click', onRulesToggleClick);
    gridEl?.addEventListener('click', onGridClick);
    gridEl?.addEventListener('contextmenu', onGridContextMenu);
    gridEl?.addEventListener('keydown', onGridKeyDown);
    window.addEventListener('keydown', onWindowKeyDown);

    return {
      start() {
        paused = false;
        buildGridDom();
        renderAll();
      },
      pause() {
        paused = true;
        if (arenaEl) arenaEl.dataset.msPaused = 'true';
      },
      resume() {
        if (destroyed) return;
        paused = false;
        if (arenaEl) arenaEl.dataset.msPaused = 'false';
      },
      resize() {
        fitBoardToViewport();
      },
      endRun() {
        return { score, bonusPoints, bestStreak, boardsWon, questionsAnswered };
      },
      destroy() {
        destroyed = true;
        presetButtons.forEach((btn) => btn.removeEventListener('click', onPresetClick));
        modeButtons.forEach((btn) => btn.removeEventListener('click', onModeClick));
        muteBtn?.removeEventListener('click', onMuteClick);
        newBoardBtn?.removeEventListener('click', onNewBoardClick);
        rulesToggleBtn?.removeEventListener('click', onRulesToggleClick);
        gridEl?.removeEventListener('click', onGridClick);
        gridEl?.removeEventListener('contextmenu', onGridContextMenu);
        gridEl?.removeEventListener('keydown', onGridKeyDown);
        window.removeEventListener('keydown', onWindowKeyDown);
        sound.destroy();
        stageEl.innerHTML = '';
      },
    };
  },
};
