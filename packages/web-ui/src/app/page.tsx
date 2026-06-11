'use client'

import { useEffect, useState, useRef, useCallback } from 'react'
import { io, Socket } from 'socket.io-client'

// ═══════════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════════

interface LogEntry { timestamp: string; phase: string; message: string; level: 'info' | 'warn' | 'error' | 'success' }
interface SubTaskPlan { id: string; type: string; assignedTo: string; description: string; dependencies: string[] }
interface AgentInfo { id: string; role: string; connected: boolean; currentTaskId: string | null; tasksCompleted: number }

// ═══════════════════════════════════════════════
// MAIN DASHBOARD
// ═══════════════════════════════════════════════

export default function Dashboard() {
  const socketRef = useRef<Socket | null>(null)
  const [connected, setConnected] = useState(false)
  const [logs, setLogs] = useState<LogEntry[]>([])
  const [input, setInput] = useState('')
  const [running, setRunning] = useState(false)
  const [subtasks, setSubtasks] = useState<SubTaskPlan[]>([])
  const [agents, setAgents] = useState<AgentInfo[]>([])
  const logRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const s = io('http://localhost:3003', { path: '/', transports: ['websocket', 'polling'], reconnection: true, reconnectionAttempts: 10, reconnectionDelay: 2000 })
    s.on('connect', () => setConnected(true))
    s.on('disconnect', () => setConnected(false))
    s.on('log', (entry: LogEntry) => setLogs(prev => [...prev.slice(-300), entry]))
    s.on('task:created', (data: { subtasks: SubTaskPlan[] }) => { setSubtasks(data.subtasks); setRunning(true) })
    s.on('task:completed', () => setRunning(false))
    s.on('task:failed', () => setRunning(false))
    s.on('agent:status', (data: { agents: AgentInfo[] }) => setAgents(data.agents))
    s.emit('ui:connect')
    socketRef.current = s
    return () => { s.disconnect() }
  }, [])

  useEffect(() => { if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight }, [logs])

  const submitTask = useCallback(() => {
    if (!socketRef.current || !input.trim()) return
    setLogs([]); setSubtasks([])
    socketRef.current.emit('task:create', { input: input.trim() })
    setInput('')
  }, [input])

  const levelColor = (l: string) => l === 'success' ? 'text-emerald-400' : l === 'error' ? 'text-red-400' : l === 'warn' ? 'text-amber-400' : 'text-zinc-200'
  const typeBadge = (t: string) => { const colors: Record<string, string> = { code: 'bg-blue-500/20 text-blue-400', test: 'bg-amber-500/20 text-amber-400', review: 'bg-purple-500/20 text-purple-400', git: 'bg-emerald-500/20 text-emerald-400', research: 'bg-cyan-500/20 text-cyan-400' }; return colors[t] || 'bg-zinc-500/20 text-zinc-400' }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      {/* Header */}
      <header className="border-b border-zinc-800 bg-zinc-900/80 backdrop-blur sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-emerald-500 flex items-center justify-center text-white font-bold">DT</div>
            <div>
              <h1 className="text-lg font-bold">DevTeam AI</h1>
              <p className="text-xs text-zinc-400">Multi-Agent Orchestration</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className={`text-xs px-2 py-1 rounded ${connected ? 'bg-emerald-500/20 text-emerald-400' : 'bg-red-500/20 text-red-400'}`}>
              {connected ? '● Connected' : '○ Disconnected'}
            </span>
            {agents.map(a => (
              <span key={a.id} className="text-xs px-2 py-1 rounded bg-blue-500/20 text-blue-400">
                {a.role}: {a.tasksCompleted} done
              </span>
            ))}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-6 space-y-6">
        {/* Input */}
        <div className="flex gap-3">
          <input
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && submitTask()}
            placeholder="Nhập yêu cầu... VD: Viết API login JWT với unit test"
            disabled={running}
            className="flex-1 px-4 py-3 bg-zinc-900 border border-zinc-700 rounded-lg text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <button
            onClick={submitTask}
            disabled={running || !connected || !input.trim()}
            className="px-6 py-3 bg-emerald-500 text-white rounded-lg font-medium disabled:opacity-40 hover:bg-emerald-600 transition"
          >
            {running ? 'Running...' : 'Chạy'}
          </button>
        </div>

        <div className="grid lg:grid-cols-3 gap-6">
          {/* Sub-tasks Panel */}
          <div className="lg:col-span-1 space-y-4">
            <div className="bg-zinc-900 rounded-lg border border-zinc-800 p-4">
              <h2 className="text-sm font-semibold text-zinc-300 mb-3">📋 Sub-tasks ({subtasks.length})</h2>
              {subtasks.length === 0 ? (
                <p className="text-xs text-zinc-500">Chưa có task. Nhập yêu cầu để bắt đầu.</p>
              ) : (
                <div className="space-y-2">
                  {subtasks.map(st => (
                    <div key={st.id} className="p-2 rounded bg-zinc-800/50 border border-zinc-700/50">
                      <div className="flex items-center gap-2 mb-1">
                        <span className={`text-[10px] px-1.5 py-0.5 rounded ${typeBadge(st.type)}`}>{st.type}</span>
                        <span className="text-[10px] text-zinc-500">{st.assignedTo}</span>
                      </div>
                      <p className="text-xs text-zinc-300">{st.description}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Agents */}
            <div className="bg-zinc-900 rounded-lg border border-zinc-800 p-4">
              <h2 className="text-sm font-semibold text-zinc-300 mb-3">🤖 Agents</h2>
              {agents.length === 0 ? (
                <p className="text-xs text-zinc-500">Chờ agent kết nối...</p>
              ) : (
                <div className="space-y-2">
                  {agents.map(a => (
                    <div key={a.id} className="flex items-center justify-between text-xs">
                      <span className="text-zinc-300">{a.role}</span>
                      <span className="text-emerald-400">{a.tasksCompleted} done</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Console */}
          <div className="lg:col-span-2">
            <div className="bg-zinc-900 rounded-lg border border-zinc-800">
              <div className="flex items-center justify-between px-4 py-2 border-b border-zinc-800">
                <h2 className="text-sm font-semibold text-zinc-300">💻 Console</h2>
                <button onClick={() => setLogs([])} className="text-xs text-zinc-500 hover:text-zinc-300">Xoá</button>
              </div>
              <div ref={logRef} className="p-4 h-[500px] overflow-y-auto font-mono text-xs space-y-1">
                {logs.length === 0 ? (
                  <p className="text-zinc-600">Chờ lệnh...</p>
                ) : (
                  logs.map((log, i) => (
                    <div key={i} className="flex items-start gap-2">
                      <span className="text-zinc-600 shrink-0">[{log.timestamp}]</span>
                      <span className="text-zinc-500 shrink-0">[{log.phase}]</span>
                      <span className={levelColor(log.level)}>{log.message}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="border-t border-zinc-800 mt-8 py-4 text-center text-xs text-zinc-600">
        DevTeam AI v1.0 — Z.ai + Qwen + Git Automation
      </footer>
    </div>
  )
}
