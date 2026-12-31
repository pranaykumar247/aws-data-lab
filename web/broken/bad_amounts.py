# A Glue job that prepares orders for Athena.
# In the Athena table, the amount column is a number.
import csv
import io
import boto3

s3 = boto3.client("s3")
BUCKET = "campus-orders"

body = s3.get_object(Bucket=BUCKET, Key="raw/orders.csv")["Body"].read().decode()
rows = list(csv.DictReader(body.splitlines()))

clean = []
for row in rows:
    clean.append(row)

out = io.StringIO()
writer = csv.DictWriter(out, fieldnames=["order_id", "order_date", "city", "item", "amount"])
writer.writeheader()
writer.writerows(clean)
s3.put_object(Bucket=BUCKET, Key="curated/orders.csv", Body=out.getvalue().encode())
