"use client"

import { REGEXP_ONLY_DIGITS } from "input-otp"
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp"

/** 6 masked PIN boxes; numeric keyboard on phones. onComplete fires once 6 digits are entered. */
export function PinInput({
  value,
  onChange,
  onComplete,
  label,
  error,
  disabled,
  autoFocus = true,
}: {
  value: string
  onChange: (v: string) => void
  onComplete?: (v: string) => void
  label: string
  error?: string
  disabled?: boolean
  autoFocus?: boolean
}) {
  return (
    <div className="flex flex-col items-center gap-3">
      <InputOTP
        maxLength={6}
        pattern={REGEXP_ONLY_DIGITS}
        inputMode="numeric"
        autoComplete="off"
        autoFocus={autoFocus}
        value={value}
        onChange={onChange}
        onComplete={onComplete}
        disabled={disabled}
        aria-label={label}
        aria-invalid={!!error}
        aria-describedby={error ? "pin-error" : undefined}
      >
        <InputOTPGroup key={error} className={error ? "shake" : undefined}>
          {Array.from({ length: 6 }, (_, i) => (
            <InputOTPSlot key={i} index={i} masked aria-invalid={!!error} />
          ))}
        </InputOTPGroup>
      </InputOTP>
      <p id="pin-error" role="alert" className="min-h-5 text-center text-sm text-negative">
        {error}
      </p>
    </div>
  )
}
