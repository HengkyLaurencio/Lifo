import { describe, expect, it } from "vitest"
import { returnPath, unlockHref } from "./return-path"

describe("returnPath (NTF-02): where to go after unlocking", () => {
  it("keeps a page of this app with its query", () => {
    expect(returnPath("/finance/subscriptions")).toBe("/finance/subscriptions")
    expect(returnPath("/?add=task")).toBe("/?add=task")
    expect(returnPath("/todo?view=overdue&_rsc=1a2b")).toBe("/todo?view=overdue")
  })
  it.each([undefined, null, "", "todo", "//evil.test", "/\\evil.test", "/\t/evil.test", "https://evil.test/", "javascript:alert(1)", "/unlock?next=/unlock", "/sign-in", ["/todo"]])(
    "goes to Today for %j",
    (p) => expect(returnPath(p)).toBe("/"),
  )
  it("leaves the unlock address clean when the target is Today", () => {
    expect(unlockHref("/")).toBe("/unlock")
    expect(unlockHref("/?add=task")).toBe("/unlock?next=%2F%3Fadd%3Dtask")
    expect(returnPath(new URL(unlockHref("/notes/1?a=b&c=d"), "http://x").searchParams.get("next"))).toBe("/notes/1?a=b&c=d")
  })
})
