import json
import os
import boto3

sfn = boto3.client("stepfunctions")

def handler(event, context):
    bucket = event["detail"]["bucket"]["name"]
    key = event["detail"]["object"]["key"]
    name = key.split("/")[-1].replace(".csv", "")
    sfn.start_execution(stateMachineArn=os.environ["PIPELINE"], name=name,
                        input=json.dumps({"bucket": bucket, "key": key}))
