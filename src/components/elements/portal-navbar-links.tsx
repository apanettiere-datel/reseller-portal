'use client'

import { readPortalSessionIdentity } from '@/lib/portal-session'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'

type PortalItem = {
  label: string
  href: string
  tab: 'usage' | 'pricing' | 'sites' | 'training'
}

const portalItems: PortalItem[] = [
  { label: 'Usage Dashboard', href: '/dashboard?tab=usage', tab: 'usage' },
  { label: 'Pricing Calculator', href: '/dashboard?tab=pricing', tab: 'pricing' },
  { label: 'Sites', href: '/dashboard?tab=sites', tab: 'sites' },
  { label: 'Training', href: '/dashboard?tab=training', tab: 'training' },
]

function readActiveTabFromQuery() {
  if (typeof window === 'undefined') return 'usage'
  const params = new URLSearchParams(window.location.search)
  const raw = String(params.get('tab') ?? '').trim().toLowerCase()
  if (raw === 'training') return 'training'
  if (raw === 'pricing') return 'pricing'
  if (raw === 'sites') return 'sites'
  return 'usage'
}

export function PortalNavbarLinks() {
  const pathname = usePathname()
  const [mounted, setMounted] = useState(false)
  const [isLoggedIn, setIsLoggedIn] = useState(false)
  const [activeTab, setActiveTab] = useState('usage')

  useEffect(() => {
    setMounted(true)

    const syncFromSession = () => {
      const identity = readPortalSessionIdentity()
      setIsLoggedIn(Boolean(identity.loginId))
      setActiveTab(readActiveTabFromQuery())
    }

    syncFromSession()
    window.addEventListener('storage', syncFromSession)
    return () => {
      window.removeEventListener('storage', syncFromSession)
    }
  }, [])

  useEffect(() => {
    if (!mounted) return
    const identity = readPortalSessionIdentity()
    setIsLoggedIn(Boolean(identity.loginId))
    setActiveTab(readActiveTabFromQuery())
  }, [mounted, pathname])

  if (!mounted || !isLoggedIn) {
    return null
  }

  const isPortalSectionActive = pathname === '/dashboard' || pathname === '/training'

  return (
    <>
      <div className="group relative hidden xl:block">
        <button
          type="button"
          className={`inline-flex items-center gap-1 text-sm/7 font-semibold transition-colors ${
            isPortalSectionActive ? 'text-[#0e7c86]' : 'text-[#123458] hover:text-[#0e7c86]'
          }`}
        >
          Portal
          <svg viewBox="0 0 20 20" fill="currentColor" className="size-4 text-[#4f6781] transition group-hover:text-[#FF9F01]">
            <path
              fillRule="evenodd"
              d="M5.22 7.22a.75.75 0 0 1 1.06 0L10 10.94l3.72-3.72a.75.75 0 1 1 1.06 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L5.22 8.28a.75.75 0 0 1 0-1.06Z"
              clipRule="evenodd"
            />
          </svg>
        </button>

        <div className="invisible pointer-events-none absolute left-0 top-full z-30 w-[19rem] max-w-[calc(100vw-2rem)] pt-3 opacity-0 transition duration-150 group-hover:visible group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:visible group-focus-within:pointer-events-auto group-focus-within:opacity-100">
          <div className="rounded-[1.5rem] border border-[#d7e4ee] bg-white p-2 shadow-[0_20px_38px_rgb(18_52_88/12%)]">
            <div className="grid gap-1">
              {portalItems.map((item) => {
                const isActive =
                  (pathname === '/dashboard' && activeTab === item.tab) || (item.tab === 'training' && pathname === '/training')
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`rounded-xl px-3 py-2 text-sm/6 font-semibold transition-colors ${
                      isActive ? 'bg-[#f4f8fb] text-[#0e7c86]' : 'text-[#123458] hover:bg-[#f4f8fb] hover:text-[#0e7c86]'
                    }`}
                  >
                    {item.label}
                  </Link>
                )
              })}
            </div>
          </div>
        </div>
      </div>

      <div className="xl:hidden">
        <p className="text-xs font-semibold tracking-wide text-[#0e7c86] uppercase">Portal</p>
        <div className="mt-2 flex flex-col gap-2">
          {portalItems.map((item) => {
            const isActive =
              (pathname === '/dashboard' && activeTab === item.tab) || (item.tab === 'training' && pathname === '/training')
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-lg px-2 py-1 text-base/7 font-semibold transition-colors ${
                  isActive ? 'bg-[#f4f8fb] text-[#0e7c86]' : 'text-[#123458] hover:bg-[#f4f8fb] hover:text-[#0e7c86]'
                }`}
              >
                {item.label}
              </Link>
            )
          })}
        </div>
      </div>
    </>
  )
}
