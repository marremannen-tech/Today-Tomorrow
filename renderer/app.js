const {
  LANES,
  activateDueRecurrences,
  checklistProgress,
  createNote,
  getTimeFromDateTimeLocal,
  normalizeExternalUrl,
  normalizeProgress,
  normalizeState,
  reminderFromNow,
  scheduleNextOccurrence,
  shouldTriggerReminder,
  weekdayLabel
} = window.NoteCore;

const search = document.querySelector("#search");
const laneTemplate = document.querySelector(".board .lane").cloneNode(true);
const quickLists = new Set();
const allLanes = () => window.NoteCore.boardLanes(state);
const activeLanes = () => allLanes().filter(id => id !== "finished");
const UNDO_DURATION_MS = 10000;

let state = {
  today: [],
  tomorrow: [],
  whenever: [],
  finished: []
};

let draggedNoteId = null;
let finishedVisible = false;
let undoAction = null;
let undoTimeout = null;

const template = document.querySelector("#note-template");
const undoToast = document.querySelector("#undoToast");
const undoMessage = document.querySelector("#undoMessage");

let preferences;
init().catch(() => {
  const error = document.querySelector("#storageError");
  error.hidden = false;
  error.textContent = tr("Tavlan kunde inte öppnas eller sparas. Kontrollera notes.json och mappen backups i datamappen.");
  document.querySelector(".board").inert = true;
  document.querySelector("#settingsBtn").onclick = () => window.notesApi.openDataFolder();
});

async function init() {
  const initial = await window.preferencesApi.load();
  setLanguage(initial.language, laneTemplate, template.content);
  state = normalizeState(await window.notesApi.load(), { createId });
  activateDueRecurrences(state, { createId });
  await saveState();
  syncColumns();
  render();

  await setupPreferences();
  search.addEventListener("input", filterBoard);
  bindLane(document.querySelector(".finished-lane"));
  document.querySelector("#finishedToggleBtn").setAttribute("aria-controls", "finishedPanel");

  document.querySelector("#moveCompletedBtn").addEventListener("click", async () => {
    if (search.value.trim()) return;
    const moves = moveCompletedToFinished();
    if (moves.length === 0) return;

    await saveAndRender();
    const message = document.documentElement.lang === "en" ? "Completed cards moved · " + moves.length : moves.length === 1
      ? "1 klar anteckning flyttades"
      : `${moves.length} klara anteckningar flyttades`;
    offerUndo({ type: "restore-moves", moves }, message);
  });

  document.querySelector("#finishedToggleBtn").addEventListener("click", () => {
    finishedVisible = panelHidden();
    renderFinishedPanel();
    if (finishedVisible) document.querySelector("#finishedPanel").scrollIntoView({block: "start"});
  });

  document.querySelector("#hideAppBtn").addEventListener("click", () => {
    window.appWindow.hide();
  });

  document.querySelector("#openDataFolderBtn").addEventListener("click", () => {
    window.notesApi.openDataFolder();
  });

  document.querySelector("#undoButton").addEventListener("click", undoLastAction);
  document.querySelector("#dismissUndoButton").addEventListener("click", clearUndo);
  document.addEventListener("keydown", handleGlobalKeydown);
  document.addEventListener("pointerdown", event => {
    document.querySelectorAll(".note-text[style], .editor-text[style]").forEach(field => {
      if (field !== event.target) compactField(field);
    });
  });
  document.addEventListener("focusout", event => {
    if (event.target.matches(".note-text, .editor-text")) compactField(event.target);
  });
  document.addEventListener("focusin", event => {
    const popup = document.querySelector(".reminder-row:popover-open");
    if (popup && !popup.contains(event.target) && !event.target.closest(".reminder-button")) {
      popup.hidePopover();
    }
  });
  window.addEventListener("blur", () => {
    document.querySelector(".reminder-row:popover-open")?.hidePopover();
    document.querySelectorAll(".note-text[style], .editor-text[style]").forEach(compactField);
  });

  setInterval(checkReminders, 15000);
  await checkReminders();
  if (window.labApi) {
    const banner = document.createElement("p");
    banner.textContent = "MCP-labb · Separat testtavla · Använd endast exempeldata. Avsluta via aktivitetsfältet för att koppla från.";
    document.querySelector(".app-shell").prepend(banner);
    window.labApi.connect(handleLabRequest);
  }
}

function compactField(field) {
  field.style.removeProperty("height");
  field.style.removeProperty("width");
  if (!field.style.length) field.removeAttribute("style");
  field.scrollTop = 0;
}

function render() {
  const editor = document.querySelector(".note .details-panel[open]");
  const editingId = editor?.closest(".note").dataset.noteId;
  const scrollTop = editor?.querySelector(".editor-body").scrollTop;
  const draft = editor?.querySelector(".new-checklist-input").value;
  const sections = [...(editor?.querySelectorAll("details") || [])].map(section => section.open);
  if (editor) {
    document.body.append(undoToast);
    editor.close();
  }
  allLanes().forEach((lane) => {
    const container = document.querySelector(`[data-notes-lane="${lane}"]`);
    if (!container) return;

    container.replaceChildren();

    state[lane].forEach((note, index) => {
      container.appendChild(createNoteElement(note, lane, index));
    });

    const counter = document.querySelector(`#count-${lane}`);
    if (counter) counter.textContent = state[lane].length;
  });

  filterBoard();
  if (editingId) {
    const card = [...document.querySelectorAll(".note")].find(el => el.dataset.noteId === editingId);
    if (card) {
      card.querySelector(".new-checklist-input").value = draft;
      card.querySelectorAll("details").forEach((section, i) => section.open = sections[i]);
      card.querySelector(".details-button").click();
      card.querySelector(".editor-body").scrollTop = scrollTop;
    }
  }
}

function panelHidden() {
  return document.querySelector("#finishedPanel").classList.contains("is-hidden");
}

function renderFinishedPanel() {
  const panel = document.querySelector("#finishedPanel");
  const button = document.querySelector("#finishedToggleBtn");

  panel.classList.toggle("is-hidden", !finishedVisible);
  button.textContent = (finishedVisible ? tr("Dölj arkiv") : tr("Arkiv")) + " (" + state.finished.length + ")";
  button.setAttribute("aria-expanded", String(finishedVisible));
}

function createNoteElement(note, lane, index) {
  const fragment = template.content.cloneNode(true);
  const element = fragment.querySelector(".note");
  const checkbox = fragment.querySelector('.done-toggle input[type="checkbox"]');
  const textarea = fragment.querySelector(".note-text");
  const deleteButton = fragment.querySelector(".delete-button");
  const boldButton = fragment.querySelector(".bold-button");
  const starButton = fragment.querySelector(".star-button");
  const detailsButton = fragment.querySelector(".details-button");
  const reminderButton = fragment.querySelector(".reminder-button");
  const reminderInput = fragment.querySelector(".reminder-input");
  const quickReminderButtons = fragment.querySelectorAll(".quick-reminder-button");
  const clearReminderButton = fragment.querySelector(".clear-reminder-button");
  const checklistItems = fragment.querySelector(".checklist-items");
  const checklistForm = fragment.querySelector(".checklist-form");
  const newChecklistInput = fragment.querySelector(".new-checklist-input");
  const linkInput = fragment.querySelector(".link-input");
  const openLinkButton = fragment.querySelector(".open-link-button");
  const recurrenceType = fragment.querySelector(".recurrence-type");
  const recurrenceWeekday = fragment.querySelector(".recurrence-weekday");
  const progressEnabled = fragment.querySelector(".progress-enabled");
  const progressInput = fragment.querySelector(".progress-input");

  setupCardExtras(element, note);
  element.dataset.noteId = note.id;
  element.dataset.lane = lane;
  element.dataset.index = index;
  const editor = element.querySelector(".details-panel");
  const editorText = element.querySelector(".editor-text");
  element.querySelector(".editor-lane").textContent = laneLabel(lane);
  textarea.value = editorText.value = note.text;
  linkInput.value = note.link;
  recurrenceType.value = note.recurrence ? note.recurrence.type : "";
  recurrenceWeekday.value = String(note.recurrence ? note.recurrence.weekday : new Date().getDay());
  progressEnabled.checked = note.progressEnabled;
  progressInput.value = String(note.progress);

  applyNotePresentation(element, note, lane);
  renderChecklistItems();

  element.addEventListener("dragstart", (event) => {
    if (event.target.closest("button, input, textarea, select, label")) {
      event.preventDefault();
      return;
    }

    draggedNoteId = note.id;
    event.dataTransfer.setData("text/plain", note.id);
    event.dataTransfer.effectAllowed = "move";
    element.classList.add("dragging");
  });

  element.addEventListener("dragend", () => {
    draggedNoteId = null;
    element.classList.remove("dragging");
    clearDropMarkers();
  });

  element.addEventListener("dragover", (event) => {
    event.preventDefault();
    event.stopPropagation();

    if (!draggedNoteId || draggedNoteId === note.id) return;

    clearDropMarkers();
    const rect = element.getBoundingClientRect();
    const isBefore = event.clientY < rect.top + rect.height / 2;
    element.classList.add(isBefore ? "drop-before" : "drop-after");
  });

  element.addEventListener("dragleave", () => {
    element.classList.remove("drop-before", "drop-after");
  });

  element.addEventListener("drop", async (event) => {
    event.preventDefault();
    event.stopPropagation();

    const sourceId = draggedNoteId || event.dataTransfer.getData("text/plain");
    if (!sourceId || sourceId === note.id) return;

    const rect = element.getBoundingClientRect();
    const isBefore = event.clientY < rect.top + rect.height / 2;

    await moveNoteToPosition(sourceId, lane, index + (isBefore ? 0 : 1));
    draggedNoteId = null;
    clearDropMarkers();
  });

  checkbox.addEventListener("change", async () => {
    const current = findNote(note.id);
    if (!current) return;

    current.note.done = checkbox.checked;
    current.note.completedAt = checkbox.checked ? Date.now() : 0;

    if (checkbox.checked && !current.note.recurrenceArchived) {
      scheduleNextOccurrence(current.note);
    } else {
      current.note.nextOccurrenceOn = "";
    }

    applyNotePresentation(element, current.note, current.lane);
    await saveState();
  });

  const saveNoteText = debounce(saveState, 160);
  for (const field of [textarea, editorText]) {
    field.addEventListener("input", () => {
      const current = findNote(note.id);
      if (!current) return;
      current.note.text = field.value;
      const other = field === textarea ? editorText : textarea;
      other.value = field.value;
      saveNoteText();
    });
  }

  starButton.addEventListener("click", async () => {
    const current = findNote(note.id);
    if (!current) return;

    current.note.starred = !current.note.starred;
    applyNotePresentation(element, current.note, current.lane);
    await saveState();
  });

  boldButton.addEventListener("click", async () => {
    const current = findNote(note.id);
    if (!current) return;

    current.note.bold = !current.note.bold;
    applyNotePresentation(element, current.note, current.lane);
    await saveState();
  });

  detailsButton.addEventListener("click", () => {
    element.draggable = false;
    editor.append(undoToast);
    editor.showModal();
    editor.querySelector(".editor-body").scrollTop = 0;
  });
  editor.querySelector(".editor-close").addEventListener("click", () => editor.close());
  editor.addEventListener("close", () => {
    if (editor.open) return;
    if (editor.contains(undoToast)) document.body.append(undoToast);
    element.draggable = true;
    if (element.isConnected) detailsButton.focus({ preventScroll: true });
  });

  const popup = element.querySelector(".reminder-row");
  reminderButton.popoverTargetElement = popup;
  popup.addEventListener("beforetoggle", event => {
    if (event.newState === "open") {
      reminderInput.value = findNote(note.id)?.note.reminderAt || "";
    }
  });
  popup.querySelector(".reminder-close").addEventListener("click", () => popup.hidePopover());

  reminderInput.addEventListener("change", async () => {
    await setNoteReminder(note.id, reminderInput.value, element);
  });

  quickReminderButtons.forEach((button) => {
    button.addEventListener("click", async () => {
      const days = Number(button.dataset.reminderDays);
      popup.hidePopover();
      await setNoteReminder(note.id, reminderFromNow(days), element);
    });
  });

  clearReminderButton.addEventListener("click", async () => {
    const current = findNote(note.id);
    popup.hidePopover();
    if (!current || !current.note.reminderAt) return;

    const action = {
      type: "restore-reminder",
      noteId: note.id,
      reminderAt: current.note.reminderAt,
      reminded: current.note.reminded,
      repeatReminderTime: current.note.repeatReminderTime
    };

    await setNoteReminder(note.id, "", element);
    offerUndo(action, tr("Påminnelsen rensades"));
  });

  recurrenceType.addEventListener("change", async () => {
    const current = findNote(note.id);
    if (!current || current.note.recurrenceArchived) return;

    if (recurrenceType.value === "weekly") {
      current.note.recurrence = {
        type: "weekly",
        weekday: Number(recurrenceWeekday.value)
      };
      current.note.recurrenceArchived = false;
      if (current.note.done) scheduleNextOccurrence(current.note);
    } else {
      current.note.recurrence = null;
      current.note.recurrenceArchived = false;
      current.note.nextOccurrenceOn = "";
    }

    applyNotePresentation(element, current.note, current.lane);
    await saveState();
  });

  recurrenceWeekday.addEventListener("change", async () => {
    const current = findNote(note.id);
    if (!current || !current.note.recurrence || current.note.recurrenceArchived) return;

    current.note.recurrence.weekday = Number(recurrenceWeekday.value);
    if (current.note.done) scheduleNextOccurrence(current.note);
    applyNotePresentation(element, current.note, current.lane);
    await saveState();
  });

  const saveLink = debounce(saveState, 180);
  linkInput.addEventListener("input", () => {
    const current = findNote(note.id);
    if (!current) return;

    current.note.link = linkInput.value;
    applyNotePresentation(element, current.note, current.lane);
    saveLink();
  });

  openLinkButton.addEventListener("click", async () => {
    const current = findNote(note.id);
    if (!current) return;

    const url = normalizeExternalUrl(current.note.link);
    if (!url) {
      updateLinkControl(linkInput, openLinkButton, current.note.link);
      linkInput.focus();
      return;
    }

    await window.linkApi.open(url);
  });

  progressEnabled.addEventListener("change", async () => {
    const current = findNote(note.id);
    if (!current) return;

    current.note.progressEnabled = progressEnabled.checked;
    applyNotePresentation(element, current.note, current.lane);
    await saveState();
  });

  const saveProgress = debounce(saveState, 160);
  progressInput.addEventListener("input", () => {
    const current = findNote(note.id);
    if (!current || current.note.checklist.length > 0) return;

    current.note.progress = normalizeProgress(progressInput.value);
    applyNotePresentation(element, current.note, current.lane);
    saveProgress();
  });

  checklistForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const text = newChecklistInput.value.trim();
    if (!text) return;

    const current = findNote(note.id);
    if (!current) return;

    current.note.checklist.push({ id: createId(), text, done: false });
    newChecklistInput.value = "";
    await saveState();
    renderChecklistItems();
    applyNotePresentation(element, current.note, current.lane);
    newChecklistInput.focus();
  });

  deleteButton.addEventListener("click", async () => {
    const current = findNote(note.id);
    if (!current) return;

    const action = {
      type: "restore-note",
      lane: current.lane,
      index: current.index,
      note: cloneValue(current.note)
    };

    state[current.lane].splice(current.index, 1);
    await saveAndRender();
    offerUndo(action, tr("Anteckningen togs bort"));
  });

  function renderChecklistItems() {
    const current = findNote(note.id);
    const currentNote = current ? current.note : note;
    const checklistCount = element.querySelector(".checklist-count");
    const stats = checklistProgress(currentNote.checklist);

    checklistItems.replaceChildren();
    checklistCount.textContent = stats.total ? `${stats.completed}/${stats.total}` : "";

    currentNote.checklist.forEach((item, itemIndex) => {
      const row = document.createElement("div");
      const itemCheckbox = document.createElement("input");
      const itemText = document.createElement("textarea");
      const removeButton = document.createElement("button");

      row.className = "checklist-item";
      row.dataset.checklistItemId = item.id;

      itemCheckbox.type = "checkbox";
      itemCheckbox.checked = item.done;
      itemCheckbox.setAttribute("aria-label", document.documentElement.lang === "en" ? `Complete ${item.text}` : `Markera ${item.text} som klar`);

      itemText.rows = 1;
      itemText.className = "checklist-text-input";
      itemText.value = item.text;
      itemText.maxLength = 180;
      itemText.dataset.focusRole = "checklist-item";
      itemText.dataset.checklistItemId = item.id;
      itemText.setAttribute("aria-label", tr("Text för checklistpunkt"));

      removeButton.type = "button";
      removeButton.className = "remove-checklist-button";
      removeButton.textContent = "×";
      removeButton.setAttribute("aria-label", tr("Ta bort ") + item.text);

      itemCheckbox.addEventListener("change", async () => {
        const latest = findChecklistItem(note.id, item.id);
        if (!latest) return;

        latest.item.done = itemCheckbox.checked;
        await saveState();
        const stats = checklistProgress(latest.note.checklist);
        checklistCount.textContent = stats.total ? `${stats.completed}/${stats.total}` : "";
        const latestNote = findNote(note.id);
        if (latestNote) applyNotePresentation(element, latestNote.note, latestNote.lane);
      });

      const saveChecklistText = debounce(saveState, 180);
      itemText.addEventListener("input", () => {
        const latest = findChecklistItem(note.id, item.id);
        if (!latest) return;

        latest.item.text = itemText.value;
        saveChecklistText();
      });

      removeButton.addEventListener("click", async () => {
        const latest = findChecklistItem(note.id, item.id);
        if (!latest) return;

        const action = {
          type: "restore-checklist-item",
          noteId: note.id,
          index: latest.index,
          item: cloneValue(latest.item)
        };

        latest.note.checklist.splice(latest.index, 1);
        await saveState();
        renderChecklistItems();
        applyNotePresentation(element, latest.note, latest.lane);

        const inputs = checklistItems.querySelectorAll(".checklist-text-input");
        const nextInput = inputs[itemIndex] || inputs[itemIndex - 1] || newChecklistInput;
        nextInput.focus();
        offerUndo(action, tr("Checklistpunkten togs bort"));
      });

      row.append(itemCheckbox, itemText, removeButton);
      checklistItems.appendChild(row);
    });
  }

  return element;
}

function applyNotePresentation(element, note, lane) {
  const checkbox = element.querySelector('.done-toggle input[type="checkbox"]');
  const starButton = element.querySelector(".star-button");
  const boldButton = element.querySelector(".bold-button");
  const reminderButton = element.querySelector(".reminder-button");
  const reminderInput = element.querySelector(".reminder-input");
  const reminderSummary = element.querySelector(".reminder-summary");
  const repeatSummary = element.querySelector(".repeat-summary");
  const checklistSummary = element.querySelector(".checklist-summary");
  const linkSummary = element.querySelector(".link-summary");
  const nextOccurrenceSummary = element.querySelector(".next-occurrence-summary");
  const recurrenceType = element.querySelector(".recurrence-type");
  const recurrenceWeekday = element.querySelector(".recurrence-weekday");
  const linkInput = element.querySelector(".link-input");
  const openLinkButton = element.querySelector(".open-link-button");
  const progressEnabled = element.querySelector(".progress-enabled");
  const progressInput = element.querySelector(".progress-input");
  const progressControlOutput = element.querySelector(".progress-controls output");
  const noteProgress = element.querySelector(".note-progress");
  const progressBar = element.querySelector(".note-progress-track span");
  const progressOutput = element.querySelector(".note-progress > output");
  const checklistStats = checklistProgress(note.checklist);
  const displayedProgress = checklistStats.total > 0 ? checklistStats.percent : note.progress;

  updateQuickList(element, note);
  element.classList.toggle("done", note.done);
  element.classList.toggle("is-bold", note.bold);
  element.classList.toggle("is-starred", note.starred);
  element.classList.toggle("is-overdue", isOverdue(note, lane));

  checkbox.checked = note.done;
  starButton.classList.toggle("is-active", note.starred);
  starButton.setAttribute("aria-pressed", String(note.starred));
  starButton.title = note.starred ? tr("Ta bort viktig-markering") : tr("Markera som viktig");
  starButton.setAttribute("aria-label", starButton.title);
  boldButton.classList.toggle("is-active", note.bold);
  boldButton.setAttribute("aria-pressed", String(note.bold));
  reminderButton.classList.toggle("has-reminder", Boolean(note.reminderAt));
  if (!reminderInput.closest(":popover-open")) reminderInput.value = note.reminderAt || "";

  setSummary(reminderSummary, note.reminderAt ? `${formatReminder(note.reminderAt)}` : "");
  setSummary(
    repeatSummary,
    note.recurrence
      ? `↻ ${note.recurrenceArchived ? tr("Tidigare varje") : tr("Varje")} ${document.documentElement.lang === 'en' ? ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][note.recurrence.weekday] : weekdayLabel(note.recurrence.weekday)}`
      : ""
  );
  setSummary(
    checklistSummary,
    checklistStats.total ? `☑ ${checklistStats.completed}/${checklistStats.total}` : ""
  );
  setSummary(linkSummary, formatLinkSummary(note.link));
  element.querySelector(".link-status").textContent = formatLinkSummary(note.link) || (note.link ? tr("Kontrollera adressen") : "");
  element.querySelector(".repeat-status").textContent = repeatSummary.textContent;
  element.querySelector(".progress-status").textContent = note.progressEnabled ? displayedProgress + "%" : "";
  element.querySelector(".progress-help").hidden = !checklistStats.total;

  recurrenceType.value = note.recurrence ? note.recurrence.type : "";
  recurrenceType.disabled = note.recurrenceArchived;
  recurrenceWeekday.disabled = !note.recurrence || note.recurrenceArchived;
  if (note.recurrence) recurrenceWeekday.value = String(note.recurrence.weekday);
  setSummary(
    nextOccurrenceSummary,
    note.nextOccurrenceOn ? `${document.documentElement.lang === "en" ? "Next" : "Nästa gång"}: ${formatDateKey(note.nextOccurrenceOn)}` : ""
  );

  progressEnabled.checked = note.progressEnabled;
  progressInput.disabled = checklistStats.total > 0;
  progressInput.title = checklistStats.total > 0
    ? tr("Progress räknas automatiskt från checklistan")
    : "";
  progressInput.value = String(displayedProgress);
  progressControlOutput.value = `${displayedProgress}%`;
  progressControlOutput.textContent = `${displayedProgress}%`;
  noteProgress.classList.toggle("is-hidden", !note.progressEnabled);
  progressBar.style.width = `${displayedProgress}%`;
  progressOutput.value = `${displayedProgress}%`;
  progressOutput.textContent = `${displayedProgress}%`;

  if (linkInput !== document.activeElement) linkInput.value = note.link;
  updateLinkControl(linkInput, openLinkButton, note.link);
}

async function setNoteReminder(noteId, value, element) {
  const current = findNote(noteId);
  if (!current) return;

  clearUndo();
  current.note.reminderAt = value || "";
  current.note.reminded = false;
  current.note.repeatReminderTime = getTimeFromDateTimeLocal(current.note.reminderAt);
  applyNotePresentation(element, current.note, current.lane);
  await saveState();
}

function updateLinkControl(input, button, value) {
  const isValid = Boolean(normalizeExternalUrl(value));
  button.disabled = !isValid;
  input.classList.toggle("is-invalid", Boolean(value.trim()) && !isValid);
  input.setAttribute("aria-invalid", String(Boolean(value.trim()) && !isValid));
}

function setSummary(element, text) {
  element.textContent = text;
  element.classList.toggle("is-hidden", !text);
}

function isOverdue(note, lane) {
  if (!note.reminderAt || note.done || lane === "finished") return false;

  const reminderTime = new Date(note.reminderAt).getTime();
  return Number.isFinite(reminderTime) && reminderTime <= Date.now();
}

async function moveNoteToLaneEnd(noteId, targetLane) {
  const current = findNote(noteId);
  if (!current) return;

  const original = { lane: current.lane, index: current.index };
  state[current.lane].splice(current.index, 1);
  state[targetLane].push(current.note);

  await saveAndRender();
  offerUndo({ type: "move-note", noteId, ...original }, tr("Anteckningen flyttades"));
}

async function moveNoteToPosition(noteId, targetLane, targetIndex) {
  const current = findNote(noteId);
  if (!current) return;

  const original = { lane: current.lane, index: current.index };
  state[current.lane].splice(current.index, 1);

  let insertIndex = targetIndex;
  if (current.lane === targetLane && current.index < targetIndex) {
    insertIndex = targetIndex - 1;
  }

  insertIndex = Math.max(0, Math.min(insertIndex, state[targetLane].length));
  state[targetLane].splice(insertIndex, 0, current.note);

  await saveAndRender();
  offerUndo({ type: "move-note", noteId, ...original }, tr("Anteckningen flyttades"));
}

function moveCompletedToFinished() {
  const moves = [];

  activeLanes().forEach((lane) => {
    const remaining = [];

    state[lane].forEach((note, index) => {
      if (note.done) {
        moves.push({ noteId: note.id, lane, index });
        state.finished.push(note);
      } else {
        remaining.push(note);
      }
    });

    state[lane] = remaining;
  });

  return moves;
}

function findNote(noteId) {
  for (const lane of allLanes()) {
    const index = state[lane].findIndex((item) => item.id === noteId);
    if (index >= 0) return { lane, index, note: state[lane][index] };
  }

  return null;
}

function findChecklistItem(noteId, itemId) {
  const current = findNote(noteId);
  if (!current) return null;

  const itemIndex = current.note.checklist.findIndex((item) => item.id === itemId);
  if (itemIndex < 0) return null;

  return {
    lane: current.lane,
    note: current.note,
    item: current.note.checklist[itemIndex],
    index: itemIndex
  };
}

async function saveState() {
  const error = document.querySelector("#storageError");
  try {
    await window.notesApi.save(state);
    error.hidden = true;
  } catch (err) {
    error.hidden = false;
    error.textContent = tr("Ändringarna kunde inte sparas. Kontrollera datamappen och ledigt diskutrymme.");
    throw err;
  }
}

async function saveAndRender() {
  await saveState();
  render();
}

function offerUndo(action, message) {
  undoAction = action;
  undoMessage.textContent = message;
  undoToast.classList.remove("is-hidden");

  clearTimeout(undoTimeout);
  undoTimeout = setTimeout(clearUndo, UNDO_DURATION_MS);
}

function clearUndo() {
  undoAction = null;
  clearTimeout(undoTimeout);
  undoTimeout = null;
  undoToast.classList.add("is-hidden");
}

async function undoLastAction() {
  const action = undoAction;
  if (!action) return;
  clearUndo();

  if (action.type === "remove-copy") {
    const copy = findNote(action.noteId);
    if (copy) state[copy.lane].splice(copy.index, 1);
  }
  if (action.type === "restore-color") {
    const current = findNote(action.noteId);
    if (current) current.note.colorId = action.colorId;
  }
  if (action.type === "restore-note") {
    if (!findNote(action.note.id)) {
      const index = Math.max(0, Math.min(action.index, state[action.lane].length));
      state[action.lane].splice(index, 0, action.note);
    }
  }

  if (action.type === "move-note") {
    const current = findNote(action.noteId);
    if (current) {
      if (action.completion) Object.assign(current.note, action.completion);
      state[current.lane].splice(current.index, 1);
      const index = Math.max(0, Math.min(action.index, state[action.lane].length));
      state[action.lane].splice(index, 0, current.note);
    }
  }

  if (action.type === "restore-moves") {
    const notesById = new Map();

    action.moves.forEach((move) => {
      const current = findNote(move.noteId);
      if (!current) return;
      state[current.lane].splice(current.index, 1);
      notesById.set(move.noteId, current.note);
    });

    activeLanes().forEach((lane) => {
      action.moves
        .filter((move) => move.lane === lane)
        .sort((a, b) => a.index - b.index)
        .forEach((move) => {
          const note = notesById.get(move.noteId);
          if (!note) return;
          const index = Math.max(0, Math.min(move.index, state[lane].length));
          state[lane].splice(index, 0, note);
        });
    });
  }

  if (action.type === "restore-checklist-item") {
    const current = findNote(action.noteId);
    if (current && !current.note.checklist.some((item) => item.id === action.item.id)) {
      const index = Math.max(0, Math.min(action.index, current.note.checklist.length));
      current.note.checklist.splice(index, 0, action.item);
    }
  }

  if (action.type === "restore-reminder") {
    const current = findNote(action.noteId);
    if (current) {
      current.note.reminderAt = action.reminderAt;
      current.note.reminded = action.reminded;
      current.note.repeatReminderTime = action.repeatReminderTime;
    }
  }

  await saveAndRender();
  focusAfterUndo(action);
}

function focusAfterUndo(action) {
  const noteId = action.noteId || action.note?.id || action.moves?.[0]?.noteId;
  if (!noteId) return;

  const noteElement = [...document.querySelectorAll(".note")]
    .find((element) => element.dataset.noteId === noteId);
  if (!noteElement) return;

  if (action.type === "restore-checklist-item") {
    if (!document.querySelector("dialog[open]")) noteElement.querySelector(".details-button").click();
    const checklistInput = [...noteElement.querySelectorAll(".checklist-text-input")]
      .find((input) => input.dataset.checklistItemId === action.item.id);
    checklistInput?.focus();
    return;
  }

  if (action.type === "restore-reminder") {
    noteElement.querySelector(".reminder-button")?.focus();
    return;
  }

  noteElement.querySelector(".note-text")?.focus();
}

function handleGlobalKeydown(event) {
  if (document.querySelector("#settings[open], #cardMenu:popover-open")) return;
  if (!document.querySelector("dialog[open]")) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f") {
      event.preventDefault();
      search.focus();
      search.select();
      return;
    }
    if (event.key === "Escape" && search.value && !document.querySelector(":popover-open")) {
      event.preventDefault();
      search.value = "";
      filterBoard();
      return;
    }
  }
  if (event.key === "Escape" && document.querySelector(":popover-open")) return;
  if (event.key === "Escape" && undoAction && !document.querySelector("dialog[open]")) {
    clearUndo();
    return;
  }

  if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "z") return;
  if (isTextEditingTarget(event.target) || !undoAction) return;

  event.preventDefault();
  undoLastAction();
}

function isTextEditingTarget(target) {
  return target instanceof HTMLElement
    && (target.matches("input, textarea, select") || target.isContentEditable);
}

function refreshTimeSensitiveUi() {
  document.querySelectorAll(".note").forEach((element) => {
    const current = findNote(element.dataset.noteId);
    if (!current) return;

    element.classList.toggle("is-overdue", isOverdue(current.note, current.lane));
  });
}

function renderPreservingFocus() {
  const active = document.activeElement;
  const noteElement = active instanceof HTMLElement ? active.closest(".note") : null;
  const descriptor = noteElement && active.dataset.focusRole
    ? {
        noteId: noteElement.dataset.noteId,
        role: active.dataset.focusRole,
        checklistItemId: active.dataset.checklistItemId || "",
        selectionStart: typeof active.selectionStart === "number" ? active.selectionStart : null,
        selectionEnd: typeof active.selectionEnd === "number" ? active.selectionEnd : null,
        value: "value" in active ? active.value : null
      }
    : null;

  render();

  if (!descriptor) return;
  const nextNote = [...document.querySelectorAll(".note")]
    .find((element) => element.dataset.noteId === descriptor.noteId);
  if (!nextNote) return;

  const candidates = [...nextNote.querySelectorAll(`[data-focus-role="${descriptor.role}"]`)];
  const nextActive = descriptor.checklistItemId
    ? candidates.find((candidate) => candidate.dataset.checklistItemId === descriptor.checklistItemId)
    : candidates[0];

  if (!nextActive) return;
  if (descriptor.value !== null && "value" in nextActive) nextActive.value = descriptor.value;
  nextActive.focus();

  if (descriptor.selectionStart !== null && typeof nextActive.setSelectionRange === "function") {
    nextActive.setSelectionRange(descriptor.selectionStart, descriptor.selectionEnd);
  }
}

function clearDropMarkers() {
  document.querySelectorAll(".drop-before, .drop-after").forEach((element) => {
    element.classList.remove("drop-before", "drop-after");
  });
}

async function checkReminders() {
  const now = Date.now();
  const activatedCount = activateDueRecurrences(state, { now: new Date(now), createId });
  let changed = activatedCount > 0;

  if (activatedCount > 0) clearUndo();

  for (const lane of activeLanes()) {
    for (const note of state[lane]) {
      if (!shouldTriggerReminder(note, lane, now)) continue;

      note.reminded = true;
      changed = true;

      await window.reminderApi.show({
        title: `${tr("Påminnelse")}: ${laneLabel(lane)}`,
        body: note.text || "Du har en uppgift."
      });
    }
  }

  if (changed) await saveState();

  if (activatedCount > 0) {
    renderPreservingFocus();
  } else {
    refreshTimeSensitiveUi();
  }
}

function formatReminder(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;

  return new Intl.DateTimeFormat((document.documentElement.lang === "en" ? "en-GB" : "sv-SE"), {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);
}

function formatDateKey(value) {
  const date = new Date(`${value}T12:00:00`);
  if (!Number.isFinite(date.getTime())) return value;

  return new Intl.DateTimeFormat((document.documentElement.lang === "en" ? "en-GB" : "sv-SE"), {
    weekday: "long",
    day: "numeric",
    month: "long"
  }).format(date);
}

function formatLinkSummary(value) {
  const normalized = normalizeExternalUrl(value);
  if (!normalized) return "";

  try {
    return `🔗 ${new URL(normalized).hostname.replace(/^www\./, "")}`;
  } catch {
    return "";
  }
}

function laneLabel(lane) {
  if (state.columns?.[lane]) return state.columns[lane];
  if (preferences?.labels[lane]) return preferences.labels[lane];
  if (lane === "today") return "Today";
  if (lane === "tomorrow") return "Tomorrow";
  if (lane === "whenever") return "Whenever";
  if (lane === "finished") return "Finished";
  return lane;
}

function createId() {
  if (window.crypto && crypto.randomUUID) {
    return crypto.randomUUID();
  }

  return `note-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function cloneValue(value) {
  if (typeof structuredClone === "function") return structuredClone(value);
  return JSON.parse(JSON.stringify(value));
}

function debounce(fn, delay) {
  let timeout;

  return (...args) => {
    clearTimeout(timeout);
    timeout = setTimeout(() => fn(...args), delay);
  };
}

function applyPreferences(value) {
  preferences = value;
  document.body.dataset.theme = value.theme;
  document.body.classList.toggle("pin-stars", state.pinStars);
  document.body.classList.toggle("show-tools", value.showTools);
  document.documentElement.style.setProperty("--note-size", value.size + "px");
  for (const lane of allLanes()) {
    const column = document.querySelector('[data-lane="' + lane + '"].lane');
    const label = laneLabel(lane);
    column.querySelector("h2").textContent = label;
    column.querySelector(".note-form input")?.setAttribute("aria-label", tr("Ny anteckning för ") + label);
    column.querySelectorAll(".editor-lane").forEach(tag => tag.textContent = label);
  }
  document.querySelector("#finishedPanel").setAttribute("aria-label", laneLabel("finished"));
  document.querySelector("#moveCompletedBtn").title = tr("Flytta klara kort till ") + laneLabel("finished");
  renderFinishedPanel();
}

async function setupPreferences() {
  const dialog = document.querySelector("#settings");
  const form = document.querySelector("#settingsForm");
  const fields = form.elements;
  document.querySelector("#aiLearn").onclick = () => window.linkApi.open("https://github.com/marremannen-tech/Today-Tomorrow#ai-integration");
  const error = document.querySelector("#settingsError");
  const button = document.querySelector("#settingsBtn");
  const save = form.querySelector('[type="submit"]');

  function updateSample() {
    document.querySelector("#sizeValue").textContent = fields.size.value + " px";
    document.querySelector("#sampleText").style.fontSize = fields.size.value + "px";
  }

  function fillView(value) {
    for (const lane of LANES) fields[lane].value = value.labels[lane] || fields[lane].placeholder;
    fields.theme.value = value.theme || "pink";
    document.body.dataset.theme = fields.theme.value;
    fields.size.value = value.size;
    fields.showTools.checked = value.showTools;
    updateSample();
  }

  form.addEventListener("change", event => {
    if (event.target.name === "theme") document.body.dataset.theme = fields.theme.value;
  });
  dialog.addEventListener("close", () => document.body.dataset.theme = preferences?.theme || "pink");
  fields.size.addEventListener("input", updateSample);
  document.querySelector("#cancelSettings").onclick = () => dialog.close();
  document.querySelector("#resetView").onclick = () => fillView({ labels: {}, size: 14, showTools: false });
  button.onclick = () => {
    error.hidden = true;
    if (preferences) {
      fields.language.value = preferences.language;
      fillView(preferences);
      fillBoardSettings();
      dialog.querySelector(".editor-body").scrollTop = 0;
      fields.onTop.checked = preferences.onTop;
      fields.launch.checked = preferences.launch;
      fields.launch.disabled = !preferences.canLaunch;
      document.querySelector("#launchHint").hidden = preferences.canLaunch;
    } else {
      error.hidden = false;
      error.textContent = tr("Starta om appen för att läsa in inställningarna.");
      save.disabled = true;
    }
    dialog.showModal();
  };
  form.addEventListener("submit", async event => {
    event.preventDefault();
    save.disabled = true;
    error.hidden = true;
    const launch = fields.launch.checked;
    try {
      const pending = readBoardSettings();
      const result = await window.preferencesApi.save({
        language: fields.language.value,
        labels: Object.fromEntries(LANES.map(lane => [lane, fields[lane].value.trim()])),
        size: fields.size.valueAsNumber,
        theme: fields.theme.value,
        showTools: fields.showTools.checked,
        onTop: fields.onTop.checked,
        launch
      });
      await saveBoardSettings(pending);
      applyPreferences(result);
      if (result.language !== document.documentElement.lang) return location.reload();
      if (result.canLaunch && launch !== result.launch) {
        fields.launch.checked = result.launch;
        error.textContent = tr("Kontrollera autostart i Windows. Övriga inställningar har sparats.");
        error.hidden = false;
      } else {
        dialog.close();
      }
    } catch (err) {
      error.textContent = err instanceof RangeError ? err.message : tr("Kunde inte spara alla inställningar. Försök igen.");
      error.hidden = false;
      error.scrollIntoView({block:"nearest"});
    } finally {
      save.disabled = false;
    }
  });
  button.disabled = true;
  try {
    applyPreferences(await window.preferencesApi.load());
  } catch (err) {
    console.error(err);
  } finally {
    button.disabled = false;
  }
}

function bindForm(form) {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const lane = form.dataset.formLane;
    const input = form.querySelector("input");
    const text = input.value.trim();

    if (!text) return;
    search.value = "";

    state[lane].push(createNote(text, { createId }));
    input.value = "";
    await saveAndRender();
    input.focus();
  });
}

function bindLane(laneElement) {
  laneElement.addEventListener("dragover", (event) => {
    event.preventDefault();
    laneElement.classList.add("drag-over");
  });

  laneElement.addEventListener("dragleave", () => {
    laneElement.classList.remove("drag-over");
  });

  laneElement.addEventListener("drop", async (event) => {
    event.preventDefault();
    laneElement.classList.remove("drag-over");

    const targetLane = laneElement.dataset.lane;
    const noteId = draggedNoteId || event.dataTransfer.getData("text/plain");

    if (!noteId || !targetLane) return;

    await moveNoteToLaneEnd(noteId, targetLane);
    clearDropMarkers();
    draggedNoteId = null;
  });
}

// The running board owns all writes.
async function handleLabRequest({ tool, args, requestId }) {
  const live = false;
  const board = live ? "Today Tomorrow Whenever" : "MCP preview";
  const lanes = activeLanes();
  if (tool === "board_info") {
    return {
      board, colors:state.colors,
      now: window.NoteCore.toDateTimeLocalValue(new Date()),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      columns: lanes.map(id => ({ id, name: laneLabel(id), count: state[id].length }))
    };
  }
  if (tool === "list_notes" || live && tool === "list_archive") {
    const source = tool === "list_archive" ? ["finished"] : lanes;
    const matches = source.flatMap(lane => state[lane].filter(note => !args.query ||
      window.NoteCore.matchesSearch(note,args.query,state.colors.find(c => c.id === note.colorId)?.name))
      .map(({id,text,starred,reminderAt,done,colorId,checklist,link}) =>
        ({id,lane,text,starred,reminderAt,done,colorId,checklist,link})));
    const offset = args.offset || 0;
    return { total:matches.length, notes:matches.slice(offset,offset+50) };
  }
  const actions = {
    create_note:["Skapa kort","Create card"], move_note:["Flytta kort","Move card"],
    set_reminder:["Ställ in påminnelse","Set reminder"], clear_reminder:["Rensa påminnelse","Clear reminder"],
    edit_note:["Ändra text","Edit text"],set_star:["Ändra prioritet","Change priority"],
    set_checklist:["Ersätt checklistan","Replace checklist"],set_color:["Byt färg","Change color"]
  };
  if (!Object.hasOwn(actions,tool) || (!live && !["create_note","move_note","set_reminder"].includes(tool)))
    return {error:"Unknown tool."};
  if (document.querySelector("dialog[open], .reminder-row:popover-open") || draggedNoteId || draggedColumn) {
    return { error: "Finish editing the board first." };
  }
  const creating = tool === "create_note";
  const found = creating ? null : findNote(args.id);
  if (!creating && (!found || found.lane === "finished" || found.note.done)) {
    return { error: "Active note not found." };
  }
  const lane = creating || tool === "move_note" ? args.lane : found.lane;
  if (!lanes.includes(lane)) return { error: "Unknown active column. Call board_info." };
  if (creating && (typeof args.text !== "string" || !args.text.trim() || args.text.length > 220)) {
    return { error: "Provide 1 to 220 characters." };
  }
  const reminder = creating || tool === "set_reminder" ? args.reminderAt : undefined;
  if (tool === "set_reminder" || reminder !== undefined) {
    const date = new Date(reminder);
    if (typeof reminder !== "string" || !Number.isFinite(date.getTime()) || date <= new Date()
      || window.NoteCore.toDateTimeLocalValue(date) !== reminder) {
      return { error: "Use a future local time YYYY-MM-DDTHH:mm." };
    }
  }
  if (tool === "edit_note" && (typeof args.text !== "string" || !args.text.trim() || args.text.length > 4000))
    return {error:"Invalid text."};
  if (tool === "set_star" && typeof args.starred !== "boolean") return {error:"Invalid priority."};
  if (tool === "set_color" && args.colorId !== "" && !state.colors.some(c => c.id === args.colorId))
    return {error:"Unknown color."};
  if (tool === "set_checklist" && (!Array.isArray(args.items) || args.items.length > 30 ||
    args.items.some(i => typeof i?.text !== "string" || !i.text.trim() || i.text.length > 180 || typeof i.done !== "boolean")))
    return {error:"Invalid checklist."};
  const note = creating ? createNote(args.text.trim(), { createId }) : found.note;
  if (creating) {
    note.starred = args.starred === true;
    state[lane].push(note);
  }
  if (tool === "move_note" && found.lane !== lane) {
    state[found.lane].splice(found.index, 1);
    state[lane].push(note);
  }
  if (tool === "edit_note") note.text = args.text.trim();
  if (tool === "set_star") note.starred = args.starred;
  if (tool === "set_color") note.colorId = args.colorId;
  if (tool === "set_checklist") note.checklist = args.items.map(i => ({id:createId(),text:i.text.trim(),done:i.done}));
  if (tool === "clear_reminder") {
    note.reminderAt = "";
    note.reminded = false;
    note.repeatReminderTime = "";
  }
  if (reminder !== undefined) {
    note.reminderAt = reminder;
    note.reminded = false;
    note.repeatReminderTime = getTimeFromDateTimeLocal(reminder);
  }
  await saveState();
  renderPreservingFocus();
  return { board, id: note.id, lane, starred: note.starred, reminderAt: note.reminderAt };
}
