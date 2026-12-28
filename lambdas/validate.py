import csv
import boto3

s3 = boto3.client("s3")
REQUIRED = {"order_id", "order_date", "city", "item", "amount"}

def handler(event, context):
    body = s3.get_object(Bucket=event["bucket"], Key=event["key"])["Body"].read().decode()
    rows = list(csv.DictReader(body.splitlines()))
    problems = []
    if not rows:
        problems.append("file is empty")
    else:
        missing = REQUIRED - set(rows[0])
        if missing:
            problems.append(f"missing columns: {sorted(missing)}")
    return {**event, "rows": len(rows), "valid": not problems, "problems": problems}