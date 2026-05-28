import { getApiUrl } from './public-api'

type DemoIntakeInput = {
  firstName: string
  lastName: string
  company: string
  email: string
  country?: string
  phoneNumber?: string
  preferredDate: string
  preferredTime: string
  timezone: string
  message?: string
  ipAddress: string
}

export async function processDemoIntake(input: DemoIntakeInput) {
  const response = await fetch(getApiUrl('/api/demo-request'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(input),
  })

  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new Error(body.error || 'Failed to send request.')
  }
}
