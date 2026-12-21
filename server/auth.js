const bcrypt = require("bcryptjs"),
  jwt = require("jsonwebtoken");
const { User, roles } = require("./models");
const { fail } = require("./services/ingest");
const secret = process.env.JWT_SECRET;
if (!secret || secret.length < 32)
  throw Error("Run npm run setup or configure JWT_SECRET (32+ characters)");
const str = (v, max = 120) =>
  typeof v === "string" ? v.trim().slice(0, max) : "";
function publicUser({ id, name, role, email }) {
  return { id, name, role, email };
}
async function create(body, ws) {
  const name = str(body.name),
    email = str(body.email).toLowerCase(),
    role = ws ? body.role : "Admin";
  if (
    !name ||
    !/^\S+@\S+\.\S+$/.test(email) ||
    !roles.includes(role) ||
    typeof body.password !== "string" ||
    body.password.length < 8 ||
    Buffer.byteLength(body.password) > 72
  )
    fail(400, "Enter a name, valid email, role and password of 8–72 bytes");
  return User.create({
    name,
    email,
    role,
    ws: ws || require("crypto").randomUUID(),
    password: await bcrypt.hash(body.password, 12),
  });
}
async function login(body) {
  const user = await User.findOne({
    email: str(body.email).toLowerCase(),
  }).select("+password");
  if (
    !user ||
    typeof body.password !== "string" ||
    !(await bcrypt.compare(body.password, user.password))
  )
    fail(401, "Incorrect credentials");
  return user;
}
function session(user) {
  return {
    user: publicUser(user),
    token: jwt.sign({ sub: user.id }, secret, { expiresIn: "8h" }),
  };
}
async function verify(token) {
  let id;
  try {
    id = jwt.verify(token, secret).sub;
  } catch {
    fail(401, "Sign in again");
  }
  const user = await User.findById(id);
  if (!user) fail(401, "Session expired");
  return user;
}
module.exports = { create, login, session, verify, str, publicUser };
