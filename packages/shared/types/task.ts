/**
 * DevTeam AI - Shared Types: Task
 */
export type TaskType = "code" | "research" | "review" | "test" | "git"
export type TaskPriority = 1 | 2 | 3
export type TaskStatus = "queued" | "running" | "done" | "failed" | "cancelled"
export type AgentAssignment = "local" | "browser" | "both"

export interface FileChange {
  filePath: string
  operation: "create" | "update" | "delete"
  content?: string
}

export interface TestReport {
  total: number
  passed: number
  failed: number
  errors: string[]
}

export interface TaskInput {
  userRequest: string
  context: string
  constraints?: string[]
}

export interface TaskOutput {
  files: FileChange[]
  testResults?: TestReport
  commitHash?: string
  summary: string
}

export interface Task {
  id: string
  parentId?: string
  sessionId: string
  type: TaskType
  priority: TaskPriority
  status: TaskStatus
  assignedTo: AgentAssignment
  input: TaskInput
  output?: TaskOutput
  retryCount: number
  createdAt: string
  completedAt?: string
}

export interface CreateTaskRequest {
  input: string
  type?: TaskType
  priority?: TaskPriority
}

export interface SubTaskPlan {
  id: string
  type: TaskType
  assignedTo: AgentAssignment
  description: string
  dependencies: string[]
}
