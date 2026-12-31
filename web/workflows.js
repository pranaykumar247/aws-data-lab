// The Workflows view: seven Step Functions patterns. A small runner follows each definition, and the work is pretend.
const FILE = { bucket: "campus-orders", key: "raw/orders.csv" };
const FUNCTION = "arn:aws:lambda:us-east-1:000000000000:function:";
const GLUE = { Type: "Task", Resource: "arn:aws:states:::glue:startJobRun.sync", Parameters: { JobName: "clean-orders" } };
const tell = then => ({ Type: "Task", Resource: "arn:aws:states:::sns:publish",
  Parameters: { TopicArn: "arn:aws:sns:us-east-1:000000000000:orders-news", "Message.$": "States.JsonToString($)" }, ...then });
const REJECT = { TellTeamItFailed: tell({ Next: "Rejected" }), Rejected: { Type: "Fail", Error: "BadFile" } };
const problem = (Error, Cause) => ({ Error, Cause });
const glueFailed = problem("States.TaskFailed", "The Glue job stopped with an error");
const sent = () => ({ MessageId: "6580b17f" });

// work: what each task returns or throws. It receives { attempt, item, broken }, and broken is the "make it fail" switch.
const PATTERNS = {
  Sequence: {
    when: "Use it when each step needs the result of the step before it. One state's output becomes the next state's input.",
    fail: "Make the Glue job fail",
    mistake: "A task's output replaces its input. Here the file name is gone after Validate, so later states can't use it. Set <code>ResultPath</code> to keep the input and add the result to it.",
    rows: [["Validate"], ["Clean"], ["TellTeam"]],
    definition: { StartAt: "Validate", States: {
      Validate: { Type: "Task", Resource: FUNCTION + "validate", Next: "Clean" }, Clean: { ...GLUE, Next: "TellTeam" }, TellTeam: tell({ End: true }) } },
    work: { Validate: () => ({ valid: true, rows: 51 }), Clean: ({ broken }) => { if (broken) throw glueFailed; return { JobRunState: "SUCCEEDED" }; }, TellTeam: sent },
  },
  Choice: {
    when: "Use it when different data needs different steps. The decision is then part of the workflow, where everyone can see it, and not hidden inside the code.",
    fail: "Send a bad file",
    mistake: "Leaving out <code>Default</code>. If no choice matches, the run stops with <code>States.NoChoiceMatched</code>.",
    rows: [["Validate"], ["IsValid"], ["Clean", "TellTeamItFailed"], ["TellTeamItWorked", "Rejected"]],
    definition: { StartAt: "Validate", States: {
      Validate: { Type: "Task", Resource: FUNCTION + "validate", Next: "IsValid" },
      IsValid: { Type: "Choice", Choices: [{ Variable: "$.valid", BooleanEquals: true, Next: "Clean" }], Default: "TellTeamItFailed" },
      Clean: { ...GLUE, Next: "TellTeamItWorked" }, TellTeamItWorked: tell({ End: true }), ...REJECT } },
    work: { Validate: ({ broken }) => broken ? { valid: false, problems: ["amount column is missing"] } : { valid: true, problems: [] },
      Clean: () => ({ JobRunState: "SUCCEEDED" }), TellTeamItWorked: sent, TellTeamItFailed: sent },
  },
  Retry: {
    when: "Use it for errors that go away by themselves, such as a busy service. Here the first try fails because the job is already running, and the next one works.",
    fail: "Keep the job busy",
    mistake: "Retrying work that is not safe to repeat. If the job adds rows on every run, a retry can add them twice.",
    rows: [["Clean"], ["TellTeam"]],
    definition: { StartAt: "Clean", States: {
      Clean: { ...GLUE, Retry: [{ ErrorEquals: ["Glue.ConcurrentRunsExceededException"], IntervalSeconds: 30, MaxAttempts: 2, BackoffRate: 2 }], Next: "TellTeam" },
      TellTeam: tell({ End: true }) } },
    work: { Clean: ({ attempt, broken }) => {
      if (attempt === 1 || broken) throw problem("Glue.ConcurrentRunsExceededException", "The job is already running");
      return { JobRunState: "SUCCEEDED" };
    }, TellTeam: sent },
  },
  Catch: {
    when: "Use it so a failure is never silent. When a task fails, Catch sends the run to a state that tells the team why.",
    fail: "Make the Glue job fail",
    mistake: "Ending the caught path normally. The run then shows as SUCCEEDED, although the file was not cleaned. End it with a <code>Fail</code> state.",
    rows: [["Clean"], ["TellTeamItWorked", "TellTeamItFailed"], [null, "Rejected"]],
    definition: { StartAt: "Clean", States: {
      Clean: { ...GLUE, Next: "TellTeamItWorked", Catch: [{ ErrorEquals: ["States.ALL"], ResultPath: "$.error", Next: "TellTeamItFailed" }] },
      TellTeamItWorked: tell({ End: true }), ...REJECT } },
    work: { Clean: ({ broken }) => { if (broken) throw glueFailed; return { JobRunState: "SUCCEEDED" }; }, TellTeamItWorked: sent, TellTeamItFailed: sent },
  },
  Parallel: {
    when: "Use it when pieces of work don't need each other. Both reports are made at the same time, and the workflow waits until both are ready.",
    fail: "Make one report fail",
    mistake: "Forgetting that one failed branch fails the whole Parallel state, and the other branches are stopped. Add <code>Retry</code> or <code>Catch</code> if one report may fail.",
    rows: [["MakeReports"], ["SendReports"]],
    definition: { StartAt: "MakeReports", States: {
      MakeReports: { Type: "Parallel", Branches: [
        { StartAt: "CityReport", States: { CityReport: { Type: "Task", Resource: FUNCTION + "city_report", End: true } } },
        { StartAt: "ItemReport", States: { ItemReport: { Type: "Task", Resource: FUNCTION + "item_report", End: true } } }], Next: "SendReports" },
      SendReports: tell({ End: true }) } },
    work: { CityReport: () => ({ report: "sales by city" }), ItemReport: ({ broken }) => {
      if (broken) throw problem("States.TaskFailed", "The item column is missing");
      return { report: "sales by item" };
    }, SendReports: sent },
    slow: { CityReport: 2 },
  },
  Map: {
    when: "Use it to repeat the same steps for every item in a list. The same workflow handles 10 shops today and 30 next month.",
    fail: "Break the file from shop 7",
    mistake: "Letting one bad file stop all the others. By default, one failed item fails the whole Map state. Put a <code>Catch</code> on the task inside the Map.",
    rows: [["ForEachShop"], ["TellTeam"]],
    definition: { StartAt: "ForEachShop", States: {
      ForEachShop: { Type: "Map", ItemsPath: "$.shops", MaxConcurrency: 5,
        ItemProcessor: { StartAt: "Clean", States: { Clean: { ...GLUE, End: true } } }, Next: "TellTeam" },
      TellTeam: tell({ End: true }) } },
    input: { shops: Array.from({ length: 10 }, (_, i) => `shop ${i + 1}`) },
    work: { Clean: ({ item, broken }) => {
      if (broken && item === "shop 7") throw problem("States.TaskFailed", "The file from shop 7 has no amount column");
      return { cleaned: item };
    }, TellTeam: sent },
  },
  "Wait for approval": {
    when: "Use it when a person must decide. The workflow sends a message with a token, and waits until someone returns that token with an answer.",
    fail: "Nobody answers",
    mistake: "Leaving out <code>TimeoutSeconds</code>. If nobody answers, a Standard workflow can wait for up to a year.",
    rows: [["AskManager"], ["ShipOrder"]],
    definition: { StartAt: "AskManager", States: {
      AskManager: { Type: "Task", Resource: "arn:aws:states:::sns:publish.waitForTaskToken", TimeoutSeconds: 86400,
        Parameters: { TopicArn: "arn:aws:sns:us-east-1:000000000000:managers",
          "Message.$": "States.Format('Approve order {} for {} rupees? Token: {}', $.order_id, $.amount, $$.Task.Token)" }, Next: "ShipOrder" },
      ShipOrder: { Type: "Task", Resource: FUNCTION + "ship_order", End: true } } },
    input: { order_id: "a7", amount: 250000 },
    work: { AskManager: async ({ broken }) => {
      if (broken) { await wait(1500); throw problem("States.Timeout", "One day passed without an answer"); }
      if (!await askPerson()) throw problem("OrderNotApproved", "The manager said no");
      return { approved: true };
    }, ShipOrder: () => ({ shipped: "a7" }) },
  },
};

const flow = { pattern: "Sequence", turn: 0, looks: {}, notes: {}, used: [] };      // what the drawing shows now

function askPerson() {
  $("flow-answer").hidden = false;
  return new Promise(answer => {
    $("flow-yes").onclick = () => answer(true);
    $("flow-no").onclick = () => answer(false);
  }).finally(() => { $("flow-answer").hidden = true; });
}

// ---------- the runner: it follows the definition, state by state ----------

async function runTask(name, state, details) {
  const { work, slow = {} } = PATTERNS[flow.pattern];
  for (let attempt = 1; ; attempt++) {
    details.see(name, "running", attempt > 1 ? `try ${attempt}` : "");
    await wait(700 * (slow[name] ?? 1));
    try {
      return await work[name]({ ...details, attempt });
    } catch (error) {
      const retry = state.Retry?.find(r => r.ErrorEquals.includes(error.Error) || r.ErrorEquals.includes("States.ALL"));
      if (!retry || attempt > retry.MaxAttempts) throw error;
      const seconds = retry.IntervalSeconds * retry.BackoffRate ** (attempt - 1);
      details.see(name, "failed", `waiting ${seconds} s`, `${error.Error}. Trying again in ${seconds} seconds.`);
      await wait(1300);
    }
  }
}

async function runGroup(state, input, details) {                            // Parallel and Map: several small workflows
  let stopped = false;
  const see = (...news) => { if (stopped) throw glueFailed; details.see(...news); };
  const seeItem = item => (name, ...news) => see(`${name} ${item}`, ...news);
  const branches = state.Type === "Parallel"
    ? state.Branches.map(branch => () => runStates(branch, input, { ...details, see }))
    : input[state.ItemsPath.replace("$.", "")].map(item => () => runStates(state.ItemProcessor, item, { ...details, see: seeItem(item), item }));
  const results = [];
  let next = 0;
  const worker = async () => { while (next < branches.length) { const i = next++; results[i] = await branches[i](); } };
  try {
    await Promise.all(Array.from({ length: Math.min(state.MaxConcurrency ?? branches.length, branches.length) }, worker));
    return results;
  } finally { stopped = true; }                                             // after one failure, the rest are stopped
}

async function runStates({ StartAt, States }, input, details) {
  let name = StartAt, before;
  for (;;) {
    const state = States[name];
    if (before) details.used(before, name);
    before = name;
    if (state.Type === "Fail") {
      details.see(name, "ended", "", "The run ends here and is marked as failed.");
      throw problem(state.Error);
    }
    if (state.Type === "Choice") {
      details.see(name, "running");
      await wait(500);
      const match = state.Choices.find(choice => input[choice.Variable.replace("$.", "")] === choice.BooleanEquals);
      const next = match?.Next ?? state.Default;
      details.see(name, "done", "", `Goes to ${next}`);
      name = next;
      continue;
    }
    try {
      if (state.Type !== "Task") details.see(name, "running");
      input = state.Type === "Task" ? await runTask(name, state, details) : await runGroup(state, input, details);
      details.see(name, "done", "", "Done. Output:", input);
      if (state.End) return input;
      name = state.Next;
    } catch (error) {
      details.see(name, "failed", "failed", error.Cause ? `${error.Error}: ${error.Cause}` : error.Error);
      const handler = state.Catch?.[0];
      if (!handler) throw error;
      input = { error };
      name = handler.Next;
    }
  }
}

// ---------- the drawing ----------

function drawFlow() {
  const { definition: { States }, rows, input } = PATTERNS[flow.pattern];
  const map = svg("svg", { role: "img", "aria-label": `${flow.pattern} workflow. The history lists each step.` }, document.createElement("div"));
  const lines = svg("g", {}, map);
  const at = {};
  const box = (key, title, sub, x, y, w, h) => {
    const node = svg("g", { class: `box ${flow.looks[key] ?? ""}` }, map);
    svg("rect", { x: x - w / 2, y, width: w, height: h, rx: 12 }, node);
    svg("text", { x, y: y + (sub ? 22 : h / 2 + 5), class: "service" }, node, title);
    if (sub) svg("text", { x, y: y + 40, class: "name" }, node, flow.notes[key] || sub);
  };
  let y = 4;
  for (const row of rows) {
    let height = 52;
    row.forEach((name, i) => {
      if (!name) return;
      const { Type } = States[name];
      const x = row.length === 1 ? 180 : 90 + i * 180;
      if (Type === "Parallel" || Type === "Map") {
        height = Type === "Map" ? 176 : 116;
        at[name] = { x, top: y, bottom: y + height };
        svg("rect", { class: `group ${flow.looks[name] ?? ""}`, x: 4, y, width: 352, height, rx: 14 }, map);
        svg("text", { class: "service", x, y: y + 30 }, map, `${name} (${Type})`);
        if (Type === "Map") input.shops.forEach((shop, n) => box(`Clean ${shop}`, shop, "", 42 + n % 5 * 69, y + 48 + Math.floor(n / 5) * 60, 61, 48));
        else States[name].Branches.forEach(({ StartAt }, n) => box(StartAt, StartAt, "Lambda", 94 + n * 172, y + 48, 160, 52));
        return;
      }
      at[name] = { x, top: y, bottom: y + 52 };
      const { Resource = "" } = States[name];
      const service = Type !== "Task" ? Type : Resource.includes("glue") ? "Glue" : Resource.includes("sns") ? "SNS" : "Lambda";
      box(name, name, service, x, y, row.length === 1 ? 190 : 168, 52);
    });
    y += height + 44;
  }
  map.setAttribute("viewBox", `0 0 360 ${y - 40}`);
  for (const [from, state] of Object.entries(States)) {
    const exits = [...(state.Choices ?? []).map(c => [c.Next, "valid is true"]), [state.Default, "otherwise"], [state.Next, ""], ...(state.Catch ?? []).map(c => [c.Next, "on error"])];
    for (const [to, label] of exits) {
      if (!to) continue;
      const a = at[from], b = at[to];
      const used = flow.used.includes(`${from}>${to}`);
      const edge = svg("g", { class: "edge" + (used ? " used" : "") }, lines);
      svg("path", { d: a.x === b.x ? `M${a.x} ${a.bottom}V${b.top}` : `M${a.x} ${a.bottom}V${a.bottom + 20}H${b.x}V${b.top}` }, edge);
      if (label) svg("text", { x: b.x + (b.x < a.x ? -12 : 12), y: a.bottom + 38, "text-anchor": b.x < a.x ? "end" : "start" }, edge, label);
      if (used) lines.append(edge);
    }
  }
  $("flow-map").replaceChildren(map);
}

function openPattern(name) {
  const { when, fail, mistake, definition } = PATTERNS[name];
  Object.assign(flow, { pattern: name, turn: flow.turn + 1, looks: {}, notes: {}, used: [] });
  $("flow-name").textContent = name;
  $("flow-when").innerHTML = when;
  $("flow-mistake").innerHTML = mistake;
  $("flow-fail-text").textContent = fail;
  $("flow-fail").checked = false;
  $("flow-code").textContent = JSON.stringify(definition, null, 2);
  $("flow-answer").hidden = $("flow-end").hidden = true;
  $("flow-play").disabled = false;
  $("flow-history").replaceChildren();
  document.querySelectorAll("#flow-list button").forEach(b => b.setAttribute("aria-pressed", b.textContent === name));
  drawFlow();
}

async function play() {
  const broken = $("flow-fail").checked;
  openPattern(flow.pattern);
  $("flow-fail").checked = broken;
  $("flow-play").disabled = true;
  const turn = flow.turn;
  const still = () => { if (turn !== flow.turn) throw glueFailed; };        // someone opened another pattern
  const details = {
    broken,
    used(from, to) { flow.used.push(`${from}>${to}`); },
    see(key, look, note = "", text = "", output) {
      still();
      flow.looks[key] = look;
      flow.notes[key] = note;
      if (text) {
        const line = document.createElement("li");
        const title = document.createElement("strong");
        title.textContent = key;
        line.append(title, " " + text + " ");
        if (output) {
          const code = document.createElement("code");
          code.textContent = JSON.stringify(output);
          line.append(code);
        }
        $("flow-history").append(line);
      }
      drawFlow();
    },
  };
  const { definition, input = FILE } = PATTERNS[flow.pattern];
  let end = "SUCCEEDED";
  try { await runStates(definition, input, details); }
  catch (error) { end = `FAILED: ${error.Error}`; }
  if (turn !== flow.turn) return;
  for (const [key, look] of Object.entries(flow.looks)) if (look === "running") { flow.looks[key] = ""; flow.notes[key] = "stopped"; }
  drawFlow();
  $("flow-end").textContent = end;
  $("flow-end").className = "error-tag" + (end === "SUCCEEDED" ? " works" : "");
  $("flow-end").hidden = false;
  $("flow-play").disabled = false;
}

function menu(list, names, open) {                                          // a list of buttons that opens one topic at a time
  list.replaceChildren(...names.map(name => {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.textContent = name;
    button.addEventListener("click", () => open(name));
    item.append(button);
    return item;
  }));
  open(names[0]);
}

menu($("flow-list"), Object.keys(PATTERNS), openPattern);
$("flow-play").addEventListener("click", play);
