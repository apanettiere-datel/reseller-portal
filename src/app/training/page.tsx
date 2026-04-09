import Link from 'next/link'

import { Container } from '@/components/elements/container'

export default function Page() {
  return (
    <section className="relative isolate py-12 sm:py-16">
      <Container>
        <div className="mx-auto max-w-4xl rounded-[var(--radius-card)] border border-[#d7e4ee] bg-white/96 p-8 text-center shadow-[0_24px_56px_rgb(18_52_88/10%)] sm:p-10">
          <p className="text-xs font-semibold tracking-[0.12em] text-[#0e7c86] uppercase">Training</p>
          <h1 className="mt-2 text-4xl font-semibold tracking-tight text-[#015596] sm:text-5xl">Coming Soon</h1>
          <p className="mt-4 text-base/7 text-[#4f6781]">
            We are preparing reseller training content. For now, pricing references are available under the Pricing Calculator tab.
          </p>
          <div className="mt-6">
            <Link
              href="/dashboard?tab=pricing"
              className="inline-flex items-center justify-center rounded-full border border-[#0e7c86] bg-[#0e7c86] px-5 py-2 text-sm font-semibold text-white transition hover:border-[#0b6670] hover:bg-[#0b6670]"
            >
              Open Pricing Calculator
            </Link>
          </div>
        </div>
      </Container>
    </section>
  )
}
