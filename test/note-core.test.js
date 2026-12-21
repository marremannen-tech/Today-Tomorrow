const test = require("node:test");
const assert = require("node:assert/strict");

const {
  activateDueRecurrences,
  checklistProgress,
  getNextWeeklyDateKey,
  normalizeExternalUrl,
  normalizeState,
  reminderFromNow,
  scheduleNextOccurrence,
  shouldTriggerReminder
} = require("../renderer/note-core");

function idFactory() {
  let id = 0;
  return () => `generated-${++id}`;
}

test("legacy notes receive safe defaults without losing existing fields", () => {
  const normalized = normalizeState({
    today: [{
      id: "legacy-1",
      text: "Legacy note",
      done: true,
      bold: true,
      reminderAt: "2026-08-22T09:30",
      reminded: true,
      createdAt: 123
    }]
  }, { createId: idFactory(), now: new Date(2026, 7, 21, 12) });

  assert.equal(normalized.today[0].text, "Legacy note");
  assert.equal(normalized.today[0].bold, true);
  assert.equal(normalized.today[0].starred, false);
  assert.deepEqual(normalized.today[0].checklist, []);
  assert.equal(normalized.today[0].progress, 0);
  assert.equal(normalized.today[0].recurrence, null);
  assert.equal(normalized.today[0].repeatReminderTime, "09:30");
  assert.deepEqual(normalized.tomorrow, []);
});

test("normalization validates nested checklist, recurrence, and progress", () => {
  const normalized = normalizeState({
    whenever: [{
      id: "note-1",
      text: "Nested",
      progress: 180,
      progressEnabled: true,
      recurrence: { type: "weekly", weekday: 8 },
      nextOccurrenceOn: "not-a-date",
      checklist: [
        { id: "item-1", text: " First ", done: true },
        { text: "", done: false }
      ]
    }]
  }, { createId: idFactory() });

  const note = normalized.whenever[0];
  assert.equal(note.progress, 100);
  assert.equal(note.recurrence, null);
  assert.equal(note.nextOccurrenceOn, "");
  assert.deepEqual(note.checklist, [
    { id: "item-1", text: "First", done: true },
    { id: "generated-1", text: "", done: false }
  ]);
});

test("reminder presets add exactly one day or one week and trim seconds", () => {
  const now = new Date(2026, 7, 21, 10, 15, 42, 900);
  const roundedNow = new Date(2026, 7, 21, 10, 15);
  const inOneDay = new Date(reminderFromNow(1, now));
  const inOneWeek = new Date(reminderFromNow(7, now));

  assert.equal(inOneDay.getTime() - roundedNow.getTime(), 24 * 60 * 60 * 1000);
  assert.equal(inOneWeek.getTime() - roundedNow.getTime(), 7 * 24 * 60 * 60 * 1000);
  assert.equal(inOneDay.getSeconds(), 0);
  assert.equal(inOneWeek.getSeconds(), 0);
});

test("weekly recurrence always selects the next occurrence", () => {
  const monday = new Date(2026, 7, 17, 12);

  assert.equal(getNextWeeklyDateKey(1, monday), "2026-08-24");
  assert.equal(getNextWeeklyDateKey(5, monday), "2026-08-21");
  assert.equal(getNextWeeklyDateKey(0, monday), "2026-08-23");
});

test("a due recurrence in Finished creates one clean active occurrence", () => {
  const state = normalizeState({
    finished: [{
      id: "finished-1",
      text: "Weekly review",
      done: true,
      starred: true,
      link: "example.com",
      checklist: [
        { id: "a", text: "A", done: true },
        { id: "b", text: "B", done: true }
      ],
      progressEnabled: true,
      progress: 100,
      recurrence: { type: "weekly", weekday: 5 },
      nextOccurrenceOn: "2026-08-21",
      repeatReminderTime: "09:00"
    }]
  }, { createId: idFactory() });

  const activated = activateDueRecurrences(state, {
    now: new Date(2026, 7, 21, 8),
    createId: () => "next-1"
  });

  assert.equal(activated, 1);
  assert.equal(state.finished.length, 1);
  assert.equal(state.finished[0].nextOccurrenceOn, "");
  assert.equal(state.finished[0].recurrenceArchived, true);
  assert.equal(state.today.length, 1);
  assert.equal(state.today[0].id, "next-1");
  assert.equal(state.today[0].done, false);
  assert.equal(state.today[0].starred, true);
  assert.equal(state.today[0].link, "example.com");
  assert.equal(state.today[0].progress, 0);
  assert.deepEqual(state.today[0].checklist.map((item) => item.done), [false, false]);
  assert.equal(state.today[0].reminderAt, "2026-08-21T09:00");
  assert.equal(state.today[0].recurrenceArchived, false);
  assert.notEqual(state.today[0].recurrence, state.finished[0].recurrence);

  state.finished[0].nextOccurrenceOn = "2026-08-21";
  assert.equal(scheduleNextOccurrence(state.finished[0], new Date(2026, 7, 21, 8)), "");
  assert.equal(activateDueRecurrences(state, { now: new Date(2026, 7, 21, 8) }), 0);
});

test("a due active recurrence is archived and replaced without duplicating it", () => {
  const state = normalizeState({
    whenever: [{
      id: "active-1",
      text: "Water plants",
      done: true,
      recurrence: { type: "weekly", weekday: 5 },
      nextOccurrenceOn: "2026-08-21"
    }]
  }, { createId: idFactory() });

  assert.equal(activateDueRecurrences(state, {
    now: new Date(2026, 7, 21, 12),
    createId: () => "next-active-1"
  }), 1);
  assert.equal(state.whenever.length, 0);
  assert.equal(state.finished.length, 1);
  assert.equal(state.finished[0].id, "active-1");
  assert.equal(state.finished[0].done, true);
  assert.equal(state.finished[0].recurrenceArchived, true);
  assert.equal(state.today.length, 1);
  assert.equal(state.today[0].id, "next-active-1");
  assert.equal(state.today[0].done, false);
  assert.equal(activateDueRecurrences(state, { now: new Date(2026, 7, 21, 12) }), 0);
});

test("checklist progress is derived consistently", () => {
  assert.deepEqual(checklistProgress([]), { completed: 0, total: 0, percent: 0 });
  assert.deepEqual(
    checklistProgress([{ done: true }, { done: false }, { done: false }]),
    { completed: 1, total: 3, percent: 33 }
  );
});

test("external links allow only safe http and https URLs", () => {
  assert.equal(normalizeExternalUrl("example.com"), "https://example.com/");
  assert.equal(normalizeExternalUrl("https://example.com/path"), "https://example.com/path");
  assert.equal(normalizeExternalUrl("javascript:alert(1)"), "");
  assert.equal(normalizeExternalUrl("data:text/plain,hello"), "");
  assert.equal(normalizeExternalUrl("file:///C:/secret.txt"), "");
  assert.equal(normalizeExternalUrl("https://user:pass@example.com"), "");
  assert.equal(normalizeExternalUrl("example.com:8080/path"), "https://example.com:8080/path");
  assert.equal(normalizeExternalUrl("localhost:3000"), "https://localhost:3000/");
});

test("reminders trigger only once for active, unfinished notes at or after their time", () => {
  const now = new Date(2026, 7, 21, 10, 0);
  const base = { reminderAt: "2026-08-21T10:00", reminded: false, done: false };

  assert.equal(shouldTriggerReminder(base, "today", now), true);
  assert.equal(shouldTriggerReminder({ ...base, reminderAt: "2026-08-21T10:01" }, "today", now), false);
  assert.equal(shouldTriggerReminder({ ...base, reminded: true }, "today", now), false);
  assert.equal(shouldTriggerReminder({ ...base, done: true }, "today", now), false);
  assert.equal(shouldTriggerReminder(base, "finished", now), false);
});
