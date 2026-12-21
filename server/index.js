require("dotenv").config({ quiet: true });
const express = require("express"),
  mongoose = require("mongoose"),
  multer = require("multer"),
  path = require("path");
const {
  User,
  Service,
  Group,
  Log,
  Incident,
  Notice,
  Settings,
  Audit,
  roles,
} = require("./models");
const { ingest, incident, fail } = require("./services/ingest");
const { stats, filter } = require("./services/query");
const { download, report } = require("./services/export");
const { create, login, session, verify, str, publicUser } = require("./auth");
const { clean } = require("./engines/analyze");
const { rateLimit } = require("express-rate-limit");
const app = express(),
  server = require("http").createServer(app),
  origin = process.env.ORIGIN || "http://localhost:5173";
const io = new (require("socket.io").Server)(server, { cors: { origin } });
io.use(async (socket, next) => {
  try {
    socket.user = await verify(socket.handshake.auth.token);
    next();
  } catch {
    next(Error("Unauthorized"));
  }
});
io.on("connection", (s) => {
  s.join(s.user.ws);
  const t = setTimeout(
    () => s.disconnect(true),
    Math.max(
      0,
      require("jsonwebtoken").decode(s.handshake.auth.token).exp * 1000 -
        Date.now(),
    ),
  );
  s.on("disconnect", () => clearTimeout(t));
});
app.use(
  require("helmet")({
    crossOriginOpenerPolicy: false,
    strictTransportSecurity: false,
    contentSecurityPolicy: {
      directives: { "upgrade-insecure-requests": null },
    },
  }),
  require("cors")({ origin }),
  express.json({ limit: "5mb" }),
);
const api = express.Router();
app.use("/api", rateLimit({ limit: 300, windowMs: 60000 }), api);
api.get("/health", (req, res) =>
  res.json({ connected: mongoose.connection.readyState === 1 }),
);
const authLimit = rateLimit({ limit: 25, windowMs: 60000 });
for (const op of ["login", "register"])
  api.post("/" + op, authLimit, async (req, res) => {
    const u = await (op === "login" ? login : create)(req.body || {});
    await Audit.create({ ws: u.ws, email: u.email, event: op });
    res.json(session(u));
  });
api.use(async (req, res, next) => {
  const u = await verify(req.get("Authorization")?.replace(/^Bearer /, ""));
  req.user = u;
  req.ws = u.ws;
  req.scope = { ws: u.ws };
  if (req.method !== "GET") {
    if (u.role === "Viewer" && req.path !== "/profile")
      fail(403, "Read-only account");
    res.on("finish", () =>
      Audit.create({
        ws: u.ws,
        email: u.email,
        event: req.method + " " + req.path + " " + res.statusCode,
      }).catch(() => console.warn("Audit write failed")),
    );
  }
  next();
});
const admin = (req, res, next) =>
  req.user.role === "Admin" ? next() : fail(403, "Admin required");
api.get("/me", (req, res) => res.json(publicUser(req.user)));
api.patch("/profile", async (req, res) => {
  const name = str(req.body?.name);
  if (!name) fail(400, "Name required");
  req.user.name = name;
  res.json(publicUser(await req.user.save()));
});
api.get("/users", async (req, res) =>
  res.json((await User.find(req.scope)).map(publicUser)),
);
api.post("/users", admin, async (req, res) =>
  res.json(publicUser(await create(req.body || {}, req.ws))),
);
api.patch("/users/:id", admin, async (req, res) => {
  if (req.params.id === req.user.id || !roles.includes(req.body?.role))
    fail(400, "Invalid role change");
  const u = await User.findOneAndUpdate(
    { ...req.scope, _id: req.params.id },
    { role: req.body.role },
    { new: true },
  );
  if (!u) fail(404, "User not found");
  res.json(publicUser(u));
});
api.get("/audit", admin, async (req, res) =>
  res.json(await Audit.find(req.scope).sort("-createdAt").limit(50)),
);
api.get("/settings", async (req, res) =>
  res.json(
    await Settings.findOneAndUpdate(
      req.scope,
      { $setOnInsert: req.scope },
      { upsert: true, new: true },
    ),
  ),
);
api.patch("/settings", admin, async (req, res) => {
  const { threshold, cooldown, automatic } = req.body || {};
  if (
    ![threshold, cooldown].every(
      (n) => Number.isInteger(n) && n >= 1 && n <= 1440,
    ) ||
    typeof automatic !== "boolean"
  )
    fail(400, "Use whole numbers from 1 to 1440");
  res.json(
    await Settings.findOneAndUpdate(
      req.scope,
      { threshold, cooldown, automatic },
      { new: true, upsert: true },
    ),
  );
});
const upload = multer({
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 2, fieldSize: 200 },
}).single("file");
api.post("/ingest", upload, async (req, res) => {
  const { file, body = {} } = req;
  const format = file
    ? path.extname(file.originalname).slice(1).toLowerCase()
    : body.entries
      ? "json"
      : "log";
  if (!["log", "txt", "csv", "json"].includes(format))
    fail(400, "Use .log, .txt, .csv or .json");
  const raw = file
    ? file.buffer.toString()
    : body.entries
      ? JSON.stringify(body.entries)
      : typeof body.text === "string"
        ? body.text
        : "";
  res.json(
    await ingest(
      req.ws,
      raw,
      format,
      str(body.service, 80),
      file?.originalname || "API",
      io,
    ),
  );
});
api.get("/services", async (req, res) =>
  res.json(await Service.distinct("name", req.scope)),
);
api.get("/stats", async (req, res) =>
  res.json(await stats(filter(req.ws, req.query))),
);
api.get("/logs", async (req, res) => {
  const f = filter(req.ws, req.query),
    page = Math.max(1, Math.min(parseInt(req.query.page) || 1, 1000000)),
    dir = req.query.order === "asc" ? 1 : -1;
  res.json({
    total: await Log.countDocuments(f),
    rows: await Log.find(f)
      .sort({ at: dir, _id: dir })
      .skip((page - 1) * 25)
      .limit(25),
  });
});
api.get("/groups/:key", async (req, res) => {
  const group = await Group.findOne({ ...req.scope, key: req.params.key });
  if (!group) fail(404, "Group missing");
  const related = await Group.find({
    ...req.scope,
    category: group.category,
    key: { $ne: group.key },
    services: { $in: group.services },
  })
    .sort("-last")
    .limit(5);
  res.json({ group, related });
});
api.get("/export/:type", async (req, res) => {
  const f = filter(req.ws, req.query),
    type = req.params.type;
  if (type === "pdf") return report(res, f);
  if (!["csv", "json"].includes(type)) fail(400, "Invalid format");
  await download(res, f, type);
});
api.get("/alerts", async (req, res) =>
  res.json(await Notice.find(req.scope).sort("-createdAt").limit(200)),
);
api.get("/incidents", async (req, res) =>
  res.json(await Incident.find(req.scope).sort("-updatedAt").limit(200)),
);
api.post("/incidents", async (req, res) =>
  res.json(await incident(req.ws, str(req.body?.key), req.user.email)),
);
api.patch("/incidents/:id", async (req, res) => {
  const item = await Incident.findOne({ ...req.scope, _id: req.params.id });
  if (!item) fail(404, "Incident not found");
  const { status, owner, note } = req.body || {};
  if (!["Open", "Investigating", "Resolved", "Closed"].includes(status))
    fail(400, "Choose status");
  if (owner && !(await User.exists({ ...req.scope, email: str(owner) })))
    fail(400, "Unknown assignee");
  item.status = status;
  item.active = ["Open", "Investigating"].includes(status);
  item.resolved = item.active ? undefined : item.resolved || new Date();
  item.owner = str(owner);
  item.history.push(
    [
      new Date().toISOString(),
      req.user.email,
      status,
      item.owner || "Unassigned",
      clean(str(note, 1000)),
    ].join(" · "),
  );
  res.json(await item.save());
});
const swagger = require("swagger-ui-express");
app.use("/docs", swagger.serve, swagger.setup(require("./openapi.json")));
app.use(express.static(path.resolve(__dirname, "../web/dist")));
app.use((e, req, res, next) => {
  if (res.headersSent) return next(e);
  const status =
    e.code === 11000
      ? 409
      : e instanceof multer.MulterError || e.name === "CastError"
        ? 400
        : e.status || 500;
  if (status === 500) console.error(e.name, e.code);
  res
    .status(status)
    .json({
      error:
        e.code === 11000
          ? "Already exists"
          : e.type
            ? "Invalid or oversized request"
            : status >= 500
              ? "Unexpected server error"
              : e.message,
    });
});
async function start() {
  await mongoose.connect(process.env.MONGO_URI);
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  server.listen(process.env.PORT || 4000, () =>
    console.log("LogSense listening on " + server.address().port),
  );
}
if (require.main === module)
  start().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
module.exports = { app, server, io };
