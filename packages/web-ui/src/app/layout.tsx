import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "DevTeam AI - Multi-Agent Orchestration",
  description: "Hệ thống điều phối đa AI agent cho phát triển phần mềm tự động",
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  )
}
