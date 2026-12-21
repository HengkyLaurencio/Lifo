import { FinanceMenu } from "./finance-nav"

/** Finance's sections beside the page; on phones they are tabs in the page header. */
export default function FinanceLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col md:grid md:grid-cols-[200px_minmax(0,1fr)] md:gap-x-6 lg:gap-x-8">
      <FinanceMenu />
      <div className="flex min-w-0 flex-1 flex-col gap-4">{children}</div>
    </div>
  )
}
