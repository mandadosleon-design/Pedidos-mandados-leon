require("dotenv").config();
const express = require("express");
const session = require("express-session");
const SQLiteStore = require("connect-sqlite3")(session);
const Database = require("better-sqlite3");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const path = require("path");
const fs = require("fs");

const required = ["SESSION_SECRET", "ADMIN_USERNAME", "ADMIN_PASSWORD_HASH"];
for (const key of required) {
  if (!process.env[key]) {
    console.error(`Falta ${key}. Configura las variables de entorno.`);
    process.exit(1);
  }
}
const app = express();
const dataDir = path.join(__dirname, "data");
fs.mkdirSync(dataDir, { recursive: true });
const db = new Database(path.join(dataDir, "orders.db"));
db.pragma("journal_mode = WAL");
db.exec(`
  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL, phone TEXT NOT NULL, service TEXT NOT NULL,
    pickup TEXT NOT NULL, destination TEXT NOT NULL, details TEXT DEFAULT '',
    payment TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Nueva',
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  )
`);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "20kb" }));
app.use(express.urlencoded({ extended: false, limit: "20kb" }));
app.use(session({
  store: new SQLiteStore({ db: "sessions.db", dir: dataDir }),
  secret: process.env.SESSION_SECRET, resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 8 * 60 * 60 * 1000 }
}));
app.use(express.static(path.join(__dirname, "public")));
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: true, legacyHeaders: false });
const orderLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });
const isAdmin = (req, res, next) => req.session && req.session.admin ? next() : res.status(401).json({ error: "Acceso no autorizado" });
app.post("/api/orders", orderLimiter, (req, res) => {
  const { name, phone, service, pickup, destination, details = "", payment } = req.body || {};
  const fields = [name, phone, service, pickup, destination, payment];
  if (fields.some(v => typeof v !== "string" || !v.trim()) || fields.some(v => v.length > 500) || typeof details !== "string" || details.length > 2000) return res.status(400).json({ error: "Revisa los campos obligatorios." });
  const result = db.prepare("INSERT INTO orders (name,phone,service,pickup,destination,details,payment) VALUES (?,?,?,?,?,?,?)").run(name.trim(),phone.trim(),service.trim(),pickup.trim(),destination.trim(),details.trim(),payment.trim());
  const order = db.prepare("SELECT * FROM orders WHERE id = ?").get(result.lastInsertRowid);
  res.status(201).json({ order, whatsapp: process.env.WHATSAPP_NUMBER || "50558259705" });
});
app.post("/api/admin/login", loginLimiter, (req, res) => {
  const { username, password } = req.body || {};
  const [scheme, salt, expected] = String(process.env.ADMIN_PASSWORD_HASH || "").split("$");
  let validPass = false;
  if (typeof password === "string" && scheme === "scrypt" && salt && expected) {
    const actual = require("crypto").scryptSync(password, salt, 64).toString("hex");
    validPass = actual.length === expected.length && require("crypto").timingSafeEqual(Buffer.from(actual), Buffer.from(expected));
  }
  if (username !== process.env.ADMIN_USERNAME || !validPass) return res.status(401).json({ error: "Usuario o contraseña incorrectos." });
  req.session.regenerate(err => {
    if (err) return res.status(500).json({ error: "No se pudo iniciar sesión." });
    req.session.admin = true; res.json({ ok: true });
  });
});
app.post("/api/admin/logout", isAdmin, (req, res) => req.session.destroy(() => res.json({ ok: true })));
app.get("/api/admin/me", (req, res) => res.json({ authenticated: !!(req.session && req.session.admin) }));
app.get("/api/admin/orders", isAdmin, (req, res) => res.json(db.prepare("SELECT * FROM orders ORDER BY id DESC LIMIT 500").all()));
app.patch("/api/admin/orders/:id", isAdmin, (req, res) => {
  const allowed = ["Nueva", "En proceso", "Completada", "Cancelada"], { status } = req.body || {};
  if (!allowed.includes(status)) return res.status(400).json({ error: "Estado inválido." });
  const result = db.prepare("UPDATE orders SET status = ? WHERE id = ?").run(status, Number(req.params.id));
  if (!result.changes) return res.status(404).json({ error: "Pedido no encontrado." });
  res.json({ ok: true });
});
const port = Number(process.env.PORT || 3000);
app.listen(port, () => console.log(`Pedidos y Mandados activo en puerto ${port}`));
