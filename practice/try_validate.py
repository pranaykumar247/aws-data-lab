from core.config import BUCKET
from core.data import send
from lambdas import validate

for kind in ["good", "bad"]:
    result = validate.handler({"bucket": BUCKET, "key": send(kind)}, None)
    print(kind, result["valid"], result["problems"])