// Shared JWT auth — the portal, HomeLearn and Boslei all accept the
// same token because they share JWT_SECRET via docker-compose env.
const jwt = require("jsonwebtoken");
const { pool } = require("./db");

const JWT_SECRET = process.env.JWT_SECRET || "centro_hogar_super_secret_2026";

async function authenticate(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: "Access token required" });
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const r = await pool.query(
      "SELECT id, username, email, user_code, is_admin, profile_pic, biography, created_at FROM users WHERE id = $1",
      [decoded.userId]
    );
    if (r.rows.length === 0) return res.status(401).json({ error: "Invalid token" });
    req.user = r.rows[0];
    next();
  } catch {
    return res.status(403).json({ error: "Invalid token" });
  }
}

function signToken(userId) {
  return jwt.sign({ userId }, JWT_SECRET, { expiresIn: "7d" });
}

function toUserDTO(u) {
  return {
    id: u.id,
    username: u.username,
    email: u.email,
    userCode: u.user_code,
    isAdmin: u.is_admin,
    profilePic: u.profile_pic,
    biography: u.biography,
    createdAt: u.created_at,
  };
}

module.exports = { authenticate, signToken, toUserDTO, JWT_SECRET };
