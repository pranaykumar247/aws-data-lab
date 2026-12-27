from core.config import client, BUCKET
from core.data import send

s3 = client("s3")
s3.create_bucket(Bucket=BUCKET)
key = send("good")
print(s3.get_object(Bucket=BUCKET, Key=key)["Body"].read().decode()[:200])