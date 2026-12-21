import * as React from "react"

import { cn } from "@/lib/utils"

interface PageHeaderProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  title: React.ReactNode
  description?: React.ReactNode
  actions?: React.ReactNode
}

function PageHeader({ title, description, actions, className, ...props }: PageHeaderProps) {
  return (
    <header className={cn("mb-4 flex flex-col gap-3 border-b border-[#e1e8e3] pb-4 sm:mb-6 sm:flex-row sm:items-end sm:justify-between sm:gap-4 sm:pb-5 dark:border-slate-800", className)} {...props}>
      <div className="min-w-0">
        <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.035em] text-slate-900 sm:text-3xl lg:text-[2.125rem] dark:text-foreground">{title}</h1>
        {description ? <p className="mt-1.5 max-w-3xl text-sm leading-5 text-slate-600 sm:mt-2 sm:text-[0.9375rem] sm:leading-7 dark:text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  )
}

export { PageHeader }
