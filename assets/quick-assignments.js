import { formatMelbourneDateTime, toDateValue } from './pilot-time.js';
import {
  getPilotUser,
  getStaffRole,
  listClassAssignments,
  listTeacherClasses,
  makeAssignmentId,
  saveCourseLessonVisibility,
} from './pilot-service.js';

const mounted = new WeakSet();

export async function initClassLessonManager(button, units) {
  if (!button || mounted.has(button)) return;
  mounted.add(button);
  try {
    const user = await getPilotUser();
    const role = await getStaffRole(user);
    if (!role.isTeacher) return;
    button.hidden = false;
    button.addEventListener('click', () => openLessonManager(button, units, user, role));
  } catch (error) {
    console.warn('Class lesson manager unavailable', error.code || 'unknown');
  }
}

async function openLessonManager(button, units, user, role) {
  const dialog = document.createElement('dialog');
  dialog.className = 'class-lesson-manager';
  dialog.setAttribute('aria-labelledby', 'class-lesson-manager-heading');
  dialog.innerHTML = `
    <div class="class-lesson-manager-header">
      <h2 id="class-lesson-manager-heading">Manage class lessons</h2>
      <label for="class-lesson-picker">Class</label>
      <select id="class-lesson-picker" disabled></select>
      <p>Tick lessons to show them to this class. Untick lessons to hide them. Scheduled release times still apply.</p>
      <div class="class-lesson-manager-actions">
        <button type="button" class="btn btn-secondary btn-sm" data-all disabled>Check all</button>
        <button type="button" class="btn btn-secondary btn-sm" data-none disabled>Uncheck all</button>
      </div>
    </div>
    <div class="class-lesson-checklist"></div>
    <div class="class-lesson-manager-footer">
      <p role="status">Loading classes…</p>
      <div class="class-lesson-manager-actions">
        <button type="button" class="btn btn-secondary" data-close>Close</button>
        <button type="button" class="btn btn-primary" data-save disabled>Save changes</button>
      </div>
    </div>`;

  const picker = dialog.querySelector('select');
  const checklist = dialog.querySelector('.class-lesson-checklist');
  const status = dialog.querySelector('[role="status"]');
  const close = dialog.querySelector('[data-close]');
  const save = dialog.querySelector('[data-save]');
  const checkAll = dialog.querySelector('[data-all]');
  const uncheckAll = dialog.querySelector('[data-none]');
  let classes = [];
  let rows = [];
  let busy = false;

  function pendingChanges() {
    return rows.filter(({ checkbox, initial }) => checkbox.checked !== initial);
  }

  function updateButtons() {
    const dirty = pendingChanges().length > 0;
    picker.disabled = busy || dirty || classes.length < 2;
    save.disabled = busy || !dirty;
    checkAll.disabled = busy || rows.length === 0;
    uncheckAll.disabled = checkAll.disabled;
    for (const { checkbox } of rows) checkbox.disabled = busy;
  }

  function renderChecklist(assignments) {
    const byId = new Map(assignments.map((entry) => [entry.id, entry]));
    for (const unit of units) {
      const lessons = unit.lessons.filter((lesson) => lesson.status === 'published');
      if (!lessons.length) continue;
      const group = document.createElement('fieldset');
      const legend = document.createElement('legend');
      legend.textContent = unit.title;
      group.append(legend);
      for (const lesson of lessons) {
        const assignment = byId.get(makeAssignmentId(unit.id, lesson.id));
        const row = document.createElement('label');
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = assignment?.status === 'active';
        const title = document.createElement('span');
        title.textContent = lesson.number + '. ' + lesson.title;
        row.append(checkbox, title);
        const release = toDateValue(assignment?.releaseAt);
        if (release && release.getTime() > Date.now()) {
          const note = document.createElement('small');
          note.textContent = 'Scheduled for ' + formatMelbourneDateTime(release);
          title.append(note);
        }
        group.append(row);
        rows.push({
          checkbox,
          initial: checkbox.checked,
          existing: Boolean(assignment),
          resource: { visibility: 'public', unitId: unit.id, resourceId: lesson.id, canonicalTitle: lesson.title },
        });
      }
      checklist.append(group);
    }
  }

  async function loadClass(message = '') {
    busy = true;
    rows = [];
    checklist.replaceChildren();
    status.textContent = 'Loading lessons…';
    updateButtons();
    try {
      const assignments = await listClassAssignments(picker.value, { all: true });
      renderChecklist(assignments);
      status.textContent = message || (rows.length ? '' : 'There are no published lessons here.');
    } catch {
      status.textContent = message
        ? message + ' Close and reopen to refresh the checklist.'
        : 'Could not load the class lessons. Close and reopen to retry.';
    } finally {
      busy = false;
      updateButtons();
    }
  }

  function markChanges() {
    const count = pendingChanges().length;
    status.textContent = count === 0 ? '' : count + (count === 1 ? ' unsaved change' : ' unsaved changes');
    updateButtons();
  }

  function checkEveryLesson(visible) {
    for (const { checkbox } of rows) checkbox.checked = visible;
    markChanges();
  }

  checklist.addEventListener('change', markChanges);
  picker.addEventListener('change', () => loadClass());
  checkAll.addEventListener('click', () => checkEveryLesson(true));
  uncheckAll.addEventListener('click', () => checkEveryLesson(false));
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', (event) => { if (close.disabled) event.preventDefault(); });
  dialog.addEventListener('close', () => {
    dialog.remove();
    button.focus();
  }, { once: true });
  save.addEventListener('click', async () => {
    const classObj = classes.find((entry) => entry.id === picker.value);
    const changes = pendingChanges();
    if (!classObj || busy || !changes.length) return;
    busy = true;
    close.disabled = true;
    status.textContent = 'Saving changes…';
    updateButtons();
    try {
      await saveCourseLessonVisibility(classObj, changes.map(({ resource, existing, checkbox }) => ({
        resource, existing, visible: checkbox.checked,
      })));
      await loadClass(changes.length === 1 ? 'Saved 1 change.' : 'Saved ' + changes.length + ' changes.');
    } catch {
      status.textContent = 'Could not save these changes. Try again, or reopen the checklist to refresh.';
    } finally {
      busy = false;
      close.disabled = false;
      updateButtons();
    }
  });

  document.body.append(dialog);
  dialog.showModal();
  try {
    classes = (await listTeacherClasses(user.uid, role.isAdmin)).filter((entry) => !entry.archived);
    if (!dialog.open) return;
    if (!classes.length) {
      status.textContent = 'Create a class in My classes before assigning lessons.';
      return;
    }
    if (classes.length > 1) {
      const placeholder = new Option('Choose a class', '', true, true);
      placeholder.disabled = true;
      picker.add(placeholder);
    }
    for (const entry of classes) picker.add(new Option(entry.name, entry.id));
    if (classes.length === 1) await loadClass();
    else {
      status.textContent = 'Choose a class to see its lessons.';
      updateButtons();
    }
  } catch {
    status.textContent = 'Could not load your classes. Close and reopen to retry.';
  }
}
