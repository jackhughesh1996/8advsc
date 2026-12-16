/**
 * Teacher Live Classroom Games Controller (Gold Quest + Arcade Blitz)
 *
 * Dual-surface controller:
 *  - Portal mode (standalone = false, inside my-classes.html):
 *    Setup configurator, open-room quick launch banner, and recent match history/reports.
 *  - Standalone mode (standalone = true, inside live-game.html):
 *    Full-viewport Daylight Science Arcade lobby, animated live race leaderboard + heist feed,
 *    and Victory Podium + post-match analytics report.
 */

import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import { ARCADE_GAMES, getArcadeGame } from './games/registry.js';
import { createArcadeMusicPlayer } from './games/music-engine.js';
import { getArcadeMusicTrack } from './games/music-tracks.js';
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
  DAYLIGHT_BAR_COLORS,
  renderDaylightCoinSvg,
  renderBrandAtomSvg,
  renderCrownSvg,
  renderHeistIconSvg,
  buildLiveGameStandaloneUrl,
} from './live-game-art.js';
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
  let standalone = false;
  let targetGameId = null;
  let confetti = null;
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
  let lastCreatedGame = null;
  let activeGame = null;
  let activePlayers = [];
  let activeLeaderboard = [];
  let activeFeed = [];
  let reportData = null;
  let statusBanner = '';
  let statusTone = 'error';
  let busy = false;
  let muted = false;
  let musicMuted = false;
  let copyAckTimer = null;
  let renderedRoomKey = '';
  let renderedReportKey = '';
  let reportLoadToken = 0;
  let podiumCelebrated = false;

  // Persistent keyed DOM nodes for lobby roster & animated race track
  const lobbyChipNodes = new Map();
  const raceRowNodes = new Map();
  const prevPlayerScores = new Map();

  function triggerAvatarPop(el) {
    if (!el) return;
    el.classList.remove('is-avatar-pop');
    void el.offsetWidth;
    el.classList.add('is-avatar-pop');
  }

  let unsubRoom = null;
  let clockTimer = null;
  let loadingSlowTimer = null;
  let loadingSlow = false;
  let visibilityHandler = null;
  let autoEnding = false;
  let lastCountdownSec = null;
  let finalBuzzerPlayedGameId = '';

  const musicPlayer = createArcadeMusicPlayer({
    volume: 0.72,
    muted: false,
    onStateChange: () => {
      syncSoundButtonLabel();
    },
  });

  function resolveDesiredRoomTrack() {
    if (!standalone || !activeGame) return null;
    if (view === 'room') {
      if (activeGame.status === 'lobby') {
        return getArcadeMusicTrack('lobby');
      }
      if (activeGame.status === 'live') {
        const trackKey =
          activeGame.mode === 'arcade-blitz' ? activeGame.arcadeGameId : 'gold-quest';
        return getArcadeMusicTrack(trackKey);
      }
      return null;
    }
    if (view === 'report' && activeGame.status === 'ended') {
      return getArcadeMusicTrack('podium');
    }
    return null;
  }

  function syncSoundButtonLabel() {
    const muteBtn = mountEl?.querySelector('[data-lg-toggle-mute]');
    const musicBtn = mountEl?.querySelector('[data-lg-toggle-music]');
    if (!activeGame) return;
    const isLobby = activeGame.status === 'lobby';
    const track = resolveDesiredRoomTrack();
    const effectiveMusicMuted = muted || musicMuted;
    const waiting =
      Boolean(track) &&
      !effectiveMusicMuted &&
      (!musicPlayer.isPlaying() || musicPlayer.isWaitingForGesture());

    if (musicBtn) {
      if (!track) {
        musicBtn.hidden = true;
      } else {
        musicBtn.hidden = false;
        const trackMeta = track.composer ? `${track.title} — ${track.composer}` : track.title;
        musicBtn.classList.remove('btn-gold', 'btn-emerald', 'btn-cream');
        if (effectiveMusicMuted) {
          musicBtn.textContent = '♪ Music Off';
          musicBtn.classList.add('btn-cream');
          musicBtn.title = `Unmute ${trackMeta}`;
        } else if (waiting) {
          musicBtn.textContent = '♪ Play Music';
          musicBtn.classList.add('btn-gold');
          musicBtn.title = `Click to start ${trackMeta}`;
        } else {
          musicBtn.textContent = '♪ Music On';
          musicBtn.classList.add('btn-emerald');
          musicBtn.title = `Now playing: ${trackMeta} (Click to mute music)`;
        }
      }
    }

    if (muteBtn) {
      muteBtn.classList.remove('btn-gold');
      muteBtn.classList.add('btn-cream');
      if (isLobby) {
        muteBtn.textContent = muted ? 'Sound Off' : 'Sound On';
      } else {
        muteBtn.textContent = muted ? 'Muted' : 'SFX';
      }
    }
  }

  function syncRoomMusic() {
    const track = resolveDesiredRoomTrack();
    musicPlayer.setMuted(muted || musicMuted);
    if (track) {
      musicPlayer.play(track);
    } else {
      musicPlayer.stop({ fadeMs: 260 });
    }
    syncSoundButtonLabel();
  }

  function wireMusicToggleControl() {
    const musicBtn = mountEl?.querySelector('[data-lg-toggle-music]');
    syncSoundButtonLabel();
    musicBtn?.addEventListener('click', () => {
      const track = resolveDesiredRoomTrack();
      if (!track) return;
      if (muted || musicMuted) {
        muted = false;
        musicMuted = false;
        musicPlayer.setMuted(false);
        musicPlayer.play(track);
        musicPlayer.unlock();
      } else if (!musicPlayer.isPlaying() || musicPlayer.isWaitingForGesture()) {
        musicPlayer.play(track);
        musicPlayer.unlock();
      } else {
        musicMuted = true;
        musicPlayer.setMuted(true);
      }
      syncSoundButtonLabel();
    });
  }

  function clearLoadingSlowTimer() {
    if (loadingSlowTimer) {
      window.clearTimeout(loadingSlowTimer);
      loadingSlowTimer = null;
    }
    loadingSlow = false;
  }

  function seedCalmPlaceholderWindow(roomWin, gameMode) {
    if (!roomWin || roomWin.closed) return;
    const titleText =
      gameMode === 'arcade-blitz' ? 'Preparing Arcade Blitz…' : 'Preparing Gold Quest…';
    try {
      const doc = roomWin.document;
      if (!doc || !doc.head || !doc.body) return;
      doc.title = 'Live Arena · Gold Quest & Arcade Blitz';
      const style = doc.createElement('style');
      style.textContent = [
        '* { box-sizing: border-box; }',
        "html, body { margin: 0; min-height: 100dvh; background: #FFF8EB; color: #1B1F3B; font-family: 'Nunito', system-ui, -apple-system, sans-serif; display: flex; align-items: center; justify-content: center; padding: 24px 16px; }",
        '.lg-pre-card { width: min(500px, 100%); min-height: 224px; background: #FFFFFF; border: 3.5px solid #1B1F3B; border-radius: 28px; box-shadow: 0 9px 0 #1B1F3B; padding: 26px 28px; display: grid; gap: 16px; align-content: center; justify-items: center; text-align: center; }',
        '.lg-pre-badge { width: 48px; height: 48px; border-radius: 15px; background: #FFC700; border: 3px solid #1B1F3B; box-shadow: 0 4px 0 #1B1F3B; display: grid; place-items: center; }',
        "h2 { margin: 0; font-family: 'Fredoka', 'Nunito', system-ui, -apple-system, sans-serif; font-size: 1.7rem; color: #1B1F3B; }",
        'p { margin: 0; color: #3B426B; font-weight: 800; }',
      ].join('\n');
      doc.head.replaceChildren(style);

      const card = doc.createElement('div');
      card.className = 'lg-pre-card';
      const badge = doc.createElement('div');
      badge.className = 'lg-pre-badge';
      badge.innerHTML = renderBrandAtomSvg(32);
      const heading = doc.createElement('h2');
      heading.textContent = titleText;
      const sub = doc.createElement('p');
      sub.textContent = 'Creating your classroom lobby.';
      card.append(badge, heading, sub);
      doc.body.replaceChildren(card);
    } catch {
      // Ignore popup document access restrictions
    }
  }

  function detachVisibilityRefresh() {
    if (visibilityHandler && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', visibilityHandler);
      visibilityHandler = null;
    }
  }

  function attachVisibilityRefresh() {
    detachVisibilityRefresh();
    if (standalone || typeof document === 'undefined') return;
    visibilityHandler = () => {
      if (!destroyed && !standalone && document.visibilityState === 'visible' && classObj?.id) {
        loadHistory();
      }
    };
    document.addEventListener('visibilitychange', visibilityHandler);
  }

  function initDefaultLessons(targetUnitId) {
    const lessons = getLiveUnitLessons(targetUnitId);
    selectedLessonIds = new Set(lessons.map((l) => l.lessonId));
  }

  initDefaultLessons(unitId);

  function getOpenGames() {
    const map = new Map();
    if (lastCreatedGame && ['lobby', 'live', 'paused'].includes(lastCreatedGame.status)) {
      map.set(lastCreatedGame.gameId, lastCreatedGame);
    }
    for (const g of historyGames) {
      if (['lobby', 'live', 'paused'].includes(g.status)) {
        map.set(g.gameId, g);
      }
    }
    return [...map.values()];
  }

  function notifySummary() {
    if (typeof summaryCallback !== 'function') return;
    if (standalone) {
      const isLive = Boolean(activeGame && ['lobby', 'live', 'paused'].includes(activeGame.status));
      summaryCallback({
        hasLive: isLive,
        activeCode: isLive ? activeGame.code : '',
        totalMatches: historyGames.length,
      });
      return;
    }
    const openGames = getOpenGames();
    summaryCallback({
      hasLive: openGames.length > 0,
      activeCode: openGames[0]?.code || '',
      totalMatches: Math.max(historyGames.length, openGames.length),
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
    clearLoadingSlowTimer();
    musicPlayer.stop({ fadeMs: 200 });
    renderedRoomKey = '';
    lastCountdownSec = null;
    finalBuzzerPlayedGameId = '';
    lobbyChipNodes.clear();
    raceRowNodes.clear();
  }

  function getJoinUrl(code) {
    return buildLiveGameStandaloneUrl({ code });
  }

  function getHostRoomUrl(gameId) {
    return buildLiveGameStandaloneUrl({
      role: 'host',
      classId: classObj?.id || '',
      gameId,
    });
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
      if (lastCreatedGame) {
        const synced = list.find((g) => g.gameId === lastCreatedGame.gameId);
        if (synced && synced.status === 'ended') {
          lastCreatedGame = null;
        }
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
      if (activeGame.status === 'live') {
        const secLeft = Math.ceil(remaining / 1000);
        if (remaining > 0 && secLeft <= 10 && secLeft !== lastCountdownSec) {
          lastCountdownSec = secLeft;
          playLiveSfx(secLeft <= 3 ? 'countdown_urgent' : 'countdown_tick', muted);
        }
        if (remaining <= 0 && !autoEnding) {
          if (finalBuzzerPlayedGameId !== activeGame.gameId) {
            finalBuzzerPlayedGameId = activeGame.gameId;
            playLiveSfx('final_buzzer', muted);
          }
          autoEnding = true;
          handleEndMatch({ returnToSetup: false }).finally(() => {
            autoEnding = false;
          });
        }
      } else {
        lastCountdownSec = null;
      }
    }, 250);
  }

  function subscribeToRoom(gameId) {
    if (!classObj?.id || !gameId) return;
    clearRoomSub();
    view = 'room';
    podiumCelebrated = false;
    prevPlayerScores.clear();
    loadingSlowTimer = window.setTimeout(() => {
      loadingSlowTimer = null;
      if (destroyed || activeGame) return;
      loadingSlow = true;
      if (standalone && view === 'room') renderStandaloneLoadingState();
    }, 6000);
    syncLiveServerClockOffset(teacherUid).catch(() => {});
    unsubRoom = subscribeTeacherLiveGame({
      classId: classObj.id,
      gameId,
      onState: ({ game, players, leaderboard, feed }) => {
        if (destroyed) return;
        clearLoadingSlowTimer();
        const prevStatus = activeGame?.status || '';
        const prevCount = activePlayers.filter((p) => !p.kicked).length;
        activeGame = game;
        activePlayers = players;
        activeLeaderboard = leaderboard;
        activeFeed = feed;
        notifySummary();

        if (game.status === 'ended') {
          clearRoomSub();
          if (!podiumCelebrated && prevStatus && prevStatus !== 'ended') {
            podiumCelebrated = true;
            playLiveSfx('victory', muted);
            confetti?.shower?.(110);
          }
          openReportForGame(game, players);
          loadHistory();
          return;
        }

        const nextCount = players.filter((p) => !p.kicked).length;
        if (prevStatus === 'lobby' && nextCount > prevCount && !muted) {
          playLiveSfx('join', muted);
        } else if (prevStatus === 'live' && nextCount > prevCount && !muted) {
          playLiveSfx('correct', muted);
        }

        if (view === 'room') {
          const roomKey = `${game.gameId}:${game.status}`;
          if (renderedRoomKey === roomKey) {
            patchRoomInPlace();
          } else {
            render();
          }
          syncRoomMusic();
          startClockTicker();
        }
      },
      onError: (err) => {
        clearLoadingSlowTimer();
        statusTone = 'error';
        statusBanner = err?.message || 'Live connection interrupted.';
        render();
      },
    });
  }

  async function openReportForGame(game, preloadedPlayers = null) {
    const token = (reportLoadToken += 1);
    view = 'report';
    activeGame = game;
    if (standalone) {
      syncRoomMusic();
    } else {
      musicPlayer.stop({ fadeMs: 240 });
    }
    const players = Array.isArray(preloadedPlayers)
      ? preloadedPlayers
      : await loadLiveGamePlayers(classObj.id, game.gameId);
    if (destroyed || token !== reportLoadToken) return;
    activePlayers = players;
    const gameUnitId = game.unitId || 'elements-and-compounds';
    if (!overlaysByUnit.has(gameUnitId)) {
      const overlays = await loadApprovedOverlaysForLiveGame(gameUnitId);
      if (destroyed || token !== reportLoadToken) return;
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
    if (standalone) syncRoomMusic();
  }

  function renderEmptyRosterHtml() {
    return `
      <div class="lg-empty-roster">
        <p style="margin:0 0 6px;font-size:1.15rem;color:var(--ink);">Waiting for explorers to join with code <strong>${escapeHtml(activeGame?.code || '')}</strong>…</p>
        <p style="margin:0;">Students can scan the QR code or open the Join Link on their device.</p>
      </div>
    `;
  }

  function wireLobbyChipHandlers(chip) {
    chip.addEventListener('click', (ev) => {
      if (ev.target?.closest?.('[data-lg-kick]')) return;
      const rect = chip.getBoundingClientRect();
      confetti?.burst?.(rect.left + rect.width / 2, rect.top + 16, 26);
      playLiveSfx('click', muted);
    });

    const kickBtn = chip.querySelector('[data-lg-kick]');
    kickBtn?.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      const studentUid = kickBtn.dataset.lgKick;
      if (!studentUid || !activeGame || !classObj?.id) return;
      kickBtn.disabled = true;
      try {
        await kickLiveGamePlayer({
          classId: classObj.id,
          gameId: activeGame.gameId,
          studentUid,
        });
      } catch {
        kickBtn.disabled = false;
      }
    });
  }

  function patchLobbyRosterInPlace() {
    const rosterEl = mountEl?.querySelector('[data-lg-roster]');
    if (!rosterEl || !activeGame) return;

    const joined = activePlayers.filter((p) => !p.kicked);
    if (joined.length === 0) {
      for (const rec of lobbyChipNodes.values()) rec.el.remove();
      lobbyChipNodes.clear();
      if (!rosterEl.querySelector('.lg-empty-roster')) {
        rosterEl.innerHTML = renderEmptyRosterHtml();
      }
      return;
    }

    rosterEl.querySelector('.lg-empty-roster')?.remove();
    const activeUids = new Set(joined.map((p) => p.studentUid));
    for (const [uid, rec] of lobbyChipNodes.entries()) {
      if (!activeUids.has(uid)) {
        rec.el.remove();
        lobbyChipNodes.delete(uid);
      }
    }

    joined.forEach((p, idx) => {
      const avId = String(p.avatarId || 'atom');
      const displayName = String(p.displayName || 'Student');
      const gameMeta =
        activeGame?.mode === 'arcade-blitz' &&
        activeGame?.arcadeGameId === 'student-choice' &&
        p.selectedArcadeGameId
          ? getArcadeGame(p.selectedArcadeGameId)?.title || p.selectedArcadeGameId
          : 'Ready to play';

      let rec = lobbyChipNodes.get(p.studentUid);
      if (!rec) {
        const chip = document.createElement('div');
        chip.className = 'student-chip';
        chip.dataset.lgPlayerUid = p.studentUid;
        chip.title = 'Click to wave';
        chip.innerHTML = `
          <div class="avatar-badge sm">${renderLiveAvatarSvg(avId, { size: 36 })}</div>
          <div class="student-chip-info">
            <div class="student-chip-name">${escapeHtml(displayName)}</div>
            <div class="student-chip-tag">${escapeHtml(gameMeta)}</div>
          </div>
          <button
            type="button"
            class="lg-kick-btn"
            data-lg-kick="${escapeHtml(p.studentUid)}"
            aria-label="Remove ${escapeHtml(displayName)}"
            title="Remove from lobby"
          >&times;</button>
        `;
        wireLobbyChipHandlers(chip);
        rec = { el: chip, avatarId: avId, displayName, gameMeta };
        lobbyChipNodes.set(p.studentUid, rec);
        const refNode = rosterEl.children[idx] || null;
        rosterEl.insertBefore(chip, refNode);
      } else {
        if (rosterEl.children[idx] !== rec.el) {
          rosterEl.insertBefore(rec.el, rosterEl.children[idx] || null);
        }
        if (rec.avatarId !== avId) {
          rec.avatarId = avId;
          const avBox = rec.el.querySelector('.avatar-badge');
          if (avBox) {
            avBox.innerHTML = renderLiveAvatarSvg(avId, { size: 36 });
            triggerAvatarPop(avBox);
          }
        }
        if (rec.displayName !== displayName) {
          rec.displayName = displayName;
          const nameEl = rec.el.querySelector('.student-chip-name');
          if (nameEl) nameEl.textContent = displayName;
          const kickBtn = rec.el.querySelector('[data-lg-kick]');
          if (kickBtn) kickBtn.setAttribute('aria-label', `Remove ${displayName}`);
        }
        if (rec.gameMeta !== gameMeta) {
          rec.gameMeta = gameMeta;
          const tagEl = rec.el.querySelector('.student-chip-tag');
          if (tagEl) tagEl.textContent = gameMeta;
        }
      }
    });
  }

  function patchLeaderboardRaceTrack() {
    const trackEl = mountEl?.querySelector('[data-lg-leaderboard]');
    if (!trackEl || !activeGame) return;

    const isBlitz = activeGame.mode === 'arcade-blitz';
    const top = activeLeaderboard.slice(0, 8);
    if (top.length === 0) {
      for (const node of raceRowNodes.values()) node.remove();
      raceRowNodes.clear();
      trackEl.style.minHeight = '180px';
      if (!trackEl.querySelector('.lg-empty-roster')) {
        trackEl.innerHTML = '<div class="lg-empty-roster">Waiting for the first question answers…</div>';
      }
      return;
    }

    const emptyNotice = trackEl.querySelector('.lg-empty-roster');
    if (emptyNotice) emptyNotice.remove();

    const rowH = Math.max(44, Math.min(54, Math.floor(390 / Math.max(1, top.length)) - 6));
    const gap = 8;
    trackEl.style.setProperty('--row-h', `${rowH}px`);
    trackEl.style.minHeight = `${top.length * (rowH + gap)}px`;

    const maxScore = Math.max(100, ...top.map((e) => (isBlitz ? e.arcadeScore : e.gold)));
    const nowMs = getLiveNowMs();
    const visibleUids = new Set(top.map((e) => e.uid));

    for (const [uid, node] of raceRowNodes.entries()) {
      if (!visibleUids.has(uid)) {
        node.remove();
        raceRowNodes.delete(uid);
      }
    }

    top.forEach((entry, idx) => {
      const val = Number(isBlitz ? entry.arcadeScore : entry.gold) || 0;
      const prevVal = prevPlayerScores.has(entry.uid) ? prevPlayerScores.get(entry.uid) : val;
      const delta = val - prevVal;
      prevPlayerScores.set(entry.uid, val);

      let row = raceRowNodes.get(entry.uid);
      const color = DAYLIGHT_BAR_COLORS[idx % DAYLIGHT_BAR_COLORS.length];

      if (!row) {
        row = document.createElement('div');
        row.className = 'race-row';
        row.dataset.lgLbUid = entry.uid;
        row.innerHTML = `
          <div class="rank-medallion"></div>
          <div class="avatar-badge sm"></div>
          <div class="race-name-col">
            <div class="race-name"></div>
            <div class="race-badges"></div>
          </div>
          <div class="race-bar-wrap">
            <div class="race-bar-fill"></div>
          </div>
          <div class="race-gold tabular"></div>
        `;
        trackEl.appendChild(row);
        raceRowNodes.set(entry.uid, row);
      }

      row.style.transform = `translateY(${idx * (rowH + gap)}px)`;
      row.classList.toggle('rank-1', idx === 0);

      const med = row.querySelector('.rank-medallion');
      if (med) {
        med.className = `rank-medallion ${idx === 0 ? 'r1' : idx === 1 ? 'r2' : idx === 2 ? 'r3' : ''}`;
        med.textContent = idx === 0 ? '👑' : `#${entry.rank}`;
      }

      const avBox = row.querySelector('.avatar-badge');
      if (avBox && avBox.dataset.avatarId !== entry.avatarId) {
        avBox.dataset.avatarId = entry.avatarId;
        avBox.innerHTML = renderLiveAvatarSvg(entry.avatarId, { size: 36 });
      }

      const nameEl = row.querySelector('.race-name');
      if (nameEl) nameEl.textContent = entry.displayName;

      const badgeParts = [];
      if (isBlitz && entry.selectedArcadeGameId) {
        badgeParts.push(getArcadeGame(entry.selectedArcadeGameId)?.title || entry.selectedArcadeGameId);
      }
      if (entry.streak >= 2) badgeParts.push(`${entry.streak}× Streak`);
      if (entry.shieldCount > 0 || entry.shieldedUntilMs > nowMs) badgeParts.push('Shield');
      const acc =
        entry.answeredCount > 0
          ? `${entry.correctCount}/${entry.answeredCount} (${Math.round((entry.correctCount / entry.answeredCount) * 100)}%)`
          : '0 answered';
      badgeParts.push(acc);

      const badgeEl = row.querySelector('.race-badges');
      if (badgeEl) badgeEl.textContent = badgeParts.join(' · ');

      const barFill = row.querySelector('.race-bar-fill');
      if (barFill) {
        const pct = Math.max(12, Math.min(100, Math.round((val / maxScore) * 100)));
        barFill.style.width = `${pct}%`;
        barFill.style.background = color;
      }

      const scoreEl = row.querySelector('.race-gold');
      if (scoreEl) {
        const existingPop = scoreEl.querySelector('.delta-pop');
        const unitLabel = isBlitz ? 'pts' : 'G';
        scoreEl.innerHTML = `${isBlitz ? '' : renderDaylightCoinSvg(18)}<span>${val.toLocaleString()} ${unitLabel}</span>`;
        if (existingPop) scoreEl.appendChild(existingPop);

        if (delta !== 0) {
          const pop = document.createElement('span');
          pop.className = `delta-pop ${delta > 0 ? 'pos' : 'neg'}`;
          pop.textContent = `${delta > 0 ? '+' : ''}${delta.toLocaleString()}`;
          scoreEl.appendChild(pop);
          row.classList.remove('flash-gain', 'flash-loss');
          row.classList.add(delta > 0 ? 'flash-gain' : 'flash-loss');
          window.setTimeout(() => {
            row.classList.remove('flash-gain', 'flash-loss');
            pop.remove();
          }, 1150);
        }
      }
    });
  }

  function normalizeFeedKind(rawKind) {
    if (rawKind === 'blocked' || rawKind === 'shield') return { cls: 'shield', tag: 'SHIELD BLOCKED', icon: 'shield' };
    if (rawKind === 'swap') return { cls: 'swap', tag: 'VAULT SWAP', icon: 'swap' };
    if (rawKind === 'boost') return { cls: 'boost', tag: 'MULTIPLIER', icon: 'boost' };
    return { cls: 'steal', tag: 'VAULT HEIST', icon: 'steal' };
  }

  function renderFeedHtml() {
    if (activeGame?.mode === 'arcade-blitz') {
      const joined = activePlayers.filter((p) => !p.kicked);
      const totalAns = joined.reduce((s, p) => s + Number(p.answeredCount || 0), 0);
      const totalCor = joined.reduce((s, p) => s + Number(p.correctCount || 0), 0);
      const acc = totalAns > 0 ? Math.round((totalCor / totalAns) * 100) : 0;
      return `
        <div class="heist-card boost">
          <div class="heist-icon-box">${renderHeistIconSvg('boost')}</div>
          <div>
            <span class="heist-tag">ACTIVE EXPLORERS</span>
            <div class="heist-text tabular" style="font-size:1.35rem;">${joined.length}</div>
          </div>
        </div>
        <div class="heist-card shield">
          <div class="heist-icon-box">${renderHeistIconSvg('shield')}</div>
          <div>
            <span class="heist-tag">QUESTIONS ANSWERED</span>
            <div class="heist-text tabular" style="font-size:1.35rem;">${totalAns}</div>
          </div>
        </div>
        <div class="heist-card swap">
          <div class="heist-icon-box">${renderHeistIconSvg('swap')}</div>
          <div>
            <span class="heist-tag">LIVE ACCURACY</span>
            <div class="heist-text tabular" style="font-size:1.35rem;">${totalAns > 0 ? `${acc}%` : '—'}</div>
          </div>
        </div>
      `;
    }

    if (!Array.isArray(activeFeed) || activeFeed.length === 0) {
      return `
        <div class="heist-card boost">
          <div class="heist-icon-box">${renderHeistIconSvg('boost')}</div>
          <div>
            <span class="heist-tag">VAULT MONITOR</span>
            <div class="heist-text">Steals, vault swaps, and Lab Shield blocks will stream here live.</div>
          </div>
        </div>
      `;
    }

    return activeFeed
      .slice(0, 12)
      .map((ev) => {
        const meta = normalizeFeedKind(ev.kind);
        return `
          <div class="heist-card ${meta.cls}">
            <div class="heist-icon-box">${renderHeistIconSvg(meta.icon)}</div>
            <div>
              <span class="heist-tag">${meta.tag}</span>
              <div class="heist-text">${escapeHtml(ev.text || '')}</div>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function computeTotalClassScore() {
    const isBlitz = activeGame?.mode === 'arcade-blitz';
    return activeLeaderboard.reduce(
      (sum, entry) => sum + Number(isBlitz ? entry.arcadeScore : entry.gold || 0),
      0
    );
  }

  function patchRoomInPlace() {
    if (!mountEl || !activeGame) return;
    const activeCount = activePlayers.filter((p) => !p.kicked).length;
    mountEl.querySelectorAll('[data-lg-player-count]').forEach((el) => {
      el.textContent = `${activeCount} ${activeCount === 1 ? 'student' : 'students'} joined`;
    });

    patchLobbyRosterInPlace();
    patchLeaderboardRaceTrack();

    const feedEl = mountEl.querySelector('[data-lg-feed]');
    if (feedEl) {
      feedEl.innerHTML = renderFeedHtml();
    }

    const totalEl = mountEl.querySelector('[data-lg-total-vault]');
    if (totalEl) {
      const isBlitz = activeGame.mode === 'arcade-blitz';
      totalEl.textContent = `${computeTotalClassScore().toLocaleString()} ${isBlitz ? 'pts' : 'G'}`;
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
      statusTone = 'error';
      statusBanner = 'Select at least one lesson, tier, and question format with available questions.';
      render();
      return;
    }

    // Open blank tab synchronously on user gesture and paint matching calm Daylight card
    const roomWin = typeof window !== 'undefined' ? window.open('', '_blank') : null;
    seedCalmPlaceholderWindow(roomWin, mode);

    busy = true;
    statusBanner = '';
    const launchBtn = mountEl?.querySelector('[data-lg-launch-lobby]');
    if (launchBtn) {
      launchBtn.disabled = true;
      launchBtn.textContent = 'Opening New Tab…';
    }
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
        const roomUrl = getHostRoomUrl(created.gameId);
        if (roomWin && !roomWin.closed) {
          roomWin.location.href = roomUrl;
        }
        lastCreatedGame = created;
        historyGames = [created, ...historyGames.filter((g) => g.gameId !== created.gameId)];
        statusTone = 'ok';
        statusBanner =
          roomWin && !roomWin.closed
            ? `Lobby ${created.code} opened in a new tab.`
            : `Lobby ${created.code} created! Allow popups or click "Open Live Room" below.`;
        busy = false;
        notifySummary();
        render();
        loadHistory();
      } else if (roomWin && !roomWin.closed) {
        roomWin.close();
      }
    } catch (err) {
      if (roomWin && !roomWin.closed) {
        try {
          roomWin.close();
        } catch {
          // Ignore close errors
        }
      }
      statusTone = 'error';
      statusBanner = err?.message || 'Could not create live game room.';
      busy = false;
      render();
    } finally {
      const wasBusy = busy;
      busy = false;
      if (wasBusy && !destroyed && view === 'setup') render();
    }
  }

  async function handleStartMatch() {
    if (!activeGame || !classObj?.id || busy) return;
    busy = true;
    try {
      musicPlayer.stop({ fadeMs: 240 });
      confetti?.burst?.(window.innerWidth / 2, window.innerHeight * 0.45, 70);
      playLiveSfx('match_start', muted);
      await startLiveGame({
        classId: classObj.id,
        gameId: activeGame.gameId,
        code: activeGame.code,
      });
    } catch (err) {
      statusTone = 'error';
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
      statusTone = 'error';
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
        if (standalone && typeof window !== 'undefined') {
          window.location.href = './my-classes.html?view=teacher&tab=live-games';
          return;
        }
        activeGame = null;
        activePlayers = [];
        activeLeaderboard = [];
        activeFeed = [];
        view = 'setup';
        notifySummary();
        await loadHistory();
        render();
      } else {
        if (!podiumCelebrated) {
          podiumCelebrated = true;
          playLiveSfx('victory', muted);
          confetti?.shower?.(110);
        }
        await openReportForGame({ ...closingGame, status: 'ended' }, activePlayers);
        await loadHistory();
      }
    } catch (err) {
      statusTone = 'error';
      statusBanner = err?.message || 'Could not close live room.';
      render();
    } finally {
      busy = false;
    }
  }



  function renderSetupView() {
    const units = listAvailableLiveUnits();
    const lessons = getLiveUnitLessons(unitId);
    const pool = getFilteredPool();
    const recent = historyGames.slice(0, 6);
    const openGames = getOpenGames();
    renderedRoomKey = '';
    renderedReportKey = '';

    mountEl.innerHTML = `
      <div class="lg-setup-shell">
        <header class="sn-page-head">
          <div class="sn-page-head-copy">
            <div class="kicker">Live Classroom Games · ${escapeHtml(classObj.name)}</div>
            <h1 class="sn-page-title">Host a Live Match</h1>
            <p class="sn-page-sub">Configure Gold Quest or Arcade Blitz below. Launching opens the Daylight projector lobby in a dedicated browser tab.</p>
          </div>
          <span class="meta-line mono tabular-nums" data-lg-pool-pill>${pool.items.length} eligible questions</span>
        </header>

        ${
          openGames.length > 0
            ? `<section class="lg-active-lobbies-banner" aria-label="Open live rooms">
                <div class="lg-kicker-gold">Active Classroom Rooms</div>
                ${openGames
                  .map((g) => {
                    const roomUrl = getHostRoomUrl(g.gameId);
                    return `
                      <div class="lg-lobby-banner-row">
                        <div>
                          <strong>${escapeHtml(g.title || 'Live Match')}</strong>
                          <div class="list-row-meta">
                            Code: <span class="mono">${escapeHtml(g.code)}</span>
                            <span class="meta-sep">&middot;</span> ${g.mode === 'arcade-blitz' ? 'Arcade Blitz' : 'Gold Quest'}
                            <span class="meta-sep">&middot;</span> ${escapeHtml(String(g.status || 'lobby').toUpperCase())}
                          </div>
                        </div>
                        <a
                          href="${escapeHtml(roomUrl)}"
                          target="_blank"
                          rel="noopener noreferrer"
                          class="btn btn-primary btn-sm"
                          data-lg-open-room-tab="${escapeHtml(g.gameId)}"
                        >Open Live Room &nearr;</a>
                      </div>
                    `;
                  })
                  .join('')}
              </section>`
            : ''
        }

        ${
          statusBanner
            ? `<div class="pilot-status-msg" role="alert" data-tone="${escapeHtml(statusTone)}" style="margin-bottom:14px;">${escapeHtml(statusBanner)}</div>`
            : ''
        }

        <form class="lg-setup-grid" id="lg-host-setup-form">
          <section class="lg-setup-card">
            <h3 class="lg-card-h">1. Choose Game Mode</h3>
            <div class="lg-mode-grid" role="radiogroup" aria-label="Game mode">
              <button type="button" class="lg-mode-card ${mode === 'gold-quest' ? 'is-selected' : ''}" data-lg-mode="gold-quest" aria-pressed="${mode === 'gold-quest'}">
                <span class="lg-mode-badge">Blooket-style</span>
                <strong>Gold Quest</strong>
                <span>Answer questions to unlock 3 animated mystery chests: Gold, multipliers, Lab Shields, steals, and vault swaps.</span>
              </button>
              <button type="button" class="lg-mode-card ${mode === 'arcade-blitz' ? 'is-selected' : ''}" data-lg-mode="arcade-blitz" aria-pressed="${mode === 'arcade-blitz'}">
                <span class="lg-mode-badge">Gimkit / Arcade</span>
                <strong>Arcade Blitz</strong>
                <span>Live class race over the 9 Science Arcade games (Quick Drill, Minesweeper, Tetris, Pac-Man &amp; more).</span>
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
                ${busy ? 'Opening New Tab…' : `Host ${mode === 'gold-quest' ? 'Gold Quest' : 'Arcade Blitz'} in New Tab ↗`}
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
                      const roomUrl = getHostRoomUrl(g.gameId);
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
                                ? `<a href="${escapeHtml(roomUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm" data-lg-open-room-tab="${escapeHtml(g.gameId)}">Open Room &nearr;</a>`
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
    renderedReportKey = '';
    lobbyChipNodes.clear();
    raceRowNodes.clear();

    const isLobby = activeGame.status === 'lobby';
    const isPaused = activeGame.status === 'paused';
    const isBlitz = activeGame.mode === 'arcade-blitz';
    const joinUrl = getJoinUrl(activeGame.code);
    const activeCount = activePlayers.filter((p) => !p.kicked).length;
    const remainingMs = computeLiveRemainingMs(activeGame, getLiveNowMs());
    const brandTop = isBlitz ? 'ARCADE <span>BLITZ</span>' : 'GOLD <span>QUEST</span>';
    const modeSub = isBlitz
      ? activeGame.arcadeGameId === 'student-choice'
        ? 'Student Choice · 9 Games'
        : getArcadeGame(activeGame.arcadeGameId)?.title || activeGame.arcadeGameId
      : activeGame.title;

    mountEl.innerHTML = `
      <div class="lg-d-shell" data-lg-projector-stage data-lg-status="${escapeHtml(activeGame.status)}">
        ${
          isLobby
            ? `
              <header class="lobby-topbar">
                <div class="game-brand">
                  <div class="brand-icon">${renderBrandAtomSvg(30)}</div>
                  <div class="brand-text">
                    <div class="brand-title">${brandTop}</div>
                    <div class="brand-sub">${escapeHtml(modeSub)} &middot; ${escapeHtml(classObj.name)}</div>
                  </div>
                </div>
                <div class="lobby-top-actions">
                  <span class="lg-d-pill pill-gold tabular" data-lg-player-count>${activeCount} ${activeCount === 1 ? 'student' : 'students'} joined</span>
                  <button type="button" class="lg-d-btn btn-gold btn-sm" data-lg-toggle-music>♪ Play Music</button>
                  <button type="button" class="lg-d-btn btn-cream btn-sm" data-lg-toggle-mute>${muted ? 'Sound Off' : 'Sound On'}</button>
                  <button type="button" class="lg-d-btn btn-cream btn-sm" data-lg-fullscreen>Fullscreen</button>
                  <button type="button" class="lg-d-btn btn-coral btn-sm" data-lg-cancel-lobby>Cancel Lobby</button>
                </div>
              </header>

              ${statusBanner ? `<div class="lg-alert-banner" role="alert">${escapeHtml(statusBanner)}</div>` : ''}

              <div class="lobby-grid">
                <aside class="join-panel">
                  <div>
                    <div class="join-url-bar">
                      <span>Join at <strong>live-game.html?code=${escapeHtml(activeGame.code)}</strong></span>
                      <button type="button" class="lg-d-btn btn-gold btn-sm" data-lg-copy-link>Copy Link</button>
                    </div>

                    <div class="join-code-wrap" data-lg-copy-code title="Click to copy join link">
                      <span class="copy-toast" data-lg-copy-ack>Copied!</span>
                      <div class="join-code-label">Game Code</div>
                      <div class="join-code-digits" data-lg-hero-code>${escapeHtml(activeGame.code)}</div>
                    </div>

                    <div class="qr-row">
                      <div class="qr-frame" data-lg-qr-box>
                        ${renderJoinQrSvg(joinUrl, { sizePx: 140, label: `QR code for join code ${activeGame.code}` })}
                      </div>
                      <div class="qr-meta">
                        <h3>Scan to Join</h3>
                        <p>Point any tablet or laptop camera to open the arena directly.</p>
                        <div class="mode-chips">
                          <span class="mini-chip">${activeGame.questionCount} Qs</span>
                          <span class="mini-chip gold">${formatClockMs(activeGame.durationSec * 1000)}</span>
                          <span class="mini-chip coral">${activeGame.srsSyncEnabled ? 'SRS Sync' : 'Free Play'}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <button type="button" class="lg-d-btn btn-emerald btn-sheen start-match-btn" data-lg-start-match ${busy ? 'disabled' : ''}>
                    START MATCH &rarr;
                  </button>
                </aside>

                <section class="roster-panel">
                  <div class="roster-header">
                    <div class="roster-title-group">
                      <h2>Joined Classmates</h2>
                      <span class="live-pulse-badge"><span class="pulse-dot"></span> Lobby Open</span>
                    </div>
                    <span class="lg-d-pill pill-cream tabular" data-lg-player-count>${activeCount} ${activeCount === 1 ? 'student' : 'students'} joined</span>
                  </div>
                  <div class="roster-grid" data-lg-roster></div>
                </section>
              </div>
            `
            : `
              <header class="stage-topbar">
                <div class="stage-left-meta">
                  <div class="game-brand">
                    <div class="brand-icon">${renderBrandAtomSvg(28)}</div>
                    <div class="brand-text">
                      <div class="brand-title">${brandTop}</div>
                      <div class="brand-sub">${escapeHtml(activeGame.title)}</div>
                    </div>
                  </div>
                  <span class="lg-d-pill pill-indigo tabular">Code ${escapeHtml(activeGame.code)}</span>
                  <span class="lg-d-pill ${isPaused ? 'pill-coral' : 'pill-emerald'}" data-lg-status>${isPaused ? 'Paused' : '● LIVE'}</span>
                </div>

                <div class="stage-timer-box">
                  <div class="timer-digits tabular" data-lg-clock>${formatClockMs(remainingMs)}</div>
                  <div class="timer-controls">
                    <button type="button" class="icon-btn" data-lg-pause-toggle>${isPaused ? 'Resume' : 'Pause'}</button>
                    <button type="button" class="icon-btn is-end" data-lg-end-match>End Match</button>
                  </div>
                </div>

                <div class="stage-right-meta">
                  <button type="button" class="lg-d-btn btn-gold btn-sm" data-lg-toggle-music hidden>♪ Play Music</button>
                  <button type="button" class="lg-d-btn btn-cream btn-sm" data-lg-toggle-mute>${muted ? 'Muted' : 'SFX'}</button>
                  <button type="button" class="lg-d-btn btn-cream btn-sm" data-lg-fullscreen>Fullscreen</button>
                  <div class="vault-total-pill">
                    ${isBlitz ? '' : renderDaylightCoinSvg(24)}
                    <div>
                      <div class="vault-total-val tabular" data-lg-total-vault>${computeTotalClassScore().toLocaleString()} ${isBlitz ? 'pts' : 'G'}</div>
                      <div class="vault-total-lbl">${isBlitz ? 'Class Score' : 'Class Vault'}</div>
                    </div>
                  </div>
                </div>
              </header>

              ${statusBanner ? `<div class="lg-alert-banner" role="alert">${escapeHtml(statusBanner)}</div>` : ''}

              <div class="stage-grid">
                <section class="leaderboard-panel">
                  <div class="panel-head">
                    <div class="panel-title">Live Race &middot; Top 8</div>
                    <span class="lg-d-pill pill-cream tabular" data-lg-player-count>${activeCount} ${activeCount === 1 ? 'student' : 'students'} joined</span>
                  </div>
                  <div class="race-track" data-lg-leaderboard></div>
                </section>

                <aside class="heist-panel">
                  <div class="panel-head">
                    <div class="panel-title"><span class="live-red-dot"></span> ${isBlitz ? 'Class Telemetry' : 'Vault Heist Feed'}</div>
                  </div>
                  <div class="heist-list" data-lg-feed>
                    ${renderFeedHtml()}
                  </div>
                </aside>
              </div>
            `
        }
      </div>
    `;

    if (isLobby) {
      patchLobbyRosterInPlace();
    } else {
      patchLeaderboardRaceTrack();
    }

    const muteBtn = mountEl.querySelector('[data-lg-toggle-mute]');
    wireMusicToggleControl();

    muteBtn?.addEventListener('click', () => {
      muted = !muted;
      musicPlayer.setMuted(muted || musicMuted);
      syncSoundButtonLabel();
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
        // Fullscreen unavailable in headless environments
      }
    });

    const handleCopy = async () => {
      const ackEl = mountEl.querySelector('[data-lg-copy-ack]');
      try {
        await navigator.clipboard?.writeText(joinUrl);
        if (ackEl) {
          ackEl.textContent = 'Copied!';
          ackEl.classList.add('show');
        }
      } catch {
        if (ackEl) {
          ackEl.textContent = activeGame.code;
          ackEl.classList.add('show');
        }
      }
      if (copyAckTimer) window.clearTimeout(copyAckTimer);
      copyAckTimer = window.setTimeout(() => {
        ackEl?.classList.remove('show');
      }, 2200);
    };

    mountEl.querySelector('[data-lg-copy-link]')?.addEventListener('click', handleCopy);
    mountEl.querySelector('[data-lg-copy-code]')?.addEventListener('click', handleCopy);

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
    const reportKey = `${activeGame.gameId}:report:${standalone ? 'standalone' : 'portal'}`;
    if (renderedReportKey === reportKey && mountEl.querySelector('[data-lg-teacher-report]')) {
      return;
    }
    renderedReportKey = reportKey;
    const isBlitz = reportData.mode === 'arcade-blitz';
    const podium = reportData.podium || [];
    const podiumOrder = [podium[1], podium[0], podium[2]].filter(Boolean);

    if (!standalone) {
      // Compact portal report view inside my-classes.html
      mountEl.innerHTML = `
        <div class="lg-report-shell" data-lg-teacher-report>
          <header class="lg-projector-topbar">
            <div>
              <div class="lg-kicker-gold">Post-Match Analytics &middot; Code ${escapeHtml(activeGame.code)}</div>
              <h2 class="lg-projector-title">${escapeHtml(activeGame.title)}</h2>
            </div>
            <div class="lg-projector-actions">
              <button type="button" class="lg-btn-gold" data-lg-new-match>&larr; Back to Match Setup</button>
            </div>
          </header>

          <div class="lg-kpi-strip" style="margin-top:16px;">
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
              <span class="lg-kpi-sub">${activeGame.srsSyncEnabled ? 'Results synced to SRS' : 'Practice only'}</span>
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
      return;
    }

    // Standalone Daylight Victory Podium & Full Analytics Report
    mountEl.innerHTML = `
      <div class="lg-d-shell">
        <div class="podium-view-wrap" data-lg-teacher-report>
          <header class="podium-header">
            <div class="victory-title-badge">
              ${renderCrownSvg()}
              <div>
                <div style="font-size:0.75rem;font-weight:900;text-transform:uppercase;letter-spacing:0.08em;">Victory Podium &middot; Code ${escapeHtml(activeGame.code)}</div>
                <h1>${escapeHtml(activeGame.title)}</h1>
              </div>
            </div>
            <div class="lobby-top-actions">
              <button type="button" class="lg-d-btn btn-gold btn-sm" data-lg-toggle-music hidden>♪ Play Music</button>
              <button type="button" class="lg-d-btn btn-cream btn-sm" data-lg-replay-podium>Replay Fanfare</button>
              <a class="lg-d-btn btn-gold" href="./my-classes.html?view=teacher&tab=live-games" data-lg-new-match>Host New Match &rarr;</a>
            </div>
          </header>

          <section class="podium-arena">
            <div class="podium-sunbeam" aria-hidden="true"></div>
            ${
              podiumOrder.length === 0
                ? '<div class="lg-d-card" style="padding:28px;z-index:2;font-weight:800;">No student scores recorded for this match.</div>'
                : podiumOrder
                    .map((p) => {
                      const colCls = p.rank === 1 ? 'p1' : p.rank === 2 ? 'p2' : 'p3';
                      const badge = p.rank === 1 ? 'Grand Champion' : p.rank === 2 ? 'Silver Medalist' : 'Bronze Medalist';
                      return `
                        <div class="podium-col ${colCls}">
                          <div class="podium-winner-head">
                            ${p.rank === 1 ? `<div class="crown-float">${renderCrownSvg()}</div>` : ''}
                            <div class="avatar-badge lg">${renderLiveAvatarSvg(p.avatarId, { size: 64 })}</div>
                            <div class="podium-name-card">
                              <div class="podium-student-name">${escapeHtml(p.displayName)}</div>
                              <div class="podium-gold-score tabular">
                                ${isBlitz ? '' : renderDaylightCoinSvg(18)}
                                <span>${p.primaryScore.toLocaleString()} ${isBlitz ? 'pts' : 'Gold'}</span>
                              </div>
                            </div>
                          </div>
                          <div class="podium-block">
                            <div class="podium-rank-num tabular">#${p.rank}</div>
                            <span class="podium-superlative">${badge}</span>
                          </div>
                        </div>
                      `;
                    })
                    .join('')
            }
          </section>

          <div class="stat-strip">
            <div class="stat-tile">
              <div class="stat-icon s-emerald">${renderHeistIconSvg('shield')}</div>
              <div>
                <div class="stat-kicker">Class Accuracy</div>
                <div class="stat-value tabular">${reportData.classAccuracyPct !== null ? `${reportData.classAccuracyPct}%` : '—'}</div>
                <div class="stat-detail">${reportData.totalCorrect}/${reportData.totalAnswered} correct</div>
              </div>
            </div>
            <div class="stat-tile">
              <div class="stat-icon s-gold">${renderDaylightCoinSvg(24)}</div>
              <div>
                <div class="stat-kicker">Accuracy MVP</div>
                <div class="stat-value">${reportData.accuracyMvp ? escapeHtml(reportData.accuracyMvp.displayName) : '—'}</div>
                <div class="stat-detail">${reportData.accuracyMvp ? `${reportData.accuracyMvp.accuracyPct}% accuracy` : 'No answers yet'}</div>
              </div>
            </div>
            <div class="stat-tile">
              <div class="stat-icon s-coral">${renderHeistIconSvg('boost')}</div>
              <div>
                <div class="stat-kicker">Best Streak</div>
                <div class="stat-value">${reportData.topStreakPlayer ? escapeHtml(reportData.topStreakPlayer.displayName) : '—'}</div>
                <div class="stat-detail">${reportData.topStreakPlayer ? `${reportData.topStreakPlayer.bestStreak}× in a row` : '—'}</div>
              </div>
            </div>
            <div class="stat-tile">
              <div class="stat-icon s-indigo">${renderBrandAtomSvg(24)}</div>
              <div>
                <div class="stat-kicker">Spaced Practice SRS</div>
                <div class="stat-value">${activeGame.srsSyncEnabled ? 'Enabled' : 'Disabled'}</div>
                <div class="stat-detail">${activeGame.srsSyncEnabled ? 'Answered items synced' : 'Practice only'}</div>
              </div>
            </div>
          </div>

          <section class="lg-d-report-card">
            <h3>Full Standings (${reportData.standings.length})</h3>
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
                      <td class="tabular">#${s.rank}</td>
                      <td>
                        <span class="lg-table-student">
                          ${renderLiveAvatarSvg(s.avatarId, { size: 26 })}
                          <span>${escapeHtml(s.displayName)}</span>
                        </span>
                      </td>
                      <td class="tabular"><strong>${s.primaryScore.toLocaleString()}</strong> ${isBlitz ? 'pts' : 'G'}</td>
                      <td class="tabular">${s.correctCount}/${s.answeredCount}${s.accuracyPct !== null ? ` (${s.accuracyPct}%)` : ''}</td>
                      <td class="tabular">${s.bestStreak}×</td>
                    </tr>
                  `
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          </section>

          <section class="lg-d-report-card">
            <h3>Hardest Questions (Lowest Accuracy First)</h3>
            ${
              reportData.hardestQuestions.length === 0
                ? '<p style="margin:0;font-weight:800;color:var(--ink-soft);">No question telemetry recorded for this match.</p>'
                : `<div class="lg-hardest-grid">
                    ${reportData.hardestQuestions
                      .map(
                        (q) => `
                      <article class="lg-hardest-card" data-lg-hardest-item="${escapeHtml(q.itemId)}">
                        <div class="lg-hardest-top">
                          <span class="lg-acc-pill ${q.accuracyPct < 60 ? 'is-low' : 'is-mid'} tabular">${q.accuracyPct}% correct (${q.correct}/${q.attempts})</span>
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
      </div>
    `;

    wireStimulusFallbacks(mountEl);
    wireMusicToggleControl();

    mountEl.querySelector('[data-lg-replay-podium]')?.addEventListener('click', () => {
      playLiveSfx('victory', muted);
      confetti?.shower?.(110);
      const track = resolveDesiredRoomTrack();
      if (track && !muted && !musicMuted) {
        musicPlayer.play(track);
        musicPlayer.unlock();
        syncSoundButtonLabel();
      }
    });
  }

  function renderStandaloneLoadingState() {
    if (!mountEl) return;
    const titleText = statusBanner ? 'Could Not Open Live Room' : 'Opening Live Arena…';
    const subText = loadingSlow
      ? 'Taking longer than expected. You can wait or return to My Classes.'
      : 'Loading classroom lobby and join code.';
    const showActions = Boolean(statusBanner || loadingSlow);

    const existingShell = mountEl.querySelector('[data-lg-loading-shell]');
    if (existingShell) {
      const titleEl = existingShell.querySelector('[data-lg-loading-title]');
      const subEl = existingShell.querySelector('[data-lg-loading-sub]');
      const errEl = existingShell.querySelector('[data-lg-loading-error]');
      const actionsEl = existingShell.querySelector('[data-lg-loading-actions]');
      if (titleEl) titleEl.textContent = titleText;
      if (subEl) subEl.textContent = subText;
      if (errEl) {
        errEl.textContent = statusBanner || '';
        errEl.hidden = !statusBanner;
      }
      if (actionsEl) actionsEl.hidden = !showActions;
      return;
    }

    mountEl.innerHTML = `
      <div class="lg-d-shell" data-lg-loading-shell>
        <div class="lg-auth-center">
          <div class="lg-auth-card lg-loading-card">
            <div class="brand-icon">${renderBrandAtomSvg(32)}</div>
            <h2 data-lg-loading-title>${escapeHtml(titleText)}</h2>
            <p class="lg-loading-sub" data-lg-loading-sub>${escapeHtml(subText)}</p>
            <div class="lg-alert-banner" role="alert" data-lg-loading-error ${statusBanner ? '' : 'hidden'}>${escapeHtml(statusBanner || '')}</div>
            <div class="lg-loading-actions" data-lg-loading-actions ${showActions ? '' : 'hidden'}>
              <a class="lg-d-btn btn-indigo" href="./my-classes.html?view=teacher&tab=live-games" data-lg-loading-back>Back to My Classes</a>
            </div>
          </div>
        </div>
      </div>
    `;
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
    if (standalone) {
      renderStandaloneLoadingState();
      return;
    }
    renderSetupView();
  }

  return {
    mount({
      mountEl: el,
      uid,
      classObj: nextClassObj,
      gameId = null,
      standalone: isStandalone = false,
      confetti: nextConfetti = null,
      onSummaryChange = null,
    } = {}) {
      destroyed = false;
      const classChanged = (classObj?.id || null) !== (nextClassObj?.id || null);
      mountEl = el;
      teacherUid = uid;
      classObj = nextClassObj;
      standalone = Boolean(isStandalone);
      targetGameId = gameId || null;
      confetti = nextConfetti;
      summaryCallback = onSummaryChange;

      if (classChanged) {
        clearRoomSub();
        activeGame = null;
        lastCreatedGame = null;
        activePlayers = [];
        activeLeaderboard = [];
        activeFeed = [];
        reportData = null;
        view = standalone ? 'room' : 'setup';
        historyGames = [];
      }

      loadUnitOverlaysAndRefresh(unitId);
      if (standalone && targetGameId) {
        detachVisibilityRefresh();
        subscribeToRoom(targetGameId);
      } else {
        attachVisibilityRefresh();
        loadHistory();
      }
      render();
    },
    destroy() {
      destroyed = true;
      renderedRoomKey = '';
      renderedReportKey = '';
      reportLoadToken += 1;
      detachVisibilityRefresh();
      clearRoomSub();
      musicPlayer.destroy();
      if (copyAckTimer) {
        window.clearTimeout(copyAckTimer);
        copyAckTimer = null;
      }
      if (mountEl) mountEl.innerHTML = '';
      mountEl = null;
    },
  };
}
