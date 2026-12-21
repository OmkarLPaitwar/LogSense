const fs = require("fs"),
  random = () => require("crypto").randomBytes(32).toString("hex");
if (!fs.existsSync(".env"))
  fs.writeFileSync(
    ".env",
    fs
      .readFileSync(".env.example", "utf8")
      .replace("JWT_SECRET=", "JWT_SECRET=" + random())
      .replace("DEMO_PASSWORD=", "DEMO_PASSWORD=" + random().slice(0, 16)),
    { mode: 0o600 },
  );
console.log("Local settings in .env");
