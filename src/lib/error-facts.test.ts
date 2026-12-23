import { expect, it } from "vitest"
import { errorFacts } from "./error-facts"

it("keeps what kind of error it was, never its message (QLT-01)", () => {
  const db = Object.assign(new Error('duplicate key value: Key (email)=(someone@example.com) already exists'), { name: "NeonDbError", code: "23505" })
  const wrapped = Object.assign(new Error("Failed query: insert into notes … params: my secret note", { cause: db }), { digest: "3245663103" })
  expect(errorFacts(wrapped)).toEqual({ name: "NeonDbError", code: "23505", digest: "3245663103" })
  expect(errorFacts(Object.assign(new Error("push 503"), { statusCode: 503 }))).toMatchObject({ code: "503" })
  expect(errorFacts(Object.assign(new Error("x"), { __NEXT_ERROR_CODE: "E870" }))).toMatchObject({ code: "E870" })
})

it("drops anything that could be content", () => {
  const odd = Object.assign(new Error("x"), { name: "Buy milk for Budi", code: "my note text", digest: "NEXT_REDIRECT;/finance?q=salary" })
  expect(errorFacts(odd)).toEqual({ name: "Error", code: "", digest: "" })
  expect(errorFacts("a thrown note")).toEqual({ name: "Error", code: "", digest: "" })
  const loop: { cause?: unknown } = new Error("x")
  loop.cause = loop
  expect(errorFacts(loop).name).toBe("Error")
})
