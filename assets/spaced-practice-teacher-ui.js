/**
 * Phase 5: Teacher Spaced Practice Dashboard & Class Bank Configuration
 *
 * Explicitly separates Science Performance (accuracy, plain vs. game science %, mastered/due
 * counts, weakest skills, misconceptions) from Game Performance (game runs, high score,
 * combo streak, response speed).
 */

import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import {
  createSharedPracticeBank,
  resolveClassPracticeBank,
  summarizeStudentPractice,
  computeScProgression,
} from './spaced-practice-engine.js';
import {
  getPracticeNowMs,
  loadClassPracticeConfig,
  saveClassPracticeConfig,
  listClassPracticeProgress,
} from './spaced-practice-service.js';
import { loadUnitApprovedBankOverlays } from './question-bank-service.js';

export function createTeacherSpacedPracticeController() {
  let mountEl = null;
  let loadToken = 0;

  const state = {
    uid: null,
    classObj: null,
    rosterMemberships: [],
    loading: false,
    savingConfig: false,
    statusMsg: '',
    statusTone: 'neutral',
    showConfig: false,
    selectedStudentUid: null,
    nowMs: Date.now(),
    config: null,
    approvedOverlays: null,
    bank: createSharedPracticeBank(),
    progressRows: [],
    onPreviewAsStudent: null,
  };

  function destroy() {
    loadToken += 1;
    mountEl = null;
  }

  async function refresh() {
    if (!state.classObj?.id || !state.uid) return;
    const token = ++loadToken;
    state.loading = true;
    state.statusMsg = '';
    render();
    try {
      const [nowMs, config, rows, approvedOverlays] = await Promise.all([
        getPracticeNowMs(state.uid),
        loadClassPracticeConfig(state.classObj.id),
        listClassPracticeProgress(state.classObj.id),
        loadUnitApprovedBankOverlays('elements-and-compounds'),
      ]);
      if (token !== loadToken) return;
      state.nowMs = nowMs;
      state.config = config;
      state.approvedOverlays = approvedOverlays;
      state.bank = resolveClassPracticeBank(config, { approvedOverlays });
      state.progressRows = rows;
      state.loading = false;
      render();
    } catch (err) {
      if (token !== loadToken) return;
      state.loading = false;
      state.statusMsg = err?.message || 'Could not load class spaced practice analytics.';
      state.statusTone = 'error';
      render();
    }
  }

  function mount({ mountEl: el, uid, classObj, rosterMemberships, onPreviewAsStudent }) {
    mountEl = el;
    state.onPreviewAsStudent = typeof onPreviewAsStudent === 'function' ? onPreviewAsStudent : null;
    if (!mountEl) return;
    const classChanged = state.classObj?.id !== classObj?.id;
    state.uid = uid;
    state.classObj = classObj || null;
    state.rosterMemberships = Array.isArray(rosterMemberships) ? rosterMemberships : [];
    if (classChanged) {
      state.selectedStudentUid = null;
      state.showConfig = false;
      state.config = null;
      state.progressRows = [];
      refresh();
    } else {
      render();
    }
  }

  function buildStudentSummaries() {
    const activeRoster = state.rosterMemberships.filter((m) => m.status === 'active');
    const byUid = new Map(state.progressRows.map((row) => [row.studentUid || row.id, row]));

    const entries = activeRoster.map((m) => {
      const progressDoc = byUid.get(m.studentUid) || null;
      const summary = summarizeStudentPractice({
        bank: state.bank,
        progressDoc,
        nowMs: state.nowMs,
      });
      return {
        studentUid: m.studentUid,
        displayName: m.displayName || progressDoc?.displayName || m.studentEmail,
        studentEmail: m.studentEmail || '',
        progressDoc,
        summary,
      };
    });

    // Include any progress doc whose student is not currently in activeRoster (labelled archived)
    const rosterSet = new Set(activeRoster.map((m) => m.studentUid));
    for (const row of state.progressRows) {
      const uid = row.studentUid || row.id;
      if (!rosterSet.has(uid)) {
        entries.push({
          studentUid: uid,
          displayName: `${row.displayName || 'Student'} (inactive)`,
          studentEmail: '',
          progressDoc: row,
          summary: summarizeStudentPractice({
            bank: state.bank,
            progressDoc: row,
            nowMs: state.nowMs,
          }),
        });
      }
    }

    return entries;
  }

  function renderConfigPanel() {
    const shared = createSharedPracticeBank({ approvedOverlays: state.approvedOverlays });
    const enabledSet = new Set(state.bank.enabledSkillIds || []);
    const customItems = Array.isArray(state.config?.customItems) ? state.config.customItems : [];

    return `
      <div class="pilot-subpanel" style="margin-top: 14px;" data-sp-config-panel>
        <h3>Class Practice Bank Settings</h3>
        <form class="pilot-form" id="sp-config-form" style="margin-top: 10px;">
          <label class="sp-checkbox-row">
            <input type="checkbox" name="enabled" ${state.bank.enabled ? 'checked' : ''} />
            <span>Enable Spaced Practice &amp; Science Arcade for ${escapeHtml(state.classObj.name)}</span>
          </label>
          <fieldset class="sp-skill-fieldset">
            <legend>Enabled sub-skills (${enabledSet.size}/${shared.microSkills.length})</legend>
            <div class="sp-skill-check-grid">
              ${shared.microSkills
                .map(
                  (sk) => `
                <label class="sp-checkbox-row">
                  <input type="checkbox" name="skillId" value="${escapeHtml(sk.skillId)}" ${enabledSet.has(sk.skillId) ? 'checked' : ''} />
                  <span><strong class="ft-tabular">${escapeHtml(sk.lessonRef)}${sk.scId ? ` ${escapeHtml(sk.scId.toUpperCase())}` : ''}</strong> · ${escapeHtml(sk.label)}</span>
                </label>`
                )
                .join('')}
            </div>
          </fieldset>
          <div class="pilot-btn-row">
            <button type="submit" class="pilot-btn pilot-btn-primary pilot-btn-sm" ${state.savingConfig ? 'disabled' : ''}>
              ${state.savingConfig ? 'Saving…' : 'Save bank settings'}
            </button>
          </div>
        </form>

        <form class="pilot-form" id="sp-add-custom-item-form" style="margin-top: 16px; padding-top: 14px; border-top: 1px solid var(--border-hairline);">
          <h4>Add custom MCQ to class bank (${customItems.length}/40)</h4>
          <div class="pilot-two-col">
            <div class="pilot-field">
              <label for="sp-custom-skill">Micro-skill</label>
              <select id="sp-custom-skill" name="skillId">
                ${shared.microSkills
                  .map((sk) => `<option value="${escapeHtml(sk.skillId)}">${escapeHtml(sk.lessonRef)}: ${escapeHtml(sk.label)}</option>`)
                  .join('')}
              </select>
            </div>
            <div class="pilot-field">
              <label for="sp-custom-prompt">Question prompt</label>
              <input id="sp-custom-prompt" name="prompt" type="text" required maxlength="800" placeholder="e.g. Which particle determines an element's atomic number?" />
            </div>
          </div>
          <div class="pilot-two-col">
            <div class="pilot-field">
              <label for="sp-custom-opt0">Correct option</label>
              <input id="sp-custom-opt0" name="opt0" type="text" required maxlength="240" placeholder="Proton" />
            </div>
            <div class="pilot-field">
              <label for="sp-custom-opt1">Distractor option</label>
              <input id="sp-custom-opt1" name="opt1" type="text" required maxlength="240" placeholder="Neutron" />
            </div>
          </div>
          <button type="submit" class="pilot-btn pilot-btn-sm" ${state.savingConfig ? 'disabled' : ''}>Add question to class bank</button>
        </form>
      </div>
    `;
  }

  function renderStudentDetail(entry) {
    if (!entry) return '';
    const { science, game, recentRuns } = entry.summary;
    const scProgression = computeScProgression({
      bank: state.bank,
      progressDoc: entry.progressDoc,
      nowMs: state.nowMs,
    });
    return `
      <div class="pilot-subpanel" style="margin-top: 14px;" data-sp-student-detail="${escapeHtml(entry.studentUid)}">
        <div class="pilot-header-row">
          <div>
            <h4>${escapeHtml(entry.displayName)} — Science vs. Game Breakdown</h4>
            <p class="pilot-muted">Plain science accuracy: ${science.plainAccuracyPct === null ? '—' : `${science.plainAccuracyPct}% (${science.plainCorrect}/${science.plainAnswered})`} · Game science accuracy: ${science.gameScienceAccuracyPct === null ? '—' : `${science.gameScienceAccuracyPct}% (${science.gameCorrect}/${science.gameAnswered})`} · Best game score: ${game.bestScore} pts</p>
          </div>
          <button type="button" class="pilot-btn pilot-btn-sm" id="sp-close-detail-btn">Close detail</button>
        </div>

        <div class="pilot-two-col" style="margin-top: 12px;">
          <div>
            <strong>Science Mastery by Success Criterion &amp; Sub-Skill</strong>
            <div class="sp-teacher-sc-breakdown" style="margin-top: 6px;">
              ${
                scProgression.length > 0
                  ? scProgression
                      .map(
                        (lesson) => `
                      <div class="sp-teacher-lesson-block">
                        <div class="sp-teacher-lesson-head ft-tabular">
                          <strong>L${lesson.lessonNumber} · ${escapeHtml(lesson.title)}</strong>
                          <span class="pilot-muted">${lesson.masteredSubSkills}/${lesson.totalSubSkills} mastered</span>
                        </div>
                        <ul class="ft-skill-breakdown-list">
                          ${lesson.criteria
                            .flatMap((sc) =>
                              sc.subSkills.map(
                                (sk) => `
                              <li>
                                <div>
                                  <span>${escapeHtml(sk.label)}</span>
                                  <small class="pilot-muted ft-tabular">${escapeHtml(sc.scId.toUpperCase())} (Level ${sc.attainedLevel}/${sc.maxLevel}) · L${sk.level} · <span class="sp-stage-text is-${escapeHtml(sk.stage)}">${escapeHtml(sk.stageLabel)}</span></small>
                                </div>
                                <span class="ft-tabular">${sk.attempts > 0 ? `${sk.correct}/${sk.attempts} (${sk.accuracyPct}%)` : 'Not started'}</span>
                              </li>`
                              )
                            )
                            .join('')}
                        </ul>
                      </div>`
                      )
                      .join('')
                  : '<p class="pilot-muted">No enabled sub-skills yet.</p>'
              }
            </div>
          </div>
          <div>
            <strong>Recent Sessions (Plain vs. Game)</strong>
            ${
              recentRuns.length > 0
                ? `<ul class="pilot-list" style="margin-top: 6px;">
                    ${recentRuns
                      .slice(0, 6)
                      .map((r) => {
                        const sciAns = Number(r.scienceAnswered || 0);
                        const sciCor = Number(r.scienceCorrect || 0);
                        const freeAns = Number(r.freePlayAnswered || 0);
                        const freeCor = Number(r.freePlayCorrect || 0);
                        const pct = sciAns > 0 ? Math.round((sciCor / sciAns) * 100) : 0;
                        const sciText =
                          sciAns > 0
                            ? `Science: ${sciCor}/${sciAns} (${pct}%)${freeAns > 0 ? ` · +${freeAns} free play` : ''}`
                            : `Free Play: ${freeCor}/${freeAns} (schedule unchanged)`;
                        const badgeText =
                          r.mode === 'game' ? `Game: ${r.gameTitle || 'Isotope Surge'}` : 'Plain Practice';
                        return `
                          <li class="pilot-row">
                            <div class="pilot-row-main">
                              <span class="pilot-badge ${r.mode === 'game' ? 'pilot-badge-private' : 'pilot-badge-public'}">${escapeHtml(badgeText)}</span>
                              <span class="pilot-muted">${escapeHtml(sciText)}</span>
                            </div>
                            <span class="ft-tabular pilot-muted">${r.mode === 'game' ? `${r.gameScore} pts · ${r.bestStreak}×` : `${(Number(r.avgResponseMs || 0) / 1000).toFixed(1)}s avg`}</span>
                          </li>`;
                      })
                      .join('')}
                  </ul>`
                : '<p class="pilot-muted" style="margin-top: 6px;">No completed sessions recorded yet.</p>'
            }
          </div>
        </div>
      </div>
    `;
  }

  function render() {
    if (!mountEl || !state.classObj) return;
    const entries = buildStudentSummaries();

    let classSciCorrect = 0;
    let classSciTotal = 0;
    let classDueTotal = 0;
    let totalGamesPlayed = 0;
    let topGameScore = 0;

    for (const e of entries) {
      classSciCorrect += e.summary.science.totalCorrect;
      classSciTotal += e.summary.science.totalAnswered;
      classDueTotal += e.summary.science.dueCount;
      totalGamesPlayed += e.summary.game.gamesPlayed;
      topGameScore = Math.max(topGameScore, e.summary.game.bestScore);
    }

    const classSciPct = classSciTotal > 0 ? Math.round((classSciCorrect / classSciTotal) * 100) : null;
    const selectedEntry = entries.find((e) => e.studentUid === state.selectedStudentUid) || null;

    mountEl.innerHTML = `
      <div data-teacher-spaced-practice>
        <div class="pilot-header-row">
          <div>
            <p class="course-eyebrow">Phase 5 · Spaced Practice &amp; Retrieval Analytics</p>
            <h3>Spaced Practice (${escapeHtml(state.classObj.name)})</h3>
            <p class="pilot-muted">Science understanding (accuracy, retention, misconceptions) is reported separately from game metrics (score, streak, speed).</p>
          </div>
          <div class="pilot-btn-row">
            ${state.onPreviewAsStudent ? '<button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" id="sp-preview-student-btn">Preview as Student</button>' : ''}
            <button type="button" class="pilot-btn pilot-btn-sm" id="sp-toggle-config-btn">${state.showConfig ? 'Hide bank settings' : 'Configure bank & skills'}</button>
            <button type="button" class="pilot-btn pilot-btn-sm" id="sp-teacher-refresh-btn">Refresh</button>
          </div>
        </div>

        ${
          state.statusMsg
            ? `<p class="pilot-status-msg" role="status" data-tone="${escapeHtml(state.statusTone)}" style="margin-top: 10px;">${escapeHtml(state.statusMsg)}</p>`
            : ''
        }

        ${state.showConfig ? renderConfigPanel() : ''}

        <div class="sp-kpi-grid" style="margin-top: 14px;">
          <div class="sp-kpi-card">
            <span class="sp-kpi-label">Class Science Accuracy</span>
            <strong class="sp-kpi-val ft-tabular">${classSciPct === null ? '—' : `${classSciPct}%`}</strong>
            <span class="pilot-muted">${classSciCorrect}/${classSciTotal} answers · ${classDueTotal} items due across class</span>
          </div>
          <div class="sp-kpi-card sp-kpi-game">
            <span class="sp-kpi-label">Game Activity (separate)</span>
            <strong class="sp-kpi-val ft-tabular">${totalGamesPlayed} runs</strong>
            <span class="pilot-muted">Class high score: ${topGameScore} pts (Science Arcade)</span>
          </div>
        </div>

        ${
          state.loading && entries.length === 0
            ? '<p class="pilot-muted" style="margin-top: 12px;">Loading class practice records…</p>'
            : entries.length === 0
              ? '<p class="pilot-muted" style="margin-top: 12px;">Enrol students in this class to track their spaced practice progress.</p>'
              : `
                <div class="sp-table-wrap" style="margin-top: 14px;">
                  <table class="sp-analytics-table">
                    <thead>
                      <tr>
                        <th rowspan="2">Student</th>
                        <th colspan="3" class="sp-group-science">Science Performance</th>
                        <th colspan="3" class="sp-group-game">Game Performance (Science Arcade)</th>
                        <th rowspan="2">Detail</th>
                      </tr>
                      <tr>
                        <th class="sp-group-science">Science Accuracy</th>
                        <th class="sp-group-science">Plain vs. Game %</th>
                        <th class="sp-group-science">Mastered / Due</th>
                        <th class="sp-group-game">Runs</th>
                        <th class="sp-group-game">Best Score</th>
                        <th class="sp-group-game">Best Streak / Pace</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${entries
                        .map((e) => {
                          const sci = e.summary.science;
                          const game = e.summary.game;
                          const plainText = sci.plainAccuracyPct === null ? '—' : `${sci.plainAccuracyPct}%`;
                          const gameSciText = sci.gameScienceAccuracyPct === null ? '—' : `${sci.gameScienceAccuracyPct}%`;
                          const paceText = game.avgResponseMs > 0 ? `${(game.avgResponseMs / 1000).toFixed(1)}s` : '—';
                          return `
                            <tr data-sp-teacher-student="${escapeHtml(e.studentUid)}">
                              <td>
                                <strong>${escapeHtml(e.displayName)}</strong>
                                ${sci.topMisconceptions[0] ? `<div class="pilot-muted" style="font-size: 0.78rem;">Watch: ${escapeHtml(sci.topMisconceptions[0].title)}</div>` : ''}
                              </td>
                              <td class="ft-tabular" data-sp-col="science-accuracy">
                                <strong>${sci.accuracyPct === null ? '—' : `${sci.accuracyPct}%`}</strong>
                                <span class="pilot-muted">(${sci.totalCorrect}/${sci.totalAnswered})</span>
                              </td>
                              <td class="ft-tabular" data-sp-col="mode-split">Plain ${plainText} · Game ${gameSciText}</td>
                              <td class="ft-tabular" data-sp-col="mastery-due">${sci.masteredCount} mastered · ${sci.dueCount} due</td>
                              <td class="ft-tabular" data-sp-col="game-runs">${game.gamesPlayed}</td>
                              <td class="ft-tabular" data-sp-col="game-score">${game.bestScore} pts</td>
                              <td class="ft-tabular" data-sp-col="game-streak">${game.bestStreak}× · ${paceText}</td>
                              <td>
                                <button type="button" class="pilot-btn pilot-btn-sm" data-sp-inspect-student="${escapeHtml(e.studentUid)}">Inspect</button>
                              </td>
                            </tr>
                          `;
                        })
                        .join('')}
                    </tbody>
                  </table>
                </div>
              `
        }

        ${selectedEntry ? renderStudentDetail(selectedEntry) : ''}
      </div>
    `;

    wireEvents();
  }

  function wireEvents() {
    if (!mountEl) return;

    mountEl.querySelector('#sp-toggle-config-btn')?.addEventListener('click', () => {
      state.showConfig = !state.showConfig;
      render();
    });

    mountEl.querySelector('#sp-preview-student-btn')?.addEventListener('click', () => {
      state.onPreviewAsStudent?.();
    });

    mountEl.querySelector('#sp-teacher-refresh-btn')?.addEventListener('click', () => {
      refresh();
    });

    mountEl.querySelectorAll('[data-sp-inspect-student]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const uid = btn.dataset.spInspectStudent;
        state.selectedStudentUid = state.selectedStudentUid === uid ? null : uid;
        render();
      });
    });

    mountEl.querySelector('#sp-close-detail-btn')?.addEventListener('click', () => {
      state.selectedStudentUid = null;
      render();
    });

    mountEl.querySelector('#sp-config-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!state.classObj?.id || state.savingConfig) return;
      const form = e.currentTarget;
      const enabled = Boolean(form.querySelector('input[name="enabled"]')?.checked);
      const checkedSkills = Array.from(form.querySelectorAll('input[name="skillId"]:checked')).map((el) => el.value);
      if (checkedSkills.length === 0) {
        state.statusMsg = 'Select at least one micro-skill for spaced practice.';
        state.statusTone = 'error';
        render();
        return;
      }
      state.savingConfig = true;
      render();
      try {
        const saved = await saveClassPracticeConfig({
          classId: state.classObj.id,
          enabled,
          enabledSkillIds: checkedSkills,
          customItems: state.config?.customItems || [],
          updatedByUid: state.uid,
        });
        state.config = saved;
        state.bank = resolveClassPracticeBank(saved, { approvedOverlays: state.approvedOverlays });
        state.statusMsg = 'Saved class spaced practice bank settings.';
        state.statusTone = 'ok';
      } catch (err) {
        state.statusMsg = err?.message || 'Could not save bank settings.';
        state.statusTone = 'error';
      } finally {
        state.savingConfig = false;
        render();
      }
    });

    mountEl.querySelector('#sp-add-custom-item-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!state.classObj?.id || state.savingConfig) return;
      const form = e.currentTarget;
      const skillId = form.skillId.value;
      const prompt = form.prompt.value.trim();
      const opt0 = form.opt0.value.trim();
      const opt1 = form.opt1.value.trim();
      if (!prompt || !opt0 || !opt1) return;

      const existingCustom = Array.isArray(state.config?.customItems) ? [...state.config.customItems] : [];
      existingCustom.push({
        itemId: `custom_${Date.now().toString(36)}`,
        skillId,
        tier: 1,
        kind: 'static_mcq',
        prompt,
        options: [opt0, opt1],
        correctOptionIndex: 0,
      });

      state.savingConfig = true;
      render();
      try {
        const saved = await saveClassPracticeConfig({
          classId: state.classObj.id,
          enabled: state.bank.enabled,
          enabledSkillIds: state.bank.enabledSkillIds,
          customItems: existingCustom,
          updatedByUid: state.uid,
        });
        state.config = saved;
        state.bank = resolveClassPracticeBank(saved, { approvedOverlays: state.approvedOverlays });
        state.statusMsg = 'Added custom question to the class practice bank.';
        state.statusTone = 'ok';
      } catch (err) {
        state.statusMsg = err?.message || 'Could not add custom question.';
        state.statusTone = 'error';
      } finally {
        state.savingConfig = false;
        render();
      }
    });
  }

  return { mount, destroy };
}
