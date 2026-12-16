// Settings that change between environments. Locally they come from .env (loaded by
// `node --env-file-if-exists`); on Cloudflare, from the Worker's variables and secrets.
const crypto = require("crypto");

let jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret) {
  jwtSecret = crypto.randomBytes(32).toString("hex");
  console.warn("JWT_SECRET is not set: using a random one, so sessions end when the API restarts.");
}

module.exports = {
  port: Number(process.env.PORT) || 4000,
  jwtSecret,
};
