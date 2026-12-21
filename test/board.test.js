const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { normalizeState, matchesSearch, activateDueRecurrences, duplicateCard } = require("../renderer/note-core");

test("column order ignores deleted columns, duplicates and the archive", () => {
  const board = normalizeState({ "col-new": [], columnOrder: ["whenever", "finished", "whenever", "col-old", "today"] });
  assert.deepEqual(board.columnOrder, ["whenever", "today", "tomorrow", "col-new"]);
  assert.deepEqual(normalizeState(board).columnOrder, board.columnOrder);
});

test("duplicating a card creates independent checklist items without scheduled alerts", () => {
  const source = normalizeState({ today: [{ text: "Rapport", done: true, colorId: "work",
    reminderAt: "2026-12-24T11:00", recurrence: {type:"weekly",weekday:2},
    checklist: [{id:"first",text:"Läs",done:true}] }] }).today[0];
  let id = 0;
  const copy = duplicateCard(source, () => String(++id));
  assert.equal(copy.colorId, "work");
  assert.equal(copy.reminderAt, "");
  assert.equal(copy.recurrence, null);
  assert.equal(copy.done, false);
  assert.deepEqual(copy.checklist, [{id:"2",text:"Läs",done:false}]);
  assert.equal(source.checklist[0].done, true);
});
const { readBoard, writeBoard } = require("../board-storage");

function makeFile(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ttw-board-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "notes.json");
  fs.writeFileSync(file, JSON.stringify({today: [{text: "Första"}], tomorrow: [], whenever: [], finished: []}));
  return file;
}

test("extra columns, editable colors and pinning survive save and reload", t => {
  const file = makeFile(t);
  const board = normalizeState({ ...readBoard(file), columns: {"col-a": "Hem"}, pinStars: false,
    colors: [{id:"custom", name:"Viktigt", color:"#aa6688"}],
    "col-a": [{text:"Hej", colorId:"custom", starred:true}] });
  writeBoard(file, board);
  const copy = normalizeState(readBoard(file));
  assert.deepEqual(copy, board);
  assert.equal(copy["col-a"][0].colorId, "custom");
  assert.equal(copy.columns["col-a"], "Hem");
  assert.equal(copy.pinStars, false);
});

test("search matches words across text, checklist, URL and color", () => {
  const note = {text:"Återbesök", checklist:[{text:"Boka möte"}], link:"https://example.com"};
  assert.ok(matchesSearch(note, "ÅTER möte example väntar", "Väntar"));
  assert.ok(!matchesSearch(note, "åter lunch"));
});

test("recurring tasks in custom columns are archived exactly once", () => {
  const board = normalizeState({"col-a":[{done:true, text:"Ring", colorId:"work",
    recurrence:{type:"weekly",weekday:1}, nextOccurrenceOn:"2026-01-05"}]});
  const now = new Date(2026,0,6);
  assert.equal(activateDueRecurrences(board, {now}), 1);
  assert.equal(activateDueRecurrences(board, {now}), 0);
  assert.equal(board.finished.length, 1);
  assert.equal(board.today[0].colorId, "work");
  assert.equal(board["col-a"].length, 0);
});

test("daily snapshots keep the original version and rotate only five board files", t => {
  const file = makeFile(t);
  const board = readBoard(file);
  const dir = path.join(path.dirname(file),"backups");
  for (let day = 1; day <= 7; day++) {
    board.today[0].text = String(day);
    writeBoard(file, board, new Date(2026,0,day));
    writeBoard(file, board, new Date(2026,0,day,18));
    if (day === 1) {
      assert.equal(readBoard(path.join(dir,"notes-2026-01-01.json")).today[0].text, "Första");
      fs.writeFileSync(path.join(dir,"my-copy.json"), "keep");
    }
  }
  assert.equal(fs.readdirSync(dir).length, 6);
  assert.equal(readBoard(path.join(dir,"notes-2026-01-03.json")).today[0].text, "2");
  assert.equal(readBoard(path.join(dir,"notes-2026-01-07.json")).today[0].text, "6");
  assert.equal(readBoard(file).today[0].text, "7");
});

test("invalid saved data cannot be silently replaced", t => {
  const file = makeFile(t);
  fs.writeFileSync(file, "{");
  assert.throws(() => writeBoard(file,normalizeState({})));
  assert.equal(fs.readFileSync(file,"utf8"),"{");
});
