import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from core.config import client, PIPELINE
from core.data import send
from core.pipeline import TRIGGER

def latest_run():
    sfn = client("stepfunctions")
    runs = sfn.list_executions(stateMachineArn=PIPELINE)["executions"]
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
    return {"run": run["name"], "status": run["status"], "steps": steps, "rule": TRIGGER}

class Handler(BaseHTTPRequestHandler):
    def reply(self, body, kind="application/json"):
        self.send_response(200)
        self.send_header("Content-Type", kind)
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/run":
            self.reply(json.dumps(latest_run()).encode())
        else:
            self.reply(Path("core/viewer.html").read_bytes(), "text/html; charset=utf-8")

    def do_POST(self):
        kind = "bad" if self.path == "/send/bad" else "good"
        self.reply(json.dumps({"key": send(kind)}).encode())

    def log_message(self, *args):
        pass

def serve():
    print("open http://localhost:8000")
    ThreadingHTTPServer(("localhost", 8000), Handler).serve_forever()

if __name__ == "__main__":
    serve()