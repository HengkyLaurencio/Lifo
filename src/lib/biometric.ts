"use client"

import { startAuthentication } from "@simplewebauthn/browser"
import { authClient } from "@/lib/auth-client"
import { deviceLabel } from "@/lib/device"

/** Perangkat punya sidik jari/wajah/Windows Hello? Tanpa dukungan, pilihan tidak ditampilkan. */
export async function biometricSupported() {
  return (
    typeof window !== "undefined" &&
    !!window.PublicKeyCredential &&
    (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(() => false))
  )
}

/** Daftarkan passkey untuk perangkat (sesi) ini. */
export async function enableBiometric() {
  const { error } = await authClient.passkey.addPasskey({ name: deviceLabel(navigator.userAgent) })
  return !error
}

/** Buka kunci dengan biometrik. false = tidak tersedia/dibatalkan → pakai PIN. */
export async function unlockWithBiometric() {
  const res = await fetch("/api/unlock/passkey")
  if (!res.ok) return false
  try {
    const response = await startAuthentication({ optionsJSON: await res.json() })
    const verify = await fetch("/api/unlock/passkey", { method: "POST", body: JSON.stringify(response) })
    return verify.ok
  } catch {
    return false // dibatalkan pengguna atau gagal
  }
}
