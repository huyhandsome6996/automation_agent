/**
 * DevTeam AI - Coordinator Hub: Task Router
 * Phân tích ý định người dùng → tạo sub-tasks cho từng agent
 * Sử dụng Z.ai SDK làm "Tech Lead" phân công công việc
 */
import type { TaskType, AgentAssignment, SubTaskPlan } from "../../shared/types/task"
import { v4 as uuid } from "uuid"

export class TaskRouter {
  private zaiEnabled: boolean

  constructor(zaiEnabled: boolean = true) {
    this.zaiEnabled = zaiEnabled
  }

  /**
   * Phân tích user request → danh sách sub-tasks
   * Gọi Z.ai (hoặc dùng heuristics) để phân công
   */
  async planTasks(userRequest: string, sessionId: string): Promise<SubTaskPlan[]> {
    if (this.zaiEnabled) {
      return this.planWithAI(userRequest, sessionId)
    }
    return this.planWithHeuristics(userRequest, sessionId)
  }

  /**
   * Dùng Z.ai SDK để phân tích và phân công task
   */
  private async planWithAI(userRequest: string, _sessionId: string): Promise<SubTaskPlan[]> {
    try {
      const ZAI = (await import("z-ai-web-dev-sdk")).default
      const zai = await ZAI.create()

      const response = await zai.chat.completions.create({
        messages: [
          {
            role: "system",
            content: `You are a Tech Lead in a DevTeam AI system. Analyze the user's request and break it into sub-tasks.
Assign each task to either "local" (for code generation, file I/O, testing, git) or "browser" (for research, code review).
Return ONLY valid JSON array with this structure:
[{
  "id": "subtask-N",
  "type": "code|research|review|test|git",
  "assignedTo": "local|browser",
  "description": "detailed description of what to do",
  "dependencies": ["subtask-X"]
}]
Keep tasks focused and specific. Minimum 3 tasks, maximum 10.`
          },
          {
            role: "user",
            content: userRequest
          }
        ]
      })

      const content = response.choices?.[0]?.message?.content || ""
      const plans = this.extractJSON(content)
      if (Array.isArray(plans) && plans.length > 0) {
        return plans.map((p: Record<string, unknown>) => ({
          id: (p.id as string) || uuid(),
          type: (p.type as TaskType) || "code",
          assignedTo: (p.assignedTo as AgentAssignment) || "local",
          description: (p.description as string) || "",
          dependencies: (p.dependencies as string[]) || [],
        }))
      }
    } catch (error) {
      console.error("TaskRouter AI error:", error)
    }
    // Fallback
    return this.planWithHeuristics(userRequest, _sessionId)
  }

  /**
   * Phân công đơn giản bằng heuristic (khi không có AI)
   */
  private planWithHeuristics(userRequest: string, _sessionId: string): SubTaskPlan[] {
    const tasks: SubTaskPlan[] = []
    const lower = userRequest.toLowerCase()

    // Luôn có task đọc cấu trúc project trước
    tasks.push({
      id: "subtask-1",
      type: "code",
      assignedTo: "local",
      description: "Đọc cấu trúc project hiện tại và báo cáo",
      dependencies: [],
    })

    // Nếu cần research
    if (lower.includes("tìm") || lower.includes("search") || lower.includes("research") || lower.includes("tài liệu")) {
      tasks.push({
        id: "subtask-2",
        type: "research",
        assignedTo: "browser",
        description: `Tìm kiếm tài liệu và best practices cho: ${userRequest}`,
        dependencies: [],
      })
    }

    // Task sinh code chính
    const codeTaskId = `subtask-${tasks.length + 1}`
    tasks.push({
      id: codeTaskId,
      type: "code",
      assignedTo: "local",
      description: `Sinh code cho: ${userRequest}`,
      dependencies: tasks.map(t => t.id),
    })

    // Task chạy test
    const testTaskId = `subtask-${tasks.length + 1}`
    tasks.push({
      id: testTaskId,
      type: "test",
      assignedTo: "local",
      description: "Chạy test và tự fix lỗi nếu có (self-healing loop)",
      dependencies: [codeTaskId],
    })

    // Task review
    const reviewTaskId = `subtask-${tasks.length + 1}`
    tasks.push({
      id: reviewTaskId,
      type: "review",
      assignedTo: "browser",
      description: "Review code quality và security",
      dependencies: [testTaskId],
    })

    // Task apply review feedback
    const fixTaskId = `subtask-${tasks.length + 1}`
    tasks.push({
      id: fixTaskId,
      type: "code",
      assignedTo: "local",
      description: "Apply review feedback nếu cần",
      dependencies: [reviewTaskId],
    })

    // Task git commit
    tasks.push({
      id: `subtask-${tasks.length + 1}`,
      type: "git",
      assignedTo: "local",
      description: `Git commit: feat: ${userRequest.slice(0, 50)}`,
      dependencies: [fixTaskId],
    })

    return tasks
  }

  private extractJSON(text: string): unknown {
    try { return JSON.parse(text.trim()) } catch {}
    const match = text.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/)
    if (match) { try { return JSON.parse(match[1].trim()) } catch {} }
    const start = text.indexOf("[")
    if (start !== -1) {
      let depth = 0
      for (let i = start; i < text.length; i++) {
        if (text[i] === "[" || text[i] === "{") depth++
        else if (text[i] === "]" || text[i] === "}") depth--
        if (depth === 0) { try { return JSON.parse(text.substring(start, i + 1)) } catch { break } }
      }
    }
    return null
  }
}
