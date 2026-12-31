// The Athena part: DuckDB runs SQL in the browser, on the files in curated/.
const DUCKDB = "https://cdn.jsdelivr.net/npm/@duckdb/duckdb-wasm@1.33.1-dev57.0/dist/";
const COLUMNS = "{order_id: 'VARCHAR', order_date: 'VARCHAR', city: 'VARCHAR', item: 'VARCHAR', amount: 'VARCHAR'}";
const ANSWER = "SELECT city, SUM(amount) FROM orders GROUP BY city";
let database;                                                         // loaded only when someone runs a query

async function loadDatabase() {
  await loadScript(HOME + "vendor/duckdb.js");
  const code = new Blob([`importScripts("${DUCKDB}duckdb-browser-eh.worker.js")`], { type: "text/javascript" });
  const worker = new Worker(URL.createObjectURL(code));
  const failed = new Promise((_, fail) => {
    worker.onerror = () => fail(new Error("The SQL engine could not load. Check your internet connection and try again."));
  });
  const db = new duckdb.AsyncDuckDB(new duckdb.VoidLogger(), worker);
  await Promise.race([db.instantiate(DUCKDB + "duckdb-eh.wasm"), failed]);
  return { db, connection: await db.connect() };
}

// Like Athena, read every file in curated/ each time a query runs. An amount that is not a number becomes NULL.
async function openOrders(lab, sqlSay) {
  const names = JSON.parse(lab.get("list_files")()).filter(name => name.startsWith("curated/"));
  if (!names.length) {                                                // nothing to query yet, so clean one file first
    lab.get("sample")();
    return openOrders(lab, sqlSay);
  }
  if (!database) {
    sqlSay("Loading the SQL engine. This happens once and can take a little while.");
    database = await loadDatabase();
  }
  let size = 0;                                                       // Athena would read all of these files
  for (const name of names) {
    const text = lab.get("read_text")(name);
    size += new Blob([text]).size;
    await database.db.registerFileText(name, text);
  }
  const list = names.map(name => `'${name}'`).join(", ");
  await database.connection.query(`CREATE OR REPLACE VIEW orders AS
    SELECT * REPLACE (TRY_CAST(amount AS DOUBLE) AS amount) FROM read_csv([${list}], header = true, columns = ${COLUMNS})`);
  await openPractice();
  return { files: names.length, size };
}

async function runSql(sql) {
  const table = await database.connection.query(sql);
  const header = table.schema.fields.map(field => field.name);
  const rows = table.toArray().map(row => [...row].map(([, value]) => String(value)));
  return { header, rows };
}

function showResult({ header, rows }, prefix) {
  document.getElementById(prefix + "result-head").replaceChildren(line(header, "th"));
  document.getElementById(prefix + "result-body").replaceChildren(...rows.map(row => line(row, "td")));
  document.getElementById(prefix + "result").hidden = false;
}

// The same idea as mission_4 in core/checks.py: compare the result, not the query
async function checkMission({ rows }) {
  const text = list => list.map(row => row.join("|")).sort().join("\n");
  const expected = await runSql(ANSWER);
  if (text(rows) !== text(expected.rows)) return "NOT YET: the query should return two columns, city and total amount, with one row per city.";
  const highestFirst = rows.every((row, i) => i === 0 || Number(rows[i - 1][1]) >= Number(row[1]));
  return highestFirst ? "" : "NOT YET: the totals are right. Now put the highest first.";
}

// One place to write SQL: a query box, two buttons and a result. The ids of its parts begin with the prefix.
function sqlBox(lab, prefix, { check, praise, ran = () => {} }) {
  const part = name => document.getElementById(prefix + name);
  const query = part("query");
  const buttons = [part("run-sql"), part("check-sql")];
  const say = (text, look = "") => {
    part("sql-status").textContent = text;
    part("sql-status").className = "result-text " + look;
  };

  async function go(checking) {
    buttons.forEach(button => { button.disabled = true; });
    try {
      const { files, size } = await openOrders(lab, say);
      const result = await runSql(query.value);
      showResult(result, prefix);
      ran(files, size);
      const hint = checking && await check(result);
      if (hint) say(hint, "problem");
      else if (checking) say(praise(), "passed");
      else say(`${result.rows.length} ${result.rows.length === 1 ? "row" : "rows"}, from ${files} clean ${files === 1 ? "file" : "files"}.`);
    } catch (error) {
      part("result").hidden = true;
      say(error.message, "problem");
    }
    buttons.forEach(button => { button.disabled = false; });
  }

  buttons[0].addEventListener("click", () => go(false));
  buttons[1].addEventListener("click", () => go(true));
  query.addEventListener("keydown", event => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !buttons[0].disabled) go(false);
  });
  buttons.forEach(button => { button.disabled = false; });
  return say;
}

function startSql(lab) {
  sqlBox(lab, "", {
    check: checkMission,
    praise() {
      passed("4");
      return "PASSED. Look at the city names again: are these totals really right?";
    },
  });
  startAthena(lab);
}
