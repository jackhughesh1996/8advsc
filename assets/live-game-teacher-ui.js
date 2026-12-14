/**
 * Teacher Live Classroom Games Controller (Gold Quest + Arcade Blitz)
 *
 * Mounts inside #teacher-live-games-mount in my-classes.html.
 * Phases:
 *  - setup: choose Gold Quest or Arcade Blitz, filter Question Bank (unit/lessons/tiers/formats), duration/gold goal/SRS toggle, match history
 *  - room: dark projector lobby (6-char code, offline QR, join link copy, fullscreen, student roster + kick) + live stage (countdown, top 10 leaderboard, heist feed, pause/resume/end)
 *  - report: post-match podium, class accuracy, accuracy MVP, top streak, full standings, and hardest questions with rendered stimuli
 */

import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import { ARCADE_GAMES, getArcadeGame } from './games/registry.js';
import { renderStimulusHtml, wireStimulusFallbacks } from './question-stimulus-renderer.js';
import {
  LIVE_GAME_FORMATS,
  listAvailableLiveUnits,
  getLiveUnitLessons,
  resolveFilteredLivePool,
  renderLiveAvatarSvg,
  renderJoinQrSvg,
  computeLiveRemainingMs,
  formatClockMs,
  computeLiveGameReport,
  playLiveSfx,
  timestampToMs,
} from './live-game-engine.js';
import {
  syncLiveServerClockOffset,
  getLiveNowMs,
  createLiveGameLobby,
  startLiveGame,
  pauseLiveGame,
  resumeLiveGame,
  endLiveGame,
  kickLiveGamePlayer,
  listClassLiveGames,
  loadLiveGamePlayers,
  loadApprovedOverlaysForLiveGame,
  subscribeTeacherLiveGame,
} from './live-game-service.js';

export function createTeacherLiveGameController() {
  let mountEl = null;
  let teacherUid = null;
  let classObj = null;
  let summaryCallback = null;
  let destroyed = false;

  let view = 'setup'; // 'setup' | 'room' | 'report'
  let mode = 'gold-quest';
  let arcadeGameId = 'quick-drill';
  let unitId = 'elements-and-compounds';
  let selectedLessonIds = new Set();
  let selectedTiers = new Set([1, 2, 3]);
  let selectedKinds = new Set(LIVE_GAME_FORMATS.map((f) => f.id));
  let customTitle = '';
  let durationSec = 180;
  let goldGoal = 500;
  let srsSyncEnabled = true;

  let overlaysByUnit = new Map();
  let historyGames = [];
  let activeGame = null;
  let activePlayers = [];
  let activeLeaderboard = [];
  let activeFeed = [];
  let reportData = null;
  let statusBanner = '';
  let busy = false;
  let muted = false;
  let copyAckTimer = null;
  let renderedRoomKey = '';

  let unsubRoom = null;
  let clockTimer = null;
  let autoEnding = false;

  function initDefaultLessons(targetUnitId) {
    const lessons = getLiveUnitLessons(targetUnitId);
    selectedLessonIds = new Set(lessons.map((l) => l.lessonId));
  }

  initDefaultLessons(unitId);

  function notifySummary() {
    if (typeof summaryCallback !== 'function') return;
    const isLive = Boolean(activeGame && ['lobby', 'live', 'paused'].includes(activeGame.status));
    summaryCallback({
      hasLive: isLive,
      activeCode: isLive ? activeGame.code : '',
      totalMatches: historyGames.length,
    });
  }

  function stopClockTimer() {
    if (clockTimer) {
      window.clearInterval(clockTimer);
      clockTimer = null;
    }
  }

  function clearRoomSub() {
    if (typeof unsubRoom === 'function') {
      unsubRoom();
      unsubRoom = null;
    }
    stopClockTimer();
    renderedRoomKey = '';
  }

  function getJoinUrl(code) {
    if (typeof window === 'undefined') return `?view=student&tab=live-games&liveCode=${encodeURIComponent(code)}`;
    const url = new URL(window.location.href);
    url.search = '';
    url.hash = '';
    url.searchParams.set('view', 'student');
    url.searchParams.set('tab', 'live-games');
    url.searchParams.set('liveCode', code);
    return url.toString();
  }

  function getFilteredPool() {
    const overlays = overlaysByUnit.get(unitId) || null;
    return resolveFilteredLivePool({
      unitId,
      lessonIds: [...selectedLessonIds],
      tiers: [...selectedTiers],
      kinds: [...selectedKinds],
      approvedOverlays: overlays,
    });
  }

  async function loadUnitOverlaysAndRefresh(targetUnitId) {
    if (overlaysByUnit.has(targetUnitId)) return;
    const rows = await loadApprovedOverlaysForLiveGame(targetUnitId);
    if (destroyed) return;
    overlaysByUnit.set(targetUnitId, rows);
    if (view === 'setup') render();
  }

  async function loadHistory() {
    if (!classObj?.id) {
      historyGames = [];
      return;
    }
    try {
      const list = await listClassLiveGames(classObj.id);
      if (destroyed) return;
      historyGames = list;
      const openGame = list.find((g) => ['lobby', 'live', 'paused'].includes(g.status));
      if (openGame && !activeGame) {
        subscribeToRoom(openGame.gameId);
      }
      notifySummary();
      if (view === 'setup') render();
    } catch {
      // History load is best-effort on mount
    }
  }

  function startClockTicker() {
    stopClockTimer();
    clockTimer = window.setInterval(() => {
      if (destroyed || !mountEl || !activeGame) return;
      const remaining = computeLiveRemainingMs(activeGame, getLiveNowMs());
      const clockEl = mountEl.querySelector('[data-lg-clock]');
      if (clockEl) {
        clockEl.textContent = formatClockMs(remaining);
        clockEl.classList.toggle('is-urgent', activeGame.status === 'live' && remaining <= 15_000);
      }
      if (activeGame.status === 'live' && remaining <= 0 && !autoEnding) {
        autoEnding = true;
        handleEndMatch({ returnToSetup: false }).finally(() => {
          autoEnding = false;
        });
      }
    }, 250);
  }

  function subscribeToRoom(gameId) {
    if (!classObj?.id || !gameId) return;
    clearRoomSub();
    view = 'room';
    syncLiveServerClockOffset(teacherUid).catch(() => {});
    unsubRoom = subscribeTeacherLiveGame({
      classId: classObj.id,
      gameId,
      onState: ({ game, players, leaderboard, feed }) => {
        if (destroyed) return;
        const prevStatus = activeGame?.status || '';
        const prevCount = activePlayers.length;
        activeGame = game;
        activePlayers = players;
        activeLeaderboard = leaderboard;
        activeFeed = feed;
        notifySummary();

        if (game.status === 'ended') {
          clearRoomSub();
          playLiveSfx('podium', muted);
          openReportForGame(game, players);
          loadHistory();
          return;
        }

        if (prevStatus === 'live' && players.length > prevCount && !muted) {
          playLiveSfx('correct', muted);
        }

        if (view === 'room') {
          const roomKey = `${game.gameId}:${game.status}`;
          if (renderedRoomKey === roomKey) {
            patchRoomInPlace();
          } else {
            render();
          }
          startClockTicker();
        }
      },
      onError: (err) => {
        statusBanner = err?.message || 'Live connection interrupted.';
        render();
      },
    });
  }

  async function openReportForGame(game, preloadedPlayers = null) {
    view = 'report';
    activeGame = game;
    const players = Array.isArray(preloadedPlayers)
      ? preloadedPlayers
      : await loadLiveGamePlayers(classObj.id, game.gameId);
    if (destroyed) return;
    activePlayers = players;
    const gameUnitId = game.unitId || 'elements-and-compounds';
    if (!overlaysByUnit.has(gameUnitId)) {
      const overlays = await loadApprovedOverlaysForLiveGame(gameUnitId);
      if (destroyed) return;
      overlaysByUnit.set(gameUnitId, overlays);
    }
    const pool = resolveFilteredLivePool({
      unitId: gameUnitId,
      lessonIds: game.lessonIds || [],
      tiers: game.tiers || [1, 2, 3],
      kinds: game.kinds || LIVE_GAME_FORMATS.map((f) => f.id),
      approvedOverlays: overlaysByUnit.get(gameUnitId) || null,
    });
    reportData = computeLiveGameReport({
      game,
      players,
      itemsById: pool.itemsById,
      skillsById: pool.skillsById,
    });
    render();
  }

  function renderLeaderboardRowsHtml() {
    const isBlitz = activeGame?.mode === 'arcade-blitz';
    const top = activeLeaderboard.slice(0, 10);
    if (top.length === 0) {
      return '<p class="lg-muted-dark">Waiting for students to score…</p>';
    }
    const maxScore = Math.max(
      1,
      ...top.map((e) => (isBlitz ? e.arcadeScore : e.gold))
    );
    const nowMs = getLiveNowMs();
    return top
      .map((entry, idx) => {
        const val = isBlitz ? entry.arcadeScore : entry.gold;
        const pct = Math.max(6, Math.min(100, Math.round((val / maxScore) * 100)));
        const acc =
          entry.answeredCount > 0
            ? `${Math.round((entry.correctCount / entry.answeredCount) * 100)}%`
            : '—';
        const shielded = entry.shieldCount > 0 || entry.shieldedUntilMs > nowMs;
        const gameBadge =
          isBlitz && entry.selectedArcadeGameId
            ? `<span class="lg-chip-dark">${escapeHtml(getArcadeGame(entry.selectedArcadeGameId)?.title || entry.selectedArcadeGameId)}</span>`
            : '';
        return `
          <div class="lg-lb-row ${idx === 0 ? 'is-leader' : ''}" data-lg-lb-uid="${escapeHtml(entry.uid)}">
            <div class="lg-lb-rank ft-tabular">#${entry.rank}</div>
            <div class="lg-lb-avatar">${renderLiveAvatarSvg(entry.avatarId, { size: 32 })}</div>
            <div class="lg-lb-main">
              <div class="lg-lb-top">
                <span class="lg-lb-name">${escapeHtml(entry.displayName)}</span>
                <span class="lg-lb-badges">
                  ${gameBadge}
                  ${entry.streak >= 2 ? `<span class="lg-chip-streak ft-tabular">${entry.streak}× streak</span>` : ''}
                  ${shielded ? '<span class="lg-chip-shield">Shield</span>' : ''}
                  <span class="lg-lb-acc ft-tabular">${entry.correctCount}/${entry.answeredCount} (${acc})</span>
                </span>
              </div>
              <div class="lg-lb-bar-track">
                <div class="lg-lb-bar-fill" style="width:${pct}%;"></div>
              </div>
            </div>
            <div class="lg-lb-score ft-tabular">${val.toLocaleString()} ${isBlitz ? 'pts' : 'G'}</div>
          </div>
        `;
      })
      .join('');
  }

  function renderLobbyRosterHtml() {
    const joined = activePlayers.filter((p) => !p.kicked);
    if (joined.length === 0) {
      return `
        <div class="lg-empty-roster">
          <p>Waiting for students to join with code <strong>${escapeHtml(activeGame?.code || '')}</strong>…</p>
          <p class="lg-muted-dark">Students open <strong>My Classes &rarr; Live Games</strong> and enter the code or scan the QR code.</p>
        </div>
      `;
    }
    return `
      <div class="lg-roster-grid">
        ${joined
          .map((p) => {
            const gameMeta =
              activeGame?.mode === 'arcade-blitz' &&
              activeGame?.arcadeGameId === 'student-choice' &&
              p.selectedArcadeGameId
                ? getArcadeGame(p.selectedArcadeGameId)?.title || p.selectedArcadeGameId
                : '';
            return `
              <div class="lg-player-chip" data-lg-player-uid="${escapeHtml(p.studentUid)}">
                ${renderLiveAvatarSvg(p.avatarId, { size: 36 })}
                <div class="lg-player-chip-info">
                  <strong>${escapeHtml(p.displayName)}</strong>
                  ${gameMeta ? `<span class="lg-player-sub">${escapeHtml(gameMeta)}</span>` : ''}
                </div>
                <button
                  type="button"
                  class="lg-kick-btn"
                  data-lg-kick="${escapeHtml(p.studentUid)}"
                  aria-label="Remove ${escapeHtml(p.displayName)}"
                  title="Remove from lobby"
                >&times;</button>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  function renderFeedHtml() {
    if (activeGame?.mode === 'arcade-blitz') {
      const joined = activePlayers.filter((p) => !p.kicked);
      const totalAns = joined.reduce((s, p) => s + Number(p.answeredCount || 0), 0);
      const totalCor = joined.reduce((s, p) => s + Number(p.correctCount || 0), 0);
      const acc = totalAns > 0 ? Math.round((totalCor / totalAns) * 100) : 0;
      return `
        <div class="lg-feed-stat-card">
          <div class="lg-feed-stat"><span>Active Players</span><strong class="ft-tabular">${joined.length}</strong></div>
          <div class="lg-feed-stat"><span>Questions Answered</span><strong class="ft-tabular">${totalAns}</strong></div>
          <div class="lg-feed-stat"><span>Live Accuracy</span><strong class="ft-tabular">${totalAns > 0 ? `${acc}%` : '—'}</strong></div>
        </div>
      `;
    }
    if (!Array.isArray(activeFeed) || activeFeed.length === 0) {
      return '<p class="lg-muted-dark">Steals, vault swaps, and Lab Shield blocks will appear here live.</p>';
    }
    return `
      <ul class="lg-feed-list">
        ${activeFeed
          .map(
            (ev) => `
          <li class="lg-feed-item is-${escapeHtml(ev.kind || 'steal')}">
            <span>${escapeHtml(ev.text || '')}</span>
          </li>
        `
          )
          .join('')}
      </ul>
    `;
  }

  function patchRoomInPlace() {
    if (!mountEl || !activeGame) return;
    const countEl = mountEl.querySelector('[data-lg-player-count]');
    if (countEl) {
      const activeCount = activePlayers.filter((p) => !p.kicked).length;
      countEl.textContent = `${activeCount} ${activeCount === 1 ? 'student' : 'students'} joined`;
    }
    const rosterEl = mountEl.querySelector('[data-lg-roster]');
    if (rosterEl) {
      rosterEl.innerHTML = renderLobbyRosterHtml();
      wireRoomDynamicButtons();
    }
    const lbEl = mountEl.querySelector('[data-lg-leaderboard]');
    if (lbEl) {
      lbEl.innerHTML = renderLeaderboardRowsHtml();
    }
    const feedEl = mountEl.querySelector('[data-lg-feed]');
    if (feedEl) {
      feedEl.innerHTML = renderFeedHtml();
    }
    const startBtn = mountEl.querySelector('[data-lg-start-match]');
    if (startBtn) {
      startBtn.disabled = busy;
    }
  }

  async function handleCreateLobby(e) {
    e?.preventDefault?.();
    if (!classObj?.id || !teacherUid || busy) return;
    const pool = getFilteredPool();
    if (pool.items.length === 0) {
      statusBanner = 'Select at least one lesson, tier, and question format with available questions.';
      render();
      return;
    }
    busy = true;
    statusBanner = '';
    render();
    try {
      const defaultTitle =
        mode === 'arcade-blitz'
          ? `Arcade Blitz · ${arcadeGameId === 'student-choice' ? 'Student Choice' : getArcadeGame(arcadeGameId)?.title || arcadeGameId}`
          : `Gold Quest · ${pool.unitTitle}`;
      const created = await createLiveGameLobby({
        classId: classObj.id,
        teacherUid,
        title: customTitle.trim() || defaultTitle,
        mode,
        arcadeGameId: mode === 'arcade-blitz' ? arcadeGameId : 'none',
        unitId,
        lessonIds: [...selectedLessonIds],
        tiers: [...selectedTiers],
        kinds: [...selectedKinds],
        questionCount: pool.items.length,
        durationSec,
        goldGoal: mode === 'gold-quest' ? goldGoal : 0,
        srsSyncEnabled,
      });
      if (created && !destroyed) {
        activeGame = created;
        activePlayers = [];
        activeLeaderboard = [];
        activeFeed = [];
        subscribeToRoom(created.gameId);
      }
    } catch (err) {
      statusBanner = err?.message || 'Could not create live game room.';
      render();
    } finally {
      busy = false;
    }
  }

  async function handleStartMatch() {
    if (!activeGame || !classObj?.id || busy) return;
    busy = true;
    try {
      await startLiveGame({
        classId: classObj.id,
        gameId: activeGame.gameId,
        code: activeGame.code,
      });
    } catch (err) {
      statusBanner = err?.message || 'Could not start match.';
      render();
    } finally {
      busy = false;
    }
  }

  async function handlePauseToggle() {
    if (!activeGame || !classObj?.id || busy) return;
    busy = true;
    try {
      if (activeGame.status === 'paused') {
        await resumeLiveGame({
          classId: classObj.id,
          gameId: activeGame.gameId,
          code: activeGame.code,
          game: activeGame,
        });
      } else if (activeGame.status === 'live') {
        await pauseLiveGame({
          classId: classObj.id,
          gameId: activeGame.gameId,
          code: activeGame.code,
        });
      }
    } catch (err) {
      statusBanner = err?.message || 'Could not update match pause state.';
      render();
    } finally {
      busy = false;
    }
  }

  async function handleEndMatch({ returnToSetup = false } = {}) {
    if (!activeGame || !classObj?.id || busy) return;
    busy = true;
    const closingGame = activeGame;
    const isLobbyCancel = returnToSetup && closingGame.status === 'lobby';
    try {
      await endLiveGame({
        classId: classObj.id,
        gameId: closingGame.gameId,
        code: closingGame.code,
        mode: closingGame.mode,
        players: activePlayers,
        cancelLobby: isLobbyCancel,
      });
      if (destroyed) return;
      clearRoomSub();
      if (isLobbyCancel || returnToSetup) {
        activeGame = null;
        activePlayers = [];
        activeLeaderboard = [];
        activeFeed = [];
        view = 'setup';
        notifySummary();
        await loadHistory();
        render();
      } else {
        await openReportForGame({ ...closingGame, status: 'ended' }, activePlayers);
        await loadHistory();
      }
    } catch (err) {
      statusBanner = err?.message || 'Could not close live room.';
      render();
    } finally {
      busy = false;
    }
  }

  function wireRoomDynamicButtons() {
    if (!mountEl) return;
    mountEl.querySelectorAll('[data-lg-kick]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const studentUid = btn.dataset.lgKick;
        if (!studentUid || !activeGame || !classObj?.id) return;
        btn.disabled = true;
        try {
          await kickLiveGamePlayer({
            classId: classObj.id,
            gameId: activeGame.gameId,
            studentUid,
          });
        } catch {
          btn.disabled = false;
        }
      });
    });
  }

  function renderSetupView() {
    const units = listAvailableLiveUnits();
    const lessons = getLiveUnitLessons(unitId);
    const pool = getFilteredPool();
    const recent = historyGames.slice(0, 6);

    mountEl.innerHTML = `
      <div class="lg-setup-shell">
        <header class="stage-section-header">
          <div>
            <div class="kicker">Live Classroom Games · ${escapeHtml(classObj.name)}</div>
            <h2 class="section-title">Host a Live Match</h2>
            <p class="sn-page-sub">Project a 6-character code &amp; QR for verified class students to compete live.</p>
          </div>
          <span class="meta-line mono tabular-nums" data-lg-pool-pill>${pool.items.length} eligible questions</span>
        </header>

        ${statusBanner ? `<div class="pilot-status-msg" role="alert" data-tone="error" style="margin-bottom:14px;">${escapeHtml(statusBanner)}</div>` : ''}

        <form class="lg-setup-grid" id="lg-host-setup-form">
          <section class="lg-setup-card">
            <h3 class="lg-card-h">1. Choose Game Mode</h3>
            <div class="lg-mode-grid" role="radiogroup" aria-label="Game mode">
              <button type="button" class="lg-mode-card ${mode === 'gold-quest' ? 'is-selected' : ''}" data-lg-mode="gold-quest" aria-pressed="${mode === 'gold-quest'}">
                <span class="lg-mode-badge">Blooket-style</span>
                <strong>Gold Quest</strong>
                <span>Answer questions to unlock 3 mystery chests: Gold, multipliers, Lab Shields, steals, and vault swaps.</span>
              </button>
              <button type="button" class="lg-mode-card ${mode === 'arcade-blitz' ? 'is-selected' : ''}" data-lg-mode="arcade-blitz" aria-pressed="${mode === 'arcade-blitz'}">
                <span class="lg-mode-badge">Gimkit / Arcade</span>
                <strong>Arcade Blitz</strong>
                <span>Live class leaderboard over the 9 Science Arcade games (Quick Drill, Minesweeper, Tetris, Pac-Man &amp; more).</span>
              </button>
            </div>

            ${
              mode === 'arcade-blitz'
                ? `
                  <div class="lg-arcade-picker">
                    <label class="field-label" for="lg-arcade-select">Arcade Game</label>
                    <select id="lg-arcade-select" class="input-field" data-lg-arcade-select>
                      <option value="student-choice" ${arcadeGameId === 'student-choice' ? 'selected' : ''}>Student Choice (Students pick from all 9 games)</option>
                      ${ARCADE_GAMES.map(
                        (g) => `<option value="${escapeHtml(g.id)}" ${arcadeGameId === g.id ? 'selected' : ''}>${escapeHtml(g.title)} · ${escapeHtml(g.genre)}</option>`
                      ).join('')}
                    </select>
                  </div>
                `
                : ''
            }

            <div class="lg-settings-row">
              <div class="pilot-field">
                <label class="field-label" for="lg-title-input">Match Title (optional)</label>
                <input id="lg-title-input" type="text" class="input-field" maxlength="160" value="${escapeHtml(customTitle)}" placeholder="${mode === 'gold-quest' ? 'e.g. Friday Gold Quest Review' : 'e.g. Atomic Structure Blitz'}" data-lg-title-input />
              </div>
              <div class="pilot-field">
                <label class="field-label" for="lg-duration-select">Timer</label>
                <select id="lg-duration-select" class="input-field" data-lg-duration>
                  <option value="120" ${durationSec === 120 ? 'selected' : ''}>2 minutes</option>
                  <option value="180" ${durationSec === 180 ? 'selected' : ''}>3 minutes</option>
                  <option value="300" ${durationSec === 300 ? 'selected' : ''}>5 minutes</option>
                  <option value="420" ${durationSec === 420 ? 'selected' : ''}>7 minutes</option>
                  <option value="600" ${durationSec === 600 ? 'selected' : ''}>10 minutes</option>
                </select>
              </div>
              ${
                mode === 'gold-quest'
                  ? `
                    <div class="pilot-field">
                      <label class="field-label" for="lg-goal-select">Vault Target (Optional)</label>
                      <select id="lg-goal-select" class="input-field" data-lg-goal>
                        <option value="0" ${goldGoal === 0 ? 'selected' : ''}>No cap (highest gold wins)</option>
                        <option value="500" ${goldGoal === 500 ? 'selected' : ''}>500 Gold milestone</option>
                        <option value="1000" ${goldGoal === 1000 ? 'selected' : ''}>1,000 Gold milestone</option>
                        <option value="2500" ${goldGoal === 2500 ? 'selected' : ''}>2,500 Gold milestone</option>
                      </select>
                    </div>
                  `
                  : ''
              }
            </div>

            <label class="lg-toggle-row">
              <input type="checkbox" ${srsSyncEnabled ? 'checked' : ''} data-lg-srs-toggle />
              <span><strong>Update Spaced Practice (SRS) mastery</strong> when match ends (recommended)</span>
            </label>
          </section>

          <section class="lg-setup-card">
            <div class="lg-card-head-row">
              <h3 class="lg-card-h">2. Question Bank Filter</h3>
              <span class="lg-pool-badge ft-tabular">${pool.items.length} questions ready</span>
            </div>

            <div class="pilot-field" style="margin-bottom:12px;">
              <label class="field-label" for="lg-unit-select">Unit</label>
              <select id="lg-unit-select" class="input-field" data-lg-unit-select>
                ${units
                  .map(
                    (u) =>
                      `<option value="${escapeHtml(u.unitId)}" ${u.unitId === unitId ? 'selected' : ''}>${escapeHtml(u.unitTitle)}</option>`
                  )
                  .join('')}
              </select>
            </div>

            <div class="lg-filter-block">
              <div class="lg-filter-label-row">
                <span class="field-label">Lessons</span>
                <div class="lg-mini-links">
                  <button type="button" class="text-action" data-lg-lessons-all>All</button>
                  <button type="button" class="text-action" data-lg-lessons-none>None</button>
                </div>
              </div>
              <div class="lg-check-chips">
                ${lessons
                  .map((l) => {
                    const checked = selectedLessonIds.has(l.lessonId);
                    return `
                      <label class="lg-chip-toggle ${checked ? 'is-checked' : ''}">
                        <input type="checkbox" value="${escapeHtml(l.lessonId)}" ${checked ? 'checked' : ''} data-lg-lesson-cb />
                        <span>L${l.lessonNumber}: ${escapeHtml(l.title)}</span>
                      </label>
                    `;
                  })
                  .join('')}
              </div>
            </div>

            <div class="lg-filter-split">
              <div class="lg-filter-block">
                <span class="field-label">Difficulty Tiers</span>
                <div class="lg-check-chips">
                  ${[1, 2, 3]
                    .map((t) => {
                      const checked = selectedTiers.has(t);
                      return `
                        <label class="lg-chip-toggle ${checked ? 'is-checked' : ''}">
                          <input type="checkbox" value="${t}" ${checked ? 'checked' : ''} data-lg-tier-cb />
                          <span>Tier ${t}</span>
                        </label>
                      `;
                    })
                    .join('')}
                </div>
              </div>
              <div class="lg-filter-block">
                <span class="field-label">Formats (Auto-Marked)</span>
                <div class="lg-check-chips">
                  ${LIVE_GAME_FORMATS.map((f) => {
                    const checked = selectedKinds.has(f.id);
                    return `
                      <label class="lg-chip-toggle ${checked ? 'is-checked' : ''}">
                        <input type="checkbox" value="${escapeHtml(f.id)}" ${checked ? 'checked' : ''} data-lg-kind-cb />
                        <span>${escapeHtml(f.label)}</span>
                      </label>
                    `;
                  }).join('')}
                </div>
              </div>
            </div>

            <div class="lg-launch-bar">
              <button type="submit" class="btn btn-primary" data-lg-launch-lobby ${pool.items.length === 0 || busy ? 'disabled' : ''}>
                ${busy ? 'Opening Lobby…' : `Host ${mode === 'gold-quest' ? 'Gold Quest' : 'Arcade Blitz'} Lobby →`}
              </button>
            </div>
          </section>
        </form>

        ${
          recent.length > 0
            ? `
              <section class="lg-history-card">
                <div class="lg-card-head-row">
                  <h3 class="lg-card-h">Recent Live Matches</h3>
                  <span class="meta-line">${recent.length} latest</span>
                </div>
                <div class="lg-history-list">
                  ${recent
                    .map((g) => {
                      const topPlayer = Array.isArray(g.leaderboard) && g.leaderboard[0] ? g.leaderboard[0] : null;
                      const whenMs = timestampToMs(g.endedAt || g.createdAt);
                      const whenLabel = whenMs ? new Date(whenMs).toLocaleDateString() : '';
                      const isOpen = ['lobby', 'live', 'paused'].includes(g.status);
                      return `
                        <div class="lg-history-row">
                          <div>
                            <strong>${escapeHtml(g.title || 'Live Match')}</strong>
                            <div class="list-row-meta">
                              Code: <span class="mono">${escapeHtml(g.code)}</span>
                              <span class="meta-sep">&middot;</span> ${g.mode === 'arcade-blitz' ? 'Arcade Blitz' : 'Gold Quest'}
                              <span class="meta-sep">&middot;</span> ${escapeHtml(g.status.toUpperCase())}
                              ${topPlayer ? `<span class="meta-sep">&middot;</span> Top: ${escapeHtml(topPlayer.displayName)}` : ''}
                              ${whenLabel ? `<span class="meta-sep">&middot;</span> ${escapeHtml(whenLabel)}` : ''}
                            </div>
                          </div>
                          <div class="pilot-btn-row">
                            ${
                              isOpen
                                ? `<button type="button" class="btn btn-primary btn-sm" data-lg-resume-room="${escapeHtml(g.gameId)}">Open Room</button>`
                                : `<button type="button" class="btn btn-outline btn-sm" data-lg-view-report="${escapeHtml(g.gameId)}">View Report</button>`
                            }
                          </div>
                        </div>
                      `;
                    })
                    .join('')}
                </div>
              </section>
            `
            : ''
        }
      </div>
    `;

    mountEl.querySelector('#lg-host-setup-form')?.addEventListener('submit', handleCreateLobby);
    mountEl.querySelectorAll('[data-lg-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        mode = btn.dataset.lgMode === 'arcade-blitz' ? 'arcade-blitz' : 'gold-quest';
        render();
      });
    });
    mountEl.querySelector('[data-lg-arcade-select]')?.addEventListener('change', (e) => {
      arcadeGameId = e.target.value || 'quick-drill';
    });
    mountEl.querySelector('[data-lg-title-input]')?.addEventListener('input', (e) => {
      customTitle = e.target.value;
    });
    mountEl.querySelector('[data-lg-duration]')?.addEventListener('change', (e) => {
      durationSec = Math.max(30, Number(e.target.value || 180));
    });
    mountEl.querySelector('[data-lg-goal]')?.addEventListener('change', (e) => {
      goldGoal = Math.max(0, Number(e.target.value || 0));
    });
    mountEl.querySelector('[data-lg-srs-toggle]')?.addEventListener('change', (e) => {
      srsSyncEnabled = Boolean(e.target.checked);
    });
    mountEl.querySelector('[data-lg-unit-select]')?.addEventListener('change', (e) => {
      unitId = e.target.value || 'elements-and-compounds';
      initDefaultLessons(unitId);
      loadUnitOverlaysAndRefresh(unitId);
      render();
    });
    mountEl.querySelector('[data-lg-lessons-all]')?.addEventListener('click', () => {
      initDefaultLessons(unitId);
      render();
    });
    mountEl.querySelector('[data-lg-lessons-none]')?.addEventListener('click', () => {
      selectedLessonIds.clear();
      render();
    });
    mountEl.querySelectorAll('[data-lg-lesson-cb]').forEach((cb) => {
      cb.addEventListener('change', () => {
        if (cb.checked) selectedLessonIds.add(cb.value);
        else selectedLessonIds.delete(cb.value);
        render();
      });
    });
    mountEl.querySelectorAll('[data-lg-tier-cb]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const tier = Number(cb.value);
        if (cb.checked) selectedTiers.add(tier);
        else selectedTiers.delete(tier);
        render();
      });
    });
    mountEl.querySelectorAll('[data-lg-kind-cb]').forEach((cb) => {
      cb.addEventListener('change', () => {
        if (cb.checked) selectedKinds.add(cb.value);
        else selectedKinds.delete(cb.value);
        render();
      });
    });
    mountEl.querySelectorAll('[data-lg-resume-room]').forEach((btn) => {
      btn.addEventListener('click', () => {
        subscribeToRoom(btn.dataset.lgResumeRoom);
      });
    });
    mountEl.querySelectorAll('[data-lg-view-report]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const target = historyGames.find((g) => g.gameId === btn.dataset.lgViewReport);
        if (target) await openReportForGame(target);
      });
    });
  }

  function renderRoomView() {
    if (!activeGame) return;
    renderedRoomKey = `${activeGame.gameId}:${activeGame.status}`;
    const isLobby = activeGame.status === 'lobby';
    const isPaused = activeGame.status === 'paused';
    const joinUrl = getJoinUrl(activeGame.code);
    const activeCount = activePlayers.filter((p) => !p.kicked).length;
    const remainingMs = computeLiveRemainingMs(activeGame, getLiveNowMs());
    const modeLabel =
      activeGame.mode === 'arcade-blitz'
        ? `Arcade Blitz · ${activeGame.arcadeGameId === 'student-choice' ? 'Student Choice' : getArcadeGame(activeGame.arcadeGameId)?.title || activeGame.arcadeGameId}`
        : 'Gold Quest';

    mountEl.innerHTML = `
      <div class="lg-arena-shell" data-lg-projector-stage data-lg-status="${escapeHtml(activeGame.status)}">
        <header class="lg-projector-topbar">
          <div class="lg-projector-title-wrap">
            <span class="lg-mode-pill">${escapeHtml(modeLabel)}</span>
            <h2 class="lg-projector-title">${escapeHtml(activeGame.title)}</h2>
            <span class="lg-status-pill is-${escapeHtml(activeGame.status)}">${isLobby ? 'Waiting Lobby' : isPaused ? 'Paused' : '● LIVE'}</span>
          </div>
          <div class="lg-projector-actions">
            ${
              !isLobby
                ? `<div class="lg-clock-pill ft-tabular" data-lg-clock>${formatClockMs(remainingMs)}</div>`
                : ''
            }
            <button type="button" class="lg-btn-dark" data-lg-toggle-mute>${muted ? 'Sound Off' : 'Sound On'}</button>
            <button type="button" class="lg-btn-dark" data-lg-fullscreen>Fullscreen</button>
            ${
              isLobby
                ? `
                  <button type="button" class="lg-btn-dark" data-lg-cancel-lobby>Cancel Lobby</button>
                  <button type="button" class="lg-btn-gold" data-lg-start-match ${busy ? 'disabled' : ''}>Start Match &rarr;</button>
                `
                : `
                  <button type="button" class="lg-btn-dark" data-lg-pause-toggle>${isPaused ? 'Resume' : 'Pause'}</button>
                  <button type="button" class="lg-btn-coral" data-lg-end-match>End Match</button>
                `
            }
          </div>
        </header>

        ${statusBanner ? `<div class="lg-banner-dark" role="alert">${escapeHtml(statusBanner)}</div>` : ''}

        ${
          isLobby
            ? `
              <div class="lg-lobby-grid">
                <section class="lg-join-projector-card">
                  <div class="lg-kicker-gold">Join in My Classes &rarr; Live Games</div>
                  <div class="lg-hero-code" data-lg-hero-code>${escapeHtml(activeGame.code)}</div>
                  <div class="lg-qr-wrap">
                    ${renderJoinQrSvg(joinUrl, { sizePx: 196, label: `QR code for join code ${activeGame.code}` })}
                  </div>
                  <div class="lg-copy-row">
                    <button type="button" class="lg-btn-dark" data-lg-copy-link>Copy Join Link</button>
                    <span class="lg-copy-ack" data-lg-copy-ack></span>
                  </div>
                  <div class="lg-lobby-meta">
                    <span>${activeGame.questionCount} questions</span>
                    <span>&middot;</span>
                    <span>${formatClockMs(activeGame.durationSec * 1000)} match</span>
                    <span>&middot;</span>
                    <span>${activeGame.srsSyncEnabled ? 'Updates SRS Mastery' : 'Practice Only'}</span>
                  </div>
                </section>

                <section class="lg-roster-projector-card">
                  <div class="lg-card-head-row">
                    <h3 class="lg-card-h-dark">Joined Classmates</h3>
                    <span class="lg-count-pill ft-tabular" data-lg-player-count>${activeCount} ${activeCount === 1 ? 'student' : 'students'} joined</span>
                  </div>
                  <div data-lg-roster>
                    ${renderLobbyRosterHtml()}
                  </div>
                </section>
              </div>
            `
            : `
              <div class="lg-live-grid">
                <section class="lg-lb-panel">
                  <div class="lg-card-head-row">
                    <h3 class="lg-card-h-dark">Live Leaderboard · Top 10</h3>
                    <span class="lg-count-pill ft-tabular" data-lg-player-count>${activeCount} ${activeCount === 1 ? 'student' : 'students'} joined</span>
                  </div>
                  <div class="lg-lb-list" data-lg-leaderboard>
                    ${renderLeaderboardRowsHtml()}
                  </div>
                </section>

                <aside class="lg-feed-panel">
                  <div class="lg-card-head-row">
                    <h3 class="lg-card-h-dark">${activeGame.mode === 'arcade-blitz' ? 'Class Telemetry' : 'Vault Heist Feed'}</h3>
                    <span class="lg-code-mini mono">Code ${escapeHtml(activeGame.code)}</span>
                  </div>
                  <div data-lg-feed>
                    ${renderFeedHtml()}
                  </div>
                </aside>
              </div>
            `
        }
      </div>
    `;

    wireRoomDynamicButtons();

    mountEl.querySelector('[data-lg-toggle-mute]')?.addEventListener('click', () => {
      muted = !muted;
      renderRoomView();
    });

    mountEl.querySelector('[data-lg-fullscreen]')?.addEventListener('click', async () => {
      const stage = mountEl.querySelector('[data-lg-projector-stage]');
      try {
        if (!document.fullscreenElement) {
          await (stage || document.documentElement).requestFullscreen?.();
        } else {
          await document.exitFullscreen?.();
        }
      } catch {
        // Fullscreen unavailable in headless/sandbox environments
      }
    });

    mountEl.querySelector('[data-lg-copy-link]')?.addEventListener('click', async () => {
      const ackEl = mountEl.querySelector('[data-lg-copy-ack]');
      try {
        await navigator.clipboard?.writeText(joinUrl);
        if (ackEl) ackEl.textContent = 'Copied!';
      } catch {
        if (ackEl) ackEl.textContent = joinUrl;
      }
      if (copyAckTimer) window.clearTimeout(copyAckTimer);
      copyAckTimer = window.setTimeout(() => {
        if (ackEl) ackEl.textContent = '';
      }, 2200);
    });

    mountEl.querySelector('[data-lg-start-match]')?.addEventListener('click', handleStartMatch);
    mountEl.querySelector('[data-lg-cancel-lobby]')?.addEventListener('click', () => {
      handleEndMatch({ returnToSetup: true });
    });
    mountEl.querySelector('[data-lg-pause-toggle]')?.addEventListener('click', handlePauseToggle);
    mountEl.querySelector('[data-lg-end-match]')?.addEventListener('click', () => {
      handleEndMatch({ returnToSetup: false });
    });
  }

  function renderReportView() {
    if (!activeGame || !reportData) return;
    const isBlitz = reportData.mode === 'arcade-blitz';
    const podium = reportData.podium || [];
    const podiumOrder = [podium[1], podium[0], podium[2]].filter(Boolean);

    mountEl.innerHTML = `
      <div class="lg-report-shell" data-lg-teacher-report>
        <header class="lg-projector-topbar">
          <div>
            <div class="lg-kicker-gold">Post-Match Analytics &middot; Code ${escapeHtml(activeGame.code)}</div>
            <h2 class="lg-projector-title">${escapeHtml(activeGame.title)}</h2>
          </div>
          <div class="lg-projector-actions">
            <button type="button" class="lg-btn-gold" data-lg-new-match>Host New Match &rarr;</button>
          </div>
        </header>

        <section class="lg-podium-stage">
          ${
            podiumOrder.length === 0
              ? '<p class="lg-muted-dark">No student scores recorded for this match.</p>'
              : podiumOrder
                  .map((p) => {
                    const placeCls = p.rank === 1 ? 'is-first' : p.rank === 2 ? 'is-second' : 'is-third';
                    return `
                      <div class="lg-podium-col ${placeCls}">
                        ${renderLiveAvatarSvg(p.avatarId, { size: 52 })}
                        <strong class="lg-podium-name">${escapeHtml(p.displayName)}</strong>
                        <span class="lg-podium-score ft-tabular">${p.primaryScore.toLocaleString()} ${isBlitz ? 'pts' : 'Gold'}</span>
                        <div class="lg-podium-pedestal ft-tabular">#${p.rank}</div>
                      </div>
                    `;
                  })
                  .join('')
          }
        </section>

        <div class="lg-kpi-strip">
          <div class="lg-kpi-card">
            <span class="lg-kpi-label">Class Accuracy</span>
            <strong class="ft-tabular">${reportData.classAccuracyPct !== null ? `${reportData.classAccuracyPct}%` : '—'}</strong>
            <span class="lg-kpi-sub">${reportData.totalCorrect}/${reportData.totalAnswered} correct</span>
          </div>
          <div class="lg-kpi-card">
            <span class="lg-kpi-label">Accuracy MVP</span>
            <strong>${reportData.accuracyMvp ? escapeHtml(reportData.accuracyMvp.displayName) : '—'}</strong>
            <span class="lg-kpi-sub">${reportData.accuracyMvp ? `${reportData.accuracyMvp.accuracyPct}% accuracy` : 'No answers yet'}</span>
          </div>
          <div class="lg-kpi-card">
            <span class="lg-kpi-label">Best Streak</span>
            <strong>${reportData.topStreakPlayer ? escapeHtml(reportData.topStreakPlayer.displayName) : '—'}</strong>
            <span class="lg-kpi-sub">${reportData.topStreakPlayer ? `${reportData.topStreakPlayer.bestStreak}× in a row` : '—'}</span>
          </div>
          <div class="lg-kpi-card">
            <span class="lg-kpi-label">Spaced Practice SRS</span>
            <strong>${activeGame.srsSyncEnabled ? 'Enabled' : 'Disabled'}</strong>
            <span class="lg-kpi-sub">${activeGame.srsSyncEnabled ? 'Answered items synced for students' : 'Results saved to match report only'}</span>
          </div>
        </div>

        <section class="lg-report-section">
          <h3 class="lg-card-h">Full Standings (${reportData.standings.length})</h3>
          <div class="lg-table-wrap">
            <table class="lg-standings-table">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Student</th>
                  <th>${isBlitz ? 'Arcade Score' : 'Vault Gold'}</th>
                  <th>Accuracy</th>
                  <th>Best Streak</th>
                </tr>
              </thead>
              <tbody>
                ${reportData.standings
                  .map(
                    (s) => `
                  <tr>
                    <td class="ft-tabular">#${s.rank}</td>
                    <td>
                      <span class="lg-table-student">
                        ${renderLiveAvatarSvg(s.avatarId, { size: 24 })}
                        <span>${escapeHtml(s.displayName)}</span>
                      </span>
                    </td>
                    <td class="ft-tabular"><strong>${s.primaryScore.toLocaleString()}</strong> ${isBlitz ? 'pts' : 'G'}</td>
                    <td class="ft-tabular">${s.correctCount}/${s.answeredCount}${s.accuracyPct !== null ? ` (${s.accuracyPct}%)` : ''}</td>
                    <td class="ft-tabular">${s.bestStreak}×</td>
                  </tr>
                `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </section>

        <section class="lg-report-section">
          <h3 class="lg-card-h">Hardest Questions (Lowest Accuracy First)</h3>
          ${
            reportData.hardestQuestions.length === 0
              ? '<p class="pilot-muted">No question telemetry recorded for this match.</p>'
              : `<div class="lg-hardest-grid">
                  ${reportData.hardestQuestions
                    .map(
                      (q) => `
                    <article class="lg-hardest-card" data-lg-hardest-item="${escapeHtml(q.itemId)}">
                      <div class="lg-hardest-top">
                        <span class="lg-acc-pill ${q.accuracyPct < 60 ? 'is-low' : 'is-mid'} ft-tabular">${q.accuracyPct}% correct (${q.correct}/${q.attempts})</span>
                        <span class="meta-line">${escapeHtml(q.skillLabel || q.lessonId)} · Tier ${q.tier}</span>
                      </div>
                      ${q.stimulus ? renderStimulusHtml(q.stimulus) : ''}
                      <p class="lg-hardest-prompt">${escapeHtml(q.prompt)}</p>
                      ${q.explanation ? `<p class="lg-hardest-exp"><strong>Explanation:</strong> ${escapeHtml(q.explanation)}</p>` : ''}
                    </article>
                  `
                    )
                    .join('')}
                </div>`
          }
        </section>
      </div>
    `;

    wireStimulusFallbacks(mountEl);

    mountEl.querySelector('[data-lg-new-match]')?.addEventListener('click', () => {
      activeGame = null;
      activePlayers = [];
      activeLeaderboard = [];
      activeFeed = [];
      reportData = null;
      view = 'setup';
      notifySummary();
      render();
    });
  }

  function render() {
    if (!mountEl || destroyed) return;
    if (!classObj?.id) {
      mountEl.innerHTML = `
        <div class="pilot-subpanel">
          <h3>Create a class first</h3>
          <p class="pilot-muted">Create or select a teaching class to host Gold Quest or Arcade Blitz live games.</p>
        </div>
      `;
      return;
    }

    if (view === 'room' && activeGame) {
      renderRoomView();
      return;
    }
    if (view === 'report' && activeGame && reportData) {
      renderReportView();
      return;
    }
    renderSetupView();
  }

  return {
    mount({ mountEl: el, uid, classObj: nextClassObj, onSummaryChange = null } = {}) {
      destroyed = false;
      const classChanged = (classObj?.id || null) !== (nextClassObj?.id || null);
      mountEl = el;
      teacherUid = uid;
      classObj = nextClassObj;
      summaryCallback = onSummaryChange;

      if (classChanged) {
        clearRoomSub();
        activeGame = null;
        activePlayers = [];
        activeLeaderboard = [];
        activeFeed = [];
        reportData = null;
        view = 'setup';
        historyGames = [];
      }

      loadUnitOverlaysAndRefresh(unitId);
      loadHistory();
      render();
    },
    destroy() {
      destroyed = true;
      clearRoomSub();
      if (copyAckTimer) {
        window.clearTimeout(copyAckTimer);
        copyAckTimer = null;
      }
      if (mountEl) mountEl.innerHTML = '';
      mountEl = null;
    },
  };
}
