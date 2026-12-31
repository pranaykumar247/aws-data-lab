// What the web page and the laptop page (core/viewer.html) share:
// the pipeline map, the panel that explains a station, the guide to each service, and the CSV upload.
// Only the open view is in the page. The others wait offstage, so each address shows Google just its own words.
const offstage = document.createDocumentFragment();
document.querySelectorAll("template[data-views]").forEach(box => { offstage.append(document.adoptNode(box.content)); box.remove(); });
const $ = id => document.getElementById(id) ?? offstage.getElementById(id);
const all = selector => [...document.querySelectorAll(selector), ...offstage.querySelectorAll(selector)];
const HOME = new URL(".", document.currentScript.src).href;        // the web folder, wherever the page itself is
const wait = ms => new Promise(done => setTimeout(done, ms));
const calm = matchMedia("(prefers-reduced-motion: reduce)");      // this person asked for less movement
const wide = matchMedia("(min-width: 1000px)");                    // the map runs left to right, or top to bottom

// name, service, what happens there
const STEPS = [
  ["Upload", "S3", "A new file lands in the raw/ folder. S3 tells EventBridge about it."],
  ["Rule", "EventBridge", "The rule new-raw-file matches every new file in raw/. Its <strong>target</strong> is the start_pipeline Lambda, so that is what it triggers."],
  ["StartPipeline", "Lambda", "The start_pipeline function starts the Step Functions workflow and passes on the file's name."],
  ["Validate", "Lambda", "The validate function checks that the file has every column we need."],
  ["IsValid", "Step Functions", "The workflow chooses a path: clean the file, or reject it."],
  ["Clean", "Glue", "A Python job removes duplicates and writes a new file to curated/."],
  ["TellTeamItWorked", "SNS", "The team hears that new data is ready to use."],
  ["TellTeamItFailed", "SNS", "The team hears that the file was rejected, and why."],
  ["Rejected", "Step Functions", "The workflow ends here and marks the run as failed, so it is easy to find later."],
];
const BEFORE = ["Upload", "Rule", "StartPipeline"];                // these happen before the workflow starts

// name, in one line, what it is for, what it does here, where to look
const SERVICES = [
  ["S3", "Stores files",
    "S3 keeps files of any kind and size. Files live in a bucket, and each file has a name called a key. S3 has no real folders: <code>raw/</code> is just the start of a file's key. Data teams often keep all their files in S3 because it is cheap and most AWS services can read from it.",
    "The bucket is <code>campus-orders</code>. Files arrive in <code>raw/</code> and are never changed. Clean copies go to <code>curated/</code>. If a cleaning step has a bug, you can fix it and run it again, because the original is still there.",
    "core/data.py"],
  ["EventBridge", "Notices an event and triggers something",
    "EventBridge connects services that don't know about each other. You write a rule with two parts. The <strong>event pattern</strong> says which events you care about. The <strong>target</strong> says what to trigger when an event matches. One rule can have several targets.",
    "S3 sends an event for every new file. The rule <code>new-raw-file</code> matches only files in <code>raw/</code>, and its target is the <code>start_pipeline</code> Lambda. Without that filter, the clean file written to <code>curated/</code> would start the pipeline again.",
    "core/pipeline.py"],
  ["Lambda", "Runs a small piece of code",
    "Lambda runs a function when something calls it. You don't manage a server, and you pay only while the code runs. It suits short jobs, because one run can last 15 minutes at most.",
    "There are two functions. <code>start_pipeline</code> reads the file's name from the event and starts the workflow. <code>validate</code> opens the file and returns <code>valid</code> as true or false, with a list of problems.",
    "lambdas/validate.py"],
  ["Step Functions", "Runs the steps in the right order",
    "Step Functions is the manager of a workflow. Each step is called a state. It starts each state, passes the result to the next one, chooses a path, and decides what happens after an error. It also keeps a history of every run, so you can see where a file stopped.",
    "The workflow is <code>orders-pipeline</code>. It runs Validate, picks a path at IsValid, waits for the Glue job, and then sends the right message. The map is made from its real definition.",
    "core/pipeline.py"],
  ["Glue", "Cleans and reshapes data",
    "Glue runs data jobs written in Python or Spark, and can handle files that are too large or slow for Lambda. Glue also has a Data Catalog, which stores the name, columns and location of each table.",
    "The job <code>clean-orders</code> reads one raw file, removes repeated orders, and writes the result to <code>curated/</code>. The catalog has a table called <code>orders</code> that points at that folder.",
    "glue/clean_orders.py"],
  ["SNS", "Sends a message to everyone who subscribed",
    "SNS has topics. You publish a message once to a topic, and every subscriber gets a copy. A subscriber can be an email address, a phone number, a queue or another service.",
    "The topic is <code>orders-news</code>. The workflow publishes “Loaded” when a file is ready, or “Rejected” with the reason. In the laptop lab, the subscriber is a queue called <code>team-inbox</code>.",
    "core/deploy.py"],
  ["Athena", "Runs SQL on files",
    "Athena lets you query files in S3 with SQL, without loading them into a database first. It reads the table's columns and location from the Glue Data Catalog. You usually pay for the amount of data each query reads.",
    "You use it in mission 4, to find which city sells the most. It is not a step in the workflow, because a person runs the query when they have a question.",
    "lessons/4-athena.md"],
];
const REPO = "https://github.com/stackneev/data-pipeline-lab/blob/master/";
const aboutId = service => "about-" + service.replace(" ", "-");

// ---------- the views. On the website each one has its own address, such as /glue/ ----------

const TITLE = document.title;

function openView() {
  const target = $(location.hash.slice(1));
  const views = all("[data-view]");
  const view = target?.closest("[data-view]") ?? views.find(({ dataset }) => dataset.path === location.pathname)
    ?? views.find(({ id }) => id === "pipeline");
  const { path, title } = view.dataset;
  if (path && path !== location.pathname) {                 // an old link, such as /#glue, moves to the real address
    history.replaceState(null, "", path + (target && target !== view ? location.hash : ""));
  }
  document.title = title ?? TITLE;
  const shown = document.querySelector("[data-view]");
  if (shown !== view) {
    shown.replaceWith(view);
    offstage.append(shown);
  }
  view.hidden = false;
  document.querySelectorAll("nav a").forEach(link => {
    if (path ? link.pathname === path : link.hash === "#" + view.id) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  if (target && target !== view) target.scrollIntoView();
  else scrollTo(0, 0);
}
addEventListener("hashchange", openView);
addEventListener("popstate", openView);
addEventListener("click", event => {                       // change the view without loading the page and Python again
  const link = event.target.closest?.("a[href]");
  if (!link || link.origin !== location.origin || link.hash || link.target || link.download) return;
  if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  if (!all("[data-view]").some(({ dataset }) => dataset.path === link.pathname)) return;
  event.preventDefault();
  if (link.pathname !== location.pathname || location.hash) history.pushState(null, "", link.pathname);
  openView();
});

// ---------- the guide to each service ----------

SERVICES.forEach(([name, short, purpose, here, file]) => {
  if ($(aboutId(name))) return;                            // the website already has the cards in its page
  const card = document.createElement("article");
  card.id = aboutId(name);
  card.innerHTML = `<h2>${name}</h2><p class="short">${short}</p>
    <h3>What it is for</h3><p>${purpose}</p>
    <h3>What it does here</h3><p>${here}</p>
    <p class="code">See it in <a href="${REPO}${file}">${file}</a></p>`;
  $("services").append(card);
});

// ---------- the map, drawn from the Step Functions definition ----------

const STATE_TYPES = {
  Task: "A Task state does a piece of work, such as calling a Lambda or running a Glue job.",
  Choice: "A Choice state does no work. It looks at the data and picks the next state, like an if statement in Python.",
  Fail: "A Fail state ends the run and marks it as failed.",
};
let workflow = { States: {} };
let trip = [];                                             // this run so far: [{ name, look, data }, ...]
let selected = "Upload";
let token;                                                 // the file that moves along the map
let spots = {};                                            // where each station is on the map

// Choice and Fail states are parts of Step Functions, so the map does not name them after a service
function ownKind(name) {
  const type = workflow.States[name]?.Type;
  return type === "Task" ? undefined : type;
}

function exits(name) {                                    // where a station leads: [next, label]
  if (BEFORE.includes(name)) return [[BEFORE[BEFORE.indexOf(name) + 1] ?? workflow.StartAt, ""]];
  const { Next, Choices = [], Default, Catch = [] } = workflow.States[name];
  return [
    ...Choices.map(c => [c.Next, `${c.Variable.replace("$.", "")} is ${c.BooleanEquals}`]),
    ...(Default ? [[Default, "otherwise"]] : []),
    ...(Next ? [[Next, ""]] : []),
    ...Catch.map(c => [c.Next, "on error"]),
  ];
}

function svg(tag, attributes, parent, text) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  if (text) node.textContent = text;
  parent.append(node);
  return node;
}

function drawMap(definition = workflow) {
  workflow = definition;
  const level = {};
  const count = BEFORE.length + Object.keys(workflow.States).length;
  const place = (name, at) => {                            // a station comes after everything that leads to it
    if (at <= (level[name] ?? -1) || at > count) return;
    level[name] = at;
    exits(name).forEach(([next]) => place(next, at + 1));
  };
  place("Upload", 0);
  const main = new Set();                                  // the path of a good file is the main line
  for (let name = "Upload"; name && !main.has(name); name = exits(name)[0]?.[0]) main.add(name);
  const last = Math.max(...Object.values(level));

  const flat = wide.matches;                               // left to right
  spots = {};
  for (const name of Object.keys(level)) {
    spots[name] = flat
      ? { x: 72 + level[name] * 144, y: main.has(name) ? 132 : 252 }
      : { x: main.has(name) ? 206 : 36, y: 36 + level[name] * 80 + (level[name] >= BEFORE.length ? 44 : 0) };
  }
  const [width, height] = flat ? [144 + last * 144, 340] : [360, 124 + last * 80];
  const map = svg("svg", { viewBox: `0 0 ${width} ${height}`, role: "group", "aria-label": "Pipeline map" }, document.createElement("div"));

  const edge = BEFORE.length * (flat ? 144 : 80);          // the workflow's own area
  svg("rect", flat ? { class: "zone", x: edge + 4, y: 8, width: width - edge - 8, height: height - 16, rx: 12 }
    : { class: "zone", x: 2, y: edge + 6, width: 356, height: height - edge - 8, rx: 12 }, map);
  svg("text", { class: "zone-name", x: flat ? edge + 24 : 18, y: flat ? 38 : edge + 32 }, map, "Inside Step Functions");

  const lines = svg("g", {}, map);
  for (const from of Object.keys(level)) {
    for (const [to, label] of exits(from)) {
      const a = spots[from], b = spots[to];
      let line, note;
      if (a.x === b.x || a.y === b.y) {
        line = `M${a.x} ${a.y}L${b.x} ${b.y}`;
        note = flat ? { x: (a.x + b.x) / 2, y: a.y + 28, "text-anchor": "middle" } : { x: a.x + 14, y: (a.y + b.y) / 2 + 8 };
      } else if (flat) {
        line = `M${a.x} ${a.y}V${b.y - 20}Q${a.x} ${b.y} ${a.x + 20} ${b.y}H${b.x}`;
        note = { x: a.x + 14, y: a.y + 72 };
      } else {
        line = `M${a.x} ${a.y}H${b.x + 20}Q${b.x} ${a.y} ${b.x} ${a.y + 20}V${b.y}`;
        note = { x: b.x + 36, y: a.y - 10 };
      }
      const group = svg("g", { class: "edge" + (main.has(to) ? "" : " reject"), "data-edge": `${from}>${to}` }, lines);
      svg("path", { d: line }, group);
      if (label) svg("text", note, group, label);
    }
  }

  for (const [name, { x, y }] of Object.entries(spots)) {
    const good = main.has(name);
    const service = ownKind(name) ?? STEPS.find(([step]) => step === name)?.[1] ?? "Step Functions";
    const node = svg("g", { class: "node", "data-state": name, role: "button", tabindex: 0 }, map);
    svg("rect", flat ? { class: "target", x: x - 68, y: good ? y - 66 : y - 22, width: 136, height: 88, rx: 8 }
      : { class: "target", x: x - 22, y: y - 26, width: good ? 166 : 150, height: 52, rx: 8 }, node);
    if (workflow.States[name]?.Type === "Choice") svg("rect", { class: "stop", x: x - 12, y: y - 12, width: 24, height: 24, rx: 3, transform: `rotate(45 ${x} ${y})` }, node);
    else svg("circle", { class: "stop", cx: x, cy: y, r: 14 }, node);
    svg("path", { class: "tick", d: `M${x - 6} ${y}l4 5l8 -9` }, node);
    svg("path", { class: "cross", d: `M${x - 5} ${y - 5}l10 10M${x + 5} ${y - 5}l-10 10` }, node);
    const text = flat ? { x, y: good ? y - 46 : y + 38, "text-anchor": "middle" } : { x: x + 24, y: y - 2 };
    svg("text", { ...text, class: "service" }, node, service);
    svg("text", { ...text, y: text.y + 18, class: "name" }, node, name);
    node.addEventListener("click", () => select(name));
    node.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); select(name); }
    });
  }

  token = svg("g", { class: "token" }, map);
  svg("path", { d: "M-13 -17h18l8 8v26h-26z" }, token);
  svg("path", { class: "ink", d: "M5 -17v8h8M-7 -2h14M-7 4h14M-7 10h9" }, token);
  $("map").replaceChildren(map);
  paint();
}
wide.addEventListener("change", () => { if (workflow.StartAt) drawMap(); });

// ---------- a run: the file moves from station to station ----------

const LOOKS = { done: "done", failed: "failed", running: "working" };

function paint() {
  const looks = Object.fromEntries(trip.map(({ name, look }) => [name, look]));
  const used = trip.slice(1).map(({ name }, i) => `${trip[i].name}>${name}`);
  all("#map .node").forEach(node => {
    const { state } = node.dataset;
    node.setAttribute("class", `node ${looks[state] ?? ""}`);
    node.setAttribute("aria-pressed", state === selected);
    node.setAttribute("aria-label", `${state}, ${LOOKS[looks[state]] ?? "not visited yet"}`);
  });
  all("#map .edge").forEach(edge => {
    if (edge.classList.toggle("used", used.includes(edge.dataset.edge))) edge.parentNode.append(edge);     // on top where lines share a track
  });
  const spot = spots[trip.at(-1)?.name];
  token?.classList.toggle("shown", Boolean(spot));         // the file waits beside its station, or above it on a phone
  if (spot) token.setAttribute("transform", wide.matches ? `translate(${spot.x + 36} ${spot.y})` : `translate(${spot.x} ${spot.y - 36})`);
  explain();
}

function ride(from, to) {                                  // move the file along the line between two stations
  const path = all(`#map [data-edge="${from}>${to}"] path`)[0];
  if (!path || calm.matches) return wait(400);
  const length = path.getTotalLength(), time = 500 + length;
  return new Promise(done => {
    const begin = performance.now();
    const frame = now => {
      const part = Math.min(1, Math.max(0, (now - begin) / time));
      const { x, y } = path.getPointAtLength(length * part * part * (3 - 2 * part));
      token.setAttribute("transform", `translate(${x} ${y})`);
      if (part < 1) requestAnimationFrame(frame); else done();
    };
    requestAnimationFrame(frame);
    setTimeout(done, time + 400);                          // a hidden tab pauses animation, but the run goes on
  });
}

function newTrip() {
  trip = [];
  paint();
}

async function arrive(name) {                              // the file reaches a station, and work starts there
  if (trip.length) await ride(trip.at(-1).name, name);
  trip.push({ name, look: "running", data: "" });
  selected = name;
  paint();
  await wait(500);
}

function leave(look, data) {                               // the work at the current station is finished
  Object.assign(trip.at(-1), { look, data: typeof data === "string" ? data : JSON.stringify(data, null, 2) });
  paint();
}

// ---------- the panel that explains the selected station ----------

function select(name) {
  selected = name;
  paint();
}

function explain() {
  const [, service, text] = STEPS.find(([name]) => name === selected) ?? [selected, "Step Functions", ""];
  const state = workflow.States[selected];
  const { look, data } = trip.find(({ name }) => name === selected) ?? {};
  $("station-name").textContent = selected;
  $("station-look").textContent = LOOKS[look] ?? "not visited yet";
  $("station-look").className = "look " + (look ?? "");
  $("station-text").innerHTML = text;
  const kind = ownKind(selected);
  $("station-service").textContent = kind ? `What is a ${kind} state?` : `What is ${service}?`;
  $("station-purpose").innerHTML = kind ? `${STATE_TYPES[kind] ?? ""} It is a part of Step Functions, not a separate AWS service.`
    : SERVICES.find(([name]) => name === service)[2];
  $("station-guide").href = "#" + aboutId(service);
  $("station-guide").textContent = `Read more about ${service}`;
  $("station-data").textContent = data || "Send a file, and its data at this station appears here.";
  $("station-definition").hidden = !state;
  if (state) {
    $("station-type").textContent = kind ? "" : STATE_TYPES[state.Type];
    $("station-code").textContent = JSON.stringify(state, null, 2);
  }
}

// ---------- a file of your own ----------

const LARGEST = 1_000_000;                                // bytes, about 25,000 orders
const SAMPLE = `order_id,order_date,city,item,amount
my-1,2026-01-01,Pune,notebook,60
my-2,2026-01-01,Delhi,pen,20
my-2,2026-01-01,Delhi,pen,20
my-3,2026-01-02, pune,backpack,850
`;

function allowUpload(use) {                               // use(name, text) sends the file into the pipeline
  $("sample").href = "data:text/csv;charset=utf-8," + encodeURIComponent(SAMPLE);
  $("upload").addEventListener("click", () => $("own-file").click());
  $("own-file").addEventListener("change", async event => {
    const [file] = event.target.files;
    if (!file) return;
    const text = await file.text();
    event.target.value = "";                              // so the same file can be chosen again
    const problem = !/\.csv$/i.test(file.name) ? "is not a CSV file. In Excel, use Save As and choose CSV."
      : file.size > LARGEST ? "is larger than 1 MB. Try a smaller file." : "";
    if (problem) $("status").textContent = `${file.name} ${problem}`;
    else use(file.name.replace(/\.csv$/i, ""), text);
  });
}

explain();
openView();
