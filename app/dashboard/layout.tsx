import { ReactNode } from 'react'
import DashboardNav from '@/components/dashboard/nav'
import DashboardTopBar from '@/components/dashboard/top-bar'
import RoleGuard from '@/components/dashboard/role-guard'

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-[#f6f8f6] lg:flex-row dark:bg-slate-950">
      <a
        href="#dashboard-content"
        className="sr-only z-50 rounded-md bg-white px-4 py-2 text-sm font-semibold text-emerald-900 shadow focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Skip to content
      </a>
      <DashboardNav />
      <main id="dashboard-content" className="min-h-screen min-w-0 flex-1 pb-[calc(4.25rem+env(safe-area-inset-bottom))] lg:pb-0">
        <DashboardTopBar />
        <RoleGuard>{children}</RoleGuard>
      </main>
    </div>
  )
}
