// AC-14: export helpers. A small ZIP writer on Node's zlib needs no library.
import { promisify } from "node:util"
import { deflateRaw } from "node:zlib"

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

export function crc32(bytes: Uint8Array) {
  let c = 0xffffffff
  for (const b of bytes) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

type ZipEntry = { name: string; data: Uint8Array; /** already compressed, like a photo */ stored?: boolean }
const deflate = promisify(deflateRaw)

/** ZIP with UTF-8 names, one entry in memory at a time, so a large export can be streamed. */
export async function* zipStream(files: Iterable<ZipEntry> | AsyncIterable<ZipEntry>, when = new Date()) {
  const time = (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1)
  const date = ((when.getFullYear() - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate()
  const enc = new TextEncoder()
  const central: Uint8Array[] = []
  let count = 0
  let offset = 0
  for await (const f of files) {
    const name = enc.encode(f.name)
    const crc = crc32(f.data)
    const body = f.stored ? f.data : new Uint8Array(await deflate(f.data))
    const method = f.stored ? 0 : 8
    const local = new DataView(new ArrayBuffer(30))
    local.setUint32(0, 0x04034b50, true)
    local.setUint16(4, 20, true)
    local.setUint16(6, 0x0800, true) // UTF-8 names
    local.setUint16(8, method, true)
    local.setUint16(10, time, true)
    local.setUint16(12, date, true)
    local.setUint32(14, crc, true)
    local.setUint32(18, body.length, true)
    local.setUint32(22, f.data.length, true)
    local.setUint16(26, name.length, true)
    yield new Uint8Array(local.buffer)
    yield name
    yield body

    const cd = new DataView(new ArrayBuffer(46))
    cd.setUint32(0, 0x02014b50, true)
    cd.setUint16(4, 20, true)
    cd.setUint16(6, 20, true)
    cd.setUint16(8, 0x0800, true)
    cd.setUint16(10, method, true)
    cd.setUint16(12, time, true)
    cd.setUint16(14, date, true)
    cd.setUint32(16, crc, true)
    cd.setUint32(20, body.length, true)
    cd.setUint32(24, f.data.length, true)
    cd.setUint16(28, name.length, true)
    cd.setUint32(42, offset, true)
    central.push(new Uint8Array(cd.buffer), name)
    offset += 30 + name.length + body.length
    count++
  }
  yield* central
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, count, true)
  end.setUint16(10, count, true)
  end.setUint32(12, central.reduce((s, p) => s + p.length, 0), true)
  end.setUint32(16, offset, true)
  yield new Uint8Array(end.buffer)
}

const EXT: Record<string, string> = { jpeg: "jpg", png: "png", webp: "webp" }
/** A photo kept as a data URL → a file in the ZIP. */
export function photoFile(path: string, dataUrl: string): ZipEntry | null {
  const m = dataUrl.match(/^data:image\/(jpeg|png|webp);base64,(.+)$/)
  return m && { name: `${path}.${EXT[m[1]]}`, data: new Uint8Array(Buffer.from(m[2], "base64")), stored: true }
}

const cell = (v: unknown) => {
  let s = v == null ? "" : v instanceof Date ? v.toISOString() : typeof v === "object" ? JSON.stringify(v) : String(v)
  // a spreadsheet would run text like "=…" as a formula; the leading ' makes it text
  if (/^[=+\-@\t\r]/.test(s) && !/^[+-]?\d+(\.\d+)?$/.test(s)) s = `'${s}`
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** UTF-8 CSV (with BOM so spreadsheet apps detect the encoding); columns from the first row. */
export function toCsv(rows: Record<string, unknown>[]) {
  if (!rows.length) return "﻿"
  const cols = Object.keys(rows[0])
  return "﻿" + [cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\r\n") + "\r\n"
}
