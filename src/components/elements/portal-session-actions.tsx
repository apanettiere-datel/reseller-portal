'use client'

import { ButtonLink, SoftButtonLink } from '@/components/elements/button'
import { LogoutNavButton } from '@/components/elements/logout-nav-button'
import { readPortalSessionIdentity } from '@/lib/portal-session'
import { usePathname } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'

export function PortalSessionActions() {
  const pathname = usePathname()
  const [mounted, setMounted] = useState(false)
  const [loginId, setLoginId] = useState('')
  const [role, setRole] = useState('')

  useEffect(() => {
    setMounted(true)
    const identity = readPortalSessionIdentity()
    setLoginId(identity.loginId)
    setRole(identity.role)

    const handleStorage = () => {
      const latest = readPortalSessionIdentity()
      setLoginId(latest.loginId)
      setRole(latest.role)
    }

    window.addEventListener('storage', handleStorage)
    return () => {
      window.removeEventListener('storage', handleStorage)
    }
  }, [])

  useEffect(() => {
    const identity = readPortalSessionIdentity()
    setLoginId(identity.loginId)
    setRole(identity.role)
  }, [pathname])

  const isLoggedIn = mounted && Boolean(loginId)
  const roleLabel = useMemo(() => {
    const normalizedRole = role.trim().toLowerCase()
    if (!normalizedRole) return ''
    return normalizedRole
  }, [role])
  if (!isLoggedIn) {
    return (
      <>
        <ButtonLink href="/login" color="light" className="hidden xl:inline-flex">
          Portal Login
        </ButtonLink>
        <SoftButtonLink href="/schedule-demo" className="hidden xl:inline-flex">
          Request demo
        </SoftButtonLink>
      </>
    )
  }

  return (
    <>
      <div className="hidden xl:flex items-center gap-2 rounded-full border border-[#d7e4ee] bg-[#f8fbfe] px-3 py-1.5 text-xs text-[#123458]">
        <span className="font-semibold">Portal ID:</span>
        <span>{loginId}</span>
        {roleLabel ? <span className="rounded-full bg-[#e8f1fb] px-2 py-0.5 text-[11px] font-semibold uppercase">{roleLabel}</span> : null}
      </div>

      <LogoutNavButton className="hidden xl:inline-flex" />
    </>
  )
}
