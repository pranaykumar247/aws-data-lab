import sys
import time
from core.config import client, BUCKET

def run_sql(sql):
    athena = client("athena")
    qid = athena.start_query_execution(
        QueryString=sql, QueryExecutionContext={"Database": "campus"},
        ResultConfiguration={"OutputLocation": f"s3://{BUCKET}/athena-results/"})["QueryExecutionId"]
    while True:
        status = athena.get_query_execution(QueryExecutionId=qid)["QueryExecution"]["Status"]
        if status["State"] == "SUCCEEDED":
            break
        if status["State"] in ("FAILED", "CANCELLED"):
            raise RuntimeError(status.get("StateChangeReason"))
        time.sleep(0.3)
    rows = athena.get_query_results(QueryExecutionId=qid)["ResultSet"]["Rows"]
    return [[c.get("VarCharValue") for c in r["Data"]] for r in rows]

if __name__ == "__main__":
    for row in run_sql(sys.argv[1]):
        print(row)