import { FileQuestionIcon } from "lucide-react"
import Link from "next/link"
import { EmptyState } from "@/components/empty-state"
import { buttonVariants } from "@/components/ui/button"

export function NotFoundView() {
  return (
    <div className="m-auto w-full max-w-sm rounded-lg bg-surface shadow-card">
      <EmptyState
        icon={FileQuestionIcon}
        title="Page not found"
        text="It may have been moved or deleted. Deleted items stay in Trash for 30 days."
        action={
          <Link href="/" className={buttonVariants({ variant: "soft" })}>
            Go to Today
          </Link>
        }
      />
    </div>
  )
}
