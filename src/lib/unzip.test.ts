import { gzipSync } from "node:zlib"
import { describe, expect, it } from "vitest"
import { zipStream } from "./export"
import { collect, inflate, openZip, TooLargeError } from "./unzip"

const enc = new TextEncoder()
const dec = new TextDecoder()
const BIG = "abc ".repeat(100_000)

async function zip(files: { name: string; data: Uint8Array; stored?: boolean }[]) {
  const parts: Uint8Array[] = []
  for await (const p of zipStream(files)) parts.push(p)
  return new Uint8Array(Buffer.concat(parts))
}
const sample = () => zip([{ name: "data.json", data: enc.encode('{"a":"☕"}') }, { name: "big.json", data: enc.encode(BIG) }, { name: "photos/é.jpg", data: enc.encode("raw"), stored: true }])
const open = (bytes: Uint8Array) => openZip(new Blob([bytes as BlobPart]))

describe("openZip (AC-29)", () => {
  it("reads what zipStream() writes, packed and stored", async () => {
    const z = await open(await sample())
    expect(dec.decode((await z.read("data.json", 100))!)).toBe('{"a":"☕"}')
    expect(dec.decode((await z.read("big.json", 1_000_000))!)).toBe(BIG)
    expect(dec.decode((await z.read("photos/é.jpg", 100))!)).toBe("raw")
    expect([z.has("data.json"), z.has("other")]).toEqual([true, false])
    expect(await z.read("other", 100)).toBeNull()
  })
  it("refuses a cut-off file, and one that isn't a ZIP", async () => {
    const bytes = await sample()
    await expect(open(bytes.slice(0, -30))).rejects.toThrow()
    await expect(open(bytes.slice(40))).rejects.toThrow() // the start is missing
    await expect(open(enc.encode("hello"))).rejects.toThrow()
    await expect(open(new Uint8Array())).rejects.toThrow()
  })
  it("refuses a damaged entry", async () => {
    const bytes = await sample()
    const at = Buffer.from(bytes).indexOf("raw")
    bytes[at] ^= 1
    await expect((await open(bytes)).read("photos/é.jpg", 100)).rejects.toThrow("Damaged")
  })
  it("stops at the limit, also when the ZIP lies about the size", async () => {
    const bytes = await sample()
    await expect((await open(bytes)).read("big.json", 1000)).rejects.toThrow(TooLargeError)
    // the central directory says 10 bytes
    const cd = Buffer.from(bytes).lastIndexOf("big.json") - 46
    new DataView(bytes.buffer).setUint32(cd + 24, 10, true)
    await expect((await open(bytes)).read("big.json", 1000)).rejects.toThrow(TooLargeError)
  })
})

describe("inflate", () => {
  it("gives up on a small file that unpacks too large", async () => {
    const bomb = gzipSync(new Uint8Array(20_000_000))
    expect(bomb.length).toBeLessThan(50_000)
    await expect(inflate(new Blob([bomb as BlobPart]), "gzip", 1_000_000)).rejects.toThrow(TooLargeError)
    expect((await inflate(new Blob([gzipSync("hi") as BlobPart]), "gzip", 2)).length).toBe(2)
  })
  it("doesn't read a stream to its end when it is over the limit", async () => {
    let pulls = 0
    const endless = new ReadableStream<Uint8Array>({ pull: (c) => (pulls++, c.enqueue(new Uint8Array(1000))) })
    await expect(collect(endless, 5000)).rejects.toThrow(TooLargeError)
    expect(pulls).toBeLessThan(10)
  })
})
