// 失败博物馆 · Node.js 后端 (sql.js 纯 JS 版)
// 启动: npm start  或  node server.js
// 默认端口 3000

const express = require("express");
const path = require("path");
const fs = require("fs");
const initSqlJs = require("sql.js");

const app = express();
const PORT = process.env.PORT || 3000;
const DB_PATH = path.join(__dirname, "museum.db");

app.use(express.json({ limit: "10mb" }));
app.use(express.static(__dirname));

let db;

function saveDb() {
  fs.writeFileSync(DB_PATH, Buffer.from(db.export()));
}

async function initDb() {
  const SQL = await initSqlJs();
  if (fs.existsSync(DB_PATH)) {
    const buffer = fs.readFileSync(DB_PATH);
    db = new SQL.Database(buffer);
  } else {
    db = new SQL.Database();
  }

  db.run("PRAGMA journal_mode=WAL");

  db.run(`
    CREATE TABLE IF NOT EXISTS exhibits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ts INTEGER NOT NULL,
      identity TEXT NOT NULL DEFAULT 'anonymous',
      pseudonym TEXT DEFAULT '',
      project TEXT DEFAULT '',
      category TEXT DEFAULT '',
      stage TEXT DEFAULT '',
      summary TEXT DEFAULT '',
      goal TEXT DEFAULT '',
      input_text TEXT DEFAULT '',
      result_text TEXT DEFAULT '',
      mistake TEXT DEFAULT '',
      lesson TEXT DEFAULT '',
      votes INTEGER DEFAULT 0,
      reads INTEGER DEFAULT 0,
      save_count INTEGER DEFAULT 0,
      comments TEXT DEFAULT '[]',
      followups TEXT DEFAULT '[]',
      files TEXT DEFAULT '[]'
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS stats (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      stat_key TEXT UNIQUE NOT NULL,
      stat_value INTEGER DEFAULT 0
    )
  `);

  // 初始化统计
  db.run("INSERT OR IGNORE INTO stats (stat_key, stat_value) VALUES ('reads', 0)");
  db.run("INSERT OR IGNORE INTO stats (stat_key, stat_value) VALUES ('saves', 0)");
  db.run("INSERT OR IGNORE INTO stats (stat_key, stat_value) VALUES ('visitors', 0)");

  saveDb();
}

function formatExhibit(row) {
  return {
    id: row.id,
    _id: String(row.id),
    ts: row.ts,
    identity: row.identity,
    pseudonym: row.pseudonym,
    project: row.project,
    category: row.category,
    stage: row.stage,
    summary: row.summary,
    goal: row.goal,
    input: row.input_text,
    result: row.result_text,
    mistake: row.mistake,
    lesson: row.lesson,
    votes: row.votes,
    reads: row.reads,
    save_count: row.save_count,
    comments: JSON.parse(row.comments || "[]"),
    followups: JSON.parse(row.followups || "[]"),
    files: JSON.parse(row.files || "[]"),
  };
}

// ===== API =====

app.get("/api/list", (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const perPage = Math.min(50, Math.max(1, parseInt(req.query.per_page) || 9));
    const offset = (page - 1) * perPage;
    const { category, stage, search, sort } = req.query;

    const conditions = [];
    const params = [];

    if (category) { conditions.push("category = ?"); params.push(category); }
    if (stage) { conditions.push("stage = ?"); params.push(stage); }
    if (search) {
      const s = `%${search}%`;
      conditions.push("(project LIKE ? OR summary LIKE ? OR category LIKE ? OR goal LIKE ? OR lesson LIKE ?)");
      params.push(s, s, s, s, s);
    }

    const where = conditions.length ? "WHERE " + conditions.join(" AND ") : "";
    const orderMap = { newest: "ts DESC", reads: "reads DESC", saves: "save_count DESC", hot: "(votes + reads) DESC" };
    const order = orderMap[sort] || "ts DESC";

    const stmt = db.prepare(`SELECT * FROM exhibits ${where} ORDER BY ${order} LIMIT ? OFFSET ?`);
    stmt.bind([...params, perPage, offset]);
    const items = [];
    while (stmt.step()) items.push(stmt.getAsObject());
    stmt.free();

    const countStmt = db.prepare(`SELECT COUNT(*) as total FROM exhibits ${where}`);
    countStmt.bind(params);
    countStmt.step();
    const total = countStmt.getAsObject().total;
    countStmt.free();

    res.json({ items: items.map(formatExhibit), total, page, per_page: perPage });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get("/api/detail", (req, res) => {
  try {
    const id = parseInt(req.query.id);
    if (!id) return res.status(400).json({ error: "缺少 id" });
    const stmt = db.prepare("SELECT * FROM exhibits WHERE id = ?");
    stmt.bind([id]);
    if (!stmt.step()) { stmt.free(); return res.status(404).json({ error: "展品不存在" }); }
    const row = stmt.getAsObject();
    stmt.free();
    res.json(formatExhibit(row));
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post("/api/create", (req, res) => {
  try {
    const d = req.body;
    db.run(
      `INSERT INTO exhibits (ts, identity, pseudonym, project, category, stage, summary, goal, input_text, result_text, mistake, lesson)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [d.ts || Date.now(), d.identity || "anonymous", d.pseudonym || "", d.project || "", d.category || "",
       d.stage || "", d.summary || "", d.goal || "", d.input || "", d.result || "", d.mistake || "", d.lesson || ""]
    );
    const id = db.exec("SELECT last_insert_rowid() as id")[0].values[0][0];

    if (d.files && d.files.length > 0) {
      db.run("UPDATE exhibits SET files = ? WHERE id = ?", [JSON.stringify(d.files), id]);
    }
    saveDb();
    res.json({ ok: true, id });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post("/api/update", (req, res) => {
  try {
    const { id, ...fields } = req.body;
    if (!id) return res.status(400).json({ error: "缺少 id" });

    const allowedFields = ["votes", "reads", "save_count", "project", "category", "stage", "summary", "goal", "mistake", "lesson"];
    const sets = [];
    const params = [];

    for (const [key, value] of Object.entries(fields)) {
      if (key === "comments" || key === "followups") {
        sets.push(`${key} = ?`); params.push(JSON.stringify(value));
      } else if (key === "input") {
        sets.push("input_text = ?"); params.push(value);
      } else if (key === "result") {
        sets.push("result_text = ?"); params.push(value);
      } else if (allowedFields.includes(key)) {
        sets.push(`${key} = ?`); params.push(value);
      }
    }

    if (sets.length === 0) return res.json({ ok: true });
    params.push(id);
    db.run(`UPDATE exhibits SET ${sets.join(", ")} WHERE id = ?`, params);
    saveDb();
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get("/api/stats", (req, res) => {
  try {
    const stmt = db.prepare("SELECT stat_key, stat_value FROM stats");
    const stats = {};
    while (stmt.step()) {
      const r = stmt.getAsObject();
      stats[r.stat_key] = r.stat_value;
    }
    stmt.free();

    const countStmt = db.prepare("SELECT COUNT(*) as total FROM exhibits");
    countStmt.step();
    stats.total = countStmt.getAsObject().total;
    countStmt.free();

    res.json({ reads: stats.reads || 0, saves: stats.saves || 0, visitors: stats.visitors || 0, total: stats.total || 0 });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post("/api/inc_stat", (req, res) => {
  try {
    const { key } = req.body;
    if (!key) return res.status(400).json({ error: "缺少 key" });
    db.run("INSERT INTO stats (stat_key, stat_value) VALUES (?, 1) ON CONFLICT(stat_key) DO UPDATE SET stat_value = stat_value + 1", [key]);
    saveDb();
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post("/api/reset", (req, res) => {
  try {
    if (req.body.token !== "museum_reset_2024") return res.status(403).json({ error: "无效的 token" });
    db.run("DELETE FROM exhibits");
    db.run("UPDATE stats SET stat_value = 0");
    saveDb();
    res.json({ ok: true, message: "所有数据已重置" });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ===== 启动 =====
initDb().then(() => {
  app.listen(PORT, () => {
    console.log(`🏛  失败博物馆已启动: http://localhost:${PORT}`);
    console.log(`   按 Ctrl+C 停止`);
  });
}).catch(err => {
  console.error("初始化数据库失败:", err);
  process.exit(1);
});
