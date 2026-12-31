// The Athena view: six more SQL questions, and what a query costs.

// Two more tables for the questions. Every tenth order has no customer, and messy_orders has three problem rows.
async function openPractice() {
  await database.connection.query(`CREATE OR REPLACE TABLE customers AS
    SELECT order_id, ['Asha', 'Ravi', 'Meera', 'Imran', 'Divya', 'Kabir', 'Sara'][CAST(n % 7 AS INTEGER) + 1] AS name
    FROM (SELECT order_id, row_number() OVER (ORDER BY order_id) AS n FROM (SELECT DISTINCT order_id FROM orders)) WHERE n % 10 <> 0`);
  await database.connection.query(`CREATE OR REPLACE TABLE messy_orders AS
    SELECT order_id, order_date, city, item, CAST(amount AS VARCHAR) AS amount FROM orders WHERE amount IS NOT NULL AND trim(city) <> ''
    UNION ALL VALUES ('p1', '2026-01-02', NULL, 'pen', '20'), ('p2', '2026-01-03', 'Pune', 'notebook', 'not given'), ('p3', '2026-01-04', 'Delhi', 'pen', '')`);
}

// The answers are worked out here from the same rows, so there is no finished query to copy
const read = async table => (await database.connection.query(`SELECT * FROM ${table}`)).toArray().map(row => row.toJSON());
const total = rows => {
  const amounts = rows.map(row => row.amount).filter(amount => amount !== null);
  return amounts.length ? amounts.reduce((sum, amount) => sum + amount, 0) : null;
};
const average = rows => {
  const amounts = rows.map(row => row.amount).filter(amount => amount !== null);
  return amounts.length ? total(rows) / amounts.length : null;
};
function groups(rows, ...columns) {
  const found = {};
  for (const row of rows) (found[columns.map(column => row[column]).join("|")] ??= []).push(row);
  return Object.values(found);
}

const QUESTIONS = [
  {
    title: "Orders from one city", goal: "Show the order_id, item and amount of every order from Pune.",
    hint: "<code>WHERE</code> keeps only the rows that match. Text goes in single quotes.",
    start: "SELECT order_id, item, amount\nFROM orders",
    wrong: "Return order_id, item and amount, only for Pune.",
    async answers() {
      const rows = await read("orders");
      const pick = same => rows.filter(row => same(row.city)).map(row => [row.order_id, row.item, row.amount]);
      return [pick(city => city === "Pune"), pick(city => city?.trim().toLowerCase() === "pune")];
    },
  },
  {
    title: "Sales for each day", goal: "Show each order_date and its total sales.",
    hint: "Group the rows by date, then add up the amount in each group with <code>SUM</code>.",
    start: "SELECT order_date\nFROM orders",
    wrong: "Return two columns, order_date and the total amount, with one row for each day.",
    answers: async () => [groups(await read("orders"), "order_date").map(rows => [rows[0].order_date, total(rows)])],
  },
  {
    title: "Average order for each item", goal: "Show each item and its average order amount.",
    hint: "This is like the last question, but with <code>AVG</code> and another column to group by.",
    start: "SELECT item\nFROM orders",
    wrong: "Return two columns, item and the average amount, with one row for each item.",
    answers: async () => [groups(await read("orders"), "item").map(rows => [rows[0].item, average(rows)])],
  },
  {
    title: "Best-selling item in each city", goal: "Show each city, its item with the highest total sales, and that total.",
    hint: "First find the total for each city and item. Then number the items inside each city with <code>ROW_NUMBER() OVER (PARTITION BY city ORDER BY total DESC)</code>, and keep number 1.",
    start: "WITH totals AS (\n  SELECT city, item, SUM(amount) AS total\n  FROM orders\n  GROUP BY city, item\n)\nSELECT city, item, total\nFROM totals",
    wrong: "Return city, item and total, with only the highest item for each city.",
    async answers(given) {
      const totals = groups(await read("orders"), "city", "item").map(rows => ({ city: rows[0].city, item: rows[0].item, amount: total(rows) }));
      const best = groups(totals, "city").map(rows => rows.filter(row => row.amount === Math.max(...rows.map(other => other.amount))));
      const list = rows => rows.map(row => [row.city, row.item, row.amount]);
      // Two items can have the same total. Then one of them is enough, and any one is right.
      const one = best.map(rows => rows.find(row => given.some(([city, item]) => city === row.city && item === row.item)) ?? rows[0]);
      return [list(best.flat()), list(one)];
    },
  },
  {
    title: "Join orders with customers", goal: "Show every order_id with the customer's name. Keep the orders that have no customer.",
    hint: "Join the two tables on <code>order_id</code>. An inner join drops orders without a match, so which join keeps every row of the first table?",
    start: "SELECT orders.order_id\nFROM orders",
    wrong: "Return order_id and name, with one row for every order, also when the name is missing.",
    async answers() {
      const names = new Map((await read("customers")).map(({ order_id, name }) => [order_id, name]));
      return [(await read("orders")).map(({ order_id }) => [order_id, names.get(order_id) ?? null])];
    },
  },
  {
    title: "Find the problem rows", goal: "The table messy_orders has rows with no city, or with an amount that is not a number. Show their order_id.",
    hint: "<code>IS NULL</code> finds a missing value. <code>TRY_CAST(amount AS DOUBLE)</code> gives NULL when the text is not a number.",
    start: "SELECT order_id\nFROM messy_orders",
    wrong: "Return only order_id, and only for the rows with a problem. There are three.",
    async answers() {
      const bad = ({ city, amount }) => !city?.trim() || !amount?.trim() || Number.isNaN(Number(amount));
      return [(await read("messy_orders")).filter(bad).map(row => [row.order_id])];
    },
  },
];
const TABLES = "Tables: <code>orders</code> (order_id, order_date, city, item, amount), <code>customers</code> (order_id, name) and <code>messy_orders</code>, which has the same columns as orders.";

// Compare results, not queries: any order of rows is fine, and small differences in the last decimals don't matter
function sameRows(a, b) {
  const cell = value => value === null || value === "null" ? "null" : value !== "" && !Number.isNaN(Number(value)) ? Number(value).toFixed(2) : String(value);
  const text = rows => rows.map(row => row.map(cell).join("|")).sort().join("\n");
  return text(a) === text(b);
}

function startAthena(lab) {
  const query = $("ask-query");
  let current = 0;

  const mark = () => document.querySelectorAll("#ask-list button").forEach((button, i) => {
    const done = Boolean(memory.get("asked-" + (i + 1)));
    button.setAttribute("aria-pressed", i === current);
    button.classList.toggle("passed", done);
    button.querySelector(".look").textContent = done ? "passed" : "";
  });

  const say = sqlBox(lab, "ask-", {
    async check({ rows }) {
      const answers = await QUESTIONS[current].answers(rows);
      if (!answers[0].length && !answers.at(-1).length) return "Your clean files have no such orders. Send a good file on the Pipeline page, then try again.";
      return answers.some(answer => answer.length && sameRows(rows, answer)) ? "" : "NOT YET: " + QUESTIONS[current].wrong;
    },
    praise() {
      memory.set("asked-" + (current + 1), "yes");
      mark();
      return current === 0 ? "PASSED. Did you also find names such as “ pune”? Clean data makes this easier." : "PASSED.";
    },
    ran(files, size) {
      const amount = size < 1000 ? `${size} bytes` : `${(size / 1000).toFixed(1)} KB`;
      $("ask-read").textContent = `Your clean ${files === 1 ? "file has" : "files have"} ${amount}. Athena reads all of it for a query on CSV files, and charges for at least 10 MB for each query.`;
    },
  });

  function open(number) {
    current = number;
    const { title, goal, hint, start } = QUESTIONS[number];
    $("ask-title").textContent = title;
    $("ask-goal").textContent = goal;
    $("ask-hint").innerHTML = hint;
    $("ask-hint").parentElement.open = false;
    query.value = memory.get("ask-" + (number + 1)) ?? start;
    $("ask-result").hidden = true;
    $("ask-read").textContent = "";
    say("");
    mark();
  }

  query.addEventListener("input", () => memory.set("ask-" + (current + 1), query.value));
  $("ask-tables").innerHTML = TABLES;
  $("ask-list").replaceChildren(...QUESTIONS.map(({ title }, i) => {
    const item = document.createElement("li");
    item.innerHTML = `<button><strong>Question ${i + 1}</strong><span class="look"></span><span class="goal">${title}</span></button>`;
    item.firstChild.addEventListener("click", () => open(i));
    return item;
  }));
  open(0);
}

// ---------- what a query costs ----------

function paintCost() {
  const columns = Number($("cost-columns").value) / 5;
  const days = Number($("cost-days").value) / 365;
  const reads = [["CSV", 1], ["Parquet", columns / 3], ["Parquet, one folder for each day", columns / 3 * days]];       // in TB
  $("cost-body").replaceChildren(...reads.map(([name, size]) => {
    const row = document.createElement("tr");
    const amount = size >= 1 ? `${size} TB` : size >= .001 ? `${(size * 1000).toFixed(size < .01 ? 1 : 0)} GB` : `${Math.round(size * 1e6)} MB`;
    const cost = size * 5;
    row.innerHTML = `<td>${name}</td><td>${amount}</td><td>${cost < .01 ? "less than $0.01" : "$" + cost.toFixed(2)}</td><td><span class="bar" style="width: ${size * 100}%"></span></td>`;
    return row;
  }));
}
$("cost-columns").addEventListener("change", paintCost);
$("cost-days").addEventListener("change", paintCost);
paintCost();
