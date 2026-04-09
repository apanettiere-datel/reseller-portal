export const PORTAL_LOGIN_ID_STORAGE_KEY = 'reseller_portal_login_id'
export const PORTAL_LOGIN_ROLE_STORAGE_KEY = 'reseller_portal_login_role'

export type PortalSessionIdentity = {
  loginId: string
  role: string
}

function normalizeValue(value: unknown) {
  return String(value ?? '').trim()
}

export function readPortalSessionIdentity(): PortalSessionIdentity {
  if (typeof window === 'undefined') {
    return { loginId: '', role: '' }
  }

  return {
    loginId: normalizeValue(window.localStorage.getItem(PORTAL_LOGIN_ID_STORAGE_KEY)),
    role: normalizeValue(window.localStorage.getItem(PORTAL_LOGIN_ROLE_STORAGE_KEY)),
  }
}

export function setPortalSessionIdentity(input: { loginId?: string; role?: string }) {
  if (typeof window === 'undefined') return

  const loginId = normalizeValue(input.loginId)
  const role = normalizeValue(input.role)

  if (loginId) {
    window.localStorage.setItem(PORTAL_LOGIN_ID_STORAGE_KEY, loginId)
  } else {
    window.localStorage.removeItem(PORTAL_LOGIN_ID_STORAGE_KEY)
  }

  if (role) {
    window.localStorage.setItem(PORTAL_LOGIN_ROLE_STORAGE_KEY, role)
  } else {
    window.localStorage.removeItem(PORTAL_LOGIN_ROLE_STORAGE_KEY)
  }
}

export function clearPortalSessionIdentity() {
  if (typeof window === 'undefined') return

  window.localStorage.removeItem(PORTAL_LOGIN_ID_STORAGE_KEY)
  window.localStorage.removeItem(PORTAL_LOGIN_ROLE_STORAGE_KEY)
}
