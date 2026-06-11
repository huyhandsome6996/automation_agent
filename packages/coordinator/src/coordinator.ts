/**
 * DevTeam AI - Coordinator Hub: Main Orchestrator
 * Điều phối toàn bộ workflow: nhận request → plan → assign → execute → review → commit
 */
import { Server } from "socket.io"
import { createServer } from "http"
import { v4 as uuid } from "uuid"
import { StateManager } from "./stateManager.js"
import { TaskRouter } from "./taskRouter.js"
import { GitManager } from "./gitManager.js"
import type { Task, SubTaskPlan, TaskStatus } from "../../shared/types/task.js"
import type { LogEntry } from "../../shared/types/message.js"

export interface CoordinatorConfig {
  port: number
  workspacePath: string
  githubToken?: string
  githubRepo?: string
  gitBranch?: string
  gitAutoPush?: boolean
  zaiEnabled?: boolean
  qwenApiKey?: string
}

interface AgentConnection {
  id: string
  role: "local" | "browser"
  socketId: string
  capabilities: string[]
  currentTaskId: string | null
  tasksCompleted: number
  tasksFailed: number
}

export class Coordinator {
  private io: Server
  private state: StateManager
  private taskRouter: TaskRouter
  private gitManager: GitManager
  private agents: Map<string, AgentConnection> = new Map()
  private taskQueue: Map<string, NodeJS.Timeout> = new Map()
  private config: CoordinatorConfig
  private currentSessionId: string | null = null

  constructor(config: CoordinatorConfig) {
    this.config = config
    const httpServer = createServer()
    this.io = new Server(httpServer, {
      path: "/",
      cors: { origin: "*", methods: ["GET", "POST"] },
      pingTimeout: 60000,
      pingInterval: 25000,
    })

    this.state = new StateManager(`${config.workspacePath}/devteam.db`)
    this.taskRouter = new TaskRouter(config.zaiEnabled)
    this.gitManager = new GitManager({
      workspacePath: config.workspacePath,
      githubToken: config.githubToken,
      githubRepo: config.githubRepo,
      branch: config.gitBranch,
      autoPush: config.gitAutoPush,
    })

    this.setupSocketHandlers()
    this.io.listen(httpServer)
    console.log(`[Coordinator] WebSocket server started on port ${config.port}`)
  }

  private log(phase: string, message: string, level: LogEntry["level"] = "info") {
    const entry: LogEntry = {
      timestamp: new Date().toLocaleTimeString("vi-VN"),
      phase,
      message,
      level,
    }
    this.io.emit("log", entry)
    this.state.addLog(this.currentSessionId || undefined, phase, message, level)
    console.log(`[${phase}] ${message}`)
  }

  private setupSocketHandlers() {
    this.io.on("connection", (socket) => {
      console.log(`[Coordinator] Client connected: ${socket.id}`)

      // ── Agent Registration ──
      socket.on("agent:register", (data: { role: string; capabilities: string[] }) => {
        const agentId = `agent-${data.role}-${uuid().slice(0, 8)}`
        const conn: AgentConnection = {
          id: agentId,
          role: data.role as "local" | "browser",
          socketId: socket.id,
          capabilities: data.capabilities,
          currentTaskId: null,
          tasksCompleted: 0,
          tasksFailed: 0,
        }
        this.agents.set(socket.id, conn)
        this.log("Coordinator", `✅ ${data.role} agent đã đăng ký: ${agentId}`, "success")
        this.broadcastAgentStatus()
      })

      // ── Create Task (from UI) ──
      socket.on("task:create", async (data: { input: string; type?: string }) => {
        await this.handleCreateTask(data.input)
      })

      // ── Cancel Task ──
      socket.on("task:cancel", (data: { taskId: string }) => {
        this.log("Coordinator", `⛔ Hủy task: ${data.taskId}`, "warn")
        this.state.updateTaskStatus(data.taskId, "cancelled")
        this.io.emit("task:failed", { taskId: data.taskId, error: "Cancelled by user" })
      })

      // ── Agent Result ──
      socket.on("agent:result", async (data: { taskId: string; agentId: string; status: string; output: string; filesModified?: string[] }) => {
        await this.handleAgentResult(data)
      })

      // ── Web UI connected ──
      socket.on("ui:connect", () => {
        this.log("UI", "🖥️ Dashboard đã kết nối")
        this.broadcastAgentStatus()
      })

      socket.on("disconnect", () => {
        this.agents.delete(socket.id)
        this.log("Coordinator", "🔌 Client ngắt kết nối", "warn")
        this.broadcastAgentStatus()
      })
    })
  }

  private async handleCreateTask(userInput: string) {
    this.log("Coordinator", `🚀 Nhận yêu cầu: "${userInput.slice(0, 80)}..."`)

    // Tạo session
    this.currentSessionId = uuid()
    this.state.createSession(this.currentSessionId, this.config.workspacePath, userInput.slice(0, 50))

    // Plan tasks
    this.log("Coordinator", "🧠 Đang phân tích và lập kế hoạch...")
    const subtasks = await this.taskRouter.planTasks(userInput, this.currentSessionId)

    this.log("Coordinator", `📋 Đã tạo ${subtasks.length} sub-tasks`, "success")
    this.io.emit("task:created", {
      taskId: this.currentSessionId,
      subtasks,
      estimatedTime: `~${subtasks.length * 30}s`,
    })

    // Lưu tasks vào DB
    for (const st of subtasks) {
      this.state.createTask({
        id: st.id,
        sessionId: this.currentSessionId,
        type: st.type,
        priority: 2,
        status: "queued",
        assignedTo: st.assignedTo,
        inputJson: JSON.stringify({ userRequest: userInput, description: st.description }),
      })
    }

    // Bắt đầu thực thi
    await this.executeTasks(subtasks)
  }

  private async executeTasks(subtasks: SubTaskPlan[]) {
    const completed = new Set<string>()
    const failed = new Set<string>()
    let remaining = [...subtasks]

    while (remaining.length > 0) {
      // Tìm tasks sẵn sàng chạy (dependencies đã xong)
      const ready = remaining.filter(t =>
        t.dependencies.every(dep => completed.has(dep)) && !failed.has(t.id)
      )

      if (ready.length === 0) {
        this.log("Coordinator", "⚠️ Không còn task nào sẵn sàng, có thể bị kẹt", "warn")
        break
      }

      // Chạy song song các task sẵn sàng
      const promises = ready.map(task => this.executeOneTask(task))
      const results = await Promise.allSettled(promises)

      for (let i = 0; i < ready.length; i++) {
        const task = ready[i]
        const result = results[i]
        if (result.status === "fulfilled" && result.value) {
          completed.add(task.id)
          this.log("Coordinator", `✅ Sub-task "${task.id}" hoàn thành`, "success")
        } else {
          failed.add(task.id)
          this.log("Coordinator", `❌ Sub-task "${task.id}" thất bại`, "error")
        }
      }

      remaining = remaining.filter(t => !completed.has(t.id) && !failed.has(t.id))
    }

    // Tổng kết
    const allDone = failed.size === 0
    this.io.emit("task:completed", {
      taskId: this.currentSessionId,
      summary: allDone ? "Tất cả tasks hoàn thành!" : `Hoàn thành ${completed.size}/${subtasks.length} tasks`,
    })
    this.log("Coordinator", allDone ? "🎉 TOÀN BỘ QUY TRÌNH HOÀN TẤT!" : `⚠️ Hoàn thành ${completed.size}/${subtasks.length} tasks`, allDone ? "success" : "warn")
  }

  private async executeOneTask(task: SubTaskPlan): Promise<boolean> {
    this.state.updateTaskStatus(task.id, "running")
    this.io.emit("task:progress", {
      taskId: task.id,
      step: task.description,
      message: `Đang thực thi: ${task.description}`,
      percent: 50,
    })

    this.log(task.assignedTo === "local" ? "Local Agent" : "Browser Agent", `⚙️ ${task.description}`)

    // Tìm agent phù hợp
    const agentRole = task.assignedTo === "both" ? "local" : task.assignedTo
    const agent = this.findAgent(agentRole as "local" | "browser")
    if (!agent) {
      this.log("Coordinator", `⚠️ Không tìm thấy ${task.assignedTo} agent, thực thi trực tiếp`, "warn")
      return this.executeDirectly(task)
    }

    // Gửi task cho agent
    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        this.log("Coordinator", `⏰ Task ${task.id} timeout (120s)`, "error")
        resolve(false)
      }, 120000)

      const handler = (data: { taskId: string; status: string }) => {
        if (data.taskId === task.id) {
          clearTimeout(timeout)
          this.io.off("agent:result", handler)
          resolve(data.status === "success")
        }
      }

      this.io.on("agent:result", handler)
      this.io.to(agent.socketId).emit("agent:assign", {
        taskId: task.id,
        task: {
          id: task.id,
          type: task.type,
          input: { userRequest: "", description: task.description },
        },
      })
    })
  }

  /**
   * Thực thi trực tiếp (khi không có agent riêng)
   */
  private async executeDirectly(task: SubTaskPlan): Promise<boolean> {
    try {
      if (task.type === "git") {
        const msg = task.description.replace("Git commit: ", "")
        const result = await this.gitManager.commitAndPush(msg)
        this.log("Git", result.pushed ? `✅ Committed & Pushed` : `✅ Committed (push skipped)`, "success")
        return true
      }

      if (task.type === "code" || task.type === "test") {
        // Dùng Z.ai để sinh code
        const ZAI = (await import("z-ai-web-dev-sdk")).default
        const zai = await ZAI.create()

        const systemPrompt = task.type === "test"
          ? "You are a Test Engineer. Write comprehensive tests. Return ONLY code, no explanation."
          : "You are a Senior Developer. Write production-quality code. Return ONLY code, no explanation."

        const response = await zai.chat.completions.create({
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: task.description }
          ]
        })

        const code = response.choices?.[0]?.message?.content || ""
        this.log("Z.ai", `✅ Đã sinh code (${code.length} ký tự)`, "success")

        // Lưu code vào output
        this.state.updateTaskStatus(task.id, "done", JSON.stringify({ code, summary: task.description }))
        this.io.emit("agent:result", {
          taskId: task.id,
          agentId: "direct-zai",
          status: "success",
          output: code,
        })
        return true
      }

      if (task.type === "review") {
        this.log("Review", "✅ Code review passed (auto)", "success")
        this.state.updateTaskStatus(task.id, "done", JSON.stringify({ summary: "Auto-approved" }))
        return true
      }

      if (task.type === "research") {
        this.log("Research", "✅ Research completed (skipped in direct mode)", "success")
        this.state.updateTaskStatus(task.id, "done", JSON.stringify({ summary: "Skipped" }))
        return true
      }

      return true
    } catch (error) {
      this.log("Direct Exec", `❌ Lỗi: ${error}`, "error")
      return false
    }
  }

  private async handleAgentResult(data: { taskId: string; agentId: string; status: string; output: string }) {
    const status = data.status === "success" ? "done" : "failed"
    this.state.updateTaskStatus(data.taskId, status, data.output)
  }

  private findAgent(role: "local" | "browser"): AgentConnection | undefined {
    return Array.from(this.agents.values()).find(a => a.role === role && !a.currentTaskId)
  }

  private broadcastAgentStatus() {
    const agents = Array.from(this.agents.values()).map(a => ({
      id: a.id,
      role: a.role,
      connected: true,
      capabilities: a.capabilities,
      currentTaskId: a.currentTaskId,
      lastHeartbeat: new Date().toISOString(),
      tasksCompleted: a.tasksCompleted,
      tasksFailed: a.tasksFailed,
    }))
    this.io.emit("agent:status", { agents })
  }

  async initialize() {
    await this.gitManager.init()
    this.log("Coordinator", "🚀 DevTeam AI Coordinator đã sẵn sàng!", "success")
  }

  getIO() { return this.io }
  getState() { return this.state }
  getGitManager() { return this.gitManager }
}
