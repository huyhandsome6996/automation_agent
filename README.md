# 🤖 DevTeam AI — Multi-Agent Orchestration System

Hệ thống điều phối đa AI agent cho phát triển phần mềm tự động.

## Kiến trúc

```
┌──────────────────────────────────────────────┐
│              NGƯỜI DÙNG (Web UI)            │
└─────────────────┬────────────────────────────┘
                  │ WebSocket
                  ▼
┌──────────────────────────────────────────────┐
│         COORDINATOR HUB (Port 3003)          │
│  TaskRouter │ StateManager │ GitManager      │
└──────────┬──────────────────────┬────────────┘
           │                      │
           ▼                      ▼
┌──────────────────┐   ┌──────────────────────┐
│  LOCAL AGENT     │   │   BROWSER AGENT      │
│ • Z.ai SDK       │   │ • Z.ai SDK           │
│ • Code Generation│   │ • Code Review        │
│ • Test + SelfFix │   │ • Web Research       │
│ • Git Operations │   │ • Qwen (dự phòng)   │
└──────────────────┘   └──────────────────────┘
```

## Workflow

1. **User** nhập yêu cầu qua Web UI
2. **Coordinator** phân tích → tạo sub-tasks (TaskRouter dùng Z.ai)
3. **Local Agent** sinh code, chạy test, tự fix lỗi, git commit
4. **Browser Agent** review code, research tài liệu
5. Kết quả tổng hợp → **Git Push** lên GitHub

## Cài đặt

```bash
# 1. Clone
git clone https://github.com/huyhandsome6996/automation_agent.git
cd devteam-ai

cp .env.example .env

# 2. Cài dependencies
npm install

# 3. Chạy Coordinator (port 3003)
cd packages/coordinator && npm run dev &

# 4. Chạy Local Agent
cd packages/local-agent && npm run dev &

# 5. Chạy Web UI (port 3000)
cd packages/web-ui && npm run dev
```

## Cấu hình (.env)

| Biến | Bắt buộc | Mô tả |
|------|----------|-------|
| `GITHUB_TOKEN` | ✅ | Personal Access Token để push code |
| `ZAI_ENABLED` | ❌ | Bật Z.ai (mặc định: true) |
| `QWEN_API_KEY` | ❌ | API key dự phòng từ DashScope |
| `WORKSPACE_PATH` | ❌ | Thư mục làm việc (mặc định: /tmp/devteam-workspace) |
| `GIT_AUTO_PUSH` | ❌ | Tự động push (mặc định: true) |

## AI Providers

| Provider | Vai trò | Chi phí |
|----------|---------|---------|
| **Z.ai** | Đội trưởng + Backend Dev + Review | Miễn phí (trên platform) |
| **Qwen** | Dự phòng khi Z.ai rate limit | 1M token miễn phí/tháng |

## Tech Stack

- **Coordinator**: Node.js + TypeScript + Socket.io + SQLite + BullMQ
- **Local Agent**: Node.js + Z.ai SDK + simple-git
- **Web UI**: Next.js 16 + React 19 + Tailwind CSS
- **AI**: Z.ai SDK (chính) + Qwen API (dự phòng)
