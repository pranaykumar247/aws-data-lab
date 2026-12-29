// The Athena part: DuckDB runs SQL in the browser, on the files in curated/.
const DUCKDB = "https://cdn.jsdelivr.net/npm/@duckdb/duckdb-wasm@1.33.1-dev57.0/dist/";
const COLUMNS = "{order_id: 'VARCHAR', order_date: 'VARCHAR', city: 'VARCHAR', item: 'VARCHAR', amount: 'DOUBLE'}";
const ANSWER = "SELECT city, SUM(amount) FROM orders GROUP BY city";
let database;                                                         // loaded only when someone runs a query

function sqlSay(text, look = "") {
  const status = document.getElementById("sql-status");
  status.textContent = text;
  status.className = look;
}

async function loadDatabase() {
  await new Promise((done, fail) => {
    const script = document.createElement("script");
    script.src = "vendor/duckdb.js";
    script.onload = done;
    script.onerror = () => fail(new Error("vendor/duckdb.js was not found"));
    document.head.append(script);
  });
  const code = new Blob([`importScripts("${DUCKDB}duckdb-browser-eh.worker.js")`], { type: "text/javascript" });
  const worker = new Worker(URL.createObjectURL(code));
  const failed = new Promise((_, fail) => {
    worker.onerror = () => fail(new Error("The SQL engine could not load. Check your internet connection and try again."));
  });
  const db = new duckdb.AsyncDuckDB(new duckdb.VoidLogger(), worker);
  await Promise.race([db.instantiate(DUCKDB + "duckdb-eh.wasm"), failed]);
  return { db, connection: await db.connect() };
}

// Like Athena, read every file in curated/ each time a query runs
async function openOrders(lab) {
  const names = JSON.parse(lab.get("list_files")()).filter(name => name.startsWith("curated/"));
  if (!names.length) throw new Error("There are no clean files yet. Send a good file first.");
  if (!database) {
    sqlSay("Loading the SQL engine. This happens once and can take a little while.");
    database = await loadDatabase();
  }
  for (const name of names) await database.db.registerFileText(name, lab.get("read_text")(name));
  const list = names.map(name => `'${name}'`).join(", ");
  await database.connection.query(`CREATE OR REPLACE VIEW orders AS
    SELECT * FROM read_csv([${list}], header = true, columns = ${COLUMNS})`);
  return names.length;
}

async function runSql(sql) {
  const table = await database.connection.query(sql);
  const header = table.schema.fields.map(field => field.name);
  const rows = table.toArray().map(row => [...row].map(([, value]) => String(value)));
  return { header, rows };
}

function showResult({ header, rows }) {
  document.getElementById("result-head").replaceChildren(line(header, "th"));
  document.getElementById("result-body").replaceChildren(...rows.map(row => line(row, "td")));
  document.getElementById("result").hidden = false;
}

// The same idea as mission_4 in core/checks.py: compare the result, not the query
async function checkMission({ rows }) {
  const text = list => list.map(row => row.join("|")).sort().join("\n");
  const expected = await runSql(ANSWER);
  if (text(rows) !== text(expected.rows)) return "NOT YET: the query should return two columns, city and total amount, with one row per city.";
  const highestFirst = rows.every((row, i) => i === 0 || Number(rows[i - 1][1]) >= Number(row[1]));
  return highestFirst ? "" : "NOT YET: the totals are right. Now put the highest first.";
}

function startSql(lab) {
  const query = document.getElementById("query");
  const run = document.getElementById("run-sql");
  const check = document.getElementById("check-sql");

  async function go(checking) {
    run.disabled = check.disabled = true;
    try {
      const files = await openOrders(lab);
      const result = await runSql(query.value);
      showResult(result);
      const hint = checking && await checkMission(result);
      if (hint) sqlSay(hint, "problem");
      else if (checking) sqlSay("PASSED. Look at the city names again: are these totals really right?", "passed");
      else sqlSay(`${result.rows.length} ${result.rows.length === 1 ? "row" : "rows"}, from ${files} clean ${files === 1 ? "file" : "files"}.`);
    } catch (error) {
      document.getElementById("result").hidden = true;
      sqlSay(error.message, "problem");
    }
    run.disabled = check.disabled = false;
  }

  run.addEventListener("click", () => go(false));
  check.addEventListener("click", () => go(true));
  query.addEventListener("keydown", event => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !run.disabled) go(false);
  });
  run.disabled = check.disabled = false;
}
