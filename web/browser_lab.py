"""Runs the lab's own Python files inside a web page. Only boto3 is replaced, with small pretend services."""
import csv
import io
import json
import os
import runpy
import sys
from contextlib import redirect_stdout
from types import ModuleType

files = {}                                    # the pretend S3: file name -> bytes
started = []                                  # the input of every pipeline run

class PretendS3:
    def put_object(self, Bucket, Key, Body):
        files[Key] = Body

    def get_object(self, Bucket, Key):
        return {"Body": io.BytesIO(files[Key])}

class PretendStepFunctions:
    def start_execution(self, stateMachineArn, name, input):
        started.append(input)

boto3 = ModuleType("boto3")
boto3.client = lambda name: {"s3": PretendS3, "stepfunctions": PretendStepFunctions}[name]()
sys.modules["boto3"] = boto3

from core.config import BUCKET, PIPELINE      # these are the real lab files
from core.data import send
from core.pipeline import TRIGGER
from lambdas import start_pipeline, validate

os.environ["PIPELINE"] = PIPELINE

def upload(kind):
    """Save a file, and return the event that S3 sends to EventBridge."""
    return json.dumps({"source": "aws.s3", "detail-type": "Object Created",
                       "detail": {"bucket": {"name": BUCKET}, "object": {"key": send(kind)}}})

def matches(pattern, value):
    if isinstance(pattern, dict):
        return all(name in value and matches(part, value[name]) for name, part in pattern.items())
    return any(value.startswith(option["prefix"]) if isinstance(option, dict) else value == option
               for option in pattern)

def rule(event):
    return json.dumps({"rule": TRIGGER, "matched": matches(TRIGGER, json.loads(event))})

def trigger(event):
    start_pipeline.handler(json.loads(event), None)
    return started[-1]

def check(event):
    return json.dumps(validate.handler(json.loads(event), None))

def clean(event):
    event = json.loads(event)
    sys.argv = ["clean_orders.py", "--bucket", event["bucket"], "--key", event["key"]]
    printed = io.StringIO()
    with redirect_stdout(printed):
        runpy.run_path("glue/clean_orders.py", run_name="__main__")
    return json.dumps({**event, "cleaned": event["key"].replace("raw/", "curated/"),
                       "message": printed.getvalue().strip()})

def list_files():
    return json.dumps(sorted(files))

def read_text(key):
    return files[key].decode()

def read_table(key):
    return json.dumps(list(csv.reader(files[key].decode().splitlines())))
