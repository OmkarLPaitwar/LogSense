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
