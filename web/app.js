const PYODIDE = "https://cdn.jsdelivr.net/npm/pyodide@314.0.8/";     // Python that runs in the browser
const LAB_FILES = ["core/config.py", "core/data.py", "core/pipeline.py",
  "lambdas/start_pipeline.py", "lambdas/validate.py", "glue/clean_orders.py"];
const STEP_TIME = 900;                                                // slow enough to follow

const STEPS = [
  ["Upload", "S3", "A new file lands in the raw/ folder. S3 tells EventBridge about it."],
  ["Rule", "EventBridge", "A rule watches for new files in raw/. When one matches, it calls a Lambda."],
  ["StartPipeline", "Lambda", "A small function starts the pipeline and passes on the file's name."],
  ["Validate", "Lambda", "A small function checks that the file has every column we need."],
  ["IsValid", "Step Functions", "The pipeline chooses a path: clean the file, or reject it."],
  ["Clean", "Glue", "A Python job removes duplicates and writes a new file to curated/."],
  ["TellTeamItWorked", "SNS", "The team hears that new data is ready to use."],
  ["TellTeamItFailed", "SNS", "The team hears that the file was rejected, and why."],
];

const $ = id => document.getElementById(id);
const say = text => { $("status").textContent = text; };
const wait = ms => new Promise(done => setTimeout(done, ms));
const buttons = document.querySelectorAll("button[data-kind]");
let lab;                                                              // the Python side, once loaded

// ---------- the steps ----------

STEPS.forEach(([name, service, text]) => {
  const li = document.createElement("li");
  li.id = name;
  li.innerHTML = `<div class="step-head"><strong>${service}</strong><span class="name">${name}</span><span class="state">waiting</span></div>
    <p>${text}</p><details hidden><summary>See the data</summary><pre></pre></details>`;
  $("steps").append(li);
});

function paint(name, state, data) {
  const li = $(name);
  li.className = state;
  li.querySelector(".state").textContent = state || "waiting";
  li.querySelector("details").hidden = !data;
  if (data) li.querySelector("pre").textContent = data;
}

async function step(name, work, endState = "done") {
  paint(name, "running");
  await wait(STEP_TIME);
  const result = await work();
  paint(name, endState, typeof result === "string" ? result : JSON.stringify(result, null, 2));
  return result;
}

// ---------- the trigger, then the same path as core/pipeline.py ----------

function python(name, ...inputs) {
  const texts = inputs.map(input => typeof input === "string" ? input : JSON.stringify(input));
  const { result, error } = JSON.parse(lab.get("call")(lab.get(name), ...texts));
  if (error) throw new Error(error);
  return result;
}

const skipTheRest = () => STEPS.forEach(([name]) => { if (!$(name).className) paint(name, "skipped"); });

async function reject(event, reason) {
  await step("TellTeamItFailed", () => `Rejected ${event.key}: ${JSON.stringify(reason)}`, "failed");
  skipTheRest();
  say(`${event.key} was rejected. Open the red step to see why.`);
}

async function run(upload) {
  STEPS.forEach(([name]) => paint(name, ""));
  say("Your file is moving through the pipeline.");
  let event = await step("Upload", upload);
  showFiles(event.detail.object.key);
  const { matched } = await step("Rule", () => python("rule", event));
  if (!matched) return say("No rule matched this file, so nothing started.");
  event = await step("StartPipeline", () => python("trigger", event));
  try {
    event = await step("Validate", () => python("check", event));
  } catch (error) {
    paint("Validate", "failed", error.message);
    skipTheRest();
    return say("Validate crashed, so the run stopped. This step has no Catch, so the team was not told.");
  }
  await step("IsValid", () => event.valid ? "valid is true, so the next step is Clean" : "valid is false, so the file is rejected");
  if (!event.valid) return reject(event, event.problems);
  try {
    event = await step("Clean", () => python("clean", event));
  } catch (error) {
    paint("Clean", "failed", error.message);
    return reject(event, error.message);
  }
  showFiles(event.cleaned);
  await step("TellTeamItWorked", () => `Loaded ${event.key}`);
  paint("TellTeamItFailed", "skipped");
  say("Done. Compare the raw file with the curated file, then ask a question with SQL below.");
}

// ---------- the files ----------

function showFiles(open) {
  const names = JSON.parse(lab.get("list_files")());
  for (const folder of ["raw", "curated"]) {
    $(folder).replaceChildren(...names.filter(n => n.startsWith(folder + "/")).map(name => {
      const button = document.createElement("button");
      button.textContent = name.split("/")[1];
      button.setAttribute("aria-pressed", name === open);
      button.addEventListener("click", () => showFiles(name));
      const li = document.createElement("li");
      li.append(button);
      return li;
    }));
    $(folder + "-empty").hidden = $(folder).children.length > 0;
  }
  showTable(open);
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

function showTable(name) {
  const [header = [], ...rows] = JSON.parse(lab.get("read_table")(name));
  const seen = new Set();
  let repeated = 0;
  $("table-head").replaceChildren(line(header, "th"));
  $("table-body").replaceChildren(...rows.map(row => {
    const tr = line(row, "td");
    if (seen.has(row[0])) { tr.className = "repeated"; repeated++; }
    seen.add(row[0]);
    return tr;
  }));
  const notes = [`${rows.length} ${rows.length === 1 ? "order" : "orders"}`];
  if (repeated) notes.push(`${repeated} repeated ${repeated === 1 ? "order" : "orders"}, highlighted below`);
  if (!header.includes("amount")) notes.push("the amount column is missing");
  $("table-name").textContent = name;
  $("table-note").textContent = notes.join(", ");
  $("table").hidden = false;
}

// ---------- start ----------

async function start() {
  const { loadPyodide } = await import(PYODIDE + "pyodide.mjs");
  const pyodide = await loadPyodide({ indexURL: PYODIDE });
  const load = async (from, to) => {
    const answer = await fetch(from, { cache: "no-cache" });       // always ask for the newest file
    if (!answer.ok) throw new Error(`${from} was not found`);
    pyodide.FS.mkdirTree("/lab/" + to.split("/").slice(0, -1).join("/"));
    pyodide.FS.writeFile("/lab/" + to, await answer.text());
  };
  await Promise.all([load("browser_lab.py", "browser_lab.py"), load("missions.py", "missions.py"), ...LAB_FILES.map(f => load("../" + f, f))]);
  pyodide.runPython("import os, sys; sys.dont_write_bytecode = True; os.chdir('/lab'); sys.path.insert(0, '/lab')");
  lab = pyodide.runPython("import browser_lab, missions; {**vars(browser_lab), 'solve': missions.solve}");
  say("Ready. Send a good file first.");
  buttons.forEach(b => { b.disabled = false; });
  startSql(lab);
  await startMissions(pyodide);
}

async function send(upload) {
  const busy = [...buttons, $("solve")].filter(button => !button.disabled);
  busy.forEach(button => { button.disabled = true; });
  try {
    await run(upload);
  } catch (error) {
    console.error(error);
    say("Something went wrong. Reload the page and try again.");
  }
  busy.forEach(button => { button.disabled = false; });
}

buttons.forEach(b => b.addEventListener("click", () => send(() => python("upload", b.dataset.kind))));

start().catch(error => {
  console.error(error);
  say("The lab could not load. Check your internet connection and reload the page.");
});
