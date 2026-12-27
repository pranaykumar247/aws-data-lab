import os
import boto3

REGION = "us-east-1"
os.environ["AWS_ENDPOINT_URL"] = "http://localhost:4566"   # the line that keeps us off real AWS
os.environ["AWS_DEFAULT_REGION"] = REGION
os.environ["AWS_ACCESS_KEY_ID"] = "test"
os.environ["AWS_SECRET_ACCESS_KEY"] = "test"

BUCKET = "campus-orders"
ROLE = "arn:aws:iam::000000000000:role/lab"
PIPELINE = "arn:aws:states:us-east-1:000000000000:stateMachine:orders-pipeline"
TOPIC = "arn:aws:sns:us-east-1:000000000000:orders-news"

def client(name):
    return boto3.client(name)