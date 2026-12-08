"use client"

import { startAuthentication } from "@simplewebauthn/browser"
import { authClient } from "@/lib/auth-client"
import { deviceLabel } from "@/lib/device"

/** Does the device have fingerprint/face/Windows Hello? Without support the option is hidden. */
export async function biometricSupported() {
  return (
    typeof window !== "undefined" &&
    !!window.PublicKeyCredential &&
    (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(() => false))
  )
}

/** Register a passkey for this device (session). */
export async function enableBiometric() {
  const { error } = await authClient.passkey.addPasskey({ name: deviceLabel(navigator.userAgent) })
  return !error
}

/** Unlock with biometrics. false = unavailable/cancelled → use the PIN. */
export async function unlockWithBiometric() {
  const res = await fetch("/api/unlock/passkey")
  if (!res.ok) return false
  try {
    const response = await startAuthentication({ optionsJSON: await res.json() })
    const verify = await fetch("/api/unlock/passkey", { method: "POST", body: JSON.stringify(response) })
    return verify.ok
  } catch {
    return false // cancelled by the user or failed
  }
}
