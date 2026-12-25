import { describe, expect, it } from "vitest"
import { inflateRawSync } from "node:zlib"
import { photoFile, toCsv, zipStream } from "./export"
import { crc32 } from "./unzip"

const enc = new TextEncoder()
const dec = new TextDecoder()

/** Read entries back by walking the local headers (stored and deflated entries). */
function unzip(bytes: Uint8Array) {
  const v = new DataView(bytes.buffer, bytes.byteOffset)
  const out: Record<string, string> = {}
  let at = 0
  while (v.getUint32(at, true) === 0x04034b50) {
    const size = v.getUint32(at + 18, true)
    const nameLen = v.getUint16(at + 26, true)
    const name = dec.decode(bytes.subarray(at + 30, at + 30 + nameLen))
    const raw = bytes.subarray(at + 30 + nameLen, at + 30 + nameLen + size)
    const data = v.getUint16(at + 8, true) === 8 ? new Uint8Array(inflateRawSync(raw)) : raw
    expect(data.length).toBe(v.getUint32(at + 22, true))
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
  it("writes a ZIP that reads back, compressed and piece by piece (PRF-07)", async () => {
    const files = { "data.json": '{"a":1}', "notes/notes.csv": "id,title\r\n1,Catatan ☕\r\n" }
    const entries = [...Object.entries(files).map(([name, s]) => ({ name, data: enc.encode(s) })), { name: "big.json", data: enc.encode("abc ".repeat(10_000)) }, { name: "p.jpg", data: enc.encode("raw"), stored: true }]
    const parts: Uint8Array[] = []
    for await (const p of zipStream(entries)) parts.push(p)
    const bytes = new Uint8Array(Buffer.concat(parts))
    expect(unzip(bytes)).toEqual({ ...files, "big.json": "abc ".repeat(10_000), "p.jpg": "raw" })
    expect(bytes.length).toBeLessThan(2_000)
  })
  it("turns a stored photo into a file", () => {
    expect(photoFile("photos/receipts/1", "data:image/jpeg;base64,aGk=")).toEqual({ name: "photos/receipts/1.jpg", data: enc.encode("hi"), stored: true })
    expect(photoFile("x", "https://example.test/a.jpg")).toBeNull()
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
