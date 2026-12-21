require("dotenv").config({ quiet: true });
const m = require("mongoose"),
  { User, roles } = require("./models"),
  { create } = require("./auth"),
  { ingest } = require("./services/ingest");
async function seed() {
  await m.connect(process.env.MONGO_URI);
  const password = process.env.DEMO_PASSWORD;
  if (!password) throw Error("Set DEMO_PASSWORD first");
  if (await User.exists({ email: "admin@logsense.test" }))
    return console.log("Demo already exists");
  let ws;
  for (const role of roles) {
    const u = await create(
      {
        email: role.toLowerCase() + "@logsense.test",
        name: "Demo " + role,
        role,
        password,
      },
      ws,
    );
    ws = u.ws;
  }
  const failures = [
    ["checkout", "database connection pool exhausted"],
    ["gateway", "GET /orders 502"],
    ["identity", "401 Unauthorized"],
    ["worker", "ETIMEDOUT connecting to queue"],
    ["catalog", "TypeError: missing product"],
    ["worker", "OOMKilled container exited 137"],
  ];
  const entries = [];
  for (let day = 13; day >= 0; day--) {
    for (let i = 0; i < 75 + ((day * 29) % 61); i++) {
      const [service, message] = failures[(i * 7 + day) % 6];
      const error = i % (6 + (day % 5)) === 0;
      entries.push({
        timestamp: new Date(Date.now() - day * 86400000 - i * 560000),
        service,
        level: error
          ? message.startsWith("OOM")
            ? "FATAL"
            : "ERROR"
          : i % 11 === 0
            ? "WARN"
            : i % 8 === 0
              ? "DEBUG"
              : "INFO",
        message: error
          ? message
          : i % 11 === 0
            ? "Retry scheduled"
            : "Processed request " + i,
      });
    }
  }
  entries.push({
    service: "edge",
    level: "ERROR",
    message: "POST /checkout 503",
  });
  await ingest(ws, JSON.stringify(entries), "json", "", "Seed");
  console.log(
    "Demo ready. Sign in with admin@logsense.test and DEMO_PASSWORD from .env",
  );
}
seed()
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => m.disconnect());
