import io
import json
import zipfile
from pathlib import Path
from core.config import client, BUCKET, PIPELINE, REGION, ROLE
from core.pipeline import definition

def deploy_lambda(name):
    lam = client("lambda")
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr(f"{name}.py", Path("lambdas", f"{name}.py").read_text(encoding="utf-8"))
    try:
        lam.delete_function(FunctionName=name)
    except lam.exceptions.ResourceNotFoundException:
        pass
    return lam.create_function(
        FunctionName=name, Runtime="python3.12", Role=ROLE, Handler=f"{name}.handler",
        Code={"ZipFile": buf.getvalue()}, Timeout=60, Environment={"Variables": {
            "PIPELINE": PIPELINE, "AWS_ENDPOINT_URL": "http://localhost:4566"}})["FunctionArn"]

def deploy():
    s3, glue, sfn, sns, sqs = map(client, ["s3", "glue", "stepfunctions", "sns", "sqs"])
    s3.create_bucket(Bucket=BUCKET)

    topic = sns.create_topic(Name="orders-news")["TopicArn"]
    queue = sqs.create_queue(QueueName="team-inbox")["QueueUrl"]
    queue_arn = sqs.get_queue_attributes(QueueUrl=queue, AttributeNames=["QueueArn"])["Attributes"]["QueueArn"]
    sns.subscribe(TopicArn=topic, Protocol="sqs", Endpoint=queue_arn)

    s3.put_object(Bucket=BUCKET, Key="code/clean_orders.py", Body=Path("glue/clean_orders.py").read_bytes())
    if "clean-orders" not in [j["Name"] for j in glue.get_jobs()["Jobs"]]:
        glue.create_job(Name="clean-orders", Role=ROLE, Command={
            "Name": "pythonshell", "ScriptLocation": f"s3://{BUCKET}/code/clean_orders.py"})

    steps = json.dumps(definition(deploy_lambda("validate")))
    if PIPELINE in [m["stateMachineArn"] for m in sfn.list_state_machines()["stateMachines"]]:
        sfn.update_state_machine(stateMachineArn=PIPELINE, definition=steps)
    else:
        sfn.create_state_machine(name="orders-pipeline", definition=steps, roleArn=ROLE)

    trigger = deploy_lambda("start_pipeline")
    client("lambda").add_permission(FunctionName="start_pipeline", StatementId="s3",
        Action="lambda:InvokeFunction", Principal="s3.amazonaws.com", SourceArn=f"arn:aws:s3:::{BUCKET}")
    s3.put_bucket_notification_configuration(Bucket=BUCKET, NotificationConfiguration={
        "LambdaFunctionConfigurations": [{"LambdaFunctionArn": trigger, "Events": ["s3:ObjectCreated:*"],
            "Filter": {"Key": {"FilterRules": [{"Name": "prefix", "Value": "raw/"}]}}}]})

    if "campus" not in [d["Name"] for d in glue.get_databases()["DatabaseList"]]:
        glue.create_database(DatabaseInput={"Name": "campus"})
        columns = [{"Name": n, "Type": "string"} for n in ["order_id", "order_date", "city", "item"]]
        glue.create_table(DatabaseName="campus", TableInput={
            "Name": "orders", "TableType": "EXTERNAL_TABLE",
            "Parameters": {"classification": "csv", "skip.header.line.count": "1"},
            "StorageDescriptor": {
                "Columns": columns + [{"Name": "amount", "Type": "double"}],
                "Location": f"s3://{BUCKET}/curated/",
                "InputFormat": "org.apache.hadoop.mapred.TextInputFormat",
                "OutputFormat": "org.apache.hadoop.hive.ql.io.HiveIgnoreKeyTextOutputFormat",
                "SerdeInfo": {"SerializationLibrary": "org.apache.hadoop.hive.serde2.lazy.LazySimpleSerDe",
                              "Parameters": {"field.delim": ","}}}})
    print("deployed")

if __name__ == "__main__":
    deploy()