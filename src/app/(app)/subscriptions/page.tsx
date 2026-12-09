import { redirect } from "next/navigation"

// Subscriptions moved into Finance (FN-13); old links and installed shortcuts still work.
export default function OldSubscriptionsPage() {
  redirect("/finance/subscriptions")
}
