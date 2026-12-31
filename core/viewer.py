import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote
from core.config import client, PIPELINE
from core.data import save, send
from core.pipeline import RULE

PAGE_FILES = {
    "/": ("core/viewer.html", "text/html; charset=utf-8"),
    "/style.css": ("web/style.css", "text/css; charset=utf-8"),
    "/theme.js": ("web/theme.js", "text/javascript; charset=utf-8"),
    "/pipeline.js": ("web/pipeline.js", "text/javascript; charset=utf-8"),
    "/logo.svg": ("web/logo.svg", "image/svg+xml"),
    "/icon.svg": ("web/icon.svg", "image/svg+xml"),
    "/vendor/sora.woff2": ("web/vendor/sora.woff2", "font/woff2"),
    "/vendor/jetbrains-mono.woff2": ("web/vendor/jetbrains-mono.woff2", "font/woff2"),
}

def setup():
    """What is deployed right now: the workflow, and the rule with its target."""
    events = client("events")
    rule = events.describe_rule(Name=RULE)
    targets = events.list_targets_by_rule(Rule=RULE)["Targets"]
    workflow = client("stepfunctions").describe_state_machine(stateMachineArn=PIPELINE)
    return {"workflow": json.loads(workflow["definition"]),
            "rule": {"rule": RULE, "event pattern": json.loads(rule["EventPattern"]), "target": targets[0]["Arn"]}}

def find_run(name=None):
    """The steps of one run, or of the newest run."""
    sfn = client("stepfunctions")
    runs = sfn.list_executions(stateMachineArn=PIPELINE)["executions"]
    runs = [r for r in runs if name in (None, r["name"])]
    if not runs:
        return {"run": None, "status": None, "steps": {}}
    run = max(runs, key=lambda r: r["startDate"])
    steps = {}
    history = sfn.get_execution_history(executionArn=run["executionArn"], maxResults=1000)
    for e in history["events"]:
        if "stateEnteredEventDetails" in e:
            d = e["stateEnteredEventDetails"]
            steps[d["name"]] = {"state": "running", "input": d.get("input")}
        if "stateExitedEventDetails" in e:
            d = e["stateExitedEventDetails"]
            steps[d["name"]].update(state="done", output=d.get("output"))
    return {"run": run["name"], "status": run["status"], "steps": steps}

class Handler(BaseHTTPRequestHandler):
    def reply(self, body, kind="application/json"):
        self.send_response(200)
        self.send_header("Content-Type", kind)
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/run":
            self.reply(json.dumps(find_run()).encode())
        elif self.path.startswith("/run/"):
            self.reply(json.dumps(find_run(self.path.removeprefix("/run/"))).encode())
        elif self.path == "/setup":
            self.reply(json.dumps(setup()).encode())
        elif self.path in PAGE_FILES:
            file, kind = PAGE_FILES[self.path]
            self.reply(Path(file).read_bytes(), kind)
        else:
            self.send_error(404)

    def do_POST(self):
        if self.path.startswith("/upload/"):
            text = self.rfile.read(int(self.headers["Content-Length"])).decode()
            key = save(unquote(self.path.removeprefix("/upload/")), text)
        else:
            key = send("bad" if self.path == "/send/bad" else "good")
        self.reply(json.dumps({"key": key}).encode())

    def log_message(self, *args):
        pass

def serve():
    print("open http://localhost:8000")
    ThreadingHTTPServer(("localhost", 8000), Handler).serve_forever()

if __name__ == "__main__":
    serve()