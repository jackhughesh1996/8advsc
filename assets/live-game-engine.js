/**
 * Live Classroom Games Engine (Pure Logic)
 *
 * Covers:
 *  - 6-char join codes + normalization
 *  - 10 Science avatar presets with crisp inline SVGs
 *  - Question Bank filtering & shuffling feeder (using unified bank + overlays)
 *  - Gold Quest chest rolling, multipliers, Lab Shield, 15s cooldown & atomic steal/swap math
 *  - Authoritative countdown timer calculations & leaderboard ranking
 *  - Post-match analytics aggregation (podium, class accuracy, MVP, hardest questions)
 *  - Procedural Web Audio sound effects (respects mute)
 *  - Self-contained offline ISO-18004 Byte-mode QR code matrix & SVG renderer
 */

import {
  listRegisteredQuestionBankUnits,
  getUnitCanonicalQuestionBank,
  getUnitLessonMetaIndex,
  resolveUnifiedQuestionBank,
  materializeUnifiedItemTurn,
  evaluateUnifiedItemResponse,
} from './question-bank-core.js';
import { renderDaylightAvatarSvg } from './live-game-art.js';
import { RARE_AVATARS } from './gamification-catalog.js';

export const LIVE_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const SHIELD_COOLDOWN_MS = 15_000;
export const MAX_LEADERBOARD_ENTRIES = 60;
export const MAX_FEED_ENTRIES = 12;

export const LIVE_GAME_FORMATS = [
  { id: 'static_mcq', label: 'Multiple Choice' },
  { id: 'short_auto', label: 'Short Answer' },
  { id: 'short_clozes', label: 'Multi-Blank / Cloze' },
  { id: 'parametric_mcq', label: 'Dynamic MCQ' },
  { id: 'parametric_structured', label: 'Dynamic Numeric/Text' },
];

export const LIVE_GAME_FORMAT_IDS = new Set(LIVE_GAME_FORMATS.map((f) => f.id));

export const LIVE_AVATARS = [
  { id: 'atom', label: 'Nucleus Atom', accent: '#1D70F2', bg: '#DCEBFF' },
  { id: 'flask', label: 'Cobalt Flask', accent: '#10B968', bg: '#DFFAF0' },
  { id: 'rocket', label: 'Orbital Craft', accent: '#FF4D5A', bg: '#EFEAFF' },
  { id: 'crystal', label: 'Lattice Gem', accent: '#7C3AED', bg: '#FFF3D1' },
  { id: 'magnet', label: 'Field Magnet', accent: '#FF4D5A', bg: '#FFE6E9' },
  { id: 'lightning', label: 'Ion Spark', accent: '#FFC700', bg: '#E4EEFF' },
  { id: 'flame', label: 'Bunsen Flame', accent: '#FF6B2B', bg: '#FFF0DB' },
  { id: 'planet', label: 'Ringed World', accent: '#10B968', bg: '#E3F8FF' },
  { id: 'shield', label: 'Lab Guard', accent: '#1D70F2', bg: '#E6F9EE' },
  { id: 'prism', label: 'Optic Prism', accent: '#3F37C9', bg: '#FFF7DF' },
  { id: 'battery', label: 'Volt Cell', accent: '#10B968', bg: '#EEF0FF' },
  { id: 'molecule', label: 'H2O Bond', accent: '#FF4D5A', bg: '#FFEAF2' },
  { id: 'dna', label: 'Helix Strand', accent: '#EC4899', bg: '#FDE8F3' },
  { id: 'microscope', label: 'Lab Scope', accent: '#1D70F2', bg: '#E3FAF8' },
];

export const RARE_LIVE_AVATARS = RARE_AVATARS.map((av) => ({
  id: av.id,
  label: av.label,
  accent: av.accent,
  bg: av.bg,
  rare: true,
}));

export const ALL_LIVE_AVATARS = [...LIVE_AVATARS, ...RARE_LIVE_AVATARS];

export function getLiveAvatar(avatarId) {
  return ALL_LIVE_AVATARS.find((a) => a.id === avatarId) || LIVE_AVATARS[0];
}

export function computeLiveBlitzScore({ sciencePoints = 0, rawArcadeScore = 0 } = {}) {
  const sci = Math.max(0, Math.round(Number(sciencePoints) || 0));
  const raw = Math.max(sci, Math.round(Number(rawArcadeScore) || 0));
  const gameBonusCap = Math.round(sci * 0.3);
  const rawSkillPortion = Math.round((raw - sci) * 0.35);
  return sci + Math.min(gameBonusCap, Math.max(0, rawSkillPortion));
}

export function renderLiveAvatarSvg(avatarId, { size = 34, className = '' } = {}) {
  const av = getLiveAvatar(avatarId);
  return renderDaylightAvatarSvg(av.id, { size, className, label: av.label });
}

export function generateLiveJoinCode(length = 6, rng = Math.random) {
  const n = Math.max(4, Math.min(12, Number(length || 6)));
  let out = '';
  for (let i = 0; i < n; i += 1) {
    const idx = Math.floor(rng() * LIVE_CODE_ALPHABET.length) % LIVE_CODE_ALPHABET.length;
    out += LIVE_CODE_ALPHABET[idx];
  }
  return out;
}

export function normalizeLiveJoinCode(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 12);
}

export function listAvailableLiveUnits() {
  return listRegisteredQuestionBankUnits();
}

export function getLiveUnitLessons(unitId = 'elements-and-compounds') {
  const lessonIndex = getUnitLessonMetaIndex(unitId);
  return Object.values(lessonIndex)
    .filter((l) => l && l.lessonId)
    .sort((a, b) => Number(a.lessonNumber || 0) - Number(b.lessonNumber || 0));
}

export function resolveFilteredLivePool({
  unitId = 'elements-and-compounds',
  lessonIds = [],
  tiers = [1, 2, 3],
  kinds = [...LIVE_GAME_FORMAT_IDS],
  approvedOverlays = null,
} = {}) {
  const resolved = resolveUnifiedQuestionBank({
    unitId,
    approvedOverlays,
    includeUnapproved: false,
  });
  const canonical = getUnitCanonicalQuestionBank(unitId);
  const lessonFilter =
    Array.isArray(lessonIds) && lessonIds.length > 0 ? new Set(lessonIds.map(String)) : null;
  const tierFilter =
    Array.isArray(tiers) && tiers.length > 0 ? new Set(tiers.map((t) => Number(t))) : null;
  const kindFilter =
    Array.isArray(kinds) && kinds.length > 0
      ? new Set(kinds.filter((k) => LIVE_GAME_FORMAT_IDS.has(k)))
      : LIVE_GAME_FORMAT_IDS;

  const items = (resolved.items || []).filter((item) => {
    if (!item || item.kind === 'written_synthesis') return false;
    if (!LIVE_GAME_FORMAT_IDS.has(item.kind)) return false;
    if (!kindFilter.has(item.kind)) return false;
    if (lessonFilter && !lessonFilter.has(item.lessonId)) return false;
    if (tierFilter && !tierFilter.has(Number(item.tier || 1))) return false;
    return true;
  });

  const skillsById = new Map(
    ((resolved.microSkills || canonical?.microSkills) || []).map((s) => [s.skillId, s])
  );
  const itemsById = new Map(items.map((it) => [it.itemId, it]));

  return {
    unitId: resolved.unitId || unitId,
    unitTitle: resolved.unitTitle || unitId,
    bank: resolved,
    items,
    itemsById,
    skillsById,
  };
}

function shuffleWithRng(arr, rng = Math.random) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Shuffled-bag feeder compatible with createQuestionTerminalModal & createArcadeHost.
 */
export function createLiveQuestionFeeder({
  bank,
  items = [],
  studentUid = 'student',
  runId = 'live',
  rng = Math.random,
} = {}) {
  const pool = Array.isArray(items) ? items.filter(Boolean) : [];
  let bag = [];
  let lastItemId = null;
  let drawSeq = 0;

  function refillBag() {
    if (pool.length === 0) return [];
    const shuffled = shuffleWithRng(pool, rng);
    if (pool.length > 1 && lastItemId && shuffled[0]?.itemId === lastItemId) {
      const swapIdx = 1 + Math.floor(rng() * (shuffled.length - 1));
      [shuffled[0], shuffled[swapIdx]] = [shuffled[swapIdx], shuffled[0]];
    }
    return shuffled;
  }

  function next({ excludeItemIds = null } = {}) {
    if (pool.length === 0) return null;
    const excludeSet = excludeItemIds instanceof Set ? excludeItemIds : null;
    if (bag.length === 0) bag = refillBag();

    let picked = bag.shift();
    if (excludeSet && excludeSet.has(picked?.itemId) && pool.length > excludeSet.size) {
      const altIdx = bag.findIndex((it) => !excludeSet.has(it.itemId));
      if (altIdx >= 0) {
        const [alt] = bag.splice(altIdx, 1);
        bag.push(picked);
        picked = alt;
      }
    }
    if (!picked) return null;

    lastItemId = picked.itemId;
    drawSeq += 1;
    const dayKey = new Date().toISOString().slice(0, 10);
    const seedSalt = `live_${runId}_${drawSeq}`;
    const turn = materializeUnifiedItemTurn({
      item: picked,
      studentUid: studentUid || 'student',
      reviewNumber: drawSeq,
      dayKey,
      seedSalt,
    });

    return {
      item: picked,
      card: null,
      queueReason: 'free_play',
      affectsSchedule: false,
      reviewNumber: drawSeq,
      dayKey,
      seedSalt,
      turn,
    };
  }

  function evaluate({ turn, response }) {
    return evaluateUnifiedItemResponse({
      turn,
      response,
      bank,
    });
  }

  function getQueueStatus() {
    return {
      totalEligible: pool.length,
      lapseCount: 0,
      dueCount: 0,
      newCount: 0,
      remainingStudyNeed: 0,
      isFreePlay: true,
    };
  }

  return {
    next,
    evaluate,
    getQueueStatus,
    getPoolSize: () => pool.length,
  };
}

const GOLD_CHEST_WEIGHTS = [
  { kind: 'gold', amount: 35, label: '+35 Gold', sub: 'Alloy Cache', tone: 'gold', weight: 18 },
  { kind: 'gold', amount: 65, label: '+65 Gold', sub: 'Elemental Vault', tone: 'gold', weight: 18 },
  { kind: 'gold', amount: 110, label: '+110 Gold', sub: 'Noble Ingot', tone: 'gold', weight: 10 },
  { kind: 'gold', amount: 175, label: '+175 Gold', sub: 'Jackpot Isotope!', tone: 'gold', weight: 5 },
  { kind: 'multiplier', factor: 1.5, label: '×1.5 Gold', sub: 'Catalyst Surge', tone: 'boost', weight: 10 },
  { kind: 'multiplier', factor: 2, label: 'Double Gold (×2)', sub: 'Chain Reaction', tone: 'boost', weight: 7 },
  { kind: 'multiplier', factor: 3, label: 'Triple Gold (×3)', sub: 'Nuclear Jackpot!', tone: 'boost', weight: 3 },
  { kind: 'shield', count: 1, label: 'Lab Shield', sub: 'Blocks next heist', tone: 'shield', weight: 10 },
  { kind: 'steal', pct: 20, label: 'Steal 20%', sub: 'Pick a classmate', tone: 'heist', weight: 7 },
  { kind: 'steal', pct: 35, label: 'Steal 35%', sub: 'Major Raid', tone: 'heist', weight: 4 },
  { kind: 'swap', pct: 0, label: 'Swap Vaults!', sub: 'Trade gold totals', tone: 'swap', weight: 4 },
  { kind: 'fizzle', pct: 10, label: 'Lose 10%', sub: 'Lab Fizzle', tone: 'hazard', weight: 4 },
];

function pickWeightedChest(rng = Math.random, { excludeKinds = new Set() } = {}) {
  const candidates = GOLD_CHEST_WEIGHTS.filter((c) => !excludeKinds.has(c.kind));
  const list = candidates.length > 0 ? candidates : GOLD_CHEST_WEIGHTS;
  const totalWeight = list.reduce((sum, item) => sum + item.weight, 0);
  let cursor = rng() * totalWeight;
  for (const item of list) {
    cursor -= item.weight;
    if (cursor <= 0) {
      return { ...item };
    }
  }
  return { ...list[0] };
}

export function rollGoldQuestChests(rng = Math.random) {
  const chests = [];
  for (let i = 0; i < 3; i += 1) {
    const chest = pickWeightedChest(rng);
    chests.push({ index: i, ...chest });
  }
  // Ensure at least one chest is constructive (never 3 fizzles)
  if (chests.every((c) => c.kind === 'fizzle')) {
    chests[1] = { index: 1, ...pickWeightedChest(rng, { excludeKinds: new Set(['fizzle']) }) };
  }
  return chests;
}

export function applySoloChestEffect({ chest, currentGold = 0, currentShields = 0 } = {}) {
  const gold = Math.max(0, Math.round(Number(currentGold || 0)));
  const shields = Math.max(0, Math.round(Number(currentShields || 0)));
  if (!chest || !chest.kind) {
    return { nextGold: gold, nextShields: shields, deltaGold: 0, requiresTarget: false, summary: 'Nothing happened.' };
  }
  if (chest.kind === 'gold') {
    const add = Math.max(0, Math.round(Number(chest.amount || 35)));
    return {
      nextGold: gold + add,
      nextShields: shields,
      deltaGold: add,
      requiresTarget: false,
      summary: `Found +${add} Gold!`,
    };
  }
  if (chest.kind === 'multiplier') {
    const factor = Number(chest.factor || 1.5);
    const baseGold = Math.max(20, gold);
    const boosted = Math.max(gold + 25, Math.round(baseGold * factor));
    return {
      nextGold: boosted,
      nextShields: shields,
      deltaGold: boosted - gold,
      requiresTarget: false,
      summary: `Vault surged ×${factor} (+${boosted - gold} Gold)!`,
    };
  }
  if (chest.kind === 'shield') {
    const nextShields = Math.min(20, shields + Math.max(1, Number(chest.count || 1)));
    const bonus = 15;
    return {
      nextGold: gold + bonus,
      nextShields,
      deltaGold: bonus,
      requiresTarget: false,
      summary: `Equipped a Lab Shield (+${bonus} Gold)!`,
    };
  }
  if (chest.kind === 'fizzle') {
    const loss = Math.min(gold, Math.round(gold * (Number(chest.pct || 10) / 100)));
    return {
      nextGold: Math.max(0, gold - loss),
      nextShields: shields,
      deltaGold: -loss,
      requiresTarget: false,
      summary: loss > 0 ? `Lab Fizzle! Lost ${loss} Gold.` : 'Lab Fizzle! Vault was empty.',
    };
  }
  if (chest.kind === 'steal' || chest.kind === 'swap') {
    return {
      nextGold: gold,
      nextShields: shields,
      deltaGold: 0,
      requiresTarget: true,
      actionType: chest.kind,
      pct: Number(chest.pct || 0),
      summary:
        chest.kind === 'swap'
          ? 'Choose a classmate to swap vaults with!'
          : `Choose a classmate to steal ${Number(chest.pct || 20)}% of their gold!`,
    };
  }
  return { nextGold: gold, nextShields: shields, deltaGold: 0, requiresTarget: false, summary: 'Chest opened.' };
}

export function computeVaultAdjustment({
  actionType = 'steal',
  pct = 20,
  actorPlayer,
  targetPlayer,
  nowMs = Date.now(),
  cooldownMs = SHIELD_COOLDOWN_MS,
} = {}) {
  if (!targetPlayer || targetPlayer.kicked) {
    return {
      status: 'skipped',
      reason: targetPlayer?.kicked ? 'kicked' : 'missing',
      blockedBy: targetPlayer?.kicked ? 'kicked' : 'missing',
      actorDelta: 0,
      targetDelta: 0,
      resolvedAmount: 0,
      consumeTargetShield: false,
      nextShieldedUntilMs: Number(targetPlayer?.shieldedUntilMs || 0),
    };
  }

  const targetShields = Number(targetPlayer.shieldCount || 0);
  const shieldedUntilMs = Number(targetPlayer.shieldedUntilMs || 0);
  if (targetShields > 0 || shieldedUntilMs > nowMs) {
    return {
      status: 'blocked',
      reason: 'shield',
      blockedBy: 'shield',
      actorDelta: 0,
      targetDelta: 0,
      resolvedAmount: 0,
      consumeTargetShield: targetShields > 0,
      nextShieldedUntilMs: Math.max(shieldedUntilMs, nowMs + cooldownMs),
    };
  }

  const lastStolenFromMs = Number(targetPlayer.lastStolenFromMs || 0);
  if (lastStolenFromMs > 0 && nowMs - lastStolenFromMs < cooldownMs) {
    return {
      status: 'blocked',
      reason: 'cooldown',
      blockedBy: 'cooldown',
      actorDelta: 0,
      targetDelta: 0,
      resolvedAmount: 0,
      consumeTargetShield: false,
      nextShieldedUntilMs: shieldedUntilMs,
    };
  }

  const actorGold = Math.max(0, Math.round(Number(actorPlayer?.gold || 0)));
  const targetGold = Math.max(0, Math.round(Number(targetPlayer?.gold || 0)));

  if (actionType === 'swap') {
    const actorDelta = targetGold - actorGold;
    const targetDelta = actorGold - targetGold;
    return {
      status: 'applied',
      reason: 'none',
      blockedBy: 'none',
      actorDelta,
      targetDelta,
      resolvedAmount: Math.abs(actorDelta),
      consumeTargetShield: false,
      nextShieldedUntilMs: nowMs + cooldownMs,
    };
  }

  const cleanPct = Math.max(1, Math.min(100, Math.round(Number(pct || 20))));
  const stolen = Math.max(0, Math.min(targetGold, Math.round(targetGold * (cleanPct / 100))));
  return {
    status: 'applied',
    reason: 'none',
    blockedBy: 'none',
    actorDelta: stolen,
    targetDelta: -stolen,
    resolvedAmount: stolen,
    consumeTargetShield: false,
    nextShieldedUntilMs: nowMs + cooldownMs,
  };
}

export function buildLeaderboardSnapshot({ mode = 'gold-quest', players = [] } = {}) {
  const isBlitz = mode === 'arcade-blitz';
  const active = (Array.isArray(players) ? players : []).filter((p) => p && !p.kicked);
  const sorted = [...active].sort((a, b) => {
    const aPrimary = isBlitz ? Number(a.arcadeScore || 0) : Number(a.gold || 0);
    const bPrimary = isBlitz ? Number(b.arcadeScore || 0) : Number(b.gold || 0);
    if (bPrimary !== aPrimary) return bPrimary - aPrimary;
    if (Number(b.correctCount || 0) !== Number(a.correctCount || 0)) {
      return Number(b.correctCount || 0) - Number(a.correctCount || 0);
    }
    if (Number(b.bestStreak || 0) !== Number(a.bestStreak || 0)) {
      return Number(b.bestStreak || 0) - Number(a.bestStreak || 0);
    }
    return String(a.displayName || '').localeCompare(String(b.displayName || ''));
  });

  return sorted.slice(0, MAX_LEADERBOARD_ENTRIES).map((p, idx) => ({
    rank: idx + 1,
    uid: String(p.studentUid || p.uid || ''),
    displayName: String(p.displayName || 'Student').slice(0, 120),
    avatarId: String(p.avatarId || 'atom'),
    gold: Math.max(0, Math.round(Number(p.gold || 0))),
    arcadeScore: Math.max(0, Math.round(Number(p.arcadeScore || 0))),
    correctCount: Math.max(0, Math.round(Number(p.correctCount || 0))),
    answeredCount: Math.max(0, Math.round(Number(p.answeredCount || 0))),
    streak: Math.max(0, Math.round(Number(p.streak || 0))),
    bestStreak: Math.max(0, Math.round(Number(p.bestStreak || 0))),
    shieldCount: Math.max(0, Math.round(Number(p.shieldCount || 0))),
    shieldedUntilMs: Math.max(0, Math.round(Number(p.shieldedUntilMs || 0))),
    lastStolenFromMs: Math.max(0, Math.round(Number(p.lastStolenFromMs || 0))),
    selectedArcadeGameId: String(p.selectedArcadeGameId || ''),
  }));
}

export function timestampToMs(val) {
  if (val == null) return null;
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val instanceof Date && Number.isFinite(val.getTime())) return val.getTime();
  if (typeof val.toMillis === 'function') {
    const ms = val.toMillis();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof val.toDate === 'function') {
    const ms = val.toDate().getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof val.__ts === 'number' && Number.isFinite(val.__ts)) return val.__ts;
  if (typeof val.seconds === 'number' && Number.isFinite(val.seconds)) {
    return val.seconds * 1000 + Math.floor(Number(val.nanoseconds || 0) / 1e6);
  }
  return null;
}

export function computeLiveRemainingMs(game, nowMs = Date.now()) {
  if (!game) return 0;
  const durationMs = Math.max(30, Number(game.durationSec || 180)) * 1000;
  if (game.status === 'lobby') return durationMs;
  if (game.status === 'ended') return 0;
  const startMs = timestampToMs(game.startedAt);
  if (startMs === null) return durationMs;
  const pausedAccumMs = Math.max(0, Number(game.pausedAccumMs || 0));
  const effectiveNowMs =
    game.status === 'paused' ? (timestampToMs(game.pausedAt) ?? nowMs) : nowMs;
  const elapsedMs = Math.max(0, effectiveNowMs - startMs - pausedAccumMs);
  return Math.max(0, durationMs - elapsedMs);
}

export function formatClockMs(ms) {
  const totalSec = Math.max(0, Math.ceil(Number(ms || 0) / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function computeLiveGameReport({
  game,
  players = [],
  itemsById = new Map(),
  skillsById = new Map(),
} = {}) {
  const mode = game?.mode === 'arcade-blitz' ? 'arcade-blitz' : 'gold-quest';
  const itemLookup =
    itemsById instanceof Map ? itemsById : new Map(Object.entries(itemsById || {}));
  const skillLookup =
    skillsById instanceof Map ? skillsById : new Map(Object.entries(skillsById || {}));

  const ranked = buildLeaderboardSnapshot({ mode, players });
  const standings = ranked.map((entry) => {
    const accuracyPct =
      entry.answeredCount > 0
        ? Math.round((entry.correctCount / entry.answeredCount) * 100)
        : null;
    return {
      ...entry,
      primaryScore: mode === 'arcade-blitz' ? entry.arcadeScore : entry.gold,
      accuracyPct,
    };
  });

  const totalAnswered = standings.reduce((s, p) => s + p.answeredCount, 0);
  const totalCorrect = standings.reduce((s, p) => s + p.correctCount, 0);
  const classAccuracyPct =
    totalAnswered > 0 ? Math.round((totalCorrect / totalAnswered) * 100) : null;

  const accuracyMvp =
    [...standings]
      .filter((p) => p.answeredCount > 0)
      .sort(
        (a, b) =>
          (b.accuracyPct ?? 0) - (a.accuracyPct ?? 0) ||
          b.correctCount - a.correctCount ||
          b.primaryScore - a.primaryScore
      )[0] || null;

  const topStreakPlayer =
    [...standings]
      .filter((p) => p.bestStreak > 0)
      .sort((a, b) => b.bestStreak - a.bestStreak || b.primaryScore - a.primaryScore)[0] ||
    null;

  const itemAgg = new Map();
  for (const player of players || []) {
    const outcomes =
      player?.itemOutcomes && typeof player.itemOutcomes === 'object' ? player.itemOutcomes : {};
    for (const [itemId, stats] of Object.entries(outcomes)) {
      const att = Math.max(0, Math.round(Number(stats?.attempts || 0)));
      const cor = Math.max(0, Math.min(att, Math.round(Number(stats?.correct || 0))));
      if (att <= 0) continue;
      if (!itemAgg.has(itemId)) {
        itemAgg.set(itemId, { itemId, attempts: 0, correct: 0 });
      }
      const bucket = itemAgg.get(itemId);
      bucket.attempts += att;
      bucket.correct += cor;
    }
  }

  const hardestQuestions = [...itemAgg.values()]
    .map((bucket) => {
      const item = itemLookup.get(bucket.itemId) || null;
      const skill = item?.skillId ? skillLookup.get(item.skillId) || null : null;
      const accuracyPct = Math.round((bucket.correct / bucket.attempts) * 100);
      return {
        itemId: bucket.itemId,
        attempts: bucket.attempts,
        correct: bucket.correct,
        accuracyPct,
        prompt: item?.prompt || skill?.label || bucket.itemId,
        kind: item?.kind || 'static_mcq',
        tier: Number(item?.tier || 1),
        lessonId: item?.lessonId || '',
        scId: item?.scId || '',
        skillId: item?.skillId || '',
        skillLabel: skill?.label || item?.skillId || '',
        stimulus: item?.stimulus || null,
        explanation: item?.explanation || '',
        item,
      };
    })
    .sort((a, b) => a.accuracyPct - b.accuracyPct || b.attempts - a.attempts);

  return {
    mode,
    playerCount: standings.length,
    podium: standings.slice(0, 3),
    standings,
    totalAnswered,
    totalCorrect,
    classAccuracyPct,
    accuracyMvp,
    topStreakPlayer,
    hardestQuestions,
  };
}

let liveAudioCtx = null;

function playTone(ctx, freq, type, duration, delay = 0, vol = 0.12, slideTo = null) {
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(vol, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playLiveSfx(kind = 'correct', muted = false) {
  if (muted || typeof window === 'undefined') return;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  try {
    if (!liveAudioCtx) liveAudioCtx = new Ctx();
    if (liveAudioCtx.state === 'suspended') {
      liveAudioCtx.resume().catch(() => {});
    }
    if (kind === 'click') {
      playTone(liveAudioCtx, 520, 'triangle', 0.07, 0, 0.09, 680);
    } else if (kind === 'join') {
      playTone(liveAudioCtx, 523.25, 'triangle', 0.11, 0, 0.1);
      playTone(liveAudioCtx, 783.99, 'triangle', 0.16, 0.07, 0.11);
    } else if (kind === 'correct') {
      playTone(liveAudioCtx, 523.25, 'triangle', 0.12, 0, 0.12);
      playTone(liveAudioCtx, 659.25, 'triangle', 0.12, 0.08, 0.12);
      playTone(liveAudioCtx, 783.99, 'triangle', 0.14, 0.16, 0.12);
      playTone(liveAudioCtx, 1046.5, 'sine', 0.28, 0.24, 0.13);
    } else if (kind === 'wrong') {
      playTone(liveAudioCtx, 250, 'sawtooth', 0.14, 0, 0.07, 190);
      playTone(liveAudioCtx, 190, 'sawtooth', 0.2, 0.12, 0.07, 140);
    } else if (kind === 'rattle') {
      playTone(liveAudioCtx, 280, 'square', 0.04, 0, 0.05);
      playTone(liveAudioCtx, 330, 'square', 0.04, 0.07, 0.05);
      playTone(liveAudioCtx, 290, 'square', 0.04, 0.14, 0.05);
    } else if (kind === 'chest' || kind === 'chestOpen') {
      [587.33, 739.99, 880, 1174.66, 1479.98].forEach((f, idx) => {
        playTone(liveAudioCtx, f, 'triangle', 0.22, idx * 0.055, 0.11);
      });
    } else if (kind === 'steal' || kind === 'heist') {
      playTone(liveAudioCtx, 680, 'sawtooth', 0.14, 0, 0.06, 340);
      playTone(liveAudioCtx, 480, 'triangle', 0.18, 0.1, 0.09, 760);
    } else if (kind === 'shield') {
      playTone(liveAudioCtx, 440, 'triangle', 0.14, 0, 0.1);
      playTone(liveAudioCtx, 554.37, 'triangle', 0.14, 0.07, 0.1);
      playTone(liveAudioCtx, 659.25, 'sine', 0.22, 0.14, 0.11);
    } else if (kind === 'match_start') {
      playTone(liveAudioCtx, 523.25, 'triangle', 0.11, 0, 0.11);
      playTone(liveAudioCtx, 659.25, 'triangle', 0.11, 0.08, 0.11);
      playTone(liveAudioCtx, 783.99, 'triangle', 0.12, 0.16, 0.12);
      playTone(liveAudioCtx, 1046.5, 'sine', 0.24, 0.24, 0.13);
    } else if (kind === 'countdown_tick') {
      playTone(liveAudioCtx, 660, 'triangle', 0.06, 0, 0.08);
    } else if (kind === 'countdown_urgent') {
      playTone(liveAudioCtx, 880, 'square', 0.08, 0, 0.075, 987.77);
    } else if (kind === 'final_buzzer') {
      playTone(liveAudioCtx, 392, 'sawtooth', 0.18, 0, 0.085, 311.13);
      playTone(liveAudioCtx, 261.63, 'sawtooth', 0.36, 0.16, 0.09, 196);
    } else if (kind === 'podium' || kind === 'victory') {
      const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
      const times = [0, 0.11, 0.22, 0.34, 0.52, 0.64];
      const durs = [0.11, 0.11, 0.11, 0.16, 0.11, 0.44];
      notes.forEach((n, idx) => playTone(liveAudioCtx, n, 'triangle', durs[idx], times[idx], 0.12));
    } else {
      playTone(liveAudioCtx, 523.25, 'triangle', 0.14, 0, 0.1);
    }
  } catch {
    // Audio playback is strictly best-effort
  }
}

/* ============================================================================
 * Offline ISO-18004 Byte-Mode QR Code Matrix & SVG Renderer (Versions 1..8, ECC-L)
 * ============================================================================ */

const QR_VERSIONS_L = [
  null,
  { size: 21, dataCodewords: 19, ecCodewords: 7, blocks: [19], align: [] },
  { size: 25, dataCodewords: 34, ecCodewords: 10, blocks: [34], align: [6, 18] },
  { size: 29, dataCodewords: 55, ecCodewords: 15, blocks: [55], align: [6, 22] },
  { size: 33, dataCodewords: 80, ecCodewords: 20, blocks: [80], align: [6, 26] },
  { size: 37, dataCodewords: 108, ecCodewords: 26, blocks: [108], align: [6, 30] },
  { size: 41, dataCodewords: 136, ecCodewords: 18, blocks: [68, 68], align: [6, 34] },
  { size: 45, dataCodewords: 156, ecCodewords: 20, blocks: [78, 78], align: [6, 22, 38] },
  { size: 49, dataCodewords: 194, ecCodewords: 24, blocks: [97, 97], align: [6, 24, 42] },
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i += 1) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEc(data, ecLen) {
  const gen = rsGeneratorPoly(ecLen);
  const res = new Array(data.length + ecLen).fill(0);
  for (let i = 0; i < data.length; i += 1) res[i] = data[i];
  for (let i = 0; i < data.length; i += 1) {
    const coef = res[i];
    if (coef !== 0) {
      for (let j = 1; j < gen.length; j += 1) {
        res[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return res.slice(data.length);
}

function encodeQrCodewords(bytes, spec) {
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i -= 1) {
      bits.push((val >>> i) & 1);
    }
  };
  // Byte mode indicator (0100) + 8-bit char count
  pushBits(0b0100, 4);
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);

  const capBits = spec.dataCodewords * 8;
  const termLen = Math.min(4, Math.max(0, capBits - bits.length));
  pushBits(0, termLen);
  while (bits.length % 8 !== 0) bits.push(0);

  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (bits.length < capBits) {
    pushBits(padBytes[padIdx % 2], 8);
    padIdx += 1;
  }

  const data = [];
  for (let i = 0; i < bits.length; i += 8) {
    let v = 0;
    for (let b = 0; b < 8; b += 1) v = (v << 1) | bits[i + b];
    data.push(v);
  }

  const blocks = [];
  const ecBlocks = [];
  let offset = 0;
  for (const bLen of spec.blocks) {
    const slice = data.slice(offset, offset + bLen);
    offset += bLen;
    blocks.push(slice);
    ecBlocks.push(rsComputeEc(slice, spec.ecCodewords));
  }

  const out = [];
  const maxBlockLen = Math.max(...blocks.map((b) => b.length));
  for (let i = 0; i < maxBlockLen; i += 1) {
    for (const blk of blocks) {
      if (i < blk.length) out.push(blk[i]);
    }
  }
  for (let i = 0; i < spec.ecCodewords; i += 1) {
    for (const ec of ecBlocks) {
      out.push(ec[i]);
    }
  }
  return out;
}

function setQrFunctionModule(modules, isFunction, r, c, dark) {
  const n = modules.length;
  if (r < 0 || c < 0 || r >= n || c >= n) return;
  modules[r][c] = dark ? 1 : 0;
  isFunction[r][c] = true;
}

function drawFinderPattern(modules, isFunction, top, left) {
  for (let dr = -1; dr <= 7; dr += 1) {
    for (let dc = -1; dc <= 7; dc += 1) {
      const dist = Math.max(Math.abs(dr - 3), Math.abs(dc - 3));
      const dark = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6 && (dist === 3 || dist <= 1);
      setQrFunctionModule(modules, isFunction, top + dr, left + dc, dark);
    }
  }
}

function drawAlignmentPattern(modules, isFunction, cr, cc) {
  for (let dr = -2; dr <= 2; dr += 1) {
    for (let dc = -2; dc <= 2; dc += 1) {
      const dist = Math.max(Math.abs(dr), Math.abs(dc));
      setQrFunctionModule(modules, isFunction, cr + dr, cc + dc, dist !== 1);
    }
  }
}

function drawFormatBits(modules, isFunction, mask) {
  const n = modules.length;
  // ECC level L = 01 (bits: 01 << 3 | mask)
  let data = (0b01 << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i += 1) {
    rem = (rem << 1) ^ (((rem >>> 9) & 1) * 0x537);
  }
  const bits = ((data << 10) | rem) ^ 0x5412;

  for (let i = 0; i <= 5; i += 1) setQrFunctionModule(modules, isFunction, 8, i, ((bits >>> i) & 1) === 1);
  setQrFunctionModule(modules, isFunction, 8, 7, ((bits >>> 6) & 1) === 1);
  setQrFunctionModule(modules, isFunction, 8, 8, ((bits >>> 7) & 1) === 1);
  setQrFunctionModule(modules, isFunction, 7, 8, ((bits >>> 8) & 1) === 1);
  for (let i = 9; i < 15; i += 1) setQrFunctionModule(modules, isFunction, 14 - i, 8, ((bits >>> i) & 1) === 1);

  for (let i = 0; i < 8; i += 1) setQrFunctionModule(modules, isFunction, n - 1 - i, 8, ((bits >>> i) & 1) === 1);
  for (let i = 8; i < 15; i += 1) setQrFunctionModule(modules, isFunction, 8, n - 15 + i, ((bits >>> i) & 1) === 1);
  setQrFunctionModule(modules, isFunction, 8, n - 8, true);
}

function drawVersionBits(modules, isFunction, version) {
  if (version < 7) return;
  const n = modules.length;
  let rem = version;
  for (let i = 0; i < 12; i += 1) {
    rem = (rem << 1) ^ (((rem >>> 11) & 1) * 0x1f25);
  }
  const bits = (version << 12) | rem;
  for (let i = 0; i < 18; i += 1) {
    const bit = ((bits >>> i) & 1) === 1;
    const a = n - 11 + (i % 3);
    const b = Math.floor(i / 3);
    setQrFunctionModule(modules, isFunction, a, b, bit);
    setQrFunctionModule(modules, isFunction, b, a, bit);
  }
}

function maskBit(mask, r, c) {
  switch (mask) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
  }
}

function qrPenalty(modules) {
  const n = modules.length;
  let penalty = 0;
  // Rule 1: runs of 5+ same color
  for (let r = 0; r < n; r += 1) {
    let runH = 1;
    let runV = 1;
    for (let c = 1; c < n; c += 1) {
      if (modules[r][c] === modules[r][c - 1]) runH += 1;
      else {
        if (runH >= 5) penalty += 3 + (runH - 5);
        runH = 1;
      }
      if (modules[c][r] === modules[c - 1][r]) runV += 1;
      else {
        if (runV >= 5) penalty += 3 + (runV - 5);
        runV = 1;
      }
    }
    if (runH >= 5) penalty += 3 + (runH - 5);
    if (runV >= 5) penalty += 3 + (runV - 5);
  }
  // Rule 2: 2x2 blocks
  for (let r = 0; r < n - 1; r += 1) {
    for (let c = 0; c < n - 1; c += 1) {
      const v = modules[r][c];
      if (v === modules[r][c + 1] && v === modules[r + 1][c] && v === modules[r + 1][c + 1]) {
        penalty += 3;
      }
    }
  }
  return penalty;
}

export function buildQrMatrix(payload) {
  const encoder = new TextEncoder();
  const rawBytes = encoder.encode(String(payload || ''));
  let version = 1;
  while (version < QR_VERSIONS_L.length) {
    const spec = QR_VERSIONS_L[version];
    if (rawBytes.length + 2 <= spec.dataCodewords) break;
    version += 1;
  }
  const resolvedVersion = Math.min(version, QR_VERSIONS_L.length - 1);
  const spec = QR_VERSIONS_L[resolvedVersion];
  const bytes = rawBytes.slice(0, Math.max(0, spec.dataCodewords - 2));
  const size = spec.size;
  const codewords = encodeQrCodewords(bytes, spec);

  const baseModules = Array.from({ length: size }, () => new Array(size).fill(0));
  const isFunction = Array.from({ length: size }, () => new Array(size).fill(false));

  drawFinderPattern(baseModules, isFunction, 0, 0);
  drawFinderPattern(baseModules, isFunction, 0, size - 7);
  drawFinderPattern(baseModules, isFunction, size - 7, 0);

  for (let i = 8; i < size - 8; i += 1) {
    const dark = i % 2 === 0;
    setQrFunctionModule(baseModules, isFunction, 6, i, dark);
    setQrFunctionModule(baseModules, isFunction, i, 6, dark);
  }

  for (const r of spec.align) {
    for (const c of spec.align) {
      if (
        (r === 6 && c === 6) ||
        (r === 6 && c === size - 7) ||
        (r === size - 7 && c === 6)
      ) {
        continue;
      }
      drawAlignmentPattern(baseModules, isFunction, r, c);
    }
  }

  drawFormatBits(baseModules, isFunction, 0);
  drawVersionBits(baseModules, isFunction, resolvedVersion);

  // Place data bits in zig-zag order
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert += 1) {
      const upward = ((right + 1) & 2) === 0;
      const r = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j += 1) {
        const c = right - j;
        if (!isFunction[r][c]) {
          let bit = 0;
          if (bitIdx < totalBits) {
            bit = (codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
            bitIdx += 1;
          }
          baseModules[r][c] = bit;
        }
      }
    }
  }

  let bestMask = 0;
  let bestScore = Infinity;
  let bestMatrix = null;

  for (let mask = 0; mask < 8; mask += 1) {
    const candidate = baseModules.map((row) => [...row]);
    const fnCopy = isFunction.map((row) => [...row]);
    drawFormatBits(candidate, fnCopy, mask);
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        if (!isFunction[r][c] && maskBit(mask, r, c)) {
          candidate[r][c] ^= 1;
        }
      }
    }
    const score = qrPenalty(candidate);
    if (score < bestScore) {
      bestScore = score;
      bestMask = mask;
      bestMatrix = candidate;
    }
  }

  return {
    version: resolvedVersion,
    size,
    mask: bestMask,
    matrix: bestMatrix,
  };
}

export function renderJoinQrSvg(payload, { sizePx = 196, quiet = 3, label = 'Live Game Join QR Code' } = {}) {
  const { size, matrix } = buildQrMatrix(payload);
  const total = size + quiet * 2;
  const parts = [];
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (matrix[r][c]) {
        parts.push(`M${c + quiet},${r + quiet}h1v1h-1z`);
      }
    }
  }
  return `<svg class="lg-qr-svg" width="${sizePx}" height="${sizePx}" viewBox="0 0 ${total} ${total}" role="img" aria-label="${label}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="#ffffff"/><path d="${parts.join('')}" fill="#0f172a"/></svg>`;
}
