const fs = require("node:fs");
const path = require("node:path");
const { boardLanes, localDateKey } = require("./renderer/note-core");

function validate(board) {
  if (!board || !boardLanes(board).every(lane => Array.isArray(board[lane]))) {
    throw new Error("Ogiltig tavla");
  }
  return board;
}

function readBoard(file) {
  return validate(JSON.parse(fs.readFileSync(file, "utf8")));
}

function writeBoard(file, board, now = new Date()) {
  const previous = readBoard(file);
  const next = JSON.stringify(validate(board), null, 2);
  const dir = path.join(path.dirname(file), "backups");
  const name = "notes-" + localDateKey(now) + ".json";
  const backup = path.join(dir, name);
  const hasData = data => boardLanes(data).some(lane => data[lane].length) || Object.keys(data.columns || {}).length;
  if (!fs.existsSync(backup) && (hasData(previous) || hasData(board))) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(backup + ".tmp", hasData(previous) ? JSON.stringify(previous, null, 2) : next);
    fs.renameSync(backup + ".tmp", backup);
    const copies = fs.readdirSync(dir).filter(entry => /^notes-\d{4}-\d{2}-\d{2}\.json$/.test(entry)).sort();
    for (const old of copies.slice(0, -5)) fs.unlinkSync(path.join(dir, old));
  }
  fs.writeFileSync(file + ".tmp", next);
  fs.renameSync(file + ".tmp", file);
}

function snapshot(file) {
  const dir = path.join(path.dirname(file),"backups");
  fs.mkdirSync(dir,{recursive:true});
  const name = "before-ai-" + Date.now() + ".json";
  fs.writeFileSync(path.join(dir,name),JSON.stringify(readBoard(file),null,2),{flag:"wx"});
  const copies = fs.readdirSync(dir).filter(x => /^before-ai-[0-9]+[.]json$/.test(x)).sort();
  for (const old of copies.slice(0,-3)) fs.unlinkSync(path.join(dir,old));
}

module.exports = { readBoard, writeBoard, snapshot };
