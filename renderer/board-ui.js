// The board keeps stable column IDs even when their display names change.
function syncColumns() {
  const board = document.querySelector(".board");
  const lanes = activeLanes();
  board.querySelectorAll(".lane").forEach(column => {
    if (!lanes.includes(column.dataset.lane)) column.remove();
  });
  for (const id of lanes) {
    let column = board.querySelector('[data-lane="' + id + '"]');
    if (!column) {
      column = laneTemplate.cloneNode(true);
    }
    board.append(column);
    if (column.dataset.bound) continue;
    column.dataset.lane = id;
    column.dataset.bound = "true";
    column.querySelector(".counter").id = "count-" + id;
    column.querySelector("h2").textContent = laneLabel(id);
    column.querySelector(".notes").dataset.notesLane = id;
    const form = column.querySelector("form");
    form.dataset.formLane = id;
    bindForm(form);
    bindLane(column);
    bindColumnDrag(column);
  }
  document.body.classList.toggle("pin-stars", state.pinStars);
}

let archiveBeforeSearch = null;

function filterBoard() {
  const query = search.value.trim();
  let total = 0;
  let archived = 0;
  for (const lane of allLanes()) {
    const column = document.querySelector('.lane[data-lane="' + lane + '"]');
    let count = 0;
    for (const card of column.querySelectorAll(".note")) {
      const note = state[lane][Number(card.dataset.index)];
      const color = state.colors.find(item => item.id === note.colorId);
      const match = !query || window.NoteCore.matchesSearch(note, query, color?.name);
      card.classList.toggle("is-hidden", !match);
      if (match) count++;
    }
    total += count;
    if (lane === "finished") archived = count;
    column.querySelector(".counter").textContent = count;
    column.classList.toggle("no-matches", Boolean(query) && !count && lane !== "finished");
  }
  if (query) {
    if (archiveBeforeSearch === null) archiveBeforeSearch = finishedVisible;
    finishedVisible = archived > 0;
  } else if (archiveBeforeSearch !== null) {
    finishedVisible = archiveBeforeSearch;
    archiveBeforeSearch = null;
  }
  document.body.classList.toggle("searching", Boolean(query));
  document.querySelector("#moveCompletedBtn").disabled = Boolean(query);
  document.querySelector("#hits").textContent = query ? (total ? total + tr(" träffar · ") + archived + tr(" i arkivet") : tr("Inga träffar")) : "";
  renderFinishedPanel();
}

function setupCardExtras(card, note) {
  card.addEventListener("contextmenu", event => {
    if (event.target.closest("dialog, [popover]")) return;
    event.preventDefault();
    openCardMenu(event, note.id);
  });
  const summary = card.querySelector(".checklist-summary");
  summary.addEventListener("click", () => {
    if (quickLists.has(note.id)) quickLists.delete(note.id);
    else quickLists.add(note.id);
    updateQuickList(card, note);
  });

  const options = card.querySelector(".color-options");
  function paint() {
    const selected = state.colors.find(item => item.id === note.colorId);
    card.classList.toggle("has-color", Boolean(selected));
    card.style.setProperty("--stripe", selected?.color || "transparent");
    card.querySelector(".note-main").title = selected?.name || "";
    for (const button of options.children) {
      button.setAttribute("aria-pressed", String(button.dataset.id === (selected?.id || "")));
    }
  }
  for (const color of [{id: "", name: tr("Ingen färg")}, ...state.colors]) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = color.name;
    button.dataset.id = color.id;
    if (color.color) button.style.setProperty("--dot", color.color);
    button.onclick = async () => {
      note.colorId = color.id;
      paint();
      await saveState();
    };
    options.append(button);
  }
  paint();
}

function updateQuickList(card, note) {
  const list = card.querySelector(".quick-list");
  const expanded = quickLists.has(note.id) && note.checklist.length > 0;
  card.querySelector(".checklist-summary").setAttribute("aria-expanded", String(expanded));
  list.hidden = !expanded;
  if (!expanded) return;
  const signature = JSON.stringify(note.checklist.map(item => [item.id, item.text]));
  if (list.dataset.signature !== signature) {
    list.dataset.signature = signature;
    list.replaceChildren();
    for (const item of note.checklist) {
      const label = document.createElement("label");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.addEventListener("change", async () => {
        item.done = box.checked;
        const row = [...card.querySelectorAll(".checklist-item")].find(el => el.dataset.checklistItemId === item.id);
        row.querySelector("input").checked = item.done;
        card.querySelector(".checklist-count").textContent = checklistProgress(note.checklist).completed + "/" + note.checklist.length;
        applyNotePresentation(card, note, card.dataset.lane);
        await saveState();
      });
      label.append(box, document.createTextNode(item.text));
      list.append(label);
    }
  }
  note.checklist.forEach((item, index) => list.children[index].firstChild.checked = item.done);
}

function addSettingRow(container, entry, isColor) {
  const row = document.createElement("div");
  row.dataset.id = entry.id;
  const name = document.createElement("input");
  name.type = "text";
  name.maxLength = 32;
  name.placeholder = isColor ? tr("Färgens betydelse") : tr("Namn på kolumn");
  name.setAttribute("aria-label", name.placeholder);
  name.value = entry.name;
  name.required = true;
  if (isColor) {
    const color = document.createElement("input");
    color.type = "color";
    color.value = entry.color;
    color.setAttribute("aria-label", tr("Välj färg"));
    row.append(color);
  }
  const remove = document.createElement("button");
  remove.type = "button";
  remove.textContent = "×";
  remove.setAttribute("aria-label", tr("Ta bort ") + (entry.name || name.placeholder));
  remove.disabled = isColor ? allLanes().some(id => state[id].some(note => note.colorId === entry.id)) : Boolean(state[entry.id]?.length);
  remove.title = remove.disabled ? tr("Flytta korten eller ta bort färgen från dem först") : tr("Ta bort");
  remove.onclick = () => row.remove();
  row.append(name, remove);
  container.append(row);
  return name;
}

function fillBoardSettings() {
  const columns = document.querySelector("#extraColumns");
  const colors = document.querySelector("#palette");
  columns.replaceChildren();
  colors.replaceChildren();
  document.querySelector("#settingsForm").elements.pinStars.checked = state.pinStars;
  for (const [id, name] of Object.entries(state.columns)) addSettingRow(columns, {id, name}, false);
  for (const item of state.colors) addSettingRow(colors, item, true);
  document.querySelector("#addColumn").onclick = () => addSettingRow(columns, {id: "col-" + createId(), name: ""}, false).focus();
  document.querySelector("#addColor").onclick = () => addSettingRow(colors, {id: createId(), name: "", color: "#9651a3"}, true).focus();
}

function readBoardSettings() {
  const columns = {};
  const colors = [];
  for (const row of document.querySelectorAll("#extraColumns > div, #palette > div")) {
    const name = row.querySelector('[type="text"]').value.trim();
    if (!name) throw new RangeError(tr("Ange ett namn för varje kolumn och färg."));
    const id = row.dataset.id;
    const color = row.querySelector('[type="color"]');
    if (color) colors.push({id, name, color: color.value});
    else columns[id] = name;
  }
  return { columns, colors, pinStars: document.querySelector("#settingsForm").elements.pinStars.checked };
}

async function saveBoardSettings(pending) {
  const next = { ...state, ...pending };
  for (const id of Object.keys(state.columns)) {
    if (pending.columns[id]) continue;
    if (state[id].length) throw new RangeError("Flytta korten innan du tar bort kolumnen.");
    delete next[id];
  }
  for (const id of Object.keys(pending.columns)) next[id] ??= [];
  next.columnOrder = window.NoteCore.boardLanes(next).filter(id => id !== "finished");
  await window.notesApi.save(next);
  state = next;
  clearUndo();
  syncColumns();
  render();
}

let draggedColumn = null;

function clearColumnDrag() {
  draggedColumn = null;
  document.querySelectorAll(".column-target").forEach(el => el.classList.remove("column-target"));
}

function bindColumnDrag(column) {
  const header = column.querySelector(".lane-header");
  header.draggable = true;
  header.title = tr("Dra för att flytta kolumnen");
  header.addEventListener("dragstart", event => {
    draggedColumn = column.dataset.lane;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("application/x-board-column", draggedColumn);
  });
  header.addEventListener("dragend", clearColumnDrag);
  column.addEventListener("dragover", event => {
    if (!draggedColumn) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    column.classList.toggle("column-target", draggedColumn !== column.dataset.lane);
  }, true);
  column.addEventListener("dragleave", event => {
    if (!column.contains(event.relatedTarget)) column.classList.remove("column-target");
  });
  column.addEventListener("drop", async event => {
    if (!draggedColumn) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const order = activeLanes();
    const from = order.indexOf(draggedColumn);
    const to = order.indexOf(column.dataset.lane);
    clearColumnDrag();
    if (from < 0 || to < 0 || from === to) return;
    order.splice(to, 0, order.splice(from, 1)[0]);
    state.columnOrder = order;
    syncColumns();
    await saveState();
  }, true);
}

function openCardMenu(event, id) {
  const current = findNote(id);
  if (!current) return;
  const { lane, note } = current;
  const menu = document.querySelector("#cardMenu");
  const x = event.clientX;
  const y = event.clientY;
  const anchor = event.currentTarget;
  const rect = anchor.getBoundingClientRect();

  function item(label, action, color, selected = false) {
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("role", "menuitem");
    if (color) {
      const dot = document.createElement("i");
      dot.style.backgroundColor = color;
      button.append(dot);
    }
    button.append(document.createTextNode(label));
    if (selected) button.append("  ✓");
    button.onclick = action;
    menu.append(button);
  }

  function run(action, value) {
    menu.hidePopover();
    return performCardAction(id, action, value);
  }

  function page(view) {
    menu.replaceChildren();
    if (view === "move") {
      item(tr("‹  Flytta till"), () => page("root"));
      for (const target of activeLanes()) {
        if (target !== lane) item(laneLabel(target), () => run("move", target));
      }
    } else if (view === "color") {
      item(tr("‹  Färgmarkering"), () => page("root"));
      item(tr("Ingen färg"), () => run("color", ""), null, !note.colorId);
      for (const color of state.colors) {
        item(color.name, () => run("color", color.id), color.color, color.id === note.colorId);
      }
    } else {
      item(tr("Duplicera"), () => run("duplicate"));
      item(tr("Flytta till  ›"), () => page("move"));
      item(tr("Färgmarkering  ›"), () => page("color"));
      if (lane !== "finished") item(tr("Arkivera"), () => run("archive"));
    }
    if (!menu.matches(":popover-open")) menu.showPopover();
    menu.style.left = Math.max(8, Math.min(x || rect.left, innerWidth - menu.offsetWidth - 10)) + "px";
    menu.style.top = Math.max(8, Math.min(y || rect.top, innerHeight - menu.offsetHeight - 10)) + "px";
    menu.firstChild.focus({ preventScroll: true });
    menu.scrollTop = 0;
    menu.onkeydown = e => {
      if (e.key === "Tab") return menu.hidePopover();
      if (e.key === "ArrowLeft" && view !== "root") return page("root");
      if (!["ArrowDown", "ArrowUp"].includes(e.key)) return;
      e.preventDefault();
      const items = [...menu.children];
      const delta = e.key === "ArrowDown" ? 1 : -1;
      items[(items.indexOf(document.activeElement) + delta + items.length) % items.length].focus();
    };
  }
  page("root");
}

async function performCardAction(id, action, value) {
  const current = findNote(id);
  if (!current) return;
  const { note, lane, index } = current;
  const original = { type: "move-note", noteId: id, lane, index };
  if (action === "move" && activeLanes().includes(value)) {
    if (lane !== "finished") return moveNoteToLaneEnd(id, value);
    original.completion = completionState(note);
    Object.assign(note, { done: false, completedAt: 0, nextOccurrenceOn: "" });
    state[lane].splice(index, 1);
    state[value].push(note);
    await saveAndRender();
    offerUndo(original, tr("Kortet flyttades från arkivet"));
  } else if (action === "archive" && lane !== "finished") {
    original.completion = completionState(note);
    if (!note.done) {
      note.done = true;
      note.completedAt = Date.now();
      if (!note.recurrenceArchived) scheduleNextOccurrence(note);
    }
    state[lane].splice(index, 1);
    state.finished.push(note);
    await saveAndRender();
    offerUndo(original, tr("Kortet arkiverades"));
  } else if (action === "duplicate") {
    const copy = window.NoteCore.duplicateCard(note, createId);
    if (lane === "finished") state.today.push(copy);
    else state[lane].splice(index + 1, 0, copy);
    await saveAndRender();
    offerUndo({ type: "remove-copy", noteId: copy.id }, lane === "finished" ? tr("Kopia i ") + laneLabel("today") : tr("Kortet duplicerades"));
  } else if (action === "color") {
    const colorId = note.colorId;
    note.colorId = value;
    await saveAndRender();
    offerUndo({type: "restore-color", noteId: id, colorId}, tr("Färgmarkeringen ändrades"));
  }
}

function completionState(note) {
  return { done: note.done, completedAt: note.completedAt, nextOccurrenceOn: note.nextOccurrenceOn };
}
