import { DashboardHomeSection } from '../../components/sections/dashboard-home-section'
import { Suspense } from 'react'

export default function Page() {
  return (
    <Suspense fallback={<div className="px-6 py-12 sm:py-16 lg:px-8" />}>
      <DashboardHomeSection />
    </Suspense>
  )
}
