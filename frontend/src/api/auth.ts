import { apiRequest } from './client'
import { isNotAuthenticated } from './errors'
import type { Me, User } from './types'

export async function login(username: string, password: string): Promise<{ user: User }> {
  return apiRequest('/auth/login/', { method: 'POST', body: { username, password } })
}

export async function logout(): Promise<void> {
  return apiRequest('/auth/logout/', { method: 'POST' })
}

/** The signed-in user, or null when nobody is signed in. */
export async function getMe(): Promise<Me | null> {
  try {
    return await apiRequest<Me>('/auth/me/')
  } catch (error) {
    if (isNotAuthenticated(error)) return null
    throw error
  }
}
