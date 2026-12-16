// Settings that change between environments. The .env path is resolved from this
// file, so `node tools/x.js` works from any folder.
const path = require("path");
const crypto = require("crypto");
// .env is optional: without it the defaults below apply.
try {
  process.loadEnvFile(path.join(__dirname, ".env"));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}

let jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret) {
  jwtSecret = crypto.randomBytes(32).toString("hex");
  console.warn("JWT_SECRET is not set: using a random one, so sessions end when the API restarts.");
}

module.exports = {
  port: Number(process.env.PORT) || 4000,
  jwtSecret,
  corsOrigins: (process.env.CORS_ORIGIN || "http://localhost:5173").split(",").map((o) => o.trim()),
};
