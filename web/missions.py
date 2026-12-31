"""Missions 1 to 3 in the browser. Like core/checks.py, they test the result, not the code."""
import importlib
import json
import runpy
from pathlib import Path

import browser_lab
from browser_lab import files, limited
from lambdas import validate

CITIES = {"Pune", "Delhi", "Bhubaneswar", "Hyderabad"}

def deploy(path, code):
    """Save the student's code. If it cannot even load, keep the old version."""
    compile(code, path, "exec")
    file = Path(path)
    old = file.read_text() if file.exists() else ""
    file.parent.mkdir(exist_ok=True)
    file.write_text(code)
    if path == "lambdas/validate.py":
        try:
            limited(lambda: importlib.reload(validate))
        except BaseException:
            file.write_text(old)
            importlib.reload(validate)
            raise

def run_file(kind):
    """Send one file through the pipeline without showing it on the page."""
    event = browser_lab.trigger(browser_lab.upload(kind))
    result = json.loads(browser_lab.check(event))
    if not result["valid"]:
        return "FAILED", []
    cleaned = json.loads(browser_lab.clean(json.dumps(result)))["cleaned"]
    return "SUCCEEDED", json.loads(browser_lab.read_table(cleaned))

def sample():
    """Clean one good file, so there is something to query."""
    run_file("good")

def mission_1():
    before = set(files)
    files.pop("raw/mine.csv", None)
    limited(lambda: runpy.run_path("practice/upload_mine.py", run_name="__main__"))
    if "raw/mine.csv" in files:
        return ""
    new = sorted(set(files) - before)
    return "raw/mine.csv is not in the bucket yet." + (f" You uploaded {', '.join(new)}." if new else "")

def mission_2():
    if run_file("good")[0] != "SUCCEEDED":
        return "a good file should still succeed."
    if run_file("bad")[0] != "FAILED":
        return "a file with no amount column should still be rejected."
    return "" if run_file("negative")[0] == "FAILED" else "a file with an amount of -100 was accepted."

def mission_3():
    status, rows = run_file("good")
    if status != "SUCCEEDED":
        return "a good file should still succeed."
    cities = {row[2] for row in rows[1:]}
    return "" if cities and cities <= CITIES else f"the clean file has these cities: {sorted(cities)}"

def solve(number, path, code):
    """Deploy the code and check the mission. Returns an empty text when it passes."""
    deploy(path, code)
    before = dict(files)
    hint = {"1": mission_1, "2": mission_2, "3": mission_3}[number]
    try:
        return json.dumps(hint())
    finally:
        if number != "1":                     # the test files are not the student's, so remove them
            files.clear()
            files.update(before)
