import { describe, expect, it } from "vitest"
import { crc32, toCsv, zip } from "./export"

const enc = new TextEncoder()
const dec = new TextDecoder()

/** Read entries back by walking the local headers (stored entries only). */
function unzip(bytes: Uint8Array) {
  const v = new DataView(bytes.buffer, bytes.byteOffset)
  const out: Record<string, string> = {}
  let at = 0
  while (v.getUint32(at, true) === 0x04034b50) {
    const size = v.getUint32(at + 18, true)
    const nameLen = v.getUint16(at + 26, true)
    const name = dec.decode(bytes.subarray(at + 30, at + 30 + nameLen))
    const data = bytes.subarray(at + 30 + nameLen, at + 30 + nameLen + size)
    expect(crc32(data)).toBe(v.getUint32(at + 14, true))
    out[name] = dec.decode(data)
    at += 30 + nameLen + size
  }
  expect(v.getUint32(bytes.length - 22, true)).toBe(0x06054b50)
  expect(v.getUint16(bytes.length - 12, true)).toBe(Object.keys(out).length)
  return out
}

describe("export", () => {
  it("computes the standard CRC-32", () => {
    expect(crc32(enc.encode("123456789"))).toBe(0xcbf43926)
  })
  it("writes a ZIP that reads back", () => {
    const files = { "data.json": '{"a":1}', "notes/notes.csv": "id,title\r\n1,Catatan ☕\r\n" }
    const bytes = zip(Object.entries(files).map(([name, s]) => ({ name, data: enc.encode(s) })))
    expect(unzip(bytes)).toEqual(files)
  })
  it("writes UTF-8 CSV with quoting", () => {
    const csv = toCsv([
      { id: 1, title: 'Say "hi", then\nleave', at: new Date("2026-12-08T00:00:00Z"), tags: ["a"], note: null },
    ])
    expect(csv).toBe('﻿id,title,at,tags,note\r\n1,"Say ""hi"", then\nleave",2026-12-08T00:00:00.000Z,"[""a""]",\r\n')
    expect(toCsv([])).toBe("﻿")
  })
  it("keeps text from running as a formula in a spreadsheet, and numbers as numbers (SEC-05)", () => {
    const row = (v: unknown) => toCsv([{ v }]).split("\r\n")[1]
    expect(row("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)")
    expect(row("@SUM(A1)")).toBe("'@SUM(A1)")
    expect(row("+cmd|x")).toBe("'+cmd|x")
    expect(row("- milk")).toBe("'- milk")
    expect(row("\t=1")).toBe("'\t=1")
    expect(row(-25000)).toBe("-25000")
    expect(row("-25000")).toBe("-25000")
    expect(row("Lunch")).toBe("Lunch")
  })
})
