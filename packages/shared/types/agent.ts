/**
 * DevTeam AI - Shared Types: Agent
 */
export type AgentRole = "local" | "browser"
export type AgentCapability = "file_io" | "shell_exec" | "code_gen" | "test_run" | "git_ops" | "web_research" | "code_review" | "screenshot"

export interface AgentStatus {
  id: string
  role: AgentRole
  connected: boolean
  capabilities: AgentCapability[]
  currentTaskId: string | null
  lastHeartbeat: string
  tasksCompleted: number
  tasksFailed: number
}

export interface AgentMessage {
  id: string
  agentId: string
  taskId: string
  type: "result" | "error" | "progress" | "log"
  content: string
  data?: Record<string, unknown>
  timestamp: string
}

export const LOCAL_AGENT_CAPABILITIES: AgentCapability[] = [
  "file_io", "shell_exec", "code_gen", "test_run", "git_ops"
]

export const BROWSER_AGENT_CAPABILITIES: AgentCapability[] = [
  "web_research", "code_review", "screenshot"
]
