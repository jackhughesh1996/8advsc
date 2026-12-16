/**
 * Pure view renderers for Student Spaced Practice:
 * Practice hub overview, Science Arcade catalogue, active retrieval session, and session summary.
 */

import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import { ARCADE_GAMES } from './games/registry.js';
import { ALL_LIVE_AVATARS, renderLiveAvatarSvg } from './live-game-engine.js';
import {
  evaluateGamificationState,
  MILESTONE_BADGES,
  RARE_AVATARS,
} from './gamification-catalog.js';
import {
  getReasonBadgeMeta,
  renderQuestionCardBody,
} from './srs-question-terminal.js';
import {
  renderMasterySection,
  renderReviewedEntryDetail,
} from './spaced-practice-student-mastery-views.js';

export const PLAIN_SESSION_LIMIT = 8;

export function renderLockerDialogBody({ state, snap }) {
  const gam = evaluateGamificationState({
    progressDoc: state.progress,
    scLessons: snap?.scLessons || [],
    nowMs: snap?.nowMs || state.nowMs,
  });
  const prog = gam.progression;
  const rank = gam.rank;
  const tab = ['avatars', 'themes', 'tracks', 'badges'].includes(state.lockerTab)
    ? state.lockerTab
    : 'avatars';
  const unlockedBadgeCount = gam.badges.filter((b) => b.unlocked).length;
  const standardAvatars = ALL_LIVE_AVATARS.filter((a) => !a.rare);

  let panelHtml = '';
  if (tab === 'avatars') {
    panelHtml = `
      <div class="sp-locker-panel" data-sp-locker-panel="avatars">
        <div class="kicker" style="margin-bottom: 8px;">Rare Study-Earned Avatars (Carry into Live Games)</div>
        <div class="sp-locker-grid">
          ${gam.avatars
            .map(
              (av) => `
            <div class="sp-locker-card ${av.unlocked ? 'is-unlocked' : 'is-locked'} ${av.equipped ? 'is-equipped' : ''}" data-sp-locker-item="${escapeHtml(av.id)}">
              <div class="sp-locker-card-top">
                <div class="sp-locker-avatar-box ${av.unlocked ? 'is-rare' : ''}">${renderLiveAvatarSvg(av.id, { size: 42 })}</div>
                <div>
                  <div class="sp-locker-item-title">${escapeHtml(av.label)}</div>
                  <div class="pilot-muted sp-locker-item-desc">${escapeHtml(av.milestoneDesc)}</div>
                </div>
              </div>
              <div class="sp-locker-card-actions">
                ${
                  av.equipped
                    ? '<span class="sn-tag sn-tag-green">Equipped</span>'
                    : av.unlocked
                      ? `<button type="button" class="btn btn-green btn-sm" data-sp-equip-avatar="${escapeHtml(av.id)}">Equip</button>`
                      : `<button type="button" class="btn btn-outline btn-sm tabular-nums" data-sp-unlock-item="${escapeHtml(av.unlockId)}" data-sp-unlock-cost="${av.costCredits}" data-sp-equip-slot="avatar" data-sp-equip-value="${escapeHtml(av.id)}" ${prog.labCredits < av.costCredits ? 'disabled' : ''}>Unlock &#10022; ${av.costCredits}</button>`
                }
              </div>
            </div>
          `
            )
            .join('')}
        </div>

        <div class="kicker" style="margin: 16px 0 8px;">Starter Lab Avatars (Always Unlocked)</div>
        <div class="sp-locker-starter-grid">
          ${standardAvatars
            .map((av) => {
              const isEq = prog.equippedAvatarId === av.id;
              return `
                <button
                  type="button"
                  class="sp-locker-mini-avatar ${isEq ? 'is-equipped' : ''}"
                  data-sp-equip-avatar="${escapeHtml(av.id)}"
                  aria-pressed="${isEq ? 'true' : 'false'}"
                >
                  ${renderLiveAvatarSvg(av.id, { size: 30 })}
                  <span>${escapeHtml(av.label)}</span>
                </button>
              `;
            })
            .join('')}
        </div>
      </div>
    `;
  } else if (tab === 'themes') {
    panelHtml = `
      <div class="sp-locker-panel" data-sp-locker-panel="themes">
        <div class="kicker" style="margin-bottom: 8px;">Arcade Visual Palettes</div>
        <div class="sp-locker-grid">
          ${gam.themes
            .map(
              (th) => `
            <div class="sp-locker-card ${th.unlocked ? 'is-unlocked' : 'is-locked'} ${th.equipped ? 'is-equipped' : ''}" data-sp-locker-item="${escapeHtml(th.id)}">
              <div class="sp-locker-card-top">
                <div class="sp-theme-swatches" aria-hidden="true">
                  ${th.swatches.map((hex) => `<span class="sp-swatch" style="background: ${escapeHtml(hex)};"></span>`).join('')}
                </div>
                <div>
                  <div class="sp-locker-item-title">${escapeHtml(th.label)}</div>
                  <div class="pilot-muted sp-locker-item-desc">${escapeHtml(th.desc)}</div>
                </div>
              </div>
              <div class="sp-locker-card-actions">
                ${
                  th.equipped
                    ? '<span class="sn-tag sn-tag-green">Equipped</span>'
                    : th.unlocked
                      ? `<button type="button" class="btn btn-green btn-sm" data-sp-equip-theme="${escapeHtml(th.id)}">Equip</button>`
                      : `<button type="button" class="btn btn-outline btn-sm tabular-nums" data-sp-unlock-item="${escapeHtml(th.unlockId)}" data-sp-unlock-cost="${th.costCredits}" data-sp-equip-slot="theme" data-sp-equip-value="${escapeHtml(th.id)}" ${prog.labCredits < th.costCredits ? 'disabled' : ''}>Unlock &#10022; ${th.costCredits}</button>`
                }
              </div>
            </div>
          `
            )
            .join('')}
        </div>
      </div>
    `;
  } else if (tab === 'tracks') {
    const previewTrackId = String(state.previewTrackId || '');
    panelHtml = `
      <div class="sp-locker-panel" data-sp-locker-panel="tracks">
        <div class="kicker" style="margin-bottom: 8px;">Bonus Solo Arcade Chiptune Soundtracks</div>
        <div class="sp-locker-grid">
          ${gam.tracks
            .map((tr) => {
              const isPreviewing = Boolean(tr.id && previewTrackId === tr.id);
              const previewBtn = tr.id
                ? `<button type="button" class="btn btn-outline btn-sm sp-locker-preview-btn ${isPreviewing ? 'is-previewing' : ''}" data-sp-preview-track="${escapeHtml(tr.id)}" aria-pressed="${isPreviewing ? 'true' : 'false'}" aria-label="${isPreviewing ? `Stop previewing ${escapeHtml(tr.label)}` : `Preview ${escapeHtml(tr.label)}`}">${isPreviewing ? '&#9632; Stop' : '&#9654; Preview'}</button>`
                : '';
              return `
            <div class="sp-locker-card ${tr.unlocked ? 'is-unlocked' : 'is-locked'} ${tr.equipped ? 'is-equipped' : ''}" data-sp-locker-item="${escapeHtml(tr.id || 'default')}">
              <div class="sp-locker-card-top">
                <div class="sp-track-icon" aria-hidden="true">&#9835;</div>
                <div>
                  <div class="sp-locker-item-title">${escapeHtml(tr.label)}</div>
                  <div class="pilot-muted sp-locker-item-desc">${escapeHtml(tr.composer)}</div>
                </div>
              </div>
              <div class="sp-locker-card-actions">
                ${previewBtn}
                ${
                  tr.equipped
                    ? '<span class="sn-tag sn-tag-green">Equipped</span>'
                    : tr.unlocked
                      ? `<button type="button" class="btn btn-green btn-sm" data-sp-equip-track="${escapeHtml(tr.id)}">Equip</button>`
                      : `<button type="button" class="btn btn-outline btn-sm tabular-nums" data-sp-unlock-item="${escapeHtml(tr.unlockId)}" data-sp-unlock-cost="${tr.costCredits}" data-sp-equip-slot="track" data-sp-equip-value="${escapeHtml(tr.id)}" ${prog.labCredits < tr.costCredits ? 'disabled' : ''}>Unlock &#10022; ${tr.costCredits}</button>`
                }
              </div>
            </div>
          `;
            })
            .join('')}
        </div>
      </div>
    `;
  } else {
    panelHtml = `
      <div class="sp-locker-panel" data-sp-locker-panel="badges">
        <div class="kicker" style="margin-bottom: 8px;">Milestone Badges (${unlockedBadgeCount} / ${gam.badges.length} Earned)</div>
        <div class="sp-locker-grid">
          ${gam.badges
            .map(
              (b) => `
            <div class="sp-locker-card ${b.unlocked ? 'is-unlocked' : 'is-locked'}" data-sp-badge-card="${escapeHtml(b.id)}">
              <div class="sp-locker-card-top">
                <div class="sp-badge-medal ${b.unlocked ? 'is-unlocked' : ''}" aria-hidden="true">${escapeHtml(b.icon)}</div>
                <div>
                  <div class="sp-locker-item-title">${escapeHtml(b.title)}</div>
                  <div class="pilot-muted sp-locker-item-desc">${escapeHtml(b.desc)}</div>
                </div>
              </div>
              <div class="sp-locker-card-actions">
                <span class="sn-tag ${b.unlocked ? 'sn-tag-green' : ''}">${b.unlocked ? 'Unlocked' : 'Locked'}</span>
              </div>
            </div>
          `
            )
            .join('')}
        </div>
      </div>
    `;
  }

  return `
    <div class="sp-locker-inner">
      <div class="sp-locker-head">
        <div>
          <span class="kicker is-green">Study-Earned Progression</span>
          <h1 id="sp-locker-title" class="sp-locker-title">Lab Locker &amp; Rewards</h1>
        </div>
        <form method="dialog">
          <button type="submit" class="btn btn-outline btn-sm" autofocus>Close</button>
        </form>
      </div>

      <div class="sp-locker-wallet tabular-nums">
        <div>
          <span class="kicker">Spendable Credits</span>
          <strong class="sp-locker-balance" data-sp-locker-credits>&#10022; ${prog.labCredits} Credits</strong>
        </div>
        <div>
          <span class="kicker">Science Rank</span>
          <strong>Lv.${rank.level} ${escapeHtml(rank.title)} (${rank.lifetimeCredits} lifetime)</strong>
        </div>
        <div>
          <span class="kicker">Lab Shields</span>
          <strong>&#128737; ${prog.streakShields} / 2</strong>
        </div>
      </div>

      ${
        state.lockerNotice
          ? `<p class="pilot-status-msg" role="status" data-tone="${escapeHtml(state.lockerNoticeTone || 'ok')}" data-sp-locker-notice>${escapeHtml(state.lockerNotice)}</p>`
          : ''
      }

      <div class="sn-editorial-tabs" role="tablist" aria-label="Lab Locker categories">
        <button type="button" class="sn-editorial-tab ${tab === 'avatars' ? 'is-active' : ''}" role="tab" aria-selected="${tab === 'avatars' ? 'true' : 'false'}" data-sp-locker-tab="avatars">Avatars</button>
        <button type="button" class="sn-editorial-tab ${tab === 'themes' ? 'is-active' : ''}" role="tab" aria-selected="${tab === 'themes' ? 'true' : 'false'}" data-sp-locker-tab="themes">Themes</button>
        <button type="button" class="sn-editorial-tab ${tab === 'tracks' ? 'is-active' : ''}" role="tab" aria-selected="${tab === 'tracks' ? 'true' : 'false'}" data-sp-locker-tab="tracks">Soundtracks</button>
        <button type="button" class="sn-editorial-tab ${tab === 'badges' ? 'is-active' : ''}" role="tab" aria-selected="${tab === 'badges' ? 'true' : 'false'}" data-sp-locker-tab="badges">Badges (${unlockedBadgeCount}/${gam.badges.length})</button>
      </div>

      ${panelHtml}
    </div>
  `;
}

export function parseControlKeycaps(hint = '') {
  const raw = String(hint || '').trim();
  if (!raw) return ['KEYS'];
  const tokens = raw
    .split(/\s*(?:·|,|\/|\+|\bor\b)\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);
  return tokens.length > 0 ? tokens.slice(0, 4) : [raw];
}

export function computePerGameBestMap(progressDoc) {
  const map = new Map();
  const persisted = progressDoc?.gameStats?.perGameBest;
  if (persisted && typeof persisted === 'object' && !Array.isArray(persisted)) {
    for (const [gid, entry] of Object.entries(persisted)) {
      if (!entry || typeof entry !== 'object') continue;
      map.set(gid, {
        bestScore: Math.max(0, Number(entry.bestScore || 0)),
        runs: Math.max(0, Number(entry.runs || 0)),
        bestStreak: Math.max(0, Number(entry.bestStreak || 0)),
      });
    }
  }
  const runs = Array.isArray(progressDoc?.recentRuns) ? progressDoc.recentRuns : [];
  const runCounts = new Map();
  const runScores = new Map();
  const runStreaks = new Map();
  for (const run of runs) {
    if (!run || run.mode !== 'game') continue;
    const gid = run.gameId || 'quick-drill';
    runCounts.set(gid, (runCounts.get(gid) || 0) + 1);
    runScores.set(gid, Math.max(runScores.get(gid) || 0, Number(run.gameScore || 0)));
    runStreaks.set(gid, Math.max(runStreaks.get(gid) || 0, Number(run.bestStreak || 0)));
  }
  const allGids = new Set([...map.keys(), ...runCounts.keys()]);
  for (const gid of allGids) {
    const prev = map.get(gid) || { bestScore: 0, runs: 0, bestStreak: 0 };
    map.set(gid, {
      bestScore: Math.max(prev.bestScore, runScores.get(gid) || 0),
      runs: Math.max(prev.runs, runCounts.get(gid) || 0),
      bestStreak: Math.max(prev.bestStreak, runStreaks.get(gid) || 0),
    });
  }
  return map;
}

export function pickFeaturedArcadeGame(progressDoc = null, nowMs = Date.now()) {
  const playable = ARCADE_GAMES.filter((g) => g.id !== 'quick-drill');
  if (playable.length === 0) return ARCADE_GAMES[0];
  const runs = Array.isArray(progressDoc?.recentRuns) ? progressDoc.recentRuns : [];
  for (const run of runs) {
    if (run?.mode === 'game' && run.gameId && run.gameId !== 'quick-drill') {
      const match = playable.find((g) => g.id === run.gameId);
      if (match) return match;
    }
  }
  const weekIndex = Math.max(0, Math.floor(Number(nowMs || Date.now()) / (7 * 86_400_000)));
  return playable[weekIndex % playable.length];
}

export function renderEmptyOrLoadingHeader({ io, title, subtitle }) {
  return `
    <div class="sn-page-header">
      <div class="sn-page-header-left">
        <span class="kicker">${io.isSandbox ? 'Student Preview Sandbox · Local Mode' : 'Elements &amp; Compounds'}</span>
        <h1 class="sn-page-title" id="${io.isSandbox ? 'sandbox-practice-heading' : 'student-practice-heading'}">${title}</h1>
        <p class="sn-page-subtitle">${subtitle}</p>
      </div>
    </div>
  `;
}

export function renderPracticeSection({ state, io, snap }) {
  const { summary, readyCount, needsRevisionCount, dueQueueEntries, scLessons, needsRevisionEntries } = snap;
  const accText = summary.science.accuracyPct === null ? '—' : `${summary.science.accuracyPct}%`;
  const activeDaysLabel = `${summary.science.activeDaysCount} ${summary.science.activeDaysCount === 1 ? 'day' : 'days'}`;
  const lessonOptions = (scLessons || [])
    .map(
      (l) =>
        `<option value="${escapeHtml(l.lessonId)}" ${state.plainScope === l.lessonId ? 'selected' : ''}>Lesson ${l.lessonNumber}: ${escapeHtml(l.title)}</option>`
    )
    .join('');

  const queueReasonMeta = (reason) => {
    if (reason === 'lapsed') return { label: 'Lapsed (Missed)', cls: 'sn-tag-maroon' };
    if (reason === 'due') return { label: 'Scheduled Due', cls: 'sn-tag-green' };
    return { label: 'New Ready', cls: '' };
  };

  const missedPreviewList =
    needsRevisionEntries.length > 0
      ? needsRevisionEntries
          .map((entry, idx) => {
            const label = entry.skill?.label || entry.lastPrompt || entry.item.itemId;
            const prefix = entry.lessonNumber ? `L${entry.lessonNumber}` : 'Unit';
            return `${idx + 1}. ${prefix} · ${label}`;
          })
          .join('\n')
      : 'All reviewed items are currently clean.\nMissed questions will queue here automatically.';

  return `
    <div class="sn-page-header">
      <div class="sn-page-header-left">
        <span class="kicker">${io.isSandbox ? 'Student Preview Sandbox · Local Mode' : 'Daily Study Hub · Elements &amp; Compounds'}</span>
        <h1 class="sn-page-title" id="${io.isSandbox ? 'sandbox-practice-heading' : 'student-practice-heading'}">Spaced Practice</h1>
        <p class="sn-page-subtitle">${
          io.isSandbox
            ? 'Exact student study queue, visual stimuli, and fill-in-the-blank grading. Progress stays in this browser only.'
            : 'Due questions return right when you are about to forget them. Both study modes clear your due queue first, then switch to schedule-safe Free Play.'
        }</p>
      </div>
      <div class="sp-header-actions">
        <button type="button" class="btn btn-green" id="sp-start-plain-btn">
          ${readyCount > 0 ? `Start Plain Practice (${Math.min(PLAIN_SESSION_LIMIT, readyCount)}) &rarr;` : 'Start Free Play &rarr;'}
        </button>
      </div>
    </div>

    ${state.error ? `<p class="pilot-status-msg" role="alert" data-tone="error" style="margin-bottom: 18px;">${escapeHtml(state.error)}</p>` : ''}

    <div class="sn-queue-ledger" role="region" aria-label="Spaced practice queue summary">
      <div class="sn-ledger-cell" data-sp-due-count>
        <span class="kicker">Due today</span>
        <strong class="sn-ledger-num sp-kpi-val is-green tabular-nums">${summary.science.dueCount}</strong>
        <span class="sn-ledger-sub">${
          summary.science.unseenCount > 0
            ? `${summary.science.unseenCount} new ready`
            : needsRevisionCount > 0
              ? `${needsRevisionCount} retry pending`
              : summary.science.masteredCount > 0
                ? `${summary.science.masteredCount} mastered`
                : 'Scheduled review'
        }</span>
      </div>
      <div class="sn-ledger-cell">
        <span class="kicker">New ready</span>
        <strong class="sn-ledger-num tabular-nums">${summary.science.unseenCount}</strong>
        <span class="sn-ledger-sub">Unseen cards</span>
      </div>
      <div class="sn-ledger-cell">
        <span class="kicker">Mastered</span>
        <strong class="sn-ledger-num tabular-nums">${summary.science.masteredCount}</strong>
        <span class="sn-ledger-sub">Stable recall</span>
      </div>
      <div class="sn-ledger-cell">
        <span class="kicker">Missed / Lapsed</span>
        <strong class="sn-ledger-num ${needsRevisionCount > 0 ? 'is-maroon' : ''} tabular-nums">${needsRevisionCount}</strong>
        <span class="sn-ledger-sub">Priority repair</span>
      </div>
    </div>

    <div class="sn-separation-banner" role="note" aria-label="Science accuracy separated from arcade game scores">
      <div class="sn-sep-col" data-sp-science-accuracy>
        <span class="kicker is-green">Science Accuracy (Academic Mastery)</span>
        <div class="sn-sep-val-row">
          <strong class="sn-sep-val tabular-nums">${escapeHtml(accText)}</strong>
          <span class="mono sn-sep-ratio tabular-nums">${summary.science.totalCorrect} / ${summary.science.totalAnswered} correct across ${escapeHtml(activeDaysLabel)}</span>
        </div>
        <span class="sn-sep-note">Updates your Success Criteria progress and spaced repetition intervals.</span>
      </div>
      <div class="sn-sep-col" data-sp-game-best>
        <span class="kicker">Arcade High Score (Separate from Mastery)</span>
        <div class="sn-sep-val-row">
          <strong class="sn-sep-val tabular-nums">${summary.game.bestScore} pts</strong>
          <span class="mono sn-sep-ratio tabular-nums">${summary.game.gamesPlayed} ${summary.game.gamesPlayed === 1 ? 'run' : 'runs'} · Best streak ${summary.game.bestStreak}×</span>
        </div>
        <span class="sn-sep-note">Arcade scores track game performance only and never inflate science mastery.</span>
      </div>
    </div>

    <div class="sn-section-head">
      <h2 class="sn-section-title">Choose a Practice Mode</h2>
      <span class="kicker">Study-need-first order</span>
    </div>

    <div class="sn-modes-grid">
      <article class="sn-card sn-card-accent-green">
        <div>
          <div class="sn-card-meta-top">
            <span class="kicker is-green">Recommended</span>
            <span class="sn-meta-inline">Untimed · Calm focus</span>
          </div>
          <h3 class="sn-card-title">Plain Practice</h3>
          <p class="sn-card-desc">Work through due review questions at your own pace with immediate explanations and misconception tips.</p>
        </div>
        <div class="sn-card-controls">
          <label class="kicker" for="sp-plain-scope-select">Queue scope</label>
          <select id="sp-plain-scope-select" class="sn-select-mono">
            <option value="due" ${state.plainScope === 'due' ? 'selected' : ''}>${
              readyCount > 0
                ? `Due &amp; New Queue (${Math.min(PLAIN_SESSION_LIMIT, readyCount)} items)`
                : 'Free Play (All enabled items)'
            }</option>
            ${lessonOptions}
          </select>
          <button type="button" class="btn btn-green" id="sp-start-plain-scoped-btn" style="width: 100%;">
            ${readyCount > 0 ? 'Start Plain Practice &rarr;' : 'Start Free Play &rarr;'}
          </button>
        </div>
      </article>

      <article class="sn-card sn-card-accent-maroon">
        <div>
          <div class="sn-card-meta-top">
            <span class="kicker is-maroon">Repair Queue</span>
            <span class="sn-meta-inline tabular-nums">${needsRevisionCount} ${needsRevisionCount === 1 ? 'item' : 'items'}</span>
          </div>
          <h3 class="sn-card-title">Revise Missed (${needsRevisionCount})</h3>
          <p class="sn-card-desc">Practise recently missed or lapsed items without altering your spaced repetition due dates.</p>
        </div>
        <div class="sn-card-controls">
          <pre class="sn-mono-preview">${escapeHtml(missedPreviewList)}</pre>
          <button
            type="button"
            class="btn btn-outline"
            id="sp-revise-missed-btn"
            style="width: 100%;"
            ${needsRevisionCount === 0 ? 'disabled' : ''}
          >${needsRevisionCount > 0 ? `Revise missed questions (${needsRevisionCount}) &rarr;` : 'No missed items to revise'}</button>
        </div>
      </article>

      <article class="sn-card sn-card-accent-dark">
        <div>
          <div class="sn-card-meta-top">
            <span class="kicker">${ARCADE_GAMES.length} Classic Games</span>
            <span class="sn-meta-inline">Study-need first</span>
          </div>
          <h3 class="sn-card-title">Science Arcade</h3>
          <p class="sn-card-desc">Answer your due science items to power runs across ${ARCADE_GAMES.length} classic arcade games, then seamlessly enter Free Play.</p>
        </div>
        <div class="sn-card-controls">
          <div class="sn-mono-preview tabular-nums">Best Score: ${summary.game.bestScore} pts&#10;Runs logged: ${summary.game.gamesPlayed} · Best streak: ${summary.game.bestStreak}×&#10;Quick Drill, Minesweeper, Tetris +${Math.max(0, ARCADE_GAMES.length - 3)}</div>
          <button type="button" class="btn btn-primary" data-sp-goto-section="arcade" style="width: 100%;">Open Science Arcade &rarr;</button>
        </div>
      </article>
    </div>

    <div class="sn-section-head">
      <h2 class="sn-section-title">Today's Scheduled Queue</h2>
      <span class="kicker">${
        dueQueueEntries.length > 0
          ? `Next ${dueQueueEntries.length} ${dueQueueEntries.length === 1 ? 'item' : 'items'} in priority order`
          : 'All due items caught up'
      }</span>
    </div>

    ${
      dueQueueEntries.length > 0
        ? `<div class="sn-table-wrap">
            <table class="sn-table">
              <thead>
                <tr>
                  <th>Lesson / SC</th>
                  <th>Sub-Skill Concept</th>
                  <th>Queue Reason</th>
                  <th>Interval</th>
                  <th style="text-align: right;">Action</th>
                </tr>
              </thead>
              <tbody>
                ${dueQueueEntries
                  .map((row) => {
                    const rm = queueReasonMeta(row.queueReason);
                    const code = `${row.lessonNumber ? `L${row.lessonNumber}` : 'Unit'}${row.scId ? ` · ${row.scId.toUpperCase()}` : ''}`;
                    const label = row.skill?.label || row.item.prompt || row.item.itemId;
                    return `
                      <tr>
                        <td class="mono" style="font-size: 12px; font-weight: 500; white-space: nowrap;">${escapeHtml(code)}</td>
                        <td>${escapeHtml(label)}</td>
                        <td><span class="sn-tag ${rm.cls}">${escapeHtml(rm.label)}</span></td>
                        <td class="mono" style="font-size: 12px; color: var(--ink-muted); white-space: nowrap;">${escapeHtml(row.intervalLabel)}</td>
                        <td style="text-align: right; white-space: nowrap;">
                          <button
                            type="button"
                            class="text-action"
                            data-sp-practice-sc="${escapeHtml(row.lessonId)}::${escapeHtml(row.scId)}"
                            data-sp-practice-label="${escapeHtml(`${code} · ${label}`)}"
                          >Review &rarr;</button>
                        </td>
                      </tr>
                    `;
                  })
                  .join('')}
              </tbody>
            </table>
          </div>`
        : `<div class="sn-empty-panel">
            <div>
              <h3 style="font-size: 17px; font-weight: 700;">Your scheduled queue is clear.</h3>
              <p class="sn-card-desc" style="margin-top: 4px;">You can still run schedule-safe Free Play or practise a specific Success Criterion in Mastery &amp; Review.</p>
            </div>
            <div style="display: flex; gap: 8px; flex-wrap: wrap;">
              <button type="button" class="btn btn-green btn-sm" data-sp-start-freeplay>Start Free Play &rarr;</button>
              <button type="button" class="btn btn-outline btn-sm" data-sp-goto-section="mastery">Open Mastery &amp; Review</button>
            </div>
          </div>`
    }
  `;
}

export function renderArcadeSection({ state, io, snap }) {
  const { summary, readyCount, perGameBest } = snap;
  const accText = summary.science.accuracyPct === null ? '—' : `${summary.science.accuracyPct}%`;
  const featured = pickFeaturedArcadeGame(snap.progress || state.progress, snap.nowMs || state.nowMs);
  const featuredIdx = Math.max(0, ARCADE_GAMES.findIndex((g) => g.id === featured.id));
  const featuredBest = perGameBest.get(featured.id);
  const featuredKeycaps = parseControlKeycaps(featured.controlsHint);

  return `
    <div class="sn-page-header">
      <div class="sn-page-header-left">
        <span class="kicker">Science Arcade · ${ARCADE_GAMES.length} Study-Powered Games</span>
        <h1 class="sn-page-title" id="${io.isSandbox ? 'sandbox-practice-heading' : 'student-practice-heading'}">Science Arcade</h1>
        <p class="sn-page-subtitle">${
          readyCount > 0
            ? `${readyCount} study-need ${readyCount === 1 ? 'item' : 'items'} cleared first, then random Free Play. Game scores remain strictly separate from Science Accuracy.`
            : 'All due items caught up — every title runs on schedule-safe Free Play without changing your review dates.'
        }</p>
      </div>
      <div class="sp-header-actions">
        <button type="button" class="btn btn-outline btn-sm" data-sp-goto-section="practice">&larr; Back to Plain Practice</button>
      </div>
    </div>

    ${state.error ? `<p class="pilot-status-msg" role="alert" data-tone="error" style="margin-bottom: 18px;">${escapeHtml(state.error)}</p>` : ''}

    <div class="sn-arcade-telemetry" data-sp-arcade-panel>
      <div class="sn-telemetry-group">
        <div class="sn-telemetry-item" data-sp-game-best>
          <span class="kicker">Game Best Score</span>
          <span class="sn-telemetry-val tabular-nums">${summary.game.bestScore} pts</span>
        </div>
        <div class="sn-telemetry-item">
          <span class="kicker">Total Runs</span>
          <span class="sn-telemetry-val tabular-nums">${summary.game.gamesPlayed} ${summary.game.gamesPlayed === 1 ? 'run' : 'runs'}</span>
        </div>
        <div class="sn-telemetry-item">
          <span class="kicker">Best Streak</span>
          <span class="sn-telemetry-val tabular-nums">${summary.game.bestStreak}×</span>
        </div>
      </div>
      <div class="sn-telemetry-group sn-telemetry-divider" data-sp-science-accuracy>
        <div class="sn-telemetry-item">
          <span class="kicker is-green">Science Accuracy (Separate)</span>
          <span class="sn-telemetry-val tabular-nums">${escapeHtml(accText)} (${summary.science.totalCorrect}/${summary.science.totalAnswered})</span>
        </div>
        <span class="meta-line">Game score separate from mastery</span>
      </div>
    </div>

    <div class="sn-arcade-featured">
      <div>
        <div class="sn-card-meta-top" style="margin-bottom: 6px;">
          <span class="sn-tag sn-tag-green">Featured Game</span>
          <span class="kicker">${String(featuredIdx + 1).padStart(2, '0')} / ${String(ARCADE_GAMES.length).padStart(2, '0')} · ${escapeHtml(featured.genre)}</span>
        </div>
        <h2 class="sn-featured-title">${escapeHtml(featured.title)}</h2>
        <p class="sn-card-desc" style="max-width: 56ch;">${escapeHtml(featured.tagline)}</p>
        <div class="sn-featured-meta-row">
          ${featuredKeycaps.map((k) => `<span class="sn-keycap">${escapeHtml(k)}</span>`).join('')}
          <span class="mono sn-meta-inline tabular-nums">${
            featuredBest
              ? `Best: ${featuredBest.bestScore} pts · ${featuredBest.runs} ${featuredBest.runs === 1 ? 'run' : 'runs'}`
              : 'Ready to play'
          }</span>
        </div>
      </div>
      <div class="sn-featured-launch-box">
        <span class="kicker">Active Queue</span>
        <p class="mono sn-meta-inline tabular-nums">${
          readyCount > 0 ? `${readyCount} study-need items first` : 'Schedule-safe Free Play'
        }</p>
        <button
          type="button"
          class="btn btn-green"
          id="sp-featured-game-btn"
          data-sp-featured-game="${escapeHtml(featured.id)}"
          style="width: 100%;"
        >Launch ${escapeHtml(featured.title)} &rarr;</button>
      </div>
    </div>

    <div class="sn-section-head">
      <h2 class="sn-section-title">All ${ARCADE_GAMES.length} Arcade Titles</h2>
      <span class="kicker">Keyboard Controls · Study-Need-First</span>
    </div>

    <div class="sn-catalogue-grid" data-sp-arcade-grid>
      ${ARCADE_GAMES.map((g, idx) => {
        const bestInfo = perGameBest.get(g.id);
        const keys = parseControlKeycaps(g.controlsHint);
        return `
          <article class="sn-catalogue-cell" data-sp-arcade-card="${escapeHtml(g.id)}">
            <div>
              <div class="sn-cat-top">
                <span class="sn-cat-index">${String(idx + 1).padStart(2, '0')}</span>
                <span class="sn-tag">${escapeHtml(g.genre)}</span>
              </div>
              <h3 class="sn-cat-title">${escapeHtml(g.title)}</h3>
              <p class="sn-cat-desc">${escapeHtml(g.tagline)}</p>
              <div class="sn-cat-keys" aria-label="Controls">
                ${keys.map((k) => `<span class="sn-keycap">${escapeHtml(k)}</span>`).join('')}
              </div>
            </div>
            <div class="sn-cat-footer">
              <span class="tabular-nums">${
                bestInfo
                  ? `Best: <strong style="color: var(--ink-obsidian);">${bestInfo.bestScore} pts</strong>`
                  : 'Not played yet'
              }</span>
              <button
                type="button"
                class="text-action"
                ${g.id === 'quick-drill' ? 'id="sp-start-game-btn"' : ''}
                data-sp-launch-game="${escapeHtml(g.id)}"
              >Play &rarr;</button>
            </div>
          </article>
        `;
      }).join('')}
    </div>
  `;
}

export function renderOverview({ state, io, cls, buildSnapshot }) {
  if (!cls) {
    return renderEmptyOrLoadingHeader({
      io,
      title: 'Spaced Practice',
      subtitle: 'Join a class to unlock cross-device spaced practice, the Science Arcade, and Success Criteria mastery tracking.',
    });
  }
  if (state.loading && !state.bank) {
    return renderEmptyOrLoadingHeader({
      io,
      title: 'Spaced Practice',
      subtitle: 'Loading your due review schedule and mastery progress…',
    });
  }
  if (!state.bank?.enabled) {
    return renderEmptyOrLoadingHeader({
      io,
      title: 'Spaced Practice',
      subtitle: `Spaced practice is currently paused for ${escapeHtml(cls.name)}.`,
    });
  }

  const snap = buildSnapshot();
  if (state.section === 'arcade') {
    return renderArcadeSection({ state, io, snap });
  }
  if (state.section === 'mastery') {
    return renderMasterySection({ state, io, snap });
  }
  return renderPracticeSection({ state, io, snap });
}

export function renderActiveSession({ state, io, fallbackOverview }) {
  const sess = state.session;
  if (!sess) return fallbackOverview();
  const current = sess.items[sess.index];
  if (!current) return fallbackOverview();
  const turn = current.turn;
  const isRevision = sess.mode === 'revision';
  const isFreePlayItem = !isRevision && current.queueReason === 'free_play';
  const skillObj = state.bank.microSkills.find((s) => s.skillId === current.item.skillId);
  const reasonBadge = getReasonBadgeMeta({ mode: sess.mode, queueReason: current.queueReason });

  const isDraftPreviewItem = Boolean(
    io.isSandbox && current.item.reviewStatus && current.item.reviewStatus !== 'approved'
  );

  const modeBadgeLabel = isRevision
    ? 'Practice-Only Revision'
    : isFreePlayItem
      ? 'Free Play Practice'
      : 'Plain Practice';

  const counterLabel = isRevision
    ? `Due dates unchanged · ${sess.scienceCorrect}/${sess.scienceAnswered} correct`
    : isFreePlayItem
      ? `Free Play · ${sess.freePlayCorrect}/${sess.freePlayAnswered} correct`
      : `${sess.scienceCorrect}/${sess.scienceAnswered} correct`;

  const continueLabel =
    sess.index + 1 >= sess.items.length
      ? isRevision
        ? 'Finish revision'
        : 'Finish session'
      : 'Next question →';

  const progressDone = sess.feedback ? sess.index + 1 : sess.index;

  return `
    <div class="sp-session-wrap ${isRevision ? 'sp-revision-theme' : ''}" data-sp-active-mode="${escapeHtml(sess.mode)}" data-sp-item-id="${escapeHtml(current.item.itemId)}" data-sp-review-status="${escapeHtml(current.item.reviewStatus || 'approved')}">
      <div class="pilot-header-row">
        <div>
          <div class="pilot-role-row">
            <span class="pilot-badge ${isRevision ? 'pilot-badge-warn' : 'pilot-badge-public'}">${modeBadgeLabel}</span>
            <span class="pilot-badge ${reasonBadge.cls}" data-sp-queue-reason="${escapeHtml(current.queueReason)}">${escapeHtml(reasonBadge.label)}</span>
            <span class="pilot-muted ft-tabular">Item ${sess.index + 1} of ${sess.items.length}</span>
            ${isDraftPreviewItem ? '<span class="sp-sandbox-draft-inline" data-sp-draft-indicator>· Draft (unapproved)</span>' : ''}
          </div>
          <h3 style="margin-top: 6px;">${escapeHtml(skillObj?.label || current.item.skillId)}${sess.focusLabel ? ` <span class="pilot-muted" style="font-weight:400;font-size:0.86rem;">· ${escapeHtml(sess.focusLabel)}</span>` : ''}</h3>
        </div>
        <div class="pilot-btn-row">
          <span class="meta-line mono tabular-nums">${escapeHtml(counterLabel)}</span>
          <button type="button" class="btn btn-outline btn-sm" data-sp-toggle-sfx aria-pressed="${!state.sfxMuted ? 'true' : 'false'}">${state.sfxMuted ? '&#9834; Muted' : '&#9834; Sound On'}</button>
          <button type="button" class="btn btn-outline btn-sm" data-sp-open-pt>Periodic Table</button>
          <button type="button" class="btn btn-outline btn-sm" id="sp-exit-session-btn">${isRevision ? 'End revision' : 'End session'}</button>
        </div>
      </div>

      <div class="sp-session-progress-bar" data-sp-session-progress>
        <span class="sp-session-progress-label tabular-nums" data-sp-session-progress-label>Question ${sess.index + 1} of ${sess.items.length}</span>
        <progress
          class="sp-session-progress"
          value="${progressDone}"
          max="${sess.items.length}"
          aria-label="Session progress"
          aria-valuetext="Question ${sess.index + 1} of ${sess.items.length}"
        ></progress>
      </div>

      ${state.error ? `<p class="pilot-status-msg" role="alert" data-tone="error" style="margin-top: 10px;">${escapeHtml(state.error)}</p>` : ''}
      ${sess.spellingWarning ? `<p class="pilot-status-msg sp-spelling-nudge" role="status" data-tone="warn" style="margin-top: 10px;" data-sp-spelling-nudge>${escapeHtml(sess.spellingWarning)}</p>` : ''}

      ${renderQuestionCardBody({
        turn,
        draftChoice: sess.draftChoice,
        draftText: sess.draftText,
        draftBlanks: sess.draftBlanks,
        feedback: sess.feedback,
        saving: sess.saving,
        continueLabel,
        checkLabel: 'Check answer',
        showRewardLine: false,
      })}
    </div>
  `;
}

export function renderSummary({ state, io, fallbackOverview }) {
  const s = state.lastSummary;
  if (!s) return fallbackOverview();
  const isGame = s.mode === 'game';
  const isRevision = s.mode === 'revision';
  const freePlayAnswered = Number(s.freePlayAnswered || 0);
  const freePlayCorrect = Number(s.freePlayCorrect || 0);
  const isPureFreePlay = !isGame && !isRevision && s.scienceAnswered === 0 && freePlayAnswered > 0;
  const sessionItems = Array.isArray(s.sessionItems) ? s.sessionItems : [];
  const missedEntries = sessionItems.filter((x) => !x.isCorrect);
  const correctEntries = sessionItems.filter((x) => x.isCorrect);
  const orderedEntries = [...missedEntries, ...correctEntries];
  const skillsById = new Map((state.bank?.microSkills || []).map((sk) => [sk.skillId, sk]));

  const delta = s.progressionDelta || {};
  const badgeMap = new Map(MILESTONE_BADGES.map((b) => [b.id, b.title]));
  const rareAvatarMap = new Map(RARE_AVATARS.map((a) => [a.unlockId, a.label]));
  const ledgerItems = [];
  if (delta.dailyGoalJustCompleted) {
    ledgerItems.push({
      tone: 'goal',
      icon: '✓',
      title: 'Daily Study Goal Complete!',
      desc: delta.shieldEarned ? '+40 Lab Credits + 1 Lab Shield earned' : '+40 Lab Credits bonus earned',
    });
  } else if (delta.shieldEarned) {
    ledgerItems.push({
      tone: 'shield',
      icon: '🛡',
      title: 'Lab Shield Earned!',
      desc: 'Protects your study streak across 1 missed day',
    });
  }
  if (Number(delta.repairedCount || 0) > 0) {
    ledgerItems.push({
      tone: 'comeback',
      icon: '↺',
      title: 'Comeback!',
      desc: `${delta.repairedCount} missed/lapsed ${delta.repairedCount === 1 ? 'item' : 'items'} repaired cleanly`,
    });
  }
  const masteredSkills = Array.isArray(delta.newlyMasteredSkillIds) ? delta.newlyMasteredSkillIds : [];
  if (masteredSkills.length > 0) {
    const names = masteredSkills.map((sid) => skillsById.get(sid)?.label || sid).join(', ');
    ledgerItems.push({
      tone: 'mastery',
      icon: '★',
      title: 'Sub-Skill Mastered!',
      desc: `${names} · +25 Lab Credits`,
    });
  }
  const newBadges = Array.isArray(delta.newlyUnlockedBadgeIds) ? delta.newlyUnlockedBadgeIds : [];
  const newAvatars = Array.isArray(delta.newlyUnlockedAvatarIds) ? delta.newlyUnlockedAvatarIds : [];
  if (newBadges.length > 0 || newAvatars.length > 0) {
    const names = [
      ...newBadges.map((id) => badgeMap.get(id) || id),
      ...newAvatars.map((id) => rareAvatarMap.get(id) || id),
    ];
    ledgerItems.push({
      tone: 'badge',
      icon: '◆',
      title: 'New Milestone Unlocked!',
      desc: names.join(' · '),
    });
  }
  const creditsEarned = Math.max(0, Number(delta.creditsEarned || 0));

  const badgeText = isRevision
    ? 'Practice-Only Revision Complete'
    : isGame
      ? `${s.gameTitle || 'Science Game'} Complete`
      : isPureFreePlay
        ? 'Free Play Complete'
        : 'Plain Practice Complete';

  let firstKpiLabel = 'Science Performance';
  let firstKpiVal = '—';
  let firstKpiSub = 'No questions answered';
  if (isRevision) {
    firstKpiLabel = 'Revision Practice';
    firstKpiVal = `${s.sciencePct ?? 0}%`;
    firstKpiSub = `${s.scienceCorrect}/${s.scienceAnswered} correct · Due dates & stats unchanged`;
  } else if (s.scienceAnswered > 0) {
    firstKpiLabel = 'Science Performance';
    firstKpiVal = `${s.sciencePct}%`;
    firstKpiSub = `${s.scienceCorrect}/${s.scienceAnswered} correct · Review dates updated${freePlayAnswered > 0 ? ` · +${freePlayCorrect}/${freePlayAnswered} free play` : ''}`;
  } else if (freePlayAnswered > 0) {
    const freePct = Math.round((freePlayCorrect / freePlayAnswered) * 100);
    firstKpiLabel = 'Free Play Practice';
    firstKpiVal = `${freePct}%`;
    firstKpiSub = `${freePlayCorrect}/${freePlayAnswered} correct · Schedule & stats unchanged`;
  }

  return `
    <div class="pilot-subpanel" data-sp-session-summary="${escapeHtml(s.mode)}">
      <div class="pilot-header-row">
        <div>
          <span class="pilot-badge ${isRevision ? 'pilot-badge-warn' : isGame ? 'pilot-badge-private' : 'pilot-badge-public'}">${escapeHtml(badgeText)}</span>
          <h3 style="margin-top: 8px;">${
            isRevision
              ? 'Practice-only revision complete'
              : io.isSandbox
                ? isGame
                  ? 'Run complete (local sandbox)'
                  : 'Session complete (local sandbox)'
                : isGame
                  ? 'Run complete & synced'
                  : 'Session complete & synced'
          }</h3>
        </div>
        <div class="pilot-btn-row">
          ${
            isRevision && s.revisionSourceIds?.length > 0
              ? `<button type="button" class="btn btn-outline btn-sm" id="sp-summary-revise-again-btn">Revise again (${s.revisionSourceIds.length})</button>`
              : !isRevision && missedEntries.length > 0
                ? `<button type="button" class="btn btn-primary btn-sm" id="sp-summary-revise-missed-btn">Revise missed questions (${missedEntries.length})</button>`
                : ''
          }
          <button type="button" class="btn ${(!isRevision && missedEntries.length > 0) ? 'btn-outline' : 'btn-primary'} btn-sm" id="sp-back-overview-btn">Back to practice hub</button>
        </div>
      </div>

      ${
        creditsEarned > 0 || ledgerItems.length > 0
          ? `<div class="sp-celebrations sp-summary-ledger-wrap" data-sp-celebrations role="status" aria-live="polite">
              ${
                creditsEarned > 0
                  ? `<div class="sp-credits-highlight" data-sp-credits-highlight data-sp-celebration-tone="credits">
                      <div class="sp-credits-highlight-main">
                        <span class="sp-credits-glyph" aria-hidden="true">&#10022;</span>
                        <div class="sp-credits-copy">
                          <strong class="tabular-nums">+${creditsEarned} Lab Credits</strong>
                          <span>Ready to spend in your Lab Locker</span>
                        </div>
                      </div>
                      <button type="button" class="btn btn-outline btn-sm" data-sp-open-locker>Open Lab Locker &rarr;</button>
                    </div>`
                  : ''
              }
              ${
                ledgerItems.length > 0
                  ? `<ul class="sp-achievement-ledger">
                      ${ledgerItems
                        .map(
                          (c) => `
                        <li class="sp-achievement-row is-${escapeHtml(c.tone)}" data-sp-celebration-tone="${escapeHtml(c.tone)}">
                          <span class="sp-achievement-icon is-${escapeHtml(c.tone)}" aria-hidden="true">${escapeHtml(c.icon)}</span>
                          <div class="sp-achievement-copy">
                            <strong>${escapeHtml(c.title)}</strong>
                            <span>${escapeHtml(c.desc)}</span>
                          </div>
                        </li>`
                        )
                        .join('')}
                    </ul>`
                  : ''
              }
            </div>`
          : ''
      }

      <div class="sp-kpi-grid" style="margin-top: 14px;">
        <div class="sp-kpi-card">
          <span class="sp-kpi-label">${escapeHtml(firstKpiLabel)}</span>
          <strong class="sp-kpi-val ft-tabular">${escapeHtml(firstKpiVal)}</strong>
          <span class="pilot-muted">${escapeHtml(firstKpiSub)}</span>
        </div>
        ${
          isGame
            ? `<div class="sp-kpi-card sp-kpi-game">
                <span class="sp-kpi-label">Game Performance (separate)${s.isNewPersonalBest ? ' <span class="pilot-badge pilot-badge-public" data-sp-new-best>New Personal Best!</span>' : ''}</span>
                <strong class="sp-kpi-val ft-tabular">${s.gameScore} pts</strong>
                <span class="pilot-muted">Best streak ${s.bestStreak}× · Bonus +${s.bonusPoints} · Avg ${(s.avgResponseMs / 1000).toFixed(1)}s${s.isNewPersonalBest && s.previousBestScore > 0 ? ` · Up from ${s.previousBestScore} pts` : ''}</span>
              </div>`
            : `<div class="sp-kpi-card">
                <span class="sp-kpi-label">Average pace</span>
                <strong class="sp-kpi-val ft-tabular">${(s.avgResponseMs / 1000).toFixed(1)}s</strong>
                <span class="pilot-muted">${isRevision ? 'Practice-only mode' : 'Untimed retrieval mode'}</span>
              </div>`
        }
      </div>

      ${
        orderedEntries.length > 0
          ? `<section class="sp-summary-review" data-sp-summary-review-list style="margin-top: 18px;" aria-label="Questions reviewed this session">
              <div class="pilot-header-row">
                <div>
                  <h4>Questions Reviewed This Session</h4>
                  <p class="pilot-muted ft-tabular">${missedEntries.length} ${missedEntries.length === 1 ? 'needs revision' : 'need revision'} · ${correctEntries.length} correct</p>
                </div>
              </div>
              <div class="sp-rev-list" style="margin-top: 10px;">
                ${orderedEntries
                  .map((entry, idx) => {
                    const sk = skillsById.get(entry.item.skillId);
                    return `
                      <div class="sp-summary-item-card ${entry.isCorrect ? 'is-correct' : 'is-wrong'}" data-sp-summary-item="${escapeHtml(entry.item.itemId)}" data-sp-summary-correct="${entry.isCorrect ? 'true' : 'false'}">
                        <div class="sp-rev-row-meta" style="margin-bottom: 6px;">
                          <span class="sp-rev-status ${entry.isCorrect ? 'is-correct' : 'is-wrong'}">${entry.isCorrect ? '✓ Correct' : '✗ Incorrect'}</span>
                          <span aria-hidden="true">·</span>
                          <span>${escapeHtml(sk?.label || entry.item.skillId)}</span>
                          ${entry.queueReason === 'free_play' ? '<span class="pilot-badge">Free Play</span>' : ''}
                        </div>
                        ${renderReviewedEntryDetail({
                          studentUid: state.uid,
                          item: entry.item,
                          turn: entry.turn,
                          isCorrect: entry.isCorrect,
                          studentAnswerDisplay: entry.studentAnswerDisplay,
                          expectedDisplay: entry.expectedDisplay,
                          explanation: entry.explanation,
                          misconception: entry.misconception,
                          fieldResults: entry.fieldResults,
                          answerFields: entry.answerFields,
                          responseText: entry.responseText,
                          idSuffix: `sum-${idx}`,
                          showReviseButton: !entry.isCorrect,
                        })}
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            </section>`
          : ''
      }
    </div>
  `;
}
