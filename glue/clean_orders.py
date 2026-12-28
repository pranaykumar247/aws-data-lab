import csv
import io
import os
import sys
import boto3

args = dict(zip(sys.argv[1::2], sys.argv[2::2]))
bucket = args.get("--bucket") or os.environ["bucket"]   # real Glue sends arguments,
key = args.get("--key") or os.environ["key"]            # the emulator sends variables
s3 = boto3.client("s3")

body = s3.get_object(Bucket=bucket, Key=key)["Body"].read().decode()
seen, clean = set(), []
for row in csv.DictReader(body.splitlines()):
    if row["order_id"] in seen:          # drop duplicate orders
        continue
    seen.add(row["order_id"])
    clean.append(row)

out = io.StringIO()
writer = csv.DictWriter(out, fieldnames=["order_id", "order_date", "city", "item", "amount"],
                        lineterminator="\n")
writer.writeheader()
writer.writerows(clean)
s3.put_object(Bucket=bucket, Key=key.replace("raw/", "curated/"), Body=out.getvalue().encode())
print(f"wrote {len(clean)} rows")