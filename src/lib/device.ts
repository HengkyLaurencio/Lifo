/** Label perangkat dari user agent: "Chrome di Android". Cukup untuk daftar perangkat. */
export function deviceLabel(ua: string | null | undefined) {
  if (!ua) return "Perangkat tidak dikenal"
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Firefox\//.test(ua)
      ? "Firefox"
      : /Chrome\//.test(ua)
        ? "Chrome"
        : /Safari\//.test(ua)
          ? "Safari"
          : "Browser"
  const os = /Android/.test(ua)
    ? "Android"
    : /iPhone|iPad|iPod/.test(ua)
      ? "iOS"
      : /Windows/.test(ua)
        ? "Windows"
        : /Mac OS X/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "perangkat lain"
  return `${browser} di ${os}`
}
