/**
 * Phase 3 Gamification Catalog (Pure Data + Deterministic Evaluator)
 *
 * Node-import safe (zero DOM / browser dependencies):
 *  - 6 Rare Unlockable Avatars (milestone OR Lab Credit unlock)
 *  - 4 Arcade Visual Themes (CSS palette overrides on .sp-arcade-shell)
 *  - 14 Bonus Chiptune Soundtrack Options (Game Default + all 13 music-tracks.js keys)
 *  - 10 Milestone Badges + Student Chemistry Ranks
 */

import { computePracticeActivityHeatmap } from './practice-heatmap.js';
import { sanitizeProgression } from './spaced-practice-engine.js';

export const RARE_AVATARS = [
  {
    id: 'radioactive',
    unlockId: 'avatar:radioactive',
    label: 'Radioactive Core',
    accent: '#10B968',
    bg: '#E4FFE8',
    costCredits: 120,
    milestoneLessonNumber: 4,
    milestoneDesc: 'Master Lesson 4 or unlock for 120 Credits',
  },
  {
    id: 'supernova',
    unlockId: 'avatar:supernova',
    label: 'Supernova Burst',
    accent: '#FF6B2B',
    bg: '#FFF0D6',
    costCredits: 140,
    milestoneLessonNumber: 3,
    milestoneDesc: 'Master Lesson 3 or unlock for 140 Credits',
  },
  {
    id: 'gold-atom',
    unlockId: 'avatar:gold-atom',
    label: 'Gold Atom',
    accent: '#EAB308',
    bg: '#FEF9C3',
    costCredits: 150,
    milestoneDailyGoals: 5,
    milestoneDesc: 'Complete 5 Daily Goals or unlock for 150 Credits',
  },
  {
    id: 'fusion-star',
    unlockId: 'avatar:fusion-star',
    label: 'Fusion Star',
    accent: '#3F37C9',
    bg: '#EDE9FE',
    costCredits: 160,
    milestoneLessonNumber: 5,
    milestoneDesc: 'Master Lesson 5 or unlock for 160 Credits',
  },
  {
    id: 'crystal-crown',
    unlockId: 'avatar:crystal-crown',
    label: 'Crystal Crown',
    accent: '#06B6D4',
    bg: '#CFFAFE',
    costCredits: 180,
    milestoneLessonNumber: 6,
    milestoneDesc: 'Master Lesson 6 or unlock for 180 Credits',
  },
  {
    id: 'quantum-cat',
    unlockId: 'avatar:quantum-cat',
    label: 'Quantum Cat',
    accent: '#EC4899',
    bg: '#FCE7F3',
    costCredits: 200,
    milestoneStreakDays: 7,
    milestoneDesc: 'Reach a 7-day streak or unlock for 200 Credits',
  },
];

export const ARCADE_THEMES = [
  {
    id: 'default',
    unlockId: 'theme:default',
    label: 'Obsidian Lab',
    desc: 'Classic dark slate cabinet framing every Science Arcade game.',
    costCredits: 0,
    swatches: ['#0d131c', '#10b968', '#fbbf24'],
  },
  {
    id: 'synthwave',
    unlockId: 'theme:synthwave',
    label: 'Neon Synthwave',
    desc: 'Midnight ultraviolet topbar with cyber magenta & electric cyan trim.',
    costCredits: 60,
    swatches: ['#180c2e', '#f43f5e', '#38bdf8'],
  },
  {
    id: 'aurora',
    unlockId: 'theme:aurora',
    label: 'Aurora Borealis',
    desc: 'Deep polar teal arena with glowing emerald & glacial mint highlights.',
    costCredits: 80,
    swatches: ['#071a1e', '#10b981', '#22d3ee'],
  },
  {
    id: 'solar-gold',
    unlockId: 'theme:solar-gold',
    label: 'Solar Gold',
    desc: 'Championship bronze-and-gold studio chrome for high-streak runs.',
    costCredits: 100,
    swatches: ['#1c1406', '#fbbf24', '#fb923c'],
  },
];

export const BONUS_ARCADE_TRACKS = [
  {
    id: '',
    unlockId: 'track:default',
    label: 'Game Default',
    composer: 'Original Per-Game Pairing',
    costCredits: 0,
  },
  {
    id: 'mountain-king',
    unlockId: 'track:mountain-king',
    label: 'Hall of the Mountain King',
    composer: 'Edvard Grieg',
    costCredits: 40,
  },
  {
    id: 'drunken-sailor',
    unlockId: 'track:drunken-sailor',
    label: 'Drunken Sailor',
    composer: 'Traditional Sea Shanty',
    costCredits: 40,
  },
  {
    id: 'vivaldi_winter_mvt1',
    unlockId: 'track:vivaldi_winter_mvt1',
    label: 'Winter (Allegro non molto)',
    composer: 'Antonio Vivaldi',
    costCredits: 50,
  },
  {
    id: 'turkish-march',
    unlockId: 'track:turkish-march',
    label: 'Rondo Alla Turca',
    composer: 'W. A. Mozart',
    costCredits: 50,
  },
  {
    id: 'mars-bringer-of-war',
    unlockId: 'track:mars-bringer-of-war',
    label: 'Mars, Bringer of War',
    composer: 'Gustav Holst',
    costCredits: 60,
  },
  {
    id: 'danse-macabre',
    unlockId: 'track:danse-macabre',
    label: 'Danse Macabre',
    composer: 'Camille Saint-Saëns',
    costCredits: 45,
  },
  {
    id: 'bach-badinerie',
    unlockId: 'track:bach-badinerie',
    label: 'Badinerie (Suite No. 2)',
    composer: 'J. S. Bach',
    costCredits: 45,
  },
  {
    id: 'bizet-toreador-song',
    unlockId: 'track:bizet-toreador-song',
    label: 'Toreador Song (Carmen)',
    composer: 'Georges Bizet',
    costCredits: 50,
  },
  {
    id: 'maple-leaf-rag',
    unlockId: 'track:maple-leaf-rag',
    label: 'Maple Leaf Rag',
    composer: 'Scott Joplin',
    costCredits: 50,
  },
  {
    id: 'vivaldi-spring',
    unlockId: 'track:vivaldi-spring',
    label: 'Spring (Allegro)',
    composer: 'Antonio Vivaldi',
    costCredits: 45,
  },
  {
    id: 'korobeiniki',
    unlockId: 'track:korobeiniki',
    label: 'Korobeiniki (Tetris Theme)',
    composer: 'Traditional Russian Folk',
    costCredits: 55,
  },
  {
    id: 'can-can-blitz',
    unlockId: 'track:can-can-blitz',
    label: 'Infernal Galop (Can-Can)',
    composer: 'Jacques Offenbach',
    costCredits: 55,
  },
  {
    id: 'ode-to-joy',
    unlockId: 'track:ode-to-joy',
    label: 'Ode to Joy (Symphony No. 9)',
    composer: 'Ludwig van Beethoven',
    costCredits: 60,
  },
];

export const MILESTONE_BADGES = [
  {
    id: 'badge:first-review',
    icon: '⚗',
    title: 'First Spark',
    desc: 'Complete your very first science review card.',
  },
  {
    id: 'badge:first-mastery',
    icon: '★',
    title: 'First Mastery',
    desc: 'Advance any Success Criterion sub-skill to Mastered.',
  },
  {
    id: 'badge:daily-goal-1',
    icon: '◎',
    title: 'Daily Finisher',
    desc: 'Complete an 8-question Daily Study Goal.',
  },
  {
    id: 'badge:daily-goal-5',
    icon: '◈',
    title: 'Daily Goal ×5',
    desc: 'Complete your 8-question Daily Study Goal on 5 days.',
  },
  {
    id: 'badge:streak-3',
    icon: '▲',
    title: '3-Day Momentum',
    desc: 'Build a 3-day study streak in Melbourne time.',
  },
  {
    id: 'badge:streak-7',
    icon: '◆',
    title: '7-Day Streak',
    desc: 'Maintain a 7-day study streak (with or without Lab Shields).',
  },
  {
    id: 'badge:comeback-kid',
    icon: '↺',
    title: 'Comeback Kid',
    desc: 'Repair 5 previously missed/lapsed cards back to correct recall.',
  },
  {
    id: 'badge:lesson-ace',
    icon: '✦',
    title: 'Lesson Ace',
    desc: 'Master every sub-skill in a full published lesson.',
  },
  {
    id: 'badge:arcade-explorer',
    icon: '▣',
    title: 'Arcade Explorer',
    desc: 'Play 4 different Science Arcade titles.',
  },
  {
    id: 'badge:element-alchemist',
    icon: '⚛',
    title: 'Element Alchemist',
    desc: 'Master 12 sub-skills or reach 500 Lifetime Lab Credits.',
  },
];

const STUDENT_RANKS = [
  { level: 1, title: 'Lab Apprentice', minCredits: 0 },
  { level: 2, title: 'Element Scout', minCredits: 100 },
  { level: 3, title: 'Reaction Builder', minCredits: 250 },
  { level: 4, title: 'Bond Architect', minCredits: 500 },
  { level: 5, title: 'Isotope Specialist', minCredits: 900 },
  { level: 6, title: 'Master Alchemist', minCredits: 1500 },
];

export function getStudentRank(lifetimeCredits = 0) {
  const pts = Math.max(0, Math.round(Number(lifetimeCredits || 0)));
  let current = STUDENT_RANKS[0];
  let next = STUDENT_RANKS[1] || null;
  for (let i = 0; i < STUDENT_RANKS.length; i += 1) {
    if (pts >= STUDENT_RANKS[i].minCredits) {
      current = STUDENT_RANKS[i];
      next = STUDENT_RANKS[i + 1] || null;
    }
  }
  const span = next ? Math.max(1, next.minCredits - current.minCredits) : 1;
  const progressPct = next ? Math.min(100, Math.round(((pts - current.minCredits) / span) * 100)) : 100;
  return {
    level: current.level,
    title: current.title,
    lifetimeCredits: pts,
    minCredits: current.minCredits,
    nextLevelCredits: next ? next.minCredits : null,
    progressPct,
  };
}

export function evaluateGamificationState({
  progressDoc = null,
  scLessons = [],
  heatmap = null,
  nowMs = Date.now(),
} = {}) {
  const prog = sanitizeProgression(progressDoc?.progression);
  const resolvedHeatmap = heatmap || computePracticeActivityHeatmap({ progressDoc, nowMs, days: 21 });
  const persistedSet = new Set(prog.unlockedIds);

  const cards = progressDoc?.cards && typeof progressDoc.cards === 'object' ? progressDoc.cards : {};
  const totalAnswered = Number(progressDoc?.scienceStats?.totalAnswered || 0);
  const dailyGoalDays = Number(prog.dailyGoalDays || 0);
  const streakDays = Number(resolvedHeatmap?.streakDays || 0);

  let masteredSubSkills = 0;
  let totalSubSkills = 0;
  const masteredLessonNumbers = new Set();
  for (const lesson of Array.isArray(scLessons) ? scLessons : []) {
    const lTot = Number(lesson?.totalSubSkills || 0);
    const lMast = Number(lesson?.masteredSubSkills || 0);
    totalSubSkills += lTot;
    masteredSubSkills += lMast;
    if (lTot > 0 && lMast === lTot && lesson.lessonNumber != null) {
      masteredLessonNumbers.add(Number(lesson.lessonNumber));
    }
  }

  let repairedLapses = 0;
  for (const c of Object.values(cards)) {
    if (c && c.lastCorrect === true && Number(c.lapses || 0) > 0) {
      repairedLapses += Number(c.lapses || 0);
    }
  }

  const distinctGameIds = new Set();
  const perGameBest = progressDoc?.gameStats?.perGameBest;
  if (perGameBest && typeof perGameBest === 'object') {
    for (const [gid, meta] of Object.entries(perGameBest)) {
      if (Number(meta?.runs || 0) > 0) distinctGameIds.add(gid);
    }
  }
  for (const r of Array.isArray(progressDoc?.recentRuns) ? progressDoc.recentRuns : []) {
    if (r?.mode === 'game' && r.gameId) distinctGameIds.add(r.gameId);
  }

  const earnedMilestoneSet = new Set();
  const checkAndRecord = (id, cond) => {
    if (cond) earnedMilestoneSet.add(id);
    return persistedSet.has(id) || Boolean(cond);
  };

  const badgeConditions = {
    'badge:first-review': totalAnswered >= 1,
    'badge:first-mastery': masteredSubSkills >= 1,
    'badge:daily-goal-1': dailyGoalDays >= 1 || resolvedHeatmap.dailyGoalMet,
    'badge:daily-goal-5': dailyGoalDays >= 5,
    'badge:streak-3': streakDays >= 3,
    'badge:streak-7': streakDays >= 7,
    'badge:comeback-kid': repairedLapses >= 5,
    'badge:lesson-ace': masteredLessonNumbers.size >= 1,
    'badge:arcade-explorer': distinctGameIds.size >= 4,
    'badge:element-alchemist': masteredSubSkills >= 12 || prog.lifetimeCredits >= 500,
  };

  const badges = MILESTONE_BADGES.map((b) => {
    const metNow = Boolean(badgeConditions[b.id]);
    const unlocked = checkAndRecord(b.id, metNow);
    return {
      ...b,
      unlocked,
      newlyEarned: metNow && !persistedSet.has(b.id),
    };
  });

  const avatars = RARE_AVATARS.map((av) => {
    let metByMilestone = false;
    if (av.milestoneLessonNumber != null) {
      metByMilestone = masteredLessonNumbers.has(av.milestoneLessonNumber);
    } else if (av.milestoneDailyGoals != null) {
      metByMilestone = dailyGoalDays >= av.milestoneDailyGoals;
    } else if (av.milestoneStreakDays != null) {
      metByMilestone = streakDays >= av.milestoneStreakDays;
    }
    const unlocked = checkAndRecord(av.unlockId, metByMilestone);
    return {
      ...av,
      unlocked,
      unlockedByMilestone: metByMilestone,
      equipped: prog.equippedAvatarId === av.id,
    };
  });

  const themes = ARCADE_THEMES.map((th) => {
    const unlocked = th.costCredits === 0 || persistedSet.has(th.unlockId);
    return {
      ...th,
      unlocked,
      equipped: prog.equippedThemeId === th.id,
    };
  });

  const tracks = BONUS_ARCADE_TRACKS.map((tr) => {
    const unlocked = tr.costCredits === 0 || persistedSet.has(tr.unlockId);
    return {
      ...tr,
      unlocked,
      equipped: prog.equippedTrackId === tr.id,
    };
  });

  return {
    progression: prog,
    rank: getStudentRank(prog.lifetimeCredits),
    heatmap: resolvedHeatmap,
    masteredSubSkills,
    totalSubSkills,
    masteredLessonNumbers: [...masteredLessonNumbers],
    badges,
    avatars,
    themes,
    tracks,
    earnedMilestoneIds: [...earnedMilestoneSet],
  };
}
