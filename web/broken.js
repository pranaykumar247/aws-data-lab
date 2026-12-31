// Fix the broken pipeline: three real problems, each with the code that causes it.
const BROKEN = {
  1: {
    path: "broken/lambda_never_ran.py", page: "/fix/lambda-not-triggered/",
    title: "Lambda never ran",
    story: "A new orders file reached S3 an hour ago. There is no error anywhere, but the pipeline did not start. Find out why, and fix the rule.",
    hints: ["Compare the rule with the file's name, one letter at a time.", "S3 names are case sensitive, so <code>Raw/</code> and <code>raw/</code> are two different folders."],
    why: "The rule was waiting for files in <code>Raw/</code>, but they arrive in <code>raw/</code>. EventBridge does not report a rule that never matches, so nothing looked broken.",
    prevent: "After you create a rule, send one test file and check that Lambda ran.",
  },
  2: {
    path: "broken/rows_keep_growing.py", page: "/fix/glue-duplicate-rows/",
    title: "Rows keep growing",
    story: "The shop has 51 orders. After the report job ran three times, the report has 153. Nobody added any orders. Make the job safe to run again.",
    hints: ["Look at the name of the file that the job writes. What happens to the old file when the job runs again?", "If the job always writes to the same name, the new file replaces the old one."],
    why: "Every run wrote a file with a new name and left the old one in place, so the same orders were counted again.",
    prevent: "Make jobs idempotent: running one twice should give the same result as running it once.",
  },
  3: {
    path: "broken/bad_amounts.py", page: "/fix/hive-bad-data/",
    title: "One word broke the query",
    story: "The Glue job finished without an error, but every query on the table now fails. Make the job write only rows that Athena can read.",
    hints: ["Two of the five orders have no real amount. Find a way to test each amount before the row is added to <code>clean</code>.", "<code>float(row[\"amount\"])</code> raises a <code>ValueError</code> when the text is not a number. Use <code>try</code> and <code>except</code>."],
    why: "The table says that amount is a number, but one row had the words “not given” and another was empty. With the CSV reader this table uses, one bad value can stop the whole query.",
    prevent: "Check values before you write them. In a real job, save the bad rows in a separate folder, so someone can correct them.",
  },
};

function drawBlocks(blocks) {
  $("blocks").replaceChildren(...blocks.map(([title, text, broken]) => {
    const block = document.createElement("li");
    block.className = broken ? "broken" : "";
    const name = document.createElement("strong");
    name.textContent = title;
    const what = document.createElement("span");
    what.textContent = text;
    block.append(name, what);
    return block;
  }));
}

function startBroken(pyodide) {
  if (!window.codemirror) return;                                     // the editor did not load, and the missions page says so
  const run = $("fix-run");
  const reset = $("fix-reset");
  let current = "1";
  for (const problem of Object.values(BROKEN)) problem.code = pyodide.FS.readFile("/lab/" + problem.path, { encoding: "utf8" });

  const editor = makeEditor($("fix-editor"), text => {
    if (text === BROKEN[current].code) memory.remove("fix-" + current);
    else memory.set("fix-" + current, text);
  });

  const tell = (text, look = "") => {
    $("fix-status").textContent = text;
    $("fix-status").className = "result-text " + look;
  };

  function mark() {
    all("#fix-list button").forEach(b => {
      const fixed = Boolean(memory.get("fixed-" + b.dataset.fix));
      b.setAttribute("aria-pressed", b.dataset.fix === current);
      b.classList.toggle("passed", fixed);
      b.querySelector(".look").textContent = fixed ? "fixed" : "";
    });
  }

  function attempt(code) {
    const { blocks, error, hint } = python("fix", current, BROKEN[current].path, code);
    drawBlocks(blocks);
    $("fix-error").textContent = error;
    $("fix-error").hidden = !error;
    return hint;
  }

  function open(number) {
    current = number;
    const { title, story, hints, path, code } = BROKEN[number];
    const saved = memory.get("fix-" + number);
    attempt(code);                                                    // show the problem as it was found
    $("fix-title").textContent = title;
    $("fix-story").textContent = story;
    $("fix-hints").innerHTML = hints.map((hint, i) => `<details><summary>Hint ${i + 1}</summary><p>${hint}</p></details>`).join("");
    $("fix-file").textContent = path;
    $("fix-why").hidden = true;
    editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: saved ?? code } });
    tell(saved ? "This is your saved code. Run it to see the result." : "");
    mark();
  }

  run.addEventListener("click", async () => {
    run.disabled = true;
    tell("Running your code.");
    await wait(50);                                                   // let the page show the message first
    try {
      const hint = attempt(editor.state.doc.toString());
      if (hint) tell("STILL BROKEN: " + hint, "problem");
      else {
        const { why, prevent, page } = BROKEN[current];
        tell("FIXED. The pipeline works again.", "passed");
        $("fix-why").innerHTML = `<h3>What went wrong</h3><p>${why}</p><h3>How to prevent it</h3><p>${prevent} <a href="${page}">Read the full guide</a></p>`;
        memory.set("fixed-" + current, "yes");
        mark();
      }
      $("fix-why").hidden = Boolean(hint);
    } catch (error) {
      tell(error.message, "problem");
      $("fix-why").hidden = true;
    }
    run.disabled = false;
  });

  reset.addEventListener("click", () => {
    memory.remove("fix-" + current);
    open(current);
    tell("The broken code is back.");
  });

  all("#fix-list button").forEach(b => b.addEventListener("click", () => open(b.dataset.fix)));
  const openLinked = () => {                                          // the guides link to /fix/#problem-2
    const [, number] = location.hash.match(/^#problem-([123])$/) ?? [];
    if (number) open(number);
    return number;
  };
  addEventListener("hashchange", openLinked);
  if (!openLinked()) open("1");
  run.disabled = reset.disabled = false;
}
