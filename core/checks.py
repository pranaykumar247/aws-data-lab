import time
from pathlib import Path
from core.config import client, BUCKET, PIPELINE
from core.data import send
from core.query import run_sql

def run_file(kind):
    name = send(kind).split("/")[-1].replace(".csv", "")
    arn = PIPELINE.replace("stateMachine", "execution") + ":" + name
    sfn = client("stepfunctions")
    for _ in range(60):
        time.sleep(0.5)
        try:
            status = sfn.describe_execution(executionArn=arn)["status"]
        except sfn.exceptions.ExecutionDoesNotExist:
            continue
        if status != "RUNNING":
            return status
    return "TIMED_OUT"

def mission_1():
    """Upload your own file to raw/mine.csv"""
    found = client("s3").list_objects_v2(Bucket=BUCKET, Prefix="raw/mine.csv")
    return found["KeyCount"] == 1, "raw/mine.csv is not in the bucket yet"

def mission_2():
    """Reject files that contain a negative amount"""
    if run_file("good") != "SUCCEEDED":
        return False, "a good file should still succeed"
    return run_file("negative") == "FAILED", "a file with amount -100 was accepted"

def mission_3():
    """Make city names consistent in the Glue job"""
    run_file("good")
    s3 = client("s3")
    files = s3.list_objects_v2(Bucket=BUCKET, Prefix="curated/")["Contents"]
    newest = max(files, key=lambda f: f["Key"].split("-")[-1])["Key"]
    lines = s3.get_object(Bucket=BUCKET, Key=newest)["Body"].read().decode().splitlines()[1:]
    cities = {line.split(",")[2] for line in lines}
    return cities <= {"Pune", "Delhi", "Bhubaneswar", "Hyderabad"}, f"found cities: {sorted(cities)}"

def mission_4():
    """Write answers/top_city.sql: city and total amount, highest first"""
    path = Path("answers/top_city.sql")
    if not path.exists():
        return False, "answers/top_city.sql does not exist"
    expected = run_sql("SELECT city, SUM(amount) FROM orders GROUP BY city ORDER BY 2 DESC")[1:]
    return run_sql(path.read_text(encoding="utf-8"))[1:] == expected, "the result does not match"

MISSIONS = [mission_1, mission_2, mission_3, mission_4]

def check(number):
    mission = MISSIONS[number - 1]
    ok, hint = mission()
    print(f"Mission {number}: {mission.__doc__}")
    print("PASSED" if ok else f"NOT YET: {hint}")