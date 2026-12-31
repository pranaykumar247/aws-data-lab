"""Runs the lab's own Python files inside a web page. Only boto3 is replaced, with small pretend services."""
import csv
import io
import json
import os
import runpy
import sys
import time
import traceback
from contextlib import redirect_stdout
from types import ModuleType

TIME_LIMIT = 3                                # seconds, so an endless loop cannot freeze the page
FUNCTIONS = "arn:aws:lambda:us-east-1:000000000000:function:"
files = {}                                    # the pretend S3: file name -> bytes
started = []                                  # the input of every pipeline run

class PretendS3:
    def put_object(self, Bucket, Key, Body):
        files[Key] = Body.encode() if isinstance(Body, str) else Body

    def get_object(self, Bucket, Key):
        return {"Body": io.BytesIO(files[Key])}

    def list_objects_v2(self, Bucket, Prefix=""):
        found = [{"Key": name} for name in sorted(files) if name.startswith(Prefix)]
        return {"KeyCount": len(found), "Contents": found} if found else {"KeyCount": 0}

    def delete_object(self, Bucket, Key):
        files.pop(Key, None)

class PretendStepFunctions:
    def start_execution(self, stateMachineArn, name, input):
        started.append(input)

boto3 = ModuleType("boto3")
boto3.client = lambda name: {"s3": PretendS3, "stepfunctions": PretendStepFunctions}[name]()
sys.modules["boto3"] = boto3

from core.config import BUCKET, PIPELINE      # these are the real lab files
from core.data import save, send
from core.pipeline import definition, RULE, TARGET, TRIGGER
from lambdas import start_pipeline, validate

os.environ["PIPELINE"] = PIPELINE

def upload(kind):
    """Save a file, and return the event that S3 sends to EventBridge."""
    return new_file(send(kind))

def upload_own(name, text):
    return new_file(save(name, text))

def new_file(key):
    return json.dumps(event_for(key))

def event_for(key, bucket=BUCKET):
    return {"source": "aws.s3", "detail-type": "Object Created",
            "detail": {"bucket": {"name": bucket}, "object": {"key": key}}}

def matches(pattern, value):
    if isinstance(pattern, dict):
        return all(name in value and matches(part, value[name]) for name, part in pattern.items())
    return any(value.startswith(option["prefix"]) if isinstance(option, dict) else value == option
               for option in pattern)

def rule(event):
    return json.dumps({"rule": RULE, "event pattern": TRIGGER, "target": FUNCTIONS + TARGET,
                       "matched": matches(TRIGGER, json.loads(event))})

def workflow():
    return json.dumps(definition(FUNCTIONS + "validate"))

def trigger(event):
    start_pipeline.handler(json.loads(event), None)
    return started[-1]

def check(event):
    result = limited(lambda: validate.handler(json.loads(event), None))
    if not isinstance(result, dict) or not {"bucket", "key", "valid", "problems"} <= set(result):
        raise ValueError("handler must return the event, plus valid and problems")
    return json.dumps(result)

def clean(event):
    event = json.loads(event)
    sys.argv = ["clean_orders.py", "--bucket", event["bucket"], "--key", event["key"]]
    printed = io.StringIO()
    with redirect_stdout(printed):
        limited(lambda: runpy.run_path("glue/clean_orders.py", run_name="__main__"))
    cleaned = event["key"].replace("raw/", "curated/")
    if cleaned not in files:
        raise ValueError(f"the job finished, but it did not write {cleaned}")
    return json.dumps({**event, "cleaned": cleaned,
                       "message": printed.getvalue().strip()})

def limited(work):
    """Run code that a student may have changed, and stop it if it takes too long."""
    end = time.time() + TIME_LIMIT

    def watch(frame, event, arg):
        if time.time() > end:
            raise TimeoutError(f"stopped after {TIME_LIMIT} seconds. Is there a loop that never ends?")
        return watch

    sys.settrace(watch)
    try:
        return work()
    finally:
        sys.settrace(None)

def explain(error):
    """Turn a Python error into one line that names the student's file and line."""
    text = f"{type(error).__name__}: {error}"
    if isinstance(error, SyntaxError):
        return f"{type(error).__name__}: {error.msg} (line {error.lineno})"
    for part in reversed(traceback.extract_tb(error.__traceback__)):
        if any(folder in part.filename for folder in ("lambdas/", "glue/", "practice/", "broken/")):
            return f"{text} (line {part.lineno} of {part.filename.removeprefix('/lab/')})"
    return text

def call(function, *inputs):
    """What the page uses: run a function, and report an error instead of raising it."""
    try:
        return json.dumps({"result": json.loads(function(*inputs))})
    except (Exception, SystemExit) as error:
        return json.dumps({"error": explain(error)})

def list_files():
    return json.dumps(sorted(files))

def read_text(key):
    return files[key].decode()

def read_table(key):
    rows = csv.reader(files[key].decode().splitlines())
    return json.dumps([row for row in rows if row])
