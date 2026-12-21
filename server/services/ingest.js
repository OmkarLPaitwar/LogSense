const { read, clean, hash } = require("../engines/analyze");
const {
  Batch,
  Log,
  Result,
  Service,
  Settings,
  Group,
  Alert,
  Notice,
  Incident,
} = require("../models");
const fail = (status, message) => {
  throw Object.assign(Error(message), { status });
};
async function incident(ws, key, actor) {
  const g = await Group.findOne({ ws, key });
  if (!g) fail(404, "Unknown group");
  return Incident.findOneAndUpdate(
    { ws, key, active: true },
    {
      $setOnInsert: {
        title: g.pattern,
        status: "Open",
        history: [new Date().toISOString() + " · Opened by " + actor],
      },
    },
    { upsert: true, new: true },
  );
}
async function notify(ws, g, cfg, io, recent) {
  // Frequency is measured by arrival time so historical imports can be evaluated too.

  if (recent < cfg.threshold && g.priority < 100) return;
  const key = g.key;
  if (cfg.automatic && recent >= cfg.threshold)
    await incident(ws, key, "Threshold rule");
  if (
    await Alert.exists({
      ws,
      key,
      createdAt: { $gte: new Date(Date.now() - 60000 * cfg.cooldown) },
    })
  )
    return;
  const message =
    (g.priority === 100 ? "Critical · " : "Frequency · ") +
    recent +
    " events in 5 min · " +
    g.pattern.slice(0, 120);
  const alert = await Alert.create({ ws, key, message });
  const notice = await Notice.create({ ws, key, message, alert: alert.id });
  io?.to(ws).emit("alert", notice);
}
function summarize(logs) {
  const groups = new Map(),
    minutes = new Map();
  let errors = 0,
    critical = 0;
  for (const e of logs) {
    if (!e.key) continue;
    errors++;
    if (e.level === "FATAL") critical++;
    const minute = e.at.toISOString().slice(0, 16);
    minutes.set(minute, (minutes.get(minute) || 0) + 1);
    if (!groups.has(e.key))
      groups.set(e.key, {
        ...e,
        count: 0,
        services: new Set(),
        first: e.at,
        last: e.at,
      });
    const g = groups.get(e.key);
    g.count++;
    g.services.add(e.service);
    if (g.first > e.at) g.first = e.at;
    if (g.last < e.at) g.last = e.at;
    g.priority = Math.max(g.priority, e.priority);
  }
  const spikes = [...minutes]
    .filter(
      ([, n]) =>
        n >= 5 && n > (3 * (errors - n)) / Math.max(1, minutes.size - 1),
    )
    .map(([minute]) => minute + "Z");
  return { groups, errors, critical, spikes };
}
async function ingest(ws, raw, format, service, label, io) {
  let data;
  try {
    data = read(raw, format, service);
  } catch (e) {
    fail(
      400,
      e instanceof SyntaxError
        ? "Invalid JSON"
        : e.code
          ? "Invalid CSV"
          : e.message,
    );
  }
  const { logs, skipped } = data;
  const digest = hash(JSON.stringify([raw, format, service || ""]));
  let batch;
  try {
    batch = (await Batch.create({ ws, digest, label: clean(label) })).id;
  } catch (e) {
    if (e.code === 11000) fail(409, "This input has already been imported");
    throw e;
  }
  const { groups, errors, critical, spikes } = summarize(logs);
  try {
    for (let i = 0; i < logs.length; i += 500)
      await Log.insertMany(
        logs.slice(i, i + 500).map((e) => ({ ...e, ws, batch })),
      );
    await Service.bulkWrite(
      [...new Set(logs.map((e) => e.service))].map((name) => ({
        updateOne: {
          filter: { ws, name },
          update: { $setOnInsert: { name } },
          upsert: true,
        },
      })),
    );
  } catch (e) {
    await Log.deleteMany({ ws, batch });
    await Batch.deleteOne({ ws, digest });
    throw e;
  }
  const cfg = await Settings.findOneAndUpdate(
    { ws },
    { $setOnInsert: { ws } },
    { upsert: true, new: true },
  );
  if (groups.size)
    await Group.bulkWrite(
      [...groups.values()].map(
        ({
          key,
          pattern,
          cause,
          steps,
          category,
          confidence,
          signal,
          priority,
          first,
          last,
          services,
          count,
        }) => ({
          updateOne: {
            filter: { ws, key },
            update: {
              $inc: { count },
              $min: { first },
              $max: { last, priority },
              $addToSet: { services: { $each: [...services] } },
              $set: { pattern, cause, steps, category, confidence, signal },
            },
            upsert: true,
          },
        }),
      ),
    );
  if (groups.size) {
    const counts = await Log.aggregate([
      {
        $match: {
          ws,
          createdAt: { $gte: new Date(Date.now() - 300000) },
          key: { $exists: true },
        },
      },
      { $group: { _id: "$key", n: { $sum: 1 } } },
    ]);
    const recent = new Map(counts.map((c) => [c._id, c.n]));
    for (const g of groups.values())
      await notify(ws, g, cfg, io, recent.get(g.key) || 0);
  }
  return Result.create({
    ws,
    batch,
    accepted: logs.length,
    skipped,
    errorCount: errors,
    critical,
    groups: groups.size,
    spikes,
  });
}
module.exports = { ingest, incident, fail, summarize };
