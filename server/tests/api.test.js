process.env.JWT_SECRET = require("crypto").randomBytes(32).toString("hex");
const m = require("mongoose"),
  request = require("supertest"),
  { app, io } = require("../index");
const api = request(app),
  password = "Example-Only-123",
  creds = { email: "test@example.test", name: "Test", password };
let auth, viewer;
jest.setTimeout(30000);
beforeAll(async () => {
  await m.connect(process.env.TEST_MONGO_URI || "mongodb://127.0.0.1:27017", {
    dbName: "logsense_test_" + require("crypto").randomUUID(),
    serverSelectionTimeoutMS: 5000,
  });
  await Promise.all(Object.values(m.models).map((x) => x.init()));
  const r = await api.post("/api/register").send(creds).expect(200);
  auth = { Authorization: "Bearer " + r.body.token };
  const body = { ...creds, email: "viewer@example.test", role: "Viewer" };
  await api.post("/api/users").set(auth).send(body).expect(200);
  viewer = {
    Authorization:
      "Bearer " +
      (await api.post("/api/login").send(body).expect(200)).body.token,
  };
});
afterAll(async () => {
  if (
    m.connection.readyState === 1 &&
    m.connection.name.startsWith("logsense_test_")
  )
    await m.connection.dropDatabase();
  await m.disconnect();
  io.close();
});
test("authorization boundaries", async () => {
  await api
    .post("/api/login")
    .send({ ...creds, password: "wrong" })
    .expect(401);
  await api.get("/api/stats").expect(401);
  await api
    .post("/api/ingest")
    .set(viewer)
    .send({ text: "INFO ok" })
    .expect(403);
  await api.patch("/api/settings").set(viewer).send({}).expect(403);
  await api.get("/api/logs").set(viewer).expect(200);
});
test("registration validation, malformed and expired credentials", async () => {
  for (const body of [
    { ...creds, email: "not-an-email" },
    { ...creds, email: "short-password@example.test", password: "short" },
  ])
    await api.post("/api/register").send(body).expect(400);
  await api
    .post("/api/users")
    .set(auth)
    .send({ ...creds, email: "invalid-role@example.test", role: "Owner" })
    .expect(400);
  await api
    .get("/api/me")
    .set("Authorization", "Bearer not-a-token")
    .expect(401);
  const expired = require("jsonwebtoken").sign({ sub: "missing", exp: 1 }, process.env.JWT_SECRET);
  await api.get("/api/me").set("Authorization", "Bearer " + expired).expect(401);
  const deletedUser = require("jsonwebtoken").sign(
    { sub: "000000000000000000000000" },
    process.env.JWT_SECRET,
  );
  await api.get("/api/me").set("Authorization", "Bearer " + deletedUser).expect(401);
});
test("admin role changes stay inside the workspace", async () => {
  const user = { ...creds, email: "member@example.test", role: "Developer" };
  const created = await api.post("/api/users").set(auth).send(user).expect(200);
  await api
    .patch("/api/users/" + created.body.id)
    .set(auth)
    .send({ role: "Viewer" })
    .expect(200);
  await api
    .patch("/api/users/" + created.body.id)
    .set(auth)
    .send({ role: "Owner" })
    .expect(400);
  const other = {
    Authorization:
      "Bearer " +
      (
        await api
          .post("/api/register")
          .send({ ...creds, email: "isolated-admin@example.test" })
          .expect(200)
      ).body.token,
  };
  await api
    .patch("/api/users/" + created.body.id)
    .set(other)
    .send({ role: "Viewer" })
    .expect(404);
  await api
    .patch("/api/users/" + (await api.get("/api/me").set(auth)).body.id)
    .set(auth)
    .send({ role: "Viewer" })
    .expect(400);
});
test("file validation", async () => {
  for (const [name, value] of [
    ["a.exe", "ok"],
    ["empty.txt", ""],
    ["a.json", "[{"],
    ["a.log", "\0"],
  ])
    await api
      .post("/api/ingest")
      .set(auth)
      .attach("file", Buffer.from(value), name)
      .expect(400);
});
test("ingest reports skipped records and rejects invalid request shapes", async () => {
  const partial = await api
    .post("/api/ingest")
    .set(auth)
    .send({
      entries: [
        { message: "ERROR [worker] valid record" },
        null,
        { message: "ERROR [worker] invalid timestamp", timestamp: "not-a-date" },
      ],
    })
    .expect(200);
  expect(partial.body.accepted).toBe(1);
  expect(partial.body.skipped).toBe(2);
  await api.post("/api/ingest").set(auth).send({ entries: [] }).expect(400);
  await api.post("/api/ingest").set(auth).send({ text: "{broken" }).expect(400);
});
test("persistence failure removes the partial batch and logs", async () => {
  const { Batch, Log } = require("../models");
  const ws = (await require("../auth").verify(auth.Authorization.slice(7))).ws;
  const before = await Batch.countDocuments({ ws, label: "API" });
  const original = Log.insertMany;
  Log.insertMany = jest.fn().mockRejectedValue(Error("injected failure"));
  try {
    await api
      .post("/api/ingest")
      .set(auth)
      .send({ text: "ERROR [cleanup] fail once" })
      .expect(500);
  } finally {
    Log.insertMany = original;
  }
  expect(await Batch.countDocuments({ ws, label: "API" })).toBe(before);
  expect(await Log.countDocuments({ service: "cleanup" })).toBe(0);
});
test("import, duplicate rejection, alerts, incident and export", async () => {
  const send = () =>
    api.post("/api/ingest").set(auth).attach("file", "samples/cluster.log");
  const r = await send().expect(200);
  expect(r.body.errorCount).toBe(9);
  await send().expect(409);
  const stats = (
    await api.get("/api/stats?service=postgres").set(auth).expect(200)
  ).body;
  expect(stats.groups[0].value).toBe(5);
  expect((await api.get("/api/alerts").set(viewer)).body.length).toBe(2);
  const [item] = (await api.get("/api/incidents").set(auth)).body;
  expect(item.key).toBe(stats.groups[0].key);
  await api
    .patch("/api/incidents/" + item._id)
    .set(auth)
    .send({ status: "Resolved", note: "Fixed" })
    .expect(200);
  for (const fmt of ["pdf", "csv", "json"])
    await api
      .get("/api/export/" + fmt)
      .set(auth)
      .expect(200);
});
test("workspace isolation, search and redaction", async () => {
  const other = {
    Authorization:
      "Bearer " +
      (
        await api
          .post("/api/register")
          .send({ ...creds, email: "private@example.test" })
      ).body.token,
  };
  expect((await api.get("/api/logs").set(other)).body.total).toBe(0);
  await api
    .post("/api/ingest")
    .set(other)
    .send({ entries: [{ message: "test [a] password=private" }] })
    .expect(200);
  const r = await api.get("/api/logs").query({ q: "[a]" }).set(other);
  expect(r.body.rows[0].message).not.toContain("private");
});
test("incidents validate keys, status, assignees and workspace access", async () => {
  const created = await api
    .post("/api/ingest")
    .set(auth)
    .send({ text: "ERROR [incident-check] database timeout" })
    .expect(200);
  const stats = (await api.get("/api/stats").set(auth)).body;
  const key = stats.groups.find((g) => g.pattern.includes("database timeout")).key;
  const item = (
    await api.post("/api/incidents").set(auth).send({ key }).expect(200)
  ).body;
  expect(item.status).toBe("Open");
  await api
    .post("/api/incidents")
    .set(auth)
    .send({ key: "unknown" })
    .expect(404);
  await api
    .patch("/api/incidents/" + item._id)
    .set(auth)
    .send({ status: "Bogus" })
    .expect(400);
  await api
    .patch("/api/incidents/" + item._id)
    .set(auth)
    .send({ status: "Investigating", owner: "absent@example.test" })
    .expect(400);
  await api
    .patch("/api/incidents/" + item._id)
    .set(auth)
    .send({ status: "Resolved", owner: "test@example.test", note: "done" })
    .expect(200);
  const other = {
    Authorization:
      "Bearer " +
      (
        await api
          .post("/api/register")
          .send({ ...creds, email: "incident-other@example.test" })
      ).body.token,
  };
  await api
    .patch("/api/incidents/" + item._id)
    .set(other)
    .send({ status: "Closed" })
    .expect(404);
  expect(created.body.accepted).toBe(1);
});
test("live alert and cooldown for repeated fatal entries", async () => {
  const { server } = require("../index");
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const client = require("socket.io-client").io(
    "http://127.0.0.1:" + server.address().port,
    { auth: { token: auth.Authorization.slice(7) } },
  );
  try {
    await new Promise((ok, bad) => {
      client.once("connect", ok);
      client.once("connect_error", bad);
    });
    const event = new Promise((resolve) => client.once("alert", resolve));
    for (const n of [11, 12])
      await api
        .post("/api/ingest")
        .set(auth)
        .send({ text: "FATAL [edge] worker panic " + n })
        .expect(200);
    expect((await event).message).toContain("worker panic");
    const alerts = (await api.get("/api/alerts").set(auth)).body;
    expect(
      alerts.filter((a) => a.message.includes("worker panic")),
    ).toHaveLength(1);
  } finally {
    client.disconnect();
  }
});
