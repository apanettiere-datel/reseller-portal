import { getApiUrl } from './public-api'

type ContactIntakeInput = {
  team: 'sales' | 'support'
  firstName: string
  lastName: string
  company: string
  email: string
  phone?: string
  message: string
  ipAddress: string
}

export async function processContactIntake(input: ContactIntakeInput) {
  const response = await fetch(getApiUrl('/api/contact'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(input),
  })

  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new Error(body.error || 'Failed to send message.')
  }
}
