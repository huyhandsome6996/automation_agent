/**
 * DevTeam AI - Coordinator Hub: Git Manager
 * Tự động hóa Git operations: init, add, commit, push
 */
import { simpleGit, SimpleGit } from "simple-git"
import { existsSync } from "fs"

export interface GitConfig {
  workspacePath: string
  githubToken?: string
  githubRepo?: string
  branch?: string
  autoPush?: boolean
}

export class GitManager {
  private git: SimpleGit
  private config: GitConfig

  constructor(config: GitConfig) {
    this.config = config
    this.git = simpleGit(config.workspacePath)
  }

  async init(): Promise<void> {
    if (!existsSync(this.config.workspacePath)) {
      const { mkdirSync } = await import("fs")
      mkdirSync(this.config.workspacePath, { recursive: true })
    }

    try {
      await this.git.status()
    } catch {
      await this.git.init()
      console.log("[GitManager] Initialized new git repo")
    }

    await this.git.addConfig("user.email", "devteam-ai@automation.local", false, "local")
    await this.git.addConfig("user.name", "DevTeam AI Agent", false, "local")
  }

  async addAll(): Promise<void> {
    await this.git.add(".")
  }

  async addFiles(files: string[]): Promise<void> {
    for (const file of files) {
      await this.git.add(file)
    }
  }

  async commit(message: string): Promise<string | null> {
    try {
      const result = await this.git.commit(message)
      return result.commit || null
    } catch {
      // Nothing to commit
      return null
    }
  }

  async push(): Promise<boolean> {
    if (!this.config.githubToken || !this.config.githubRepo) {
      console.log("[GitManager] No GitHub token/repo configured, skipping push")
      return false
    }

    try {
      const branch = this.config.branch || "main"
      await this.git.branch(["-M", branch])

      // Set remote URL with token
      const repoUrl = `https://${this.config.githubToken}@${this.config.githubRepo.replace("https://", "")}`
      try {
        await this.git.remote([])
        await this.git.remote(["set-url", "origin", repoUrl])
      } catch {
        await this.git.remote(["add", "origin", repoUrl])
      }

      await this.git.push(["-u", "origin", branch, "--force"])
      console.log("[GitManager] Pushed to GitHub successfully")
      return true
    } catch (error) {
      console.error("[GitManager] Push failed:", error)
      return false
    }
  }

  async getLog(count: number = 10): Promise<string[]> {
    try {
      const log = await this.git.log(["--oneline", `-${count}`])
      return log.all.map(l => `${l.hash.slice(0, 7)} ${l.message}`)
    } catch {
      return []
    }
  }

  async getStatus(): Promise<string> {
    try {
      const status = await this.git.status()
      return `Branch: ${status.current}\nModified: ${status.modified.length}\nCreated: ${status.created.length}\nDeleted: ${status.deleted.length}`
    } catch {
      return "Not a git repository"
    }
  }

  async commitAndPush(message: string): Promise<{ commitHash: string | null; pushed: boolean }> {
    await this.addAll()
    const commitHash = await this.commit(message)
    const pushed = this.config.autoPush ? await this.push() : false
    return { commitHash, pushed }
  }
}
