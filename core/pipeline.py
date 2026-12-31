from core.config import BUCKET, TOPIC

# The EventBridge rule: when a new file lands in raw/, trigger the start_pipeline Lambda
RULE = "new-raw-file"
TARGET = "start_pipeline"
TRIGGER = {
    "source": ["aws.s3"],
    "detail-type": ["Object Created"],
    "detail": {"bucket": {"name": [BUCKET]}, "object": {"key": [{"prefix": "raw/"}]}},
}

def definition(validate_arn):
    def notify(message, then):
        return {"Type": "Task", "Resource": "arn:aws:states:::sns:publish",
                "Parameters": {"TopicArn": TOPIC, "Message.$": message}, **then}
    return {
        "StartAt": "Validate",
        "States": {
            "Validate": {"Type": "Task", "Resource": validate_arn, "Next": "IsValid"},
            "IsValid": {"Type": "Choice", "Default": "TellTeamItFailed", "Choices": [
                {"Variable": "$.valid", "BooleanEquals": True, "Next": "Clean"}]},
            "Clean": {"Type": "Task", "Resource": "arn:aws:states:::glue:startJobRun.sync",
                      "Parameters": {"JobName": "clean-orders", "Arguments": {
                          "--bucket.$": "$.bucket", "--key.$": "$.key"}},
                      "ResultPath": "$.job", "Next": "TellTeamItWorked",
                      "Catch": [{"ErrorEquals": ["States.ALL"], "ResultPath": "$.problems",
                                 "Next": "TellTeamItFailed"}]},
            "TellTeamItWorked": notify("States.Format('Loaded {}', $.key)", {"End": True}),
            "TellTeamItFailed": notify("States.Format('Rejected {}: {}', $.key, States.JsonToString($.problems))", {"Next": "Rejected"}),
            "Rejected": {"Type": "Fail", "Error": "BadFile"},
        },
    }