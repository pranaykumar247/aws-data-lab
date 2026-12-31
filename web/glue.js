// The Glue use cases: what each job changes, and a short piece of code.
// before, also and after are [name, columns, rows]. No columns means a list of files.
const ORDER = ["order_id", "city", "item", "amount"];
const GLUE_CASES = {
  "Remove duplicates": {
    when: "The same order often arrives twice, because someone sent the file again. This is the job in this lab.",
    before: ["raw/orders.csv", ORDER, [["a1", "Pune", "pen", "20"], ["a1", "Pune", "pen", "20"], ["a2", "Delhi", "notebook", "60"]]],
    after: ["curated/orders.csv", ORDER, [["a1", "Pune", "pen", "20"], ["a2", "Delhi", "notebook", "60"]]],
    code: `# Glue Python job
seen, clean = set(), []
for row in rows:
    if row["order_id"] not in seen:
        seen.add(row["order_id"])
        clean.append(row)`,
    know: "Choose the column that makes a row unique with care. Two people can buy the same pen on the same day, so comparing only city and item would remove real orders.",
  },
  "Join two datasets": {
    when: "Orders say what was sold, and customers say who bought it. Spark can join them even when both files are too large for one computer.",
    before: ["orders", ["order_id", "customer_id", "amount"], [["a1", "c1", "20"], ["a2", "c2", "60"], ["a3", "c9", "450"]]],
    also: ["customers", ["customer_id", "name"], [["c1", "Asha"], ["c2", "Ravi"]]],
    after: ["joined", ["customer_id", "order_id", "amount", "name"], [["c1", "a1", "20", "Asha"], ["c2", "a2", "60", "Ravi"], ["c9", "a3", "450", "null"]]],
    code: `# Glue Spark job
joined = orders.join(customers, on="customer_id", how="left")`,
    know: "An inner join would drop order a3 without any message, because customer c9 is missing. A left join keeps it, so the sales total stays right.",
  },
  "Change the format": {
    when: "CSV is easy to read, but Athena must read the whole file for every question. Parquet stores each column separately and compresses it, so Athena reads only the columns it needs.",
    before: ["curated/", null, ["orders.csv"]],
    after: ["parquet/", null, ["part-00000.snappy.parquet"]],
    code: `# Glue Spark job
orders = spark.read.csv("s3://campus-orders/curated/", header=True, inferSchema=True)
orders.write.mode("overwrite").parquet("s3://campus-orders/parquet/")`,
    know: "You can't open a Parquet file in Excel or a text editor. Keep the raw CSV files too.",
  },
  "Split into partitions": {
    when: "Most questions are about a few days. With one folder for each date, a query with a date filter opens only those folders.",
    before: ["parquet/", null, ["part-00000.snappy.parquet"]],
    after: ["by_date/", null, ["order_date=2026-01-01/part-00000.snappy.parquet", "order_date=2026-01-02/part-00000.snappy.parquet", "order_date=2026-01-03/part-00000.snappy.parquet"]],
    code: `# Glue Spark job
orders.write.mode("overwrite").partitionBy("order_date") \\
    .parquet("s3://campus-orders/by_date/")`,
    know: "Don't partition by a column with too many values, such as order_id. You would get one tiny file for each order, and queries would become slower.",
  },
  "Load only new files": {
    when: "The job runs every night, but yesterday's files are already done. A job bookmark remembers them, so the job reads only what is new.",
    before: ["raw/ on the second night", ["file", "already loaded"], [["day-1.csv", "yes"], ["day-2.csv", "no"]]],
    after: ["what the job reads", ["file"], [["day-2.csv"]]],
    code: `# Glue Spark job, with job bookmarks turned on in the job's settings
job.init(args["JOB_NAME"], args)
orders = glue_context.create_dynamic_frame.from_options(
    connection_type="s3",
    connection_options={"paths": ["s3://campus-orders/raw/"]},
    format="csv", format_options={"withHeader": True},
    transformation_ctx="orders")     # the bookmark is saved under this name
# ... clean and write the new orders ...
job.commit()                         # saves the bookmark`,
    know: "Without job.commit() the bookmark is never saved, so the next run reads every file again. Bookmarks work in Spark jobs, not in Glue Python shell jobs.",
  },
  "Find the columns": {
    when: "You received files from someone else and don't know every column. A crawler reads them and creates the table in the Glue Data Catalog, so Athena can query it.",
    before: ["raw/orders.csv", ["order_id", "order_date", "amount"], [["a1", "2026-01-01", "20"], ["a2", "2026-01-02", "60"]]],
    after: ["table in the Data Catalog", ["column", "type"], [["order_id", "string"], ["order_date", "string"], ["amount", "bigint"]]],
    code: `import boto3

glue = boto3.client("glue")
glue.create_crawler(Name="find-orders", Role="GlueCrawlerRole", DatabaseName="campus",
                    Targets={"S3Targets": [{"Path": "s3://campus-orders/raw/"}]})
glue.start_crawler(Name="find-orders")`,
    know: "A crawler guesses each type from the data, so check the result. One amount with text in it can make the whole column a string. If the columns never change, writing the table yourself is safer.",
  },
  "Check data quality": {
    when: "A job can finish without an error and still write wrong numbers. Rules check the data before anyone sees it in a report.",
    before: ["orders", ["order_id", "amount"], [["a1", "20"], ["a2", "-60"], ["a2", "450"]]],
    after: ["result", ["rule", "outcome"], [["IsComplete \"order_id\"", "Passed"], ["IsUnique \"order_id\"", "Failed"], ["ColumnValues \"amount\" > 0", "Failed"]]],
    code: `# Glue Spark job. orders is a DynamicFrame.
from awsgluedq.transforms import EvaluateDataQuality

rules = """Rules = [
    IsComplete "order_id",
    IsUnique "order_id",
    ColumnValues "amount" > 0
]"""
result = EvaluateDataQuality.apply(
    frame=orders, ruleset=rules,
    publishing_options={"dataQualityEvaluationContext": "orders"})`,
    know: "The check only reports a result. Your job must read it and stop, or save the bad rows somewhere else.",
  },
};

function sampleTable([name, columns, rows]) {
  const box = document.createElement("div");
  const title = document.createElement("h4");
  title.textContent = name;
  if (!columns) {
    const files = document.createElement("pre");
    files.textContent = rows.join("\n");
    box.append(title, files);
    return box;
  }
  const scroll = document.createElement("div");
  scroll.className = "scroll";
  scroll.tabIndex = 0;
  const table = document.createElement("table");
  const cells = (list, tag) => {
    const row = document.createElement("tr");
    for (const text of list) row.append(Object.assign(document.createElement(tag), { textContent: text }));
    return row;
  };
  table.createTHead().append(cells(columns, "th"));
  table.createTBody().append(...rows.map(row => cells(row, "td")));
  scroll.append(table);
  box.append(title, scroll);
  return box;
}

menu($("glue-list"), Object.keys(GLUE_CASES), name => {
  const { when, before, also, after, code, know } = GLUE_CASES[name];
  $("glue-name").textContent = name;
  $("glue-when").textContent = when;
  $("glue-before").replaceChildren(sampleTable(before), ...(also ? [sampleTable(also)] : []));
  $("glue-after").replaceChildren(sampleTable(after));
  $("glue-code").textContent = code;
  $("glue-know").textContent = know;
  document.querySelectorAll("#glue-list button").forEach(b => b.setAttribute("aria-pressed", b.textContent === name));
});
