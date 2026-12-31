# The EventBridge rule that should start the pipeline.
# New files land in the raw/ folder of the campus-orders bucket.
RULE = {
    "source": ["aws.s3"],
    "detail-type": ["Object Created"],
    "detail": {
        "bucket": {"name": ["campus-orders"]},
        "object": {"key": [{"prefix": "Raw/"}]},
    },
}
