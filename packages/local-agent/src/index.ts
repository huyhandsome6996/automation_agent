/**
 * DevTeam AI - Local Agent
 * Agent chạy local: sinh code, chạy test, thực thi lệnh, git operations
 * Kết nối Coordinator qua WebSocket, dùng Z.ai SDK cho code generation
 */
import "dotenv/config"
import { io, Socket } from "socket.io-client"
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs"
import { join } from "path"
import { exec } from "child_process"
import { promisify } from "util"

const execAsync = promisify(exec)

class LocalAgent {
  private socket: Socket | null = null
  private agentId: string = ""
  private workspacePath: string
  private maxRetry: number = 3

  constructor() {
    this.workspacePath = process.env.WORKSPACE_PATH || "/tmp/devteam-workspace"
    if (!existsSync(this.workspacePath)) {
      mkdirSync(this.workspacePath, { recursive: true })
    }
  }

  async connect(coordinatorUrl: string) {
    this.socket = io(coordinatorUrl, {
      path: "/",
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 2000,
    })

    this.socket.on("connect", () => {
      console.log("[LocalAgent] ✅ Connected to Coordinator")
      this.agentId = `local-${Date.now()}`
      this.socket!.emit("agent:register", {
        role: "local",
        capabilities: ["file_io", "shell_exec", "code_gen", "test_run", "git_ops"],
      })
    })

    this.socket.on("disconnect", () => {
      console.log("[LocalAgent] ❌ Disconnected from Coordinator")
    })

    this.socket.on("agent:assign", async (data: { taskId: string; task: Record<string, unknown> }) => {
      console.log(`[LocalAgent] 📋 Received task: ${data.taskId}`)
      await this.handleTask(data.taskId, data.task)
    })
  }

  private async handleTask(taskId: string, task: Record<string, unknown>) {
    const taskType = task.type as string
    const description = (task.input as Record<string, string>)?.description || (task.input as Record<string, string>)?.userRequest || ""

    try {
      let result: { status: string; output: string; filesModified?: string[] }

      switch (taskType) {
        case "code":
          result = await this.generateCode(description)
          break
        case "test":
          result = await this.runTests(taskId, description)
          break
        case "git":
          result = await this.gitOperations(description)
          break
        default:
          result = { status: "success", output: `Task type "${taskType}" executed` }
      }

      this.socket?.emit("agent:result", {
        taskId,
        agentId: this.agentId,
        ...result,
      })
    } catch (error) {
      console.error(`[LocalAgent] Task ${taskId} failed:`, error)
      this.socket?.emit("agent:result", {
        taskId,
        agentId: this.agentId,
        status: "error",
        output: String(error),
      })
    }
  }

  /**
   * Sinh code bằng Z.ai SDK
   */
  private async generateCode(description: string): Promise<{ status: string; output: string; filesModified: string[] }> {
    try {
      const ZAI = (await import("z-ai-web-dev-sdk")).default
      const zai = await ZAI.create()

      const response = await zai.chat.completions.create({
        messages: [
          {
            role: "system",
            content: `You are a Senior Backend Developer in a DevTeam AI system.
Generate production-quality code based on the task description.
Return ONLY the code, no markdown fences, no explanation.
If multiple files are needed, separate them with a comment: // === FILE: filename ===`
          },
          { role: "user", content: description }
        ]
      })

      const code = response.choices?.[0]?.message?.content || ""

      // Lưu file
      const filesModified = this.saveGeneratedCode(code)

      return { status: "success", output: code, filesModified }
    } catch (error) {
      return { status: "error", output: `Code generation failed: ${error}` }
    }
  }

  /**
   * Chạy test với self-healing loop
   */
  private async runTests(taskId: string, description: string): Promise<{ status: string; output: string }> {
    let retryCount = 0

    while (retryCount < this.maxRetry) {
      try {
        const { stdout, stderr } = await execAsync("npm test", {
          cwd: this.workspacePath,
          timeout: 60000,
        })

        return {
          status: "success",
          output: `Tests passed!\n${stdout}`,
        }
      } catch (error) {
        retryCount++
        console.log(`[LocalAgent] Test failed, retry ${retryCount}/${this.maxRetry}`)

        if (retryCount < this.maxRetry) {
          // Self-healing: Dùng AI fix lỗi
          const testError = String(error)
          const fixResult = await this.fixTestFailure(testError, description)
          if (!fixResult) break
        } else {
          return {
            status: "error",
            output: `Tests failed after ${this.maxRetry} retries:\n${String(error)}`,
          }
        }
      }
    }

    return { status: "error", output: "Self-healing failed, needs human review" }
  }

  /**
   * Tự fix lỗi test bằng AI
   */
  private async fixTestFailure(error: string, _context: string): Promise<boolean> {
    try {
      const ZAI = (await import("z-ai-web-dev-sdk")).default
      const zai = await ZAI.create()

      const response = await zai.chat.completions.create({
        messages: [
          {
            role: "system",
            content: "You are a debugging expert. Fix the failing test. Return ONLY the fixed code."
          },
          {
            role: "user",
            content: `The test failed with this error:\n\n${error}\n\nFix the code.`
          }
        ]
      })

      const fixedCode = response.choices?.[0]?.message?.content || ""
      if (fixedCode) {
        this.saveGeneratedCode(fixedCode)
        return true
      }
      return false
    } catch {
      return false
    }
  }

  /**
   * Git operations
   */
  private async gitOperations(description: string): Promise<{ status: string; output: string }> {
    try {
      // Extract commit message from description
      const commitMsg = description.replace("Git commit: ", "").replace("git commit: ", "") || "auto: update code"

      await execAsync("git add .", { cwd: this.workspacePath })
      await execAsync(`git commit -m "${commitMsg}"`, { cwd: this.workspacePath })

      return { status: "success", output: `Committed: ${commitMsg}` }
    } catch (error) {
      return { status: "error", output: `Git operation failed: ${error}` }
    }
  }

  /**
   * Lưu code sinh ra vào workspace
   */
  private saveGeneratedCode(code: string): string[] {
    const files: string[] = []

    // Tách nhiều file nếu có marker // === FILE: filename ===
    const filePattern = /\/\/\s*===\s*FILE:\s*(.+?)\s*===/g
    const parts = code.split(filePattern)

    if (parts.length > 1) {
      // Multi-file
      for (let i = 1; i < parts.length; i += 2) {
        const filename = parts[i].trim()
        const content = parts[i + 1]?.trim() || ""
        const filePath = join(this.workspacePath, filename)
        writeFileSync(filePath, content, "utf-8")
        files.push(filename)
      }
    } else {
      // Single file - mặc định lưu thành main file
      const filePath = join(this.workspacePath, "generated_code.py")
      writeFileSync(filePath, code, "utf-8")
      files.push("generated_code.py")
    }

    return files
  }
}

// ── Start Agent ──
const coordinatorUrl = process.env.COORDINATOR_URL || "http://localhost:3003"
const agent = new LocalAgent()
agent.connect(coordinatorUrl)

console.log(`[LocalAgent] 🤖 Connecting to Coordinator at ${coordinatorUrl}...`)

process.on("SIGTERM", () => { process.exit(0) })
process.on("SIGINT", () => { process.exit(0) })
