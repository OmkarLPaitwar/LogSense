const m = require("mongoose");
const roles = ["Admin", "Developer", "Viewer"];
function model(name, fields, indexes = []) {
  const schema = new m.Schema(
    {
      ws: {
        type: String,
        required: true,
        index: name !== "ApplicationSettings",
      },
      ...fields,
    },
    { timestamps: true },
  );
  for (const [index, unique = false] of indexes)
    schema.index({ ws: 1, ...index }, { unique });
  return m.model(name, schema);
}
const User = model("User", {
  email: { type: String, unique: true, required: true },
  name: String,
  role: { type: String, enum: roles },
  password: { type: String, select: false },
});
const Log = model(
  "LogEntry",
  {
    batch: String,
    at: Date,
    level: String,
    service: String,
    message: String,
    stack: String,
    category: String,
    priority: Number,
    key: String,
  },
  [
    [{ createdAt: -1 }],
    [{ at: -1 }],
    [{ key: 1, at: -1 }],
    [{ service: 1, level: 1, at: -1 }],
  ],
);
const Group = model(
  "ErrorGroup",
  {
    key: String,
    pattern: String,
    first: Date,
    last: Date,
    count: Number,
    services: [String],
    priority: Number,
    category: String,
    cause: String,
    steps: String,
    signal: String,
    confidence: String,
  },
  [[{ key: 1 }, true]],
);
const Service = model("Service", { name: String }, [[{ name: 1 }, true]]);
const Batch = model("UploadBatch", { digest: String, label: String }, [
  [{ digest: 1 }, true],
]);
const Result = model("AnalysisResult", {
  batch: String,
  accepted: Number,
  errorCount: Number,
  critical: Number,
  skipped: Number,
  groups: Number,
  spikes: [String],
});
const Incident = model(
  "Incident",
  {
    key: String,
    title: String,
    status: {
      type: String,
      enum: ["Open", "Investigating", "Resolved", "Closed"],
    },
    owner: String,
    history: [String],
    resolved: Date,
    active: Boolean,
  },
  [[{ status: 1 }]],
);
const Alert = model("Alert", { key: String, message: String }, [
  [{ key: 1, createdAt: -1 }],
]);
const Notice = model("Notification", {
  message: String,
  key: String,
  alert: String,
});
const Audit = model("AuditLog", { email: String, event: String });
const Settings = model(
  "ApplicationSettings",
  {
    threshold: { type: Number, default: 5 },
    cooldown: { type: Number, default: 15 },
    automatic: { type: Boolean, default: true },
  },
  [[{}, true]],
);
module.exports = {
  User,
  Log,
  Group,
  Service,
  Batch,
  Result,
  Incident,
  Alert,
  Notice,
  Audit,
  Settings,
  roles,
};
