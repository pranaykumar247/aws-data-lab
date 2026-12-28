import json
import os
import urllib.parse
import boto3

sfn = boto3.client("stepfunctions")

def handler(event, context):
    for record in event["Records"]:
        key = urllib.parse.unquote_plus(record["s3"]["object"]["key"])
        name = key.split("/")[-1].replace(".csv", "")
        sfn.start_execution(stateMachineArn=os.environ["PIPELINE"], name=name,
                            input=json.dumps({"bucket": record["s3"]["bucket"]["name"], "key": key}))