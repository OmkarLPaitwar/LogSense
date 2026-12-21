const { read, fingerprint, clean } = require("../engines/analyze");
const { summarize } = require("../services/ingest");
test("Nginx, Java stack and database grouping", () => {
  const { logs } = read(
    require("fs").readFileSync("samples/cluster.log", "utf8"),
    "log",
  );
  expect(logs).toHaveLength(10);
  expect(logs[1].stack).toContain("OrderService");
  expect(logs[8].category).toBe("HTTP");
  const result = summarize(logs);
  expect(result.groups.get(logs[2].key).count).toBe(5);
  expect(result.spikes).toHaveLength(1);
  expect(result.critical).toBe(1);
});
test("fingerprints preserve HTTP status and remove volatile IDs", () => {
  const key = (v) => fingerprint(v).key;
  expect(key("GET /users/12 503 requestId=a")).toBe(
    key("GET /users/13 503 requestId=b"),
  );
  expect(key("GET 503")).not.toBe(key("GET 404"));
});
test.each([
  ["OutOfMemoryError", "Memory"],
  ["Unauthorized", "Authentication"],
  ["connection timeout", "Network"],
  ["JDBC failed", "Database"],
])("%s recommendation", (message, category) => {
  const [e] = read("ERROR [test] " + message, "log").logs;
  expect(e.category).toBe(category);
  expect(e.steps.length).toBeGreaterThan(20);
});
test("malformed records, CSV and sensitive values", () => {
  expect(
    read(
      '[null,{"message":"ok"},{"time":"invalid","message":"ignored"}]',
      "json",
    ).skipped,
  ).toBe(2);
  expect(
    read('level,message\nERROR,"quoted, text"', "csv").logs[0].message,
  ).toBe("quoted, text");
  expect(clean("password=abc api_key=abc Bearer abc token=abc")).not.toContain(
    "abc",
  );
  expect(() => read("", "log")).toThrow();
});
