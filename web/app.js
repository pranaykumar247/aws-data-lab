const PYODIDE = "https://cdn.jsdelivr.net/npm/pyodide@314.0.8/";     // Python that runs in the browser
const LAB_FILES = ["core/config.py", "core/data.py", "core/pipeline.py",
  "lambdas/start_pipeline.py", "lambdas/validate.py", "glue/clean_orders.py"];
const NOT_LOADED = "The lab could not load. Check your internet connection and reload the page.";
const SHOWN = 200;                                                    // rows of a file to show on the page

const buttons = document.querySelectorAll("button[data-kind], #upload");
let lab;                                                              // the Python side, once loaded

function say(text, link, place) {                                     // the line under the buttons, with an optional next step
  $("status").textContent = text + " ";
  if (!link) return;
  const next = document.createElement("a");
  next.textContent = link;
  next.href = place;
  $("status").append(next);
}

// ---------- the trigger, then the same path as core/pipeline.py ----------

function python(name, ...inputs) {
  const texts = inputs.map(input => typeof input === "string" ? input : JSON.stringify(input));
  const { result, error } = JSON.parse(lab.get("call")(lab.get(name), ...texts));
  if (error) throw new Error(error);
  return result;
}

async function step(name, work, look = "done") {
  await arrive(name);
  try {
    const result = await work();
    leave(look, result);
    return result;
  } catch (error) {
    leave("failed", error.message);
    throw error;
  }
}

async function reject(event, reason) {
  const why = [reason].flat().join(", ");
  await step("TellTeamItFailed", () => `Rejected ${event.key}: ${JSON.stringify(reason)}`, "failed");
  await step("Rejected", () => "BadFile", "failed");
  say(`Rejected: ${why}.`, "Try changing the code", "#missions");
}

async function run(upload) {
  newTrip();
  say("Your file is on its way.");
  let event = await step("Upload", upload);
  compare(event.detail.object.key);
  const { matched } = await step("Rule", () => python("rule", event));
  if (!matched) return say("No rule matched this file, so nothing started.");
  event = await step("StartPipeline", () => python("trigger", event));
  try {
    event = await step("Validate", () => python("check", event));
  } catch {
    return say("Validate crashed, so the run stopped. This step has no Catch, so the team was not told.");
  }
  await step("IsValid", () => event.valid ? "valid is true, so the next step is Clean" : "valid is false, so the file is rejected");
  if (!event.valid) return reject(event, event.problems);
  try {
    event = await step("Clean", () => python("clean", event));
  } catch (error) {
    return reject(event, error.message);
  }
  compare(event.key);
  await step("TellTeamItWorked", () => `Loaded ${event.key}`);
  say("Your file made it. Compare it before and after below, then", "ask a question with SQL", "#mission-4");
}

// ---------- the file before and after ----------

function compare(key) {
  const names = JSON.parse(lab.get("list_files")());
  $("files").replaceChildren(...names.filter(name => name.startsWith("raw/")).map(name => {
    const option = document.createElement("option");
    option.value = name;
    option.textContent = name.replace("raw/", "");
    option.selected = name === key;
    return option;
  }));
  $("compare").hidden = !key.startsWith("raw/");
  if ($("compare").hidden) return;
  showTable("raw", key);
  const cleaned = key.replace("raw/", "curated/");
  const missing = !names.includes(cleaned);
  $("curated-empty").hidden = !missing;
  $("curated-table").hidden = $("curated-note").hidden = missing;
  if (!missing) showTable("curated", cleaned);
  const repeated = document.querySelector("#raw-body .repeated");       // show the row that cleaning removes
  $("raw-table").scrollTop = $("curated-table").scrollTop = repeated ? repeated.offsetTop - 200 : 0;
}

function line(cells, tag) {
  const tr = document.createElement("tr");
  cells.forEach(text => {
    const cell = document.createElement(tag);
    cell.textContent = text;
    tr.append(cell);
  });
  return tr;
}

function showTable(side, name) {
  const [header = [], ...rows] = JSON.parse(lab.get("read_table")(name));
  const id = header.indexOf("order_id");
  const seen = new Set();
  let repeated = 0;
  $(side + "-head").replaceChildren(line(header, "th"));
  $(side + "-body").replaceChildren(...rows.map(row => {
    const tr = line(row, "td");
    if (id >= 0 && seen.has(row[id])) { tr.className = "repeated"; repeated++; }
    seen.add(row[id]);
    return tr;
  }).slice(0, SHOWN));
  const notes = [`${rows.length} ${rows.length === 1 ? "order" : "orders"}`];
  if (repeated) notes.push(`${repeated} repeated, highlighted below`);
  if (!header.includes("amount")) notes.push("the amount column is missing");
  if (rows.length > SHOWN) notes.push(`showing the first ${SHOWN}`);
  $(side + "-note").textContent = notes.join(", ");
}

// ---------- start ----------

async function readLab() {                                            // the lab's own Python files, always the newest
  const names = ["browser_lab.py", "missions.py", "broken.py", ...Object.values(BROKEN).map(({ path }) => path)];
  const files = [...names.map(name => [name, name]), ...LAB_FILES.map(name => ["../" + name, name])];
  return Promise.all(files.map(async ([from, to]) => {
    const answer = await fetch(HOME + from, { cache: "no-cache" });
    if (!answer.ok) throw new Error(`${from} was not found`);
    return [to, await answer.text()];
  }));
}

async function start() {
  const reading = readLab();                                          // at the same time as Python
  const drawing = fetch(HOME + "workflow.json").then(answer => answer.json()).then(drawMap)
    .catch(error => console.error(error));                            // a copy of the workflow, so the map doesn't wait for Python
  await drawing;
  await new Promise(done => { requestAnimationFrame(() => setTimeout(done)); setTimeout(done, 1000); });     // show the page before Python keeps the browser busy
  const { loadPyodide } = await import(PYODIDE + "pyodide.mjs");
  const [pyodide, files] = await Promise.all([loadPyodide({ indexURL: PYODIDE }), reading]);
  for (const [name, text] of files) {
    pyodide.FS.mkdirTree("/lab/" + name.split("/").slice(0, -1).join("/"));
    pyodide.FS.writeFile("/lab/" + name, text);
  }
  pyodide.runPython("import os, sys; sys.dont_write_bytecode = True; os.chdir('/lab'); sys.path.insert(0, '/lab')");
  lab = pyodide.runPython("import browser_lab, broken, missions; {**vars(browser_lab), 'solve': missions.solve, 'sample': missions.sample, 'fix': broken.fix}");
  const real = JSON.parse(lab.get("workflow")());                     // the real definition, in case the copy is old
  if (JSON.stringify(real) !== JSON.stringify(workflow)) drawMap(real);
  return pyodide;
}

async function send(upload) {
  const busy = [...buttons, $("solve"), $("watch")].filter(button => !button.disabled);
  busy.forEach(button => { button.disabled = true; });
  try {
    if (!lab) say("Python is still loading. Your file starts by itself in a moment.");
    await ready;
    await run(upload);
  } catch (error) {
    console.error(error);
    say(lab ? "Something went wrong. Reload the page and try again." : NOT_LOADED);
  }
  busy.forEach(button => { button.disabled = false; });
}

$("files").addEventListener("change", event => compare(event.target.value));
document.querySelectorAll("button[data-kind]").forEach(b =>
  b.addEventListener("click", () => send(() => python("upload", b.dataset.kind))));
allowUpload((name, text) => send(() => python("upload_own", name, text)));

const ready = start();
ready.then(async pyodide => {
  startSql(lab);
  await startMissions(pyodide);
  startBroken(pyodide);
}).catch(error => {
  console.error(error);
  say(NOT_LOADED);
});
