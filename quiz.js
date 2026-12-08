// Browser: data.js defines these as globals. Node (test.js): require them.
if (typeof require !== "undefined") Object.assign(globalThis, require("./data.js"));

const SCOPES = {
  all: () => true,
  upper: (t) => t.id[0] === "u",
  lower: (t) => t.id[0] === "l",
  anterior: (t) => isAnterior(t),
  premolar: (t) => t.group === "premolar",
  molar: (t) => t.group === "molar",
};

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const keyOf = ({ tooth, view }) => `${tooth.id}_${view.id}`;
const imageOf = (question) => `images/${keyOf(question)}.jpg`;

// count 0 means every question in the scope. seen maps keyOf -> times answered;
// least answered come first, so nothing repeats until the whole scope has been asked.
function buildQuestions(scope, count, seen = {}) {
  const all = TEETH.filter(SCOPES[scope]).flatMap((tooth) => viewsOf(tooth).map((view) => ({ tooth, view })));
  const times = (question) => seen[keyOf(question)] ?? 0;
  return shuffle(all)
    .sort((a, b) => times(a) - times(b))
    .slice(0, count || all.length);
}

// Wrong-answer note: notes maps keyOf -> correct answers in a row since the last miss.
function updateNotes(notes, key, ok) {
  const next = { ...notes };
  if (!ok) next[key] = 0;
  else if (key in next && ++next[key] >= 2) delete next[key];
  return next;
}

function noteQuestions(scope, count, notes) {
  const noted = buildQuestions(scope, 0).filter((q) => keyOf(q) in notes);
  return noted.slice(0, count || noted.length);
}

// Statistics: stats maps keyOf -> [answered, name correct, surface correct].
function addResult(stats, key, nameOk, viewOk) {
  const [total, names, views] = stats[key] ?? [0, 0, 0];
  return { ...stats, [key]: [total + 1, names + Number(nameOk), views + Number(viewOk)] };
}

const VIEW_LABELS = { f: "순면·협면", l: "설면", m: "근심면", d: "원심면", o: "절단면·교합면" };

// Accuracy rows, weakest first. by "tooth" scores names; by "view" scores surfaces.
function accuracy(stats, by) {
  const rows = new Map();
  for (const { tooth, view } of buildQuestions("all", 0)) {
    const entry = stats[keyOf({ tooth, view })];
    if (!entry) continue;
    const label = by === "tooth" ? tooth.ko : VIEW_LABELS[view.id];
    const row = rows.get(label) ?? { label, correct: 0, total: 0 };
    row.total += entry[0];
    row.correct += entry[by === "tooth" ? 1 : 2];
    rows.set(label, row);
  }
  return [...rows.values()].sort((a, b) => a.correct / a.total - b.correct / b.total || b.total - a.total);
}

// Answer plus the 3 most similar teeth: same group first, then same jaw.
function nameChoices(tooth) {
  const score = (t) => (t.group === tooth.group ? 2 : 0) + (t.id[0] === tooth.id[0] ? 1 : 0);
  const others = shuffle(TEETH.filter((t) => t.id !== tooth.id)).sort((a, b) => score(b) - score(a));
  return shuffle([tooth, ...others.slice(0, 3)]);
}

const normalize = (text) => text.toLowerCase().replace(/\s+/g, "");

function isNameCorrect(input, tooth) {
  return [tooth.ko, tooth.en].map(normalize).includes(normalize(input));
}

function isViewCorrect(input, view) {
  const accepted = [view.ko, view.ko.slice(0, -1), view.en, `${view.en} aspect`, `${view.en} surface`];
  return accepted.map(normalize).includes(normalize(input));
}

// The picture a written answer describes, or null when it names no real tooth and surface.
function findAnswer(nameInput, viewInput) {
  const tooth = TEETH.find((t) => isNameCorrect(nameInput, t));
  const view = tooth && viewsOf(tooth).find((v) => isViewCorrect(viewInput, v));
  return view ? { tooth, view } : null;
}

if (typeof module !== "undefined") {
  module.exports = {
    SCOPES,
    keyOf,
    buildQuestions,
    updateNotes,
    noteQuestions,
    nameChoices,
    isNameCorrect,
    isViewCorrect,
    findAnswer,
    addResult,
    accuracy,
  };
}

if (typeof document !== "undefined") {
  const $ = (id) => document.getElementById(id);
  const MODES = ["choice", "written"];
  const SECONDS_PER_QUESTION = 20;
  let mode, questions, index, wrong, answered, record, exam, deadline, timer;

  // History is kept separately for each mode. Storage can be blocked or hold junk.
  const load = (name) => {
    try {
      return JSON.parse(localStorage.getItem(`${name}-${mode}`)) ?? {};
    } catch {
      return {};
    }
  };
  const save = (name, value) => {
    try {
      localStorage.setItem(`${name}-${mode}`, JSON.stringify(value));
    } catch {
      // Quiz still works; only the history is lost.
    }
  };

  const setupValues = () => {
    const data = new FormData($("setup"));
    mode = data.get("mode");
    return { scope: data.get("scope"), count: Number(data.get("count")), exam: data.has("exam") };
  };

  const updateNoteButton = () => {
    const { scope } = setupValues();
    const total = noteQuestions(scope, 0, load("wrong")).length;
    $("reviewNotes").textContent = `오답만 풀기 (${total})`;
    $("reviewNotes").disabled = total === 0;
  };

  const show = (screen) => {
    for (const id of ["start", "quiz", "result", "atlas", "stats"]) $(id).hidden = id !== screen;
    if (screen !== "quiz") clearInterval(timer);
    if (screen === "start") updateNoteButton();
  };

  const radios = (name, options) =>
    options.map(({ value, label }) => {
      const wrapper = document.createElement("label");
      const input = Object.assign(document.createElement("input"), { type: "radio", name, value, required: true });
      wrapper.append(input, label);
      return wrapper;
    });

  const picture = (tag, question, text) => {
    const item = document.createElement(tag);
    const image = Object.assign(document.createElement("img"), { src: imageOf(question), alt: text });
    const caption = document.createElement("span");
    caption.textContent = text;
    item.append(image, caption);
    return item;
  };

  // countIt is false for reviews, so going over wrong answers does not disturb the cycle.
  function begin(list, countIt, asExam = false) {
    exam = asExam;
    $("resetStatus").textContent = "";
    record = countIt;
    questions = list;
    index = 0;
    wrong = [];
    show("quiz");
    $("timer").textContent = "";
    if (exam) {
      deadline = Date.now() + list.length * SECONDS_PER_QUESTION * 1000;
      timer = setInterval(tick, 250);
      tick();
    }
    ask();
  }

  // Compares against a deadline so a throttled background tab cannot gain time.
  function tick() {
    const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
    $("timer").textContent = `남은 시간 ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
    if (left > 0) return;
    wrong.push(...questions.slice(answered ? index + 1 : index).map((q) => ({ ...q, mine: "미응답" })));
    finish();
  }

  function ask() {
    const question = questions[index];
    const { tooth } = question;
    answered = false;
    $("progress").textContent = `${index + 1} / ${questions.length}`;
    $("image").src = imageOf(question);
    $("imageCaption").textContent = "";
    $("picked").hidden = true;
    $("answer").reset();
    $("fields").disabled = false;
    $("feedback").textContent = "";
    $("feedback").className = "";
    $("submit").textContent = !exam ? "확인" : index + 1 < questions.length ? "다음" : "제출";
    $("choice").hidden = $("choice").disabled = mode !== "choice";
    $("written").hidden = $("written").disabled = mode !== "written";
    if (mode === "choice") {
      $("names").replaceChildren(...radios("name", nameChoices(tooth).map((t) => ({ value: t.id, label: t.ko }))));
      $("views").replaceChildren(...radios("view", viewsOf(tooth).map((v) => ({ value: v.id, label: v.ko }))));
    }
    $("answer").querySelector("fieldset:not([disabled]) input").focus();
  }

  function check() {
    if (exam && Date.now() >= deadline) return tick();
    const question = questions[index];
    const { tooth, view } = question;
    const data = new FormData($("answer"));
    let nameOk, viewOk, picked;
    if (mode === "choice") {
      nameOk = data.get("name") === tooth.id;
      viewOk = data.get("view") === view.id;
      const chosen = TEETH.find((t) => t.id === data.get("name"));
      picked = { tooth: chosen, view: viewsOf(chosen).find((v) => v.id === data.get("view")) };
    } else {
      nameOk = isNameCorrect($("nameText").value, tooth);
      viewOk = isViewCorrect($("viewText").value, view);
      picked = findAnswer($("nameText").value, $("viewText").value);
    }
    const ok = nameOk && viewOk;
    const typed = mode === "written" ? `${$("nameText").value} · ${$("viewText").value}` : "";
    const mine = picked ? `${picked.tooth.ko} · ${picked.view.ko}` : typed;
    if (!ok) wrong.push({ ...question, mine });
    save("stats", addResult(load("stats"), keyOf(question), nameOk, viewOk));
    if (record) {
      const seen = load("seen");
      seen[keyOf(question)] = (seen[keyOf(question)] ?? 0) + 1;
      save("seen", seen);
    }
    save("wrong", updateNotes(load("wrong"), keyOf(question), ok));
    answered = true;
    if (exam) return advance();

    if (!ok && picked) {
      $("imageCaption").textContent = `정답: ${tooth.ko} · ${view.ko}`;
      $("pickedImage").src = imageOf(picked);
      $("pickedCaption").textContent = `내 답: ${picked.tooth.ko} · ${picked.view.ko}`;
      $("picked").hidden = false;
    }

    const mark = (good) => (good ? "맞음" : "틀림");
    $("feedback").textContent =
      `${ok ? "정답!" : "오답"} 이름 ${mark(nameOk)}, 면 ${mark(viewOk)}\n` +
      `${tooth.ko} (${tooth.en}) · ${view.ko} (${view.en})`;
    $("feedback").className = ok ? "right" : "wrong";
    $("fields").disabled = true;
    $("submit").textContent = index + 1 < questions.length ? "다음" : "결과 보기";
    $("submit").focus();
  }

  function advance() {
    if (++index < questions.length) ask();
    else finish();
  }

  function finish() {
    show("result");
    $("score").textContent = `${questions.length}문제 중 ${questions.length - wrong.length}문제 정답`;
    $("wrongList").replaceChildren(
      ...wrong.map((q) => picture("li", q, `정답: ${q.tooth.ko} · ${q.view.ko}\n내 답: ${q.mine}`)),
    );
    $("retry").hidden = wrong.length === 0;
  }

  function showTooth() {
    const tooth = TEETH.find((t) => t.id === $("atlasTooth").value);
    $("atlasName").textContent = `${tooth.ko} (${tooth.en})`;
    $("atlasViews").replaceChildren(
      ...viewsOf(tooth).map((view) => picture("figure", { tooth, view }, `${view.ko} (${view.en})`)),
    );
  }

  function showStats() {
    setupValues();
    const stats = load("stats");
    $("statsTitle").textContent = `${mode === "choice" ? "선택형" : "서술형"} 정답률 (낮은 순)`;
    for (const [id, by] of [["toothStats", "tooth"], ["viewStats", "view"]]) {
      const rows = accuracy(stats, by).map(({ label, correct, total }) => {
        const row = document.createElement("tr");
        const percent = Math.round((correct / total) * 100);
        for (const text of [label, `${percent}%`, `${correct}/${total}`]) row.insertCell().textContent = text;
        return row;
      });
      $(id).replaceChildren(...rows);
    }
    const empty = Object.keys(stats).length === 0;
    $("statsEmpty").hidden = !empty;
    $("statsTables").hidden = empty;
    show("stats");
  }

  $("openStats").addEventListener("click", showStats);
  $("closeStats").addEventListener("click", () => show("start"));

  $("atlasTooth").replaceChildren(...TEETH.map((t) => new Option(t.ko, t.id)));
  $("atlasTooth").addEventListener("change", showTooth);
  $("openAtlas").addEventListener("click", () => {
    showTooth();
    show("atlas");
  });
  $("closeAtlas").addEventListener("click", () => show("start"));

  $("resetSeen").addEventListener("click", () => {
    if (!confirm("선택형과 서술형의 풀이 기록, 오답 노트, 통계를 모두 지울까요? 되돌릴 수 없습니다.")) return;
    try {
      for (const name of ["seen", "wrong", "stats"]) for (const m of MODES) localStorage.removeItem(`${name}-${m}`);
      $("resetStatus").textContent = "기록을 지웠습니다.";
    } catch {
      $("resetStatus").textContent = "브라우저가 저장소를 차단해 지우지 못했습니다.";
    }
    updateNoteButton();
  });

  $("setup").addEventListener("change", updateNoteButton);
  $("setup").addEventListener("submit", (event) => {
    event.preventDefault();
    const { scope, count, exam } = setupValues();
    begin(buildQuestions(scope, count, load("seen")), true, exam);
  });
  $("reviewNotes").addEventListener("click", () => {
    const { scope, count, exam } = setupValues();
    const list = noteQuestions(scope, count, load("wrong"));
    if (list.length) begin(list, false, exam);
  });

  $("answer").addEventListener("submit", (event) => {
    event.preventDefault();
    if (!answered) check();
    else advance();
  });

  $("retry").addEventListener("click", () => begin(shuffle(wrong), false));
  $("home").addEventListener("click", () => show("start"));
  $("quit").addEventListener("click", () => show("start"));

  updateNoteButton();
  // Last line on purpose: the warning stays if anything above failed to run.
  $("noScript").remove();
}
