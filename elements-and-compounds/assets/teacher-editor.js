/** Teacher-only editing controls, authentication and publishing. Loaded on demand. */
const AUTHORIZED_TEACHER_EMAIL = 'jackhughes.h@gmail.com';
const MAX_SVG_CAPTION_LENGTH = 300;
const MAX_OVERRIDE_BLOCKS = 150;

export function initTeacherEditor({
  media, storageId, legacyContentId, workspace, topBar, blocks, svgCaptions, savedOverrides,
  editToggleBtn, editToggleLabel, applyOverridesMap, syncSlideTitleFromDom,
  sanitizeEditableHtml, sanitizeSvgCaptionText, writeLocalOverrideCache,
  getCurrentSlideIndex, setRevealEditOverride, getViewMode, switchToSlideshowView,
}) {
  let teacherStore;
  // State
  let currentUser = null;
  let isVerifiedTeacher = false;
  let isEditMode = false;
  let isSaving = false;
  let activeBlockKey = null;
  // Currently published overrides on server (or baseline if none)
  // Working overrides while editing (key -> sanitized HTML for blocks differing from baseline)
  let workingOverrides = { ...savedOverrides };
  let hasUnsavedChanges = false;
  // Build Docked Edit Formatting & Publish Bar directly under projector-topbar
  const editToolbar = document.createElement('div');
  editToolbar.className = 'edit-toolbar';
  editToolbar.id = 'slide-edit-toolbar';
  editToolbar.setAttribute('role', 'region');
  editToolbar.setAttribute('aria-label', 'Slide text formatting and publish toolbar');
  editToolbar.hidden = true;
  editToolbar.innerHTML = `
    <div class="edit-toolbar-group" role="group" aria-label="Text formatting">
      <button type="button" class="edit-fmt-btn" data-fmt="bold" title="Bold (Ctrl+B)" aria-pressed="false"><strong>B</strong></button>
      <button type="button" class="edit-fmt-btn" data-fmt="italic" title="Italic (Ctrl+I)" aria-pressed="false"><em>I</em></button>
      <button type="button" class="edit-fmt-btn" data-fmt="subscript" title="Subscript (e.g. H2O)" aria-pressed="false">X<sub>2</sub></button>
      <button type="button" class="edit-fmt-btn" data-fmt="superscript" title="Superscript (e.g. Mg2+)" aria-pressed="false">X<sup>2</sup></button>
      <button type="button" class="edit-fmt-btn edit-fmt-clear" data-fmt="removeFormat" title="Clear formatting on selection">Clear</button>
    </div>

    <div class="edit-toolbar-status" id="edit-status-wrap" aria-live="polite">
      <span class="edit-status-text" id="edit-status-text">Click any outlined text to edit</span>
    </div>

    <div class="edit-toolbar-actions">
      <button type="button" class="proj-btn" id="edit-media">Add / edit media</button>
      <button type="button" class="proj-btn" id="edit-revert-block-btn" disabled title="Restore selected text block to original lesson copy">Revert Block</button>
      <button type="button" class="proj-btn" id="edit-reset-slide-btn" title="Restore all text on this slide to original lesson copy">Reset Slide</button>
      <button type="button" class="proj-btn proj-btn-accent" id="edit-save-btn" disabled title="Publish edits to live website">Save to Site</button>
      <button type="button" class="proj-btn" id="edit-signout-btn" title="Sign out of teacher account">Sign Out</button>
      <button type="button" class="proj-btn" id="edit-done-btn" title="Exit Edit Mode">Done</button>
    </div>
  `;

  editToolbar.querySelector('#edit-media').onclick = async () => {
    if (!isVerifiedTeacher || !isEditMode) return;
    const slide = workspace.querySelector('.slide.is-active');
    if (!slide || !await media.ready) {
      setStatus('Published media could not be loaded. Check the connection and media rules, then reload.', 'error');
      return;
    }
    const { editMedia } = await import('../../assets/media-editor.js');
    editMedia(workspace, slide, media, teacherStore);
  };
  const fmtButtons = Array.from(editToolbar.querySelectorAll('[data-fmt]'));
  const statusTextEl = editToolbar.querySelector('#edit-status-text');
  const revertBlockBtn = editToolbar.querySelector('#edit-revert-block-btn');
  const resetSlideBtn = editToolbar.querySelector('#edit-reset-slide-btn');
  const saveBtn = editToolbar.querySelector('#edit-save-btn');
  const signOutBtn = editToolbar.querySelector('#edit-signout-btn');
  const doneBtn = editToolbar.querySelector('#edit-done-btn');
  function computeWorkingDiffFromDom() {
    const diff = {};
    blocks.forEach((meta, key) => {
      const currentClean = sanitizeEditableHtml(meta.el.innerHTML);
      if (currentClean !== meta.baselineHtml) {
        diff[key] = currentClean;
      }
    });
    svgCaptions.forEach((meta, key) => {
      const currentClean = sanitizeSvgCaptionText(meta.el.textContent || '');
      if (currentClean !== meta.baselineText) {
        diff[key] = currentClean;
      }
    });
    return diff;
  }

  function mapsEqual(a, b) {
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    if (keysA.length !== keysB.length) return false;
    return keysA.every((k) => a[k] === b[k]);
  }

  function setStatus(message, tone = 'neutral') {
    if (!statusTextEl) return;
    statusTextEl.textContent = message;
    statusTextEl.dataset.tone = tone;
  }

  function updateToolbarControls() {
    workingOverrides = computeWorkingDiffFromDom();
    hasUnsavedChanges = !mapsEqual(workingOverrides, savedOverrides);

    if (saveBtn) {
      saveBtn.disabled = isSaving || !hasUnsavedChanges;
      saveBtn.textContent = isSaving ? 'Saving…' : 'Save to Site';
    }

    if (revertBlockBtn) {
      let canRevert = false;
      if (activeBlockKey) {
        const htmlMeta = blocks.get(activeBlockKey);
        const svgMeta = svgCaptions.get(activeBlockKey);
        if (htmlMeta) {
          canRevert = sanitizeEditableHtml(htmlMeta.el.innerHTML) !== htmlMeta.baselineHtml;
        } else if (svgMeta) {
          canRevert =
            sanitizeSvgCaptionText(svgMeta.el.textContent || '') !== svgMeta.baselineText;
        }
      }
      revertBlockBtn.disabled = !canRevert;
    }

    if (resetSlideBtn) {
      const slideIdx = getCurrentSlideIndex();
      let slideModified = false;
      blocks.forEach((meta) => {
        if (meta.slideIdx === slideIdx) {
          if (sanitizeEditableHtml(meta.el.innerHTML) !== meta.baselineHtml) {
            slideModified = true;
          }
        }
      });
      svgCaptions.forEach((meta) => {
        if (meta.slideIdx === slideIdx) {
          if (sanitizeSvgCaptionText(meta.el.textContent || '') !== meta.baselineText) {
            slideModified = true;
          }
        }
      });
      resetSlideBtn.disabled = !slideModified;
    }

    if (!isSaving && isEditMode) {
      if (hasUnsavedChanges) {
        setStatus('Unsaved changes — click Save to Site to publish', 'dirty');
      } else {
        setStatus('All changes published to live site', 'saved');
      }
    }
  }

  function updateFormattingButtonStates() {
    if (!isEditMode) return;
    fmtButtons.forEach((btn) => {
      const cmd = btn.dataset.fmt;
      if (!cmd || cmd === 'removeFormat') return;
      try {
        const active = document.queryCommandState(cmd);
        btn.classList.toggle('is-active', Boolean(active));
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      } catch {
        btn.classList.remove('is-active');
        btn.setAttribute('aria-pressed', 'false');
      }
    });
  }

  // Auth verification (checks verified email + optional admins collection)
  async function verifyTeacherAccount(user) {
    if (!user || !user.emailVerified) return false;
    if (user.email?.toLowerCase() === AUTHORIZED_TEACHER_EMAIL) return true;
    try {
      const { getDoc, doc, db } = teacherStore;
      const adminSnap = await getDoc(doc(db, 'admins', user.uid));
      return adminSnap.exists();
    } catch {
      return false;
    }
  }

  async function loadTeacherStore() {
    if (teacherStore) return;
    ({ default: teacherStore } = await import('./firebase-store.js'));
    const { auth, onAuthStateChanged } = teacherStore;
    await auth.authStateReady();
    currentUser = auth.currentUser;
    isVerifiedTeacher = await verifyTeacherAccount(currentUser);
    onAuthStateChanged(auth, async (user) => {
      currentUser = user;
      const verified = await verifyTeacherAccount(user);
      if (currentUser !== user) return;
      isVerifiedTeacher = verified;
      if (!verified && isEditMode) exitEditMode(true);
    });
  }

  /* ========================================================================
     Modals: Teacher Sign-In Modal & Unsaved Changes Confirmation Modal
     ======================================================================== */

  function ensureAuthModal() {
    let modal = document.getElementById('teacher-auth-modal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'teacher-auth-modal';
    modal.className = 'modal-backdrop';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'teacher-auth-title');
    modal.innerHTML = `
      <div class="modal-dialog modal-dialog-narrow">
        <div class="modal-header">
          <div>
            <h2 id="teacher-auth-title">Teacher Edit Access</h2>
            <p class="meta-line">Sign in to edit and publish slide text to the live website.</p>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="teacher-auth-close">Close</button>
        </div>
        <div class="modal-body">
          <p class="lead-text" style="font-size: 0.95rem;">
            Published slide text updates appear for all students opening the website or Compass links.
            Only the authorized teacher Google account can make and save edits.
          </p>
          <div class="edit-auth-feedback" id="teacher-auth-feedback" hidden></div>
          <div class="edit-auth-actions">
            <button type="button" class="btn btn-primary" id="teacher-google-signin-btn">
              Sign in with Google
            </button>
            <button type="button" class="btn btn-secondary" id="teacher-modal-signout-btn" hidden>
              Sign out
            </button>
          </div>
        </div>
      </div>
    `;
    workspace.appendChild(modal);

    const closeBtn = modal.querySelector('#teacher-auth-close');
    const signInBtn = modal.querySelector('#teacher-google-signin-btn');
    const modalSignOutBtn = modal.querySelector('#teacher-modal-signout-btn');
    const feedbackEl = modal.querySelector('#teacher-auth-feedback');

    function closeAuthModal() {
      modal.classList.remove('is-open');
    }

    closeBtn?.addEventListener('click', closeAuthModal);
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeAuthModal();
    });

    signInBtn?.addEventListener('click', async () => {
      if (feedbackEl) {
        feedbackEl.hidden = true;
        feedbackEl.textContent = '';
      }
      signInBtn.disabled = true;
      signInBtn.textContent = 'Signing in…';
      try {
        const { auth, GoogleAuthProvider, signInWithPopup } = teacherStore;
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        const cred = await signInWithPopup(auth, provider);
        const ok = await verifyTeacherAccount(cred.user);
        if (ok) {
          isVerifiedTeacher = true;
          closeAuthModal();
          enterEditMode();
        } else {
          isVerifiedTeacher = false;
          if (feedbackEl) {
            feedbackEl.hidden = false;
            feedbackEl.textContent = `Signed in as ${cred.user.email || 'this account'}, which does not have teacher editing permissions.`;
          }
          if (modalSignOutBtn) modalSignOutBtn.hidden = false;
        }
      } catch (err) {
        const msg =
          err instanceof Error && err.message.includes('popup-closed-by-user')
            ? 'Sign-in window was closed before completing.'
            : 'Unable to sign in with Google. Please allow popups and try again.';
        if (feedbackEl) {
          feedbackEl.hidden = false;
          feedbackEl.textContent = msg;
        }
      } finally {
        signInBtn.disabled = false;
        signInBtn.textContent = 'Sign in with Google';
      }
    });

    modalSignOutBtn?.addEventListener('click', async () => {
      await teacherStore.signOut(teacherStore.auth);
      isVerifiedTeacher = false;
      modalSignOutBtn.hidden = true;
      if (feedbackEl) {
        feedbackEl.hidden = false;
        feedbackEl.textContent = 'Signed out. You can sign in with another Google account.';
      }
    });

    return modal;
  }

  function openAuthModal() {
    const modal = ensureAuthModal();
    const feedbackEl = modal.querySelector('#teacher-auth-feedback');
    const modalSignOutBtn = modal.querySelector('#teacher-modal-signout-btn');
    if (currentUser && !isVerifiedTeacher) {
      if (feedbackEl) {
        feedbackEl.hidden = false;
        feedbackEl.textContent = `Currently signed in as ${currentUser.email || 'unknown account'}, which is not an authorized teacher account.`;
      }
      if (modalSignOutBtn) modalSignOutBtn.hidden = false;
    } else {
      if (feedbackEl) {
        feedbackEl.hidden = true;
        feedbackEl.textContent = '';
      }
      if (modalSignOutBtn) modalSignOutBtn.hidden = true;
    }
    modal.classList.add('is-open');
  }

  function ensureUnsavedModal() {
    let modal = document.getElementById('edit-unsaved-modal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'edit-unsaved-modal';
    modal.className = 'modal-backdrop';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'edit-unsaved-title');
    modal.innerHTML = `
      <div class="modal-dialog modal-dialog-narrow">
        <div class="modal-header">
          <div>
            <h2 id="edit-unsaved-title">Unsaved Slide Edits</h2>
            <p class="meta-line">You have text edits that have not been saved to the live site yet.</p>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="edit-unsaved-cancel">Keep Editing</button>
        </div>
        <div class="modal-body">
          <div class="edit-auth-actions">
            <button type="button" class="btn btn-primary" id="edit-unsaved-save">Save &amp; Exit</button>
            <button type="button" class="btn btn-danger-outline" id="edit-unsaved-discard">Discard Changes</button>
          </div>
        </div>
      </div>
    `;
    workspace.appendChild(modal);

    modal.querySelector('#edit-unsaved-cancel')?.addEventListener('click', () => {
      modal.classList.remove('is-open');
    });
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.remove('is-open');
    });
    modal.querySelector('#edit-unsaved-save')?.addEventListener('click', async () => {
      const ok = await saveToFirestore();
      modal.classList.remove('is-open');
      if (ok) exitEditMode(true);
    });
    modal.querySelector('#edit-unsaved-discard')?.addEventListener('click', () => {
      modal.classList.remove('is-open');
      applyOverridesMap(savedOverrides);
      workingOverrides = { ...savedOverrides };
      exitEditMode(true);
    });

    return modal;
  }

  let activeSvgMeta = null;

  function ensureSvgCaptionModal() {
    let modal = document.getElementById('svg-caption-modal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'svg-caption-modal';
    modal.className = 'modal-backdrop';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'svg-caption-modal-title');
    modal.innerHTML = `
      <div class="modal-dialog modal-dialog-narrow">
        <div class="modal-header">
          <div>
            <h2 id="svg-caption-modal-title">Edit Diagram Caption</h2>
            <p class="meta-line">Update the plain-text label inside this diagram.</p>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="svg-caption-close">Cancel</button>
        </div>
        <form class="modal-body" id="svg-caption-form">
          <label class="svg-caption-label" for="svg-caption-input">Caption text</label>
          <input
            type="text"
            id="svg-caption-input"
            class="svg-caption-input"
            maxlength="${MAX_SVG_CAPTION_LENGTH}"
            autocomplete="off"
          />
          <p class="svg-caption-baseline" id="svg-caption-baseline"></p>
          <div class="edit-auth-feedback" id="svg-caption-error" hidden></div>
          <div class="edit-auth-actions">
            <button type="submit" class="btn btn-primary" id="svg-caption-apply">Apply</button>
            <button type="button" class="btn btn-secondary" id="svg-caption-reset">Reset to Original</button>
          </div>
        </form>
      </div>
    `;
    workspace.appendChild(modal);

    const formEl = modal.querySelector('#svg-caption-form');
    const inputEl = modal.querySelector('#svg-caption-input');
    const errorEl = modal.querySelector('#svg-caption-error');
    const closeBtn = modal.querySelector('#svg-caption-close');
    const resetBtn = modal.querySelector('#svg-caption-reset');

    function closeSvgModal() {
      modal.classList.remove('is-open');
      activeSvgMeta = null;
    }

    closeBtn?.addEventListener('click', closeSvgModal);
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeSvgModal();
    });
    modal.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeSvgModal();
      }
    });

    formEl?.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!activeSvgMeta) return;
      const nextText = sanitizeSvgCaptionText(inputEl?.value || '');
      if (!nextText) {
        if (errorEl) {
          errorEl.hidden = false;
          errorEl.textContent = 'Caption cannot be empty—use Reset to Original to restore default text.';
        }
        return;
      }
      activeSvgMeta.el.textContent = nextText;
      closeSvgModal();
      updateToolbarControls();
    });

    resetBtn?.addEventListener('click', () => {
      if (!activeSvgMeta) return;
      activeSvgMeta.el.textContent = activeSvgMeta.baselineText;
      closeSvgModal();
      updateToolbarControls();
    });

    return modal;
  }

  function openSvgCaptionModal(meta) {
    if (!isEditMode) return;
    activeSvgMeta = meta;
    activeBlockKey = meta.key;
    blocks.forEach((other) => other.el.classList.remove('is-editing-focused'));
    svgCaptions.forEach((other) => other.el.classList.remove('is-editing-svg-focused'));
    meta.el.classList.add('is-editing-svg-focused');
    updateToolbarControls();

    const modal = ensureSvgCaptionModal();
    const inputEl = modal.querySelector('#svg-caption-input');
    const baselineEl = modal.querySelector('#svg-caption-baseline');
    const errorEl = modal.querySelector('#svg-caption-error');

    if (errorEl) {
      errorEl.hidden = true;
      errorEl.textContent = '';
    }
    if (inputEl) {
      inputEl.value = sanitizeSvgCaptionText(meta.el.textContent || '');
    }
    if (baselineEl) {
      baselineEl.textContent = `Original: ${meta.baselineText}`;
    }

    modal.classList.add('is-open');
    window.setTimeout(() => {
      inputEl?.focus();
      inputEl?.select();
    }, 20);
  }

  /* ========================================================================
     Save / Reset / Enter / Exit Edit Mode
     ======================================================================== */

  async function saveToFirestore() {
    if (isSaving) return false;
    const { auth, db, doc, deleteDoc, setDoc, serverTimestamp } = teacherStore;
    if (!isVerifiedTeacher || !auth.currentUser) {
      openAuthModal();
      return false;
    }

    const diff = computeWorkingDiffFromDom();
    const diffKeys = Object.keys(diff);
    if (diffKeys.length > MAX_OVERRIDE_BLOCKS) {
      setStatus(`Too many edited blocks (${diffKeys.length}/${MAX_OVERRIDE_BLOCKS}).`, 'error');
      return false;
    }

    isSaving = true;
    updateToolbarControls();
    setStatus('Saving to live website…', 'saving');

    const docPath = `lessonOverrides/${storageId}`;
    const docRef = doc(db, docPath);

    try {
      if (diffKeys.length === 0 && !legacyContentId) {
        await deleteDoc(docRef);
        savedOverrides = {};
      } else {
        await setDoc(docRef, {
          lessonId: storageId,
          blocks: diff,
          updatedBy: auth.currentUser.email || AUTHORIZED_TEACHER_EMAIL,
          updatedAt: serverTimestamp(),
        });
        savedOverrides = diff;
      }

      workingOverrides = { ...savedOverrides };
      writeLocalOverrideCache(storageId, savedOverrides, Boolean(legacyContentId));
      hasUnsavedChanges = false;
      isSaving = false;
      updateToolbarControls();
      setStatus('Saved to live website', 'saved');
      return true;
    } catch (error) {
      isSaving = false;
      updateToolbarControls();
      setStatus('Save failed — check teacher sign-in or network', 'error');
      console.warn('Could not publish slide corrections', error);
      return false;
    }
  }

  function enterEditMode() {
    if (!isVerifiedTeacher) {
      openAuthModal();
      return;
    }
    if (getViewMode && getViewMode() !== 'slideshow' && switchToSlideshowView) {
      switchToSlideshowView();
    }

    if (!editToolbar.isConnected) topBar.insertAdjacentElement('afterend', editToolbar);
    isEditMode = true;
    document.body.classList.add('is-slide-edit-mode');
    editToolbar.hidden = false;
    editToggleBtn.classList.add('is-active', 'proj-btn-accent');
    if (editToggleLabel) editToggleLabel.textContent = 'Editing';

    blocks.forEach((meta) => {
      if (meta.el.tagName === 'LABEL' && meta.el.hasAttribute('for')) {
        meta.el.dataset.savedFor = meta.el.getAttribute('for') || '';
        meta.el.removeAttribute('for');
      }
      meta.el.setAttribute('contenteditable', 'true');
      meta.el.setAttribute('spellcheck', 'true');
      meta.el.classList.add('is-editable-block');
    });
    svgCaptions.forEach((meta) => {
      meta.el.classList.add('is-editable-svg-caption');
      meta.el.setAttribute('tabindex', '0');
    });

    setRevealEditOverride(true);
    updateToolbarControls();
    setStatus('Click any outlined text or diagram caption to edit', 'neutral');
  }

  function exitEditMode(force = false) {
    if (!force && hasUnsavedChanges) {
      const modal = ensureUnsavedModal();
      modal.classList.add('is-open');
      return;
    }

    isEditMode = false;
    activeBlockKey = null;
    document.body.classList.remove('is-slide-edit-mode');
    editToolbar.hidden = true;
    editToggleBtn.classList.remove('is-active', 'proj-btn-accent');
    if (editToggleLabel) editToggleLabel.textContent = 'Edit Text';

    blocks.forEach((meta) => {
      if (meta.el.tagName === 'LABEL' && meta.el.dataset.savedFor !== undefined) {
        meta.el.setAttribute('for', meta.el.dataset.savedFor);
        delete meta.el.dataset.savedFor;
      }
      meta.el.removeAttribute('contenteditable');
      meta.el.removeAttribute('spellcheck');
      meta.el.classList.remove('is-editable-block', 'is-editing-focused');
      // Preserve exact authored HTML when unedited; sanitize only active overrides
      const clean = sanitizeEditableHtml(meta.el.innerHTML);
      const targetHtml = clean === meta.baselineHtml ? meta.rawOriginalHtml : clean;
      if (meta.el.innerHTML !== targetHtml) meta.el.innerHTML = targetHtml;
      syncSlideTitleFromDom(meta.slideIdx);
    });
    svgCaptions.forEach((meta) => {
      meta.el.classList.remove('is-editable-svg-caption', 'is-editing-svg-focused');
      meta.el.removeAttribute('tabindex');
    });

    setRevealEditOverride(false);
  }

  /* ========================================================================
     Inline ContentEditable Listeners & Formatting Commands
     ======================================================================== */

  blocks.forEach((meta, key) => {
    const { el, slideIdx, singleLine } = meta;

    el.addEventListener('focus', () => {
      if (!isEditMode) return;
      activeBlockKey = key;
      blocks.forEach((other) => other.el.classList.remove('is-editing-focused'));
      svgCaptions.forEach((other) => other.el.classList.remove('is-editing-svg-focused'));
      el.classList.add('is-editing-focused');
      updateToolbarControls();
      updateFormattingButtonStates();
    });

    el.addEventListener('blur', () => {
      if (!isEditMode) return;
      const clean = sanitizeEditableHtml(el.innerHTML);
      const targetHtml = clean === meta.baselineHtml ? meta.rawOriginalHtml : clean;
      if (el.innerHTML !== targetHtml) el.innerHTML = targetHtml;
      syncSlideTitleFromDom(slideIdx);
      updateToolbarControls();
    });

    el.addEventListener('input', () => {
      if (!isEditMode) return;
      syncSlideTitleFromDom(slideIdx);
      updateToolbarControls();
      updateFormattingButtonStates();
    });

    el.addEventListener('keydown', (e) => {
      if (!isEditMode) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        el.blur();
        return;
      }
      if (singleLine && e.key === 'Enter') {
        e.preventDefault();
        el.blur();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
        const lower = e.key.toLowerCase();
        if (lower === 'b' || lower === 'i') {
          e.preventDefault();
          document.execCommand(lower === 'b' ? 'bold' : 'italic', false);
          updateToolbarControls();
          updateFormattingButtonStates();
        }
      }
    });

    el.addEventListener('paste', (e) => {
      if (!isEditMode) return;
      e.preventDefault();
      const plain = e.clipboardData?.getData('text/plain') || '';
      const normalized = singleLine ? plain.replace(/\r?\n+/g, ' ') : plain;
      document.execCommand('insertText', false, normalized);
    });

    el.addEventListener('keyup', updateFormattingButtonStates);
    el.addEventListener('mouseup', updateFormattingButtonStates);
  });

  document.addEventListener('selectionchange', () => {
    if (isEditMode) updateFormattingButtonStates();
  });

  // Formatting toolbar buttons: mousedown preventDefault preserves text selection
  fmtButtons.forEach((btn) => {
    btn.addEventListener('mousedown', (e) => e.preventDefault());
    btn.addEventListener('click', () => {
      if (!isEditMode) return;
      const cmd = btn.dataset.fmt;
      if (!cmd) return;
      const activeMeta = activeBlockKey ? blocks.get(activeBlockKey) : null;
      if (activeMeta && document.activeElement !== activeMeta.el) {
        activeMeta.el.focus();
      }
      document.execCommand(cmd, false);
      updateToolbarControls();
      updateFormattingButtonStates();
    });
  });

  svgCaptions.forEach((meta) => {
    meta.el.addEventListener('click', (e) => {
      if (!isEditMode) return;
      e.preventDefault();
      e.stopPropagation();
      openSvgCaptionModal(meta);
    });
    meta.el.addEventListener('keydown', (e) => {
      if (!isEditMode) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openSvgCaptionModal(meta);
      }
    });
  });

  revertBlockBtn?.addEventListener('click', () => {
    if (!isEditMode || !activeBlockKey) return;
    const htmlMeta = blocks.get(activeBlockKey);
    if (htmlMeta) {
      htmlMeta.el.innerHTML = htmlMeta.rawOriginalHtml;
      syncSlideTitleFromDom(htmlMeta.slideIdx);
      updateToolbarControls();
      return;
    }
    const svgMeta = svgCaptions.get(activeBlockKey);
    if (svgMeta) {
      svgMeta.el.textContent = svgMeta.baselineText;
      updateToolbarControls();
    }
  });

  resetSlideBtn?.addEventListener('click', () => {
    if (!isEditMode) return;
    const slideIdx = getCurrentSlideIndex();
    blocks.forEach((meta) => {
      if (meta.slideIdx === slideIdx) {
        meta.el.innerHTML = meta.rawOriginalHtml;
      }
    });
    svgCaptions.forEach((meta) => {
      if (meta.slideIdx === slideIdx) {
        meta.el.textContent = meta.baselineText;
      }
    });
    syncSlideTitleFromDom(slideIdx);
    updateToolbarControls();
  });

  saveBtn?.addEventListener('click', () => {
    saveToFirestore().catch(() => {
      // Error surfaced cleanly via status indicator and console
    });
  });

  signOutBtn?.addEventListener('click', async () => {
    if (hasUnsavedChanges) {
      const modal = ensureUnsavedModal();
      modal.classList.add('is-open');
      return;
    }
    await teacherStore.signOut(teacherStore.auth);
    isVerifiedTeacher = false;
    exitEditMode(true);
  });

  doneBtn?.addEventListener('click', () => {
    exitEditMode(false);
  });

  async function toggleEdit() {
    await loadTeacherStore();
    if (isEditMode) {
      exitEditMode(false);
    } else if (isVerifiedTeacher) {
      enterEditMode();
    } else {
      openAuthModal();
    }
  }

  workspace.addEventListener(
    'click',
    (e) => {
      if (isEditMode && (e.target.closest('.mini-quiz-opt') || e.target.closest('.mcq-option'))) {
        e.stopPropagation();
      }
    },
    true
  );

  window.addEventListener('beforeunload', (e) => {
    if (isEditMode && hasUnsavedChanges) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  return {
    toggleEdit,
    isEditMode: () => isEditMode,
    exitEditMode,
    refreshControlsForSlide: () => updateToolbarControls(),
  };
}
