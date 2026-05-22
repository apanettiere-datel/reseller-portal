'use client'

import { Button } from '@/components/elements/button'
import { getApiUrl } from '@/lib/public-api'
import { setPortalSessionIdentity } from '@/lib/portal-session'
import { useRouter, useSearchParams } from 'next/navigation'
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react'

function getDefaultPostLoginPath() {
  const configured = String(process.env.NEXT_PUBLIC_AUTH_POST_LOGIN_REDIRECT_PATH ?? '').trim()
  if (!configured) return '/dashboard'
  if (configured.startsWith('/')) return configured
  return `/${configured}`
}

const OTP_LENGTH = 6
const RESEND_COOLDOWN_SECONDS = 60

export function LoginSection() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const defaultPostLoginPath = getDefaultPostLoginPath()

  const [step, setStep] = useState<'email' | 'code'>('email')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState<string[]>(Array(OTP_LENGTH).fill(''))
  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [resendIn, setResendIn] = useState(0)
  const digitRefs = useRef<(HTMLInputElement | null)[]>([])

  useEffect(() => {
    if (resendIn <= 0) return
    const timer = setInterval(() => setResendIn((s) => (s > 0 ? s - 1 : 0)), 1000)
    return () => clearInterval(timer)
  }, [resendIn])

  const focusDigit = useCallback((index: number) => {
    setTimeout(() => digitRefs.current[index]?.focus(), 50)
  }, [])

  async function handleSendCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return

    const trimmed = email.trim().toLowerCase()
    if (!trimmed || !trimmed.includes('@')) {
      setErrorMessage('Please enter a valid email address.')
      return
    }

    setSubmitting(true)
    setErrorMessage(null)

    try {
      const response = await fetch(getApiUrl('/api/auth/send-code'), {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmed }),
      })

      if (!response.ok) {
        const payload = await response.json().catch(() => null)
        throw new Error(payload?.error || 'Unable to send code right now.')
      }

      setStep('code')
      setCode(Array(OTP_LENGTH).fill(''))
      setResendIn(RESEND_COOLDOWN_SECONDS)
      focusDigit(0)
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to send code right now.')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleVerifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return

    const joined = code.join('')
    if (joined.length !== OTP_LENGTH) {
      setErrorMessage('Enter all six digits.')
      return
    }

    setSubmitting(true)
    setErrorMessage(null)

    try {
      const response = await fetch(getApiUrl('/api/auth/verify-code'), {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim().toLowerCase(), code: joined }),
      })

      const payload = await response.json().catch(() => null)

      if (!response.ok) {
        throw new Error(payload?.error || 'Verification failed.')
      }

      if (payload?.ok) {
        setPortalSessionIdentity({
          loginId: email.trim().toLowerCase(),
          role: payload.role,
        })
      }

      const nextPath = String(searchParams.get('next') ?? '').trim()
      const redirectTarget = nextPath.startsWith('/') ? nextPath : defaultPostLoginPath
      router.push(redirectTarget)
      router.refresh()
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Verification failed.')
    } finally {
      setSubmitting(false)
    }
  }

  function handleDigitChange(index: number, value: string) {
    const digit = value.replace(/\D/g, '').slice(-1)
    setCode((prev) => {
      const next = [...prev]
      next[index] = digit
      return next
    })
    if (digit && index < OTP_LENGTH - 1) {
      focusDigit(index + 1)
    }
  }

  function handleDigitKeyDown(index: number, key: string) {
    if (key === 'Backspace' && !code[index] && index > 0) {
      focusDigit(index - 1)
    }
    if (key === 'ArrowLeft' && index > 0) focusDigit(index - 1)
    if (key === 'ArrowRight' && index < OTP_LENGTH - 1) focusDigit(index + 1)
  }

  function handlePaste(event: React.ClipboardEvent) {
    const text = event.clipboardData?.getData('text') ?? ''
    const digits = text.replace(/\D/g, '').slice(0, OTP_LENGTH).split('')
    if (digits.length) {
      event.preventDefault()
      const next = Array(OTP_LENGTH).fill('')
      digits.forEach((d, i) => (next[i] = d))
      setCode(next)
      focusDigit(Math.min(digits.length, OTP_LENGTH - 1))
    }
  }

  async function handleResend() {
    if (resendIn > 0) return
    setCode(Array(OTP_LENGTH).fill(''))
    setErrorMessage(null)
    setResendIn(RESEND_COOLDOWN_SECONDS)

    try {
      await fetch(getApiUrl('/api/auth/send-code'), {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      })
    } catch {
      // Rate-limited or error — silently handled, user can try again after cooldown
    }

    focusDigit(0)
  }

  return (
    <section className="relative isolate px-6 py-12 sm:py-16 lg:px-8">
      <div className="mx-auto max-w-5xl rounded-[var(--radius-card)] border border-[#d7e4ee] bg-white/96 p-6 shadow-[0_24px_56px_rgb(18_52_88/10%)] sm:p-10">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-bold uppercase tracking-[0.11em] text-[#0e7c86]">Reseller Portal</p>
          <h1 className="mt-2 text-4xl font-semibold tracking-tight text-balance text-[#015596] sm:text-5xl">
            {step === 'email' ? 'Sign in to your portal' : 'Check your inbox'}
          </h1>
          <p className="mt-2 text-lg/8 text-[#4f6781]">
            {step === 'email'
              ? "We'll email you a 6-digit code. No passwords to manage."
              : <>We sent a 6-digit code to <strong className="font-semibold text-[#0b1b2b]">{email}</strong></>}
          </p>
        </div>

        {errorMessage && (
          <div className="mx-auto mt-8 max-w-xl rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm/6 text-red-800">
            {errorMessage}
          </div>
        )}

        {step === 'email' && (
          <form onSubmit={handleSendCode} className="mx-auto mt-10 max-w-xl space-y-6">
            <div>
              <label htmlFor="email" className="block text-sm/6 font-semibold text-[#0b1b2b]">
                Work email
              </label>
              <div className="mt-2.5">
                <input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@company.com"
                  required
                  autoFocus
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); setErrorMessage(null) }}
                  className="block w-full rounded-xl bg-white px-3.5 py-2 text-base text-[#0b1b2b] outline-1 -outline-offset-1 outline-[#d7e4ee] placeholder:text-[#4f6781] focus:outline-2 focus:-outline-offset-2 focus:outline-[#0e7c86]"
                />
              </div>
            </div>

            <Button type="submit" size="lg" className="w-full" disabled={submitting}>
              {submitting ? 'Sending code...' : 'Send code'}
            </Button>

            <p className="text-center text-xs text-[#6f8197]">
              Single sign-on via email &middot; sessions expire after 1 hour
            </p>
          </form>
        )}

        {step === 'code' && (
          <form onSubmit={handleVerifyCode} className="mx-auto mt-10 max-w-xl space-y-6">
            <div className="flex justify-center gap-3">
              {code.map((digit, i) => (
                <input
                  key={i}
                  ref={(el) => { digitRefs.current[i] = el }}
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={1}
                  value={digit}
                  onChange={(e) => handleDigitChange(i, e.target.value)}
                  onKeyDown={(e) => handleDigitKeyDown(i, e.key)}
                  onPaste={handlePaste}
                  className="h-14 w-12 rounded-xl border border-[#d7e4ee] bg-white text-center text-2xl font-semibold text-[#0b1b2b] outline-none focus:border-[#0e7c86] focus:ring-2 focus:ring-[#0e7c86]/30 sm:h-16 sm:w-14"
                />
              ))}
            </div>

            <Button type="submit" size="lg" className="w-full" disabled={submitting}>
              {submitting ? 'Verifying...' : 'Verify and sign in'}
            </Button>

            <div className="flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() => { setStep('email'); setCode(Array(OTP_LENGTH).fill('')); setErrorMessage(null) }}
                className="text-[#4f6781] hover:text-[#015596] underline-offset-2 hover:underline"
              >
                &larr; Use a different email
              </button>
              <button
                type="button"
                onClick={handleResend}
                disabled={resendIn > 0}
                className="text-[#4f6781] hover:text-[#015596] underline-offset-2 hover:underline disabled:opacity-50 disabled:no-underline disabled:cursor-default"
              >
                {resendIn > 0 ? `Resend code in ${resendIn}s` : 'Resend code'}
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  )
}
