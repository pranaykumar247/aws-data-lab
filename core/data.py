import csv
import io
import random
import re
import time
from core.config import client, BUCKET

HEADER = ["order_id", "order_date", "city", "item", "amount"]
CITIES = ["Pune", " pune", "DELHI", "Delhi", "Bhubaneswar", "bhubaneswar ", "Hyderabad"]
ITEMS = ["notebook", "pen", "calculator", "backpack"]

def make_orders(kind="good", rows=50):
    rnd = random.Random()
    header = HEADER if kind != "bad" else HEADER[:-1]      # bad file: no amount column
    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\n")
    writer.writerow(header)
    for i in range(rows):
        row = [f"{int(time.time())}-{i}", f"2026-01-{rnd.randint(1, 5):02d}",
               rnd.choice(CITIES), rnd.choice(ITEMS), rnd.randint(20, 900)]
        if kind == "negative" and i == 0:
            row[-1] = -100
        writer.writerow(row[:len(header)])
    writer.writerow(row[:len(header)])                     # one duplicate, as in real life
    return out.getvalue()

def save(name, text):
    """Put a file in raw/. The number makes every name new, because each run needs its own name."""
    name = re.sub(r"[^A-Za-z0-9_-]+", "-", name.removesuffix(".csv"))[:40]
    key = f"raw/{name}-{time.time_ns()}.csv"
    client("s3").put_object(Bucket=BUCKET, Key=key, Body=text.encode())
    return key

def send(kind="good"):
    return save(kind, make_orders(kind))