import { beforeEach, describe, expect, it, vi } from "vitest"
import { GeminiError } from "./gemini"

const m = vi.hoisted(() => ({ settings: vi.fn(), key: vi.fn(), count: vi.fn(), generate: vi.fn() }))
vi.mock("../settings", () => ({ getSettings: m.settings }))
vi.mock("./key", () => ({ apiKey: m.key, countRequest: m.count }))
vi.mock("./gemini", async (real) => ({ ...(await real<typeof import("./gemini")>()), generate: m.generate }))
const { aiParse } = await import("./parse")

const answer = (text: string) => m.generate.mockResolvedValue({ role: "model", parts: [{ text }] })

describe("aiParse (AI-08)", () => {
  beforeEach(() => {
    vi.resetAllMocks()
    m.settings.mockResolvedValue({ aiEnabled: true, timezone: "Asia/Jakarta" })
    m.key.mockResolvedValue("k")
  })
  it("sends nothing while the Assistant is off or has no key", async () => {
    m.settings.mockResolvedValueOnce({ aiEnabled: false, timezone: "Asia/Jakarta" })
    expect(await aiParse("u", "makan 25rb")).toBe("off")
    m.key.mockResolvedValueOnce(null)
    expect(await aiParse("u", "makan 25rb")).toBe("off")
    expect(m.generate).not.toHaveBeenCalled()
  })
  it("returns checked fields and counts the request", async () => {
    answer('{"kind":"transaction","title":"makan","amount":25000}')
    expect(await aiParse("u", "makan 25rb")).toEqual({ kind: "transaction", title: "makan", amount: 25000, income: false, date: null, time: null })
    expect(m.count).toHaveBeenCalledOnce()
  })
  it("gives nothing for a bad answer, and stops at the key's limit", async () => {
    answer("not json")
    expect(await aiParse("u", "x")).toBeNull()
    answer('{"kind":"transaction","amount":-5}')
    expect(await aiParse("u", "x")).toBeNull()
    m.generate.mockRejectedValue(new GeminiError("other", "timeout"))
    expect(await aiParse("u", "x")).toBeNull()
    m.generate.mockRejectedValue(new GeminiError("limit", "429"))
    expect(await aiParse("u", "x")).toBe("off")
  })
})
