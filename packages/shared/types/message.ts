/**
 * DevTeam AI - Shared Types: WebSocket Messages
 */
import type { Task, SubTaskPlan } from "./task"
import type { AgentStatus, AgentMessage } from "./agent"

// Client → Server
export interface ClientToServerEvents {
  "task:create": (data: { input: string; type?: string }) => void
  "task:cancel": (data: { taskId: string }) => void
  "agent:register": (data: { role: string; capabilities: string[] }) => void
  "agent:heartbeat": (data: { agentId: string }) => void
  "agent:result": (data: AgentMessage) => void
}

// Server → Client
export interface ServerToClientEvents {
  "task:created": (data: { taskId: string; subtasks: SubTaskPlan[]; estimatedTime: string }) => void
  "task:progress": (data: { taskId: string; step: string; message: string; percent: number }) => void
  "task:completed": (data: { taskId: string; summary: string; commitHash?: string }) => void
  "task:failed": (data: { taskId: string; error: string; retryIn?: number }) => void
  "agent:assign": (data: { taskId: string; task: Task }) => void
  "agent:status": (data: { agents: AgentStatus[] }) => void
  "log": (data: LogEntry) => void
  "error": (data: { code: string; message: string }) => void
}

export interface LogEntry {
  timestamp: string
  phase: string
  message: string
  level: "info" | "warn" | "error" | "success"
}

// REST API Types
export interface ApiResponse<T = unknown> {
  success: boolean
  data?: T
  error?: string
}
