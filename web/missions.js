// Missions 1 to 3: an editor for the lab's Python files. missions.py does the checking.
const MISSIONS = {
  1: {
    path: "practice/upload_mine.py",
    title: "Upload your own file",
    text: "This code uploads a small text file to S3. Change it to upload your own orders as <code>raw/mine.csv</code>, then watch the pipeline start.",
    hints: ["What should <code>Key</code> be now? The rule only accepts files that start with <code>raw/</code>.",
      "The first line of your file must be <code>order_id,order_date,city,item,amount</code>. Use triple quotes for text with several lines, and <code>.encode()</code> to turn it into bytes."],
    passed: "PASSED. Your file is in raw/ now.",
    code: `from core.config import client, BUCKET

client("s3").put_object(Bucket=BUCKET, Key="notes/hello.txt", Body=b"hello")
`,
  },
  2: {
    path: "lambdas/validate.py",
    title: "Reject negative amounts",
    text: "Some files have orders with a negative amount, and the lab accepts them today. Change this Lambda so it rejects any file with an amount below zero.",
    hints: ["Everything in a CSV is text, so <code>\"-100\"</code> must become a number before you compare it with zero.",
      "The bad file has no <code>amount</code> column. Add an <code>else:</code> to <code>if missing:</code>, so your check runs only when the column is there."],
    passed: "PASSED. Files with a negative amount are now rejected.",
  },
  3: {
    path: "glue/clean_orders.py",
    title: "Make the city names consistent",
    text: "Only Pune, Delhi, Bhubaneswar and Hyderabad should be left in the clean file. Change the Glue job so every city is written the same way.",
    hints: ["Look closely at the cities in a clean file. Capital letters are one problem. What is the other?",
      "Change <code>row[\"city\"]</code> just before the row is added to <code>clean</code>. Python has text methods for removing spaces and fixing capital letters."],
    passed: "PASSED. Files cleaned earlier keep the old names.",
  },
};

// Remember the student's work. Some browsers block storage, and the lab still works then.
const memory = {
  get(name) { try { return localStorage.getItem("lab-" + name); } catch { return null; } },
  set(name, value) { try { localStorage.setItem("lab-" + name, value); } catch { /* not saved */ } },
  remove(name) { try { localStorage.removeItem("lab-" + name); } catch { /* nothing to remove */ } },
};

function paintProgress() {
  let done = 0;
  document.querySelectorAll("#mission-list button").forEach(b => {
    const pass = Boolean(memory.get("passed-" + b.dataset.mission));
    b.classList.toggle("passed", pass);
    b.querySelector(".look").textContent = pass ? "passed" : "";
    done += pass;
  });
  $("progress").textContent = `${done} of 4`;
}

function passed(number) {
  memory.set("passed-" + number, "yes");
  paintProgress();
}
paintProgress();

function loadScript(address) {
  return new Promise((done, fail) => {
    const script = document.createElement("script");
    script.src = address;
    script.onload = done;
    script.onerror = () => fail(new Error(`${address} was not found`));
    document.head.append(script);
  });
}

function makeEditor(parent, changed) {
  const { EditorView, HighlightStyle, tags } = codemirror;
  const colours = HighlightStyle.define([
    { tag: [tags.keyword, tags.operatorKeyword], color: "var(--word)" },
    { tag: tags.string, color: "var(--string)" },
    { tag: [tags.number, tags.bool, tags.null], color: "var(--number)" },
    { tag: tags.comment, color: "var(--quiet)" },
  ]);
  const look = EditorView.theme({
    "&": { fontSize: "16px", color: "var(--text)" },
    ".cm-scroller": { fontFamily: "ui-monospace, Consolas, monospace", overflow: "auto" },
    ".cm-gutters": { backgroundColor: "var(--card)", color: "var(--quiet)", border: "none" },
    ".cm-activeLine, .cm-activeLineGutter": { backgroundColor: "color-mix(in srgb, var(--action) 10%, transparent)" },
    ".cm-cursor": { borderLeftColor: "var(--text)" },
    "&.cm-focused .cm-selectionBackground, .cm-selectionBackground": { backgroundColor: "color-mix(in srgb, var(--action) 30%, transparent) !important" },
    ".cm-tooltip": { backgroundColor: "var(--card)", color: "var(--text)", border: "1px solid var(--line)" },
  });
  return new EditorView({
    parent,
    extensions: [codemirror.basicSetup, codemirror.python(), codemirror.indentUnit.of("    "),
      codemirror.keymap.of([codemirror.indentWithTab]), codemirror.syntaxHighlighting(colours), look,
      EditorView.contentAttributes.of({ "aria-label": "Python code" }),
      EditorView.updateListener.of(update => { if (update.docChanged) changed(update.state.doc.toString()); })],
  });
}

async function startMissions(pyodide) {
  const solve = $("solve");
  const reset = $("reset");
  const watch = $("watch");
  let current = "1";

  const codeSay = (text, look = "") => {
    $("code-status").textContent = text;
    $("code-status").className = "result-text " + look;
  };

  try {
    await loadScript("vendor/editor.js");
  } catch (error) {
    console.error(error);
    return codeSay("The editor could not load. Reload the page to try again.", "problem");
  }
  for (const mission of Object.values(MISSIONS)) mission.code ??= pyodide.FS.readFile("/lab/" + mission.path, { encoding: "utf8" });

  const editor = makeEditor($("editor"), text => {
    if (text === MISSIONS[current].code) memory.remove("code-" + current);
    else memory.set("code-" + current, text);
  });

  function open(number) {
    const code = number in MISSIONS;                                  // mission 4 is about SQL, not Python
    $("mission-code").hidden = !code;
    $("mission-4").hidden = code;
    document.querySelectorAll("#mission-list button").forEach(b => b.setAttribute("aria-pressed", b.dataset.mission === number));
    if (!code) return;
    current = number;
    watch.hidden = true;
    const mission = MISSIONS[number];
    const saved = memory.get("code-" + number);
    editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: saved ?? mission.code } });
    $("file-name").textContent = mission.path;
    $("mission-text").innerHTML = `<h2>${mission.title}</h2><p>${mission.text}</p>` +
      mission.hints.map((hint, i) => `<details><summary>Hint ${i + 1}</summary><p>${hint}</p></details>`).join("");
    codeSay(saved ? "This is your saved code. Deploy it to use it in the pipeline." : "");
  }

  solve.addEventListener("click", async () => {
    const number = current;
    solve.disabled = true;
    codeSay("Checking your code.");
    await wait(50);                                                   // let the page show the message first
    try {
      const hint = python("solve", number, MISSIONS[number].path, editor.state.doc.toString());
      if (hint) codeSay("NOT YET: " + hint, "problem");
      else {
        codeSay(MISSIONS[number].passed, "passed");
        passed(number);
        watch.hidden = number !== current;
      }
    } catch (error) {
      codeSay(error.message, "problem");
    }
    solve.disabled = false;
  });

  watch.addEventListener("click", () => {                             // see the change work on the map
    location.hash = "#pipeline";
    send({
      1: () => python("new_file", "raw/mine.csv"),
      2: () => python("upload", "negative"),
      3: () => python("upload", "good"),
    }[current]);
  });

  reset.addEventListener("click", () => {
    memory.remove("code-" + current);
    open(current);
    codeSay("The original code is back. Deploy it to use it in the pipeline.");
  });

  document.querySelectorAll("#mission-list button").forEach(b => b.addEventListener("click", () => open(b.dataset.mission)));
  open(location.hash === "#mission-4" ? "4" : "1");
  addEventListener("hashchange", () => {
    if (location.hash !== "#mission-4") return;
    open("4");
    scrollTo(0, 0);
  });
  solve.disabled = reset.disabled = false;
}
