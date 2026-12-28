import subprocess
import sys
from core.config import client, BUCKET
from core.data import send

key = send("good")
subprocess.run([sys.executable, "glue/clean_orders.py", "--bucket", BUCKET, "--key", key], check=True)
print([o["Key"] for o in client("s3").list_objects_v2(Bucket=BUCKET, Prefix="curated/")["Contents"]])