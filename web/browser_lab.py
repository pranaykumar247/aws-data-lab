"""Runs the lab's own Python files inside a web page. Only boto3 is replaced, with a small pretend S3."""
import csv
import io
import json
import runpy
import sys
from contextlib import redirect_stdout
from types import ModuleType

files = {}                                    # the pretend S3: file name -> bytes

class PretendS3:
    def put_object(self, Bucket, Key, Body):
        files[Key] = Body

    def get_object(self, Bucket, Key):
        return {"Body": io.BytesIO(files[Key])}

boto3 = ModuleType("boto3")
boto3.client = lambda name: PretendS3()
sys.modules["boto3"] = boto3

from core.config import BUCKET                # these are the real lab files
from core.data import send
from lambdas import validate

def upload(kind):
    return json.dumps({"bucket": BUCKET, "key": send(kind)})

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

def read_table(key):
    return json.dumps(list(csv.reader(files[key].decode().splitlines())))
