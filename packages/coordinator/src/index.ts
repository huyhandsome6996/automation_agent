/**
 * DevTeam AI - Coordinator Hub: Entry Point
 * Khởi tạo Coordinator và chạy WebSocket server
 */
import "dotenv/config"
import { Coordinator } from "./coordinator.js"

const config = {
  port: parseInt(process.env.WS_PORT || "3003"),
  workspacePath: process.env.WORKSPACE_PATH || "/tmp/devteam-workspace",
  githubToken: process.env.GITHUB_TOKEN,
  githubRepo: process.env.GITHUB_REPO,
  gitBranch: process.env.GIT_BRANCH || "main",
  gitAutoPush: process.env.GIT_AUTO_PUSH === "true",
  zaiEnabled: process.env.ZAI_ENABLED !== "false",
  qwenApiKey: process.env.QWEN_API_KEY,
}

async function main() {
  console.log("╔══════════════════════════════════════════════╗")
  console.log("║     DevTeam AI - Coordinator Hub v1.0        ║")
  console.log("╚══════════════════════════════════════════════╝")
  console.log(`  Port:          ${config.port}`)
  console.log(`  Workspace:     ${config.workspacePath}`)
  console.log(`  Z.ai Enabled:  ${config.zaiEnabled}`)
  console.log(`  Auto Push:     ${config.gitAutoPush}`)
  console.log("")

  const coordinator = new Coordinator(config)
  await coordinator.initialize()
}

main().catch(console.error)

process.on("SIGTERM", () => { process.exit(0) })
process.on("SIGINT", () => { process.exit(0) })
