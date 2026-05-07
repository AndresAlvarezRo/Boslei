// Postgres pool — shares the HomeLearn database so Boslei can read the
// existing `users` table. Boslei's own tables are all prefixed `boslei_`.
const { Pool } = require("pg");

const pool = new Pool({
  user:     process.env.DB_USER     || "homelearn_user",
  host:     process.env.DB_HOST     || "homelearn-db",
  database: process.env.DB_NAME     || "homelearn",
  password: process.env.DB_PASSWORD || "homelearn_pass",
  port:     Number(process.env.DB_PORT || 5432),
  max: 12,
  idleTimeoutMillis: 30_000,
});

pool.on("error", (err) => console.error("[boslei] pg pool error:", err));

module.exports = { pool };
