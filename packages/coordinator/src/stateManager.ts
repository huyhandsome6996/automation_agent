/**
 * DevTeam AI - Coordinator Hub: State Manager
 * Quản lý SQLite database cho sessions, tasks, agent memory, file changes
 */
import Database from "better-sqlite3"
import { mkdirSync, existsSync } from "fs"
import { dirname } from "path"

export class StateManager {
  private db: Database.Database

  constructor(dbPath: string = ":memory:") {
    if (dbPath !== ":memory:") {
      const dir = dirname(dbPath)
      if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
    }
    this.db = new Database(dbPath)
    this.db.pragma("journal_mode = WAL")
    this.initSchema()
  }

  private initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        created_at TEXT DEFAULT (datetime('now')),
        project_path TEXT NOT NULL,
        title TEXT,
        status TEXT DEFAULT 'active'
      );

      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        session_id TEXT REFERENCES sessions(id),
        parent_id TEXT,
        type TEXT NOT NULL,
        priority INTEGER DEFAULT 2,
        status TEXT DEFAULT 'queued',
        assigned_to TEXT NOT NULL,
        input_json TEXT NOT NULL,
        output_json TEXT,
        retry_count INTEGER DEFAULT 0,
        created_at TEXT DEFAULT (datetime('now')),
        completed_at TEXT
      );

      CREATE TABLE IF NOT EXISTS agent_memory (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        agent_id TEXT NOT NULL,
        key TEXT NOT NULL,
        value TEXT NOT NULL,
        session_id TEXT,
        created_at TEXT DEFAULT (datetime('now')),
        UNIQUE(agent_id, key)
      );

      CREATE TABLE IF NOT EXISTS file_changes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        task_id TEXT REFERENCES tasks(id),
        file_path TEXT NOT NULL,
        operation TEXT NOT NULL,
        content_before TEXT,
        content_after TEXT,
        created_at TEXT DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT,
        phase TEXT NOT NULL,
        message TEXT NOT NULL,
        level TEXT DEFAULT 'info',
        timestamp TEXT DEFAULT (datetime('now'))
      );
    `)
  }

  // ── Session Operations ──
  createSession(id: string, projectPath: string, title?: string) {
    return this.db.prepare(
      "INSERT INTO sessions (id, project_path, title) VALUES (?, ?, ?)"
    ).run(id, projectPath, title || null)
  }

  getSession(id: string) {
    return this.db.prepare("SELECT * FROM sessions WHERE id = ?").get(id) as Record<string, unknown> | undefined
  }

  // ── Task Operations ──
  createTask(task: {
    id: string; sessionId: string; parentId?: string; type: string;
    priority: number; status: string; assignedTo: string; inputJson: string;
  }) {
    return this.db.prepare(
      `INSERT INTO tasks (id, session_id, parent_id, type, priority, status, assigned_to, input_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(task.id, task.sessionId, task.parentId || null, task.type, task.priority, task.status, task.assignedTo, task.inputJson)
  }

  updateTaskStatus(id: string, status: string, outputJson?: string) {
    if (outputJson) {
      return this.db.prepare(
        "UPDATE tasks SET status = ?, output_json = ?, completed_at = datetime('now') WHERE id = ?"
      ).run(status, outputJson, id)
    }
    return this.db.prepare("UPDATE tasks SET status = ? WHERE id = ?").run(status, id)
  }

  incrementRetry(id: string) {
    return this.db.prepare(
      "UPDATE tasks SET retry_count = retry_count + 1, status = 'queued' WHERE id = ?"
    ).run(id)
  }

  getTask(id: string) {
    return this.db.prepare("SELECT * FROM tasks WHERE id = ?").get(id) as Record<string, unknown> | undefined
  }

  getTasksBySession(sessionId: string) {
    return this.db.prepare("SELECT * FROM tasks WHERE session_id = ? ORDER BY created_at").all(sessionId) as Record<string, unknown>[]
  }

  getTasksByStatus(status: string) {
    return this.db.prepare("SELECT * FROM tasks WHERE status = ? ORDER BY priority, created_at").all(status) as Record<string, unknown>[]
  }

  // ── Agent Memory ──
  setMemory(agentId: string, key: string, value: string, sessionId?: string) {
    return this.db.prepare(
      `INSERT OR REPLACE INTO agent_memory (agent_id, key, value, session_id) VALUES (?, ?, ?, ?)`
    ).run(agentId, key, value, sessionId || null)
  }

  getMemory(agentId: string, key: string) {
    const row = this.db.prepare(
      "SELECT value FROM agent_memory WHERE agent_id = ? AND key = ?"
    ).get(agentId, key) as { value: string } | undefined
    return row?.value
  }

  // ── File Changes ──
  recordFileChange(taskId: string, filePath: string, operation: string, contentBefore?: string, contentAfter?: string) {
    return this.db.prepare(
      `INSERT INTO file_changes (task_id, file_path, operation, content_before, content_after) VALUES (?, ?, ?, ?, ?)`
    ).run(taskId, filePath, operation, contentBefore || null, contentAfter || null)
  }

  // ── Logging ──
  addLog(sessionId: string | undefined, phase: string, message: string, level: string = "info") {
    return this.db.prepare(
      "INSERT INTO logs (session_id, phase, message, level) VALUES (?, ?, ?, ?)"
    ).run(sessionId || null, phase, message, level)
  }

  getLogs(sessionId?: string, limit: number = 100) {
    if (sessionId) {
      return this.db.prepare(
        "SELECT * FROM logs WHERE session_id = ? ORDER BY timestamp DESC LIMIT ?"
      ).all(sessionId, limit) as Record<string, unknown>[]
    }
    return this.db.prepare(
      "SELECT * FROM logs ORDER BY timestamp DESC LIMIT ?"
    ).all(limit) as Record<string, unknown>[]
  }

  close() {
    this.db.close()
  }
}
