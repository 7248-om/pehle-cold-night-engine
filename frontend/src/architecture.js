// How each part of the demo runs today, next to the AWS resource defined for it in infra/template.yaml.
// Nothing here is deployed. A test checks every resource name exists in the template.
export const STATUS = {
  emulated: "Emulated locally · Moto",
  local: "Runs locally",
  defined: "Defined in SAM · not deployed",
  none: "Not built",
};

export const STEPS = [
  {
    step: "Night check starts",
    demo: "Replay clock you move by hand",
    aws: "21:00 IST schedule → NightWorkflow (Step Functions); schedule disabled by default",
    resources: ["NightWorkflow"],
    status: "defined",
  },
  {
    step: "Forecast snapshot saved and read",
    demo: "Boto3 S3 calls to Moto",
    aws: "PehleArtifactsBucket (S3)",
    resources: ["PehleArtifactsBucket"],
    status: "emulated",
  },
  {
    step: "Decide who acts and when",
    demo: "Pehle Python engine on this computer",
    aws: "EvaluateNightFunction (Lambda) with the same engine code",
    resources: ["EvaluateNightFunction"],
    status: "local",
  },
  {
    step: "Alerts, Done taps and the dashboard",
    demo: "Boto3 DynamoDB transactions to Moto",
    aws: "PehleStateTable (DynamoDB) behind PehleApi and ApiFunction",
    resources: ["PehleStateTable", "PehleApi", "ApiFunction"],
    status: "emulated",
  },
  {
    step: "Reminders and flags",
    demo: "Escalation rules applied on each clock move",
    aws: "AlertEscalation (Step Functions)",
    resources: ["AlertEscalation"],
    status: "defined",
  },
  {
    step: "Hindi voice",
    demo: "The device's own Hindi voice, if it has one",
    aws: "VoiceFunction → Amazon Polly; never run against AWS",
    resources: ["VoiceFunction"],
    status: "defined",
  },
  {
    step: "Volunteer reserves a bundle",
    demo: "Conditional DynamoDB transaction to Moto",
    aws: "ClaimBundleFunction stub; PehleStateTable writes planned",
    resources: ["ClaimBundleFunction", "PehleStateTable"],
    status: "emulated",
  },
  {
    step: "Messages to real people",
    demo: "In-app only; nothing is sent",
    aws: "No SMS or notification service in the template",
    resources: [],
    status: "none",
  },
];
