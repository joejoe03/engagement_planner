import { apiRequest } from './client'
import type { ConnectWhatsAppInput, WhatsAppSession } from './types'

/** The signed-in admin's own WhatsApp number. The session key is sent once and never read back. */
export function getWhatsAppSession(): Promise<WhatsAppSession> {
  return apiRequest('/whatsapp/session/')
}

export function connectWhatsApp(input: ConnectWhatsAppInput): Promise<WhatsAppSession> {
  return apiRequest('/whatsapp/session/', { method: 'PUT', body: input })
}

export function disconnectWhatsApp(): Promise<void> {
  return apiRequest('/whatsapp/session/', { method: 'DELETE' })
}
