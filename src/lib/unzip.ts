// AC-29: reads an export back in the browser, piece by piece, so photos stay on disk until they are sent. No imports: it goes in the client bundle.

/** Vercel accepts 4.5 MB per request; the rest is room for the form around it. */
export const MAX_BACKUP_GZIP = 4_400_000
/** data.json unpacked, here and on the server. */
export const MAX_BACKUP_JSON = 40_000_000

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

export class TooLargeError extends Error {}

/** A whole stream in memory, given up as soon as it passes `max` bytes: a small file can unpack to gigabytes. */
export async function collect(stream: ReadableStream<Uint8Array>, max: number) {
  const reader = stream.getReader()
  const parts: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    size += value.length
    if (size > max) {
      void reader.cancel().catch(() => {})
      throw new TooLargeError("Too large")
    }
    parts.push(value)
  }
  const out = new Uint8Array(size)
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

/** The bytes of a gzip or ZIP entry, unpacked. */
export const inflate = (packed: Blob, format: "gzip" | "deflate-raw", max: number) =>
  collect(packed.stream().pipeThrough(new DecompressionStream(format) as ReadableWritablePair<Uint8Array, Uint8Array>), max)

type Entry = { method: number; crc: number; packed: number; size: number; offset: number }

const view = async (file: Blob, from: number, to: number) => {
  if (from < 0 || to > file.size || from > to) throw new Error("Cut-off ZIP")
  return new DataView(await file.slice(from, to).arrayBuffer())
}

/** The entries of a ZIP by name, from its central directory. Throws when it isn't one, or is cut off. */
// shortcut: no ZIP64 (over 4 GB or 65,535 files); add it when an export gets that large
export async function openZip(file: Blob) {
  // the end record is 22 bytes, with a comment of up to 64 KB behind it
  const tail = await view(file, Math.max(0, file.size - 22 - 0xffff), file.size)
  let end = tail.byteLength - 22
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0) throw new Error("Not a ZIP")
  const count = tail.getUint16(end + 10, true)
  const start = tail.getUint32(end + 16, true)
  const cd = await view(file, start, start + tail.getUint32(end + 12, true))
  const entries = new Map<string, Entry>()
  for (let i = 0, at = 0; i < count; i++) {
    if (cd.getUint32(at, true) !== 0x02014b50) throw new Error("Broken ZIP")
    const nameLength = cd.getUint16(at + 28, true)
    entries.set(new TextDecoder().decode(new Uint8Array(cd.buffer, at + 46, nameLength)), {
      method: cd.getUint16(at + 10, true),
      crc: cd.getUint32(at + 16, true),
      packed: cd.getUint32(at + 20, true),
      size: cd.getUint32(at + 24, true),
      offset: cd.getUint32(at + 42, true),
    })
    at += 46 + nameLength + cd.getUint16(at + 30, true) + cd.getUint16(at + 32, true)
  }
  return {
    has: (name: string) => entries.has(name),
    /** The unpacked bytes, checked against the size and checksum in the ZIP; null when there is no such file. */
    async read(name: string, max: number) {
      const e = entries.get(name)
      if (!e) return null
      if (e.size > max) throw new TooLargeError("Too large")
      const local = await view(file, e.offset, e.offset + 30)
      if (local.getUint32(0, true) !== 0x04034b50) throw new Error("Broken ZIP")
      const from = e.offset + 30 + local.getUint16(26, true) + local.getUint16(28, true)
      if (from + e.packed > file.size) throw new Error("Cut-off ZIP")
      const packed = file.slice(from, from + e.packed)
      if (e.method !== 0 && e.method !== 8) throw new Error("Unknown compression")
      // never more than the ZIP itself says
      const bytes = e.method === 8 ? await inflate(packed, "deflate-raw", e.size) : new Uint8Array(await packed.arrayBuffer())
      if (bytes.length !== e.size || crc32(bytes) !== e.crc) throw new Error("Damaged file")
      return bytes
    },
  }
}
export type Zip = Awaited<ReturnType<typeof openZip>>
