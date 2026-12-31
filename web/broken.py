"""Fix the broken pipeline: run the student's code against a small, broken setup and show what happens."""
import csv
import io
import json

from browser_lab import event_for, files, limited, matches

HEADER = "order_id,order_date,city,item,amount\n"
MIXED = HEADER + "a1,2026-01-01,Pune,pen,20\na2,2026-01-01,Delhi,notebook,60\na3,2026-01-02,Pune,backpack,not given\n" \
    "a4,2026-01-02,Hyderabad,pen,\na5,2026-01-03,Delhi,calculator,450\n"

def orders(count):
    return (HEADER + "".join(f"a{i},2026-01-01,Pune,pen,20\n" for i in range(count))).encode()

def rows_in(folder):
    return [row for name in sorted(files) if name.startswith(folder)
            for row in csv.DictReader(io.StringIO(files[name].decode(), newline=""))]

def run(code, path):
    space = {"__name__": "__main__"}
    limited(lambda: exec(compile(code, path, "exec"), space))
    return space

def check_lists(pattern, where="RULE"):
    """EventBridge refuses a pattern whose values are not lists."""
    if isinstance(pattern, dict):
        for name, part in pattern.items():
            check_lists(part, name)
    elif not isinstance(pattern, list):
        raise ValueError(f"EventBridge needs a list for {where}, in square brackets")

# Each case returns the blocks to draw as [title, what happened, broken], the error, and what is still wrong.

def never_ran(code, path):
    pattern = run(code, path).get("RULE")
    if pattern is None:
        raise ValueError("Keep the name RULE, because the check reads it.")
    check_lists(pattern)
    started = matches(pattern, event_for("raw/orders.csv"))
    loops = matches(pattern, event_for("curated/orders.csv"))
    other = matches(pattern, event_for("raw/orders.csv", "someone-elses-bucket"))
    blocks = [["S3", "raw/orders.csv arrived", False], ["EventBridge rule", "match" if started else "no match", not started],
              ["Lambda", "1 invocation" if started else "0 invocations", False]]
    hint = ""
    if not started:
        hint = "The file arrived, but the rule did not match it, so Lambda never ran."
    elif loops:
        hint = "Lambda runs now, but the rule also matches curated/orders.csv. The pipeline writes that file, so it would start itself again and again."
        blocks[1] = ["EventBridge rule", "matches too much", True]
    elif other:
        hint = "Lambda runs now, but the rule also matches files from other buckets."
        blocks[1] = ["EventBridge rule", "matches too much", True]
    return blocks, "0 invocations" if not started else "", hint

def keep_growing(code, path):
    counts = []
    files["raw/orders.csv"] = orders(51)
    for _ in range(3):
        run(code, path)
        counts.append(len(rows_in("report/")))
    files["raw/orders.csv"] = orders(60)                   # tomorrow's file has more orders
    run(code, path)
    tomorrow = len(rows_in("report/"))
    blocks = [[f"Run {i + 1}", f"{count} rows", count != 51] for i, count in enumerate(counts)]
    hint = ""
    if counts != [51, 51, 51]:
        hint = "The input has 51 orders, so the report should have 51 rows after every run."
    elif tomorrow != 60:
        hint = f"Running it again is safe now. But when the input grew to 60 orders, the report had {tomorrow} rows, so it is out of date."
        blocks.append(["New input", f"{tomorrow} rows, not 60", True])
    return blocks, " → ".join(map(str, counts)) if counts != [51, 51, 51] else "", hint

def is_number(text):
    try:
        float(text)
        return True
    except (TypeError, ValueError):
        return False

def bad_amounts(code, path):
    files["raw/orders.csv"] = MIXED.encode()
    run(code, path)
    result = rows_in("curated/")
    bad = [row["amount"] for row in result if not is_number(row.get("amount"))]
    kept = {row["order_id"]: float(row["amount"]) for row in result if is_number(row.get("amount"))}
    error = f"HIVE_BAD_DATA: Error parsing field value '{bad[0]}' for field 4" if bad else ""
    blocks = [["Glue job", f"wrote {len(result)} rows", False], ["amount column", f"{len(bad)} not a number" if bad else "all numbers", bool(bad)],
              ["Athena", "query failed" if bad else "query worked", False]]
    hint = ""
    if bad:
        hint = "Athena stops at the first value that it cannot turn into a number."
    elif len(result) == 5:
        hint = "The query works, but two orders with no amount now have a made-up number. That makes totals or averages wrong, and nobody can see it."
        blocks[1] = ["amount column", "made-up numbers", True]
    elif kept != {"a1": 20, "a2": 60, "a5": 450}:
        hint = "The query works, but the three good orders should stay exactly as they were."
        blocks[0] = ["Glue job", f"wrote {len(result)} rows, not 3", True]
    return blocks, error, hint

CASES = {"1": never_ran, "2": keep_growing, "3": bad_amounts}

def fix(number, path, code):
    """Run one case with its own files, then put the student's files back."""
    before = dict(files)
    files.clear()
    try:
        blocks, error, hint = CASES[number](code, path)
        return json.dumps({"blocks": blocks, "error": error, "hint": hint})
    finally:
        files.clear()
        files.update(before)
