(function exposeNoteCore(root, factory) {
  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }

  if (root) {
    root.NoteCore = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, () => {
  const LANES = ["today", "tomorrow", "whenever", "finished"];
  const WEEKDAYS = ["söndag", "måndag", "tisdag", "onsdag", "torsdag", "fredag", "lördag"];
  const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
  const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

  function createNote(text, options = {}) {
    const now = options.now instanceof Date ? options.now : new Date();
    const createId = typeof options.createId === "function" ? options.createId : defaultCreateId;

    return {
      id: createId(),
      text,
      done: false,
      bold: false,
      starred: false,
      colorId: "",
      reminderAt: "",
      reminded: false,
      createdAt: now.getTime(),
      completedAt: 0,
      checklist: [],
      link: "",
      progressEnabled: false,
      progress: 0,
      recurrence: null,
      recurrenceArchived: false,
      nextOccurrenceOn: "",
      repeatReminderTime: ""
    };
  }

  const defaultColors = [
    { id: "urgent", name: "Brådskande", color: "#d84b58" },
    { id: "waiting", name: "Väntar", color: "#e69826" },
    { id: "work", name: "Arbete", color: "#467bc9" },
    { id: "personal", name: "Privat", color: "#249675" }
  ];

  function boardLanes(board) {
    const lanes = [...LANES, ...Object.keys(board || {}).filter(id => /^col-[a-z0-9-]+$/.test(id))];
    const order = Array.isArray(board?.columnOrder) ? board.columnOrder : [];
    return [...new Set([...order.filter(id => id !== "finished" && lanes.includes(id)), ...lanes])];
  }

  function duplicateCard(note, createId) {
    return {
      ...createNote(note.text, { createId }),
      bold: note.bold,
      starred: note.starred,
      colorId: note.colorId,
      link: note.link,
      progressEnabled: note.progressEnabled,
      checklist: note.checklist.map(item => ({ id: createId(), text: item.text, done: false }))
    };
  }

  function matchesSearch(note, query, colorName = "") {
    const text = [note.text, note.link, colorName, ...note.checklist.map(item => item.text)]
      .join(" ").toLocaleLowerCase("sv");
    return query.trim().toLocaleLowerCase("sv").split(/\s+/).every(word => text.includes(word));
  }

  function normalizeState(raw, options = {}) {
    const normalized = {
      today: [],
      tomorrow: [],
      whenever: [],
      finished: []
    };

    normalized.columns = {};
    normalized.pinStars = raw?.pinStars !== false;
    normalized.colors = (Array.isArray(raw?.colors) ? raw.colors : defaultColors)
      .filter(item => item && typeof item.name === "string" && typeof item.id === "string"
        && /^#[0-9a-f]{6}$/i.test(item.color))
      .map(({id, name, color}) => ({id, name, color}));
    boardLanes(raw).forEach((lane) => {
      if (!LANES.includes(lane)) normalized.columns[lane] = String(raw.columns?.[lane] || "Ny kolumn");
      const notes = raw && Array.isArray(raw[lane]) ? raw[lane] : [];
      normalized[lane] = notes.map((note) => normalizeNote(note, options));
    });

    normalized.columnOrder = boardLanes(raw).filter(id => id !== "finished");
    return normalized;
  }

  function normalizeNote(raw, options = {}) {
    const note = raw && typeof raw === "object" ? raw : {};
    const now = options.now instanceof Date ? options.now : new Date();
    const createId = typeof options.createId === "function" ? options.createId : defaultCreateId;
    const recurrence = normalizeRecurrence(note.recurrence);
    const checklist = Array.isArray(note.checklist)
      ? note.checklist.map((item) => normalizeChecklistItem(item, createId))
      : [];

    return {
      id: typeof note.id === "string" && note.id ? note.id : createId(),
      text: typeof note.text === "string" ? note.text : "",
      done: Boolean(note.done),
      bold: Boolean(note.bold),
      starred: Boolean(note.starred),
      colorId: typeof note.colorId === "string" ? note.colorId : "",
      reminderAt: typeof note.reminderAt === "string" ? note.reminderAt : "",
      reminded: Boolean(note.reminded),
      createdAt: Number.isFinite(Number(note.createdAt)) ? Number(note.createdAt) : now.getTime(),
      completedAt: Number.isFinite(Number(note.completedAt)) ? Number(note.completedAt) : 0,
      checklist,
      link: typeof note.link === "string" ? note.link : "",
      progressEnabled: Boolean(note.progressEnabled),
      progress: normalizeProgress(note.progress),
      recurrence,
      recurrenceArchived: Boolean(recurrence && note.recurrenceArchived),
      nextOccurrenceOn: recurrence && isValidDateKey(note.nextOccurrenceOn) ? note.nextOccurrenceOn : "",
      repeatReminderTime: TIME_PATTERN.test(note.repeatReminderTime || "")
        ? note.repeatReminderTime
        : getTimeFromDateTimeLocal(note.reminderAt)
    };
  }

  function normalizeChecklistItem(raw, createId = defaultCreateId) {
    const item = raw && typeof raw === "object" ? raw : {};

    return {
      id: typeof item.id === "string" && item.id ? item.id : createId(),
      text: typeof item.text === "string" ? item.text.trim() : "",
      done: Boolean(item.done)
    };
  }

  function normalizeRecurrence(raw) {
    if (!raw || raw.type !== "weekly") return null;

    const weekday = Number(raw.weekday);
    if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) return null;

    return { type: "weekly", weekday };
  }

  function normalizeProgress(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return 0;
    return Math.max(0, Math.min(100, Math.round(number)));
  }

  function checklistProgress(checklist) {
    if (!Array.isArray(checklist) || checklist.length === 0) {
      return { completed: 0, total: 0, percent: 0 };
    }

    const completed = checklist.filter((item) => item && item.done).length;
    return {
      completed,
      total: checklist.length,
      percent: Math.round((completed / checklist.length) * 100)
    };
  }

  function reminderFromNow(days, now = new Date()) {
    const reminder = new Date(now.getTime() + Number(days) * 24 * 60 * 60 * 1000);
    reminder.setSeconds(0, 0);
    return toDateTimeLocalValue(reminder);
  }

  function toDateTimeLocalValue(date) {
    if (!(date instanceof Date) || !Number.isFinite(date.getTime())) return "";

    return `${localDateKey(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  function localDateKey(date = new Date()) {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  function getNextWeeklyDateKey(weekday, from = new Date()) {
    const targetWeekday = Number(weekday);
    if (!Number.isInteger(targetWeekday) || targetWeekday < 0 || targetWeekday > 6) return "";

    const next = new Date(from.getFullYear(), from.getMonth(), from.getDate());
    const distance = (targetWeekday - next.getDay() + 7) % 7 || 7;
    next.setDate(next.getDate() + distance);
    return localDateKey(next);
  }

  function scheduleNextOccurrence(note, now = new Date()) {
    if (
      !note
      || !note.recurrence
      || note.recurrence.type !== "weekly"
      || note.recurrenceArchived
    ) {
      if (note) note.nextOccurrenceOn = "";
      return "";
    }

    note.nextOccurrenceOn = getNextWeeklyDateKey(note.recurrence.weekday, now);
    return note.nextOccurrenceOn;
  }

  function activateDueRecurrences(state, options = {}) {
    const now = options.now instanceof Date ? options.now : new Date();
    const createId = typeof options.createId === "function" ? options.createId : defaultCreateId;
    const today = localDateKey(now);
    const activated = [];
    const archived = [];

    boardLanes(state).forEach((lane) => {
      const remaining = [];

      state[lane].forEach((note) => {
        const isDue = note.done
          && note.recurrence
          && note.recurrence.type === "weekly"
          && !note.recurrenceArchived
          && isValidDateKey(note.nextOccurrenceOn)
          && note.nextOccurrenceOn <= today;

        if (!isDue) {
          remaining.push(note);
          return;
        }

        const occurrenceDate = note.nextOccurrenceOn;
        const nextOccurrence = resetRecurringOccurrence({
          ...note,
          id: createId(),
          recurrence: { ...note.recurrence },
          recurrenceArchived: false
        }, occurrenceDate, now);

        note.nextOccurrenceOn = "";
        note.recurrenceArchived = true;

        if (lane === "finished") {
          remaining.push(note);
        } else {
          archived.push(note);
        }

        activated.push(nextOccurrence);
      });

      state[lane] = remaining;
    });

    state.finished.push(...archived);
    state.today.push(...activated);
    return activated.length;
  }

  function resetRecurringOccurrence(note, occurrenceDate, now) {
    note.done = false;
    note.reminded = false;
    note.completedAt = 0;
    note.createdAt = now.getTime();
    note.recurrenceArchived = false;
    note.nextOccurrenceOn = "";
    note.progress = 0;
    note.checklist = note.checklist.map((item) => ({ ...item, done: false }));
    note.reminderAt = note.repeatReminderTime
      ? `${occurrenceDate}T${note.repeatReminderTime}`
      : "";
    return note;
  }

  function getTimeFromDateTimeLocal(value) {
    if (typeof value !== "string") return "";
    const match = value.match(/T(\d{2}:\d{2})/);
    return match && TIME_PATTERN.test(match[1]) ? match[1] : "";
  }

  function normalizeExternalUrl(value) {
    if (typeof value !== "string") return "";
    const trimmed = value.trim();
    if (!trimmed || /[\u0000-\u001F\u007F]/.test(trimmed)) return "";

    const explicitProtocol = trimmed.match(/^([a-z][a-z\d+.-]*):\/\//i);
    if (explicitProtocol && !/^https?:\/\//i.test(trimmed)) return "";

    const bareScheme = trimmed.match(/^([a-z][a-z\d+.-]*):/i);
    const hostWithPort = /^[^/?#\s:]+:\d+(?:[/?#]|$)/.test(trimmed);
    if (bareScheme && !/^https?:/i.test(trimmed) && !hostWithPort) return "";

    const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

    try {
      const parsed = new URL(candidate);
      if (!['http:', 'https:'].includes(parsed.protocol)) return "";
      if (!parsed.hostname || parsed.username || parsed.password) return "";
      return parsed.toString();
    } catch {
      return "";
    }
  }

  function isValidDateKey(value) {
    if (typeof value !== "string" || !DATE_KEY_PATTERN.test(value)) return false;
    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(year, month - 1, day);
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
  }

  function shouldTriggerReminder(note, lane, now = new Date()) {
    if (!note || !note.reminderAt || note.reminded || note.done || lane === "finished") {
      return false;
    }

    const reminderTime = new Date(note.reminderAt).getTime();
    const nowTime = now instanceof Date ? now.getTime() : Number(now);
    return Number.isFinite(reminderTime) && Number.isFinite(nowTime) && reminderTime <= nowTime;
  }

  function cloneState(state) {
    if (typeof structuredClone === "function") return structuredClone(state);
    return JSON.parse(JSON.stringify(state));
  }

  function weekdayLabel(weekday) {
    return WEEKDAYS[Number(weekday)] || "";
  }

  function pad(value) {
    return String(value).padStart(2, "0");
  }

  function defaultCreateId() {
    if (typeof crypto !== "undefined" && crypto.randomUUID) {
      return crypto.randomUUID();
    }

    return `note-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  return {
    LANES,
    boardLanes,
    matchesSearch,
    duplicateCard,
    WEEKDAYS,
    activateDueRecurrences,
    checklistProgress,
    cloneState,
    createNote,
    getNextWeeklyDateKey,
    getTimeFromDateTimeLocal,
    isValidDateKey,
    localDateKey,
    normalizeExternalUrl,
    normalizeNote,
    normalizeProgress,
    normalizeState,
    reminderFromNow,
    scheduleNextOccurrence,
    shouldTriggerReminder,
    toDateTimeLocalValue,
    weekdayLabel
  };
});
