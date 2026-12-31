# A Glue job that copies today's orders into the report folder.
# It runs again whenever someone wants a fresh report.
import uuid
import boto3

s3 = boto3.client("s3")
BUCKET = "campus-orders"

orders = s3.get_object(Bucket=BUCKET, Key="raw/orders.csv")["Body"].read()
name = f"report/{uuid.uuid4()}.csv"
s3.put_object(Bucket=BUCKET, Key=name, Body=orders)
