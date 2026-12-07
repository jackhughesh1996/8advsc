import { LIVE_UNITS } from './course.js';
import { formatMelbourneDateTime, toDateValue } from './pilot-time.js';
import {
  assignResourceToClass,
  getCourseLessonAssignment,
  getPilotUser,
  getStaffRole,
  listTeacherClasses,
  setAssignmentVisibility,
} from './pilot-service.js';

const mounted = new WeakSet();

export async function initQuickAssignments(container) {
  if (mounted.has(container)) return;
  mounted.add(container);
  try {
    const user = await getPilotUser();
    const role = await getStaffRole(user);
    if (!role.isTeacher) return;
    container.classList.add('can-manage-assignments');
    container.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-quick-lesson]');
      if (!button) return;
      const unit = LIVE_UNITS.find((entry) => entry.id === button.dataset.quickUnit);
      const lesson = unit?.lessons.find((entry) => entry.id === button.dataset.quickLesson && entry.status === 'published');
      if (lesson) openAssignmentDialog(button, user, role, unit, lesson);
    });
  } catch (error) {
    console.warn('Class assignment controls unavailable', error.code || 'unknown');
  }
}

async function openAssignmentDialog(trigger, user, role, unit, lesson) {
  const modal = document.createElement('dialog');
  modal.className = 'quick-assignment-dialog';
  modal.setAttribute('aria-labelledby', 'quick-assignment-heading');
  modal.innerHTML = `
    <h2 id="quick-assignment-heading">Assign or hide lesson</h2>
    <p class="quick-assignment-title"></p>
    <label for="quick-assignment-class">Class</label>
    <select id="quick-assignment-class" disabled></select>
    <p role="status">Loading classes…</p>
    <div class="quick-assignment-actions">
      <button type="button" class="btn btn-secondary" data-close>Close</button>
      <button type="button" class="btn btn-primary" data-save hidden></button>
    </div>`;
  modal.querySelector('.quick-assignment-title').textContent = lesson.title;
  const picker = modal.querySelector('select');
  const status = modal.querySelector('[role="status"]');
  const save = modal.querySelector('[data-save]');
  let assignment = null;
  let classes = [];
  let saving = false;

  modal.querySelector('[data-close]').addEventListener('click', () => modal.close());
  modal.addEventListener('cancel', (event) => { if (saving) event.preventDefault(); });
  modal.addEventListener('close', () => {
    modal.remove();
    trigger.focus();
  }, { once: true });
  document.body.append(modal);
  modal.showModal();

  async function loadAssignment() {
    save.hidden = true;
    picker.disabled = true;
    status.textContent = 'Checking lesson availability…';
    try {
      assignment = await getCourseLessonAssignment(picker.value, unit.id, lesson.id);
      const scheduled = toDateValue(assignment?.releaseAt);
      if (assignment?.status === 'withdrawn') {
        status.textContent = 'Hidden from this class.';
        save.textContent = 'Show to class';
      } else if (assignment) {
        status.textContent = scheduled && scheduled.getTime() > Date.now()
          ? 'Scheduled for ' + formatMelbourneDateTime(scheduled) + '.'
          : 'Assigned to this class.';
        save.textContent = 'Hide from class';
      } else {
        status.textContent = 'This lesson is not assigned to this class.';
        save.textContent = 'Assign now';
      }
      save.hidden = false;
    } catch {
      status.textContent = 'Could not check this class’s assignments. Select another class or reopen this panel to retry.';
    } finally {
      picker.disabled = false;
    }
  }

  picker.addEventListener('change', loadAssignment);
  save.addEventListener('click', async () => {
    const classObj = classes.find((entry) => entry.id === picker.value);
    if (!classObj || saving) return;
    saving = true;
    save.disabled = true;
    picker.disabled = true;
    const close = modal.querySelector('[data-close]');
    close.disabled = true;
    try {
      if (assignment) {
        await setAssignmentVisibility(classObj.id, assignment.id, assignment.status === 'withdrawn');
      } else {
        await assignResourceToClass({
          classObj,
          resource: { visibility: 'public', unitId: unit.id, resourceId: lesson.id, canonicalTitle: lesson.title },
          preserveExistingSettings: true,
        });
      }
      await loadAssignment();
    } catch {
      status.textContent = 'Could not save the change. Please try again.';
    } finally {
      saving = false;
      close.disabled = false;
      save.disabled = false;
      picker.disabled = false;
    }
  });

  try {
    classes = (await listTeacherClasses(user.uid, role.isAdmin)).filter((entry) => !entry.archived);
    if (!modal.open) return;
    if (!classes.length) {
      status.textContent = 'Create a class in My classes before assigning a lesson.';
      return;
    }
    if (classes.length > 1) {
      const placeholder = new Option('Choose a class', '', true, true);
      placeholder.disabled = true;
      picker.add(placeholder);
    }
    for (const entry of classes) picker.add(new Option(entry.name, entry.id));
    if (classes.length === 1) await loadAssignment();
    else {
      status.textContent = 'Select the class you want to update.';
      picker.disabled = false;
    }
  } catch {
    status.textContent = 'Could not load your classes. Close the panel and try again.';
  }
}
