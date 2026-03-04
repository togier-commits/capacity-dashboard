/**
 * TANDA API Client
 * Handles authentication and API calls to TANDA workforce management system.
 */

import type { Env } from '../types'
import type {
  TandaUser,
  TandaShift,
  TandaLeave,
  TandaDepartment,
  TandaSchedule,
} from './types'

const DEFAULT_TANDA_URL = 'https://my.workforce.com/api/v2'
const MAX_RETRIES = 3
const INITIAL_BACKOFF_MS = 1000
const MAX_BACKOFF_MS = 10000

export class TandaClient {
  private baseUrl: string
  private accessToken: string

  constructor(env: Env) {
    this.baseUrl = env.TANDA_API_URL || DEFAULT_TANDA_URL
    this.accessToken = env.TANDA_ACCESS_TOKEN || ''

    if (!this.accessToken) {
      throw new Error('TANDA_ACCESS_TOKEN is required')
    }
  }

  private getBackoffDelay(attempt: number): number {
    const exponentialDelay = Math.min(
      INITIAL_BACKOFF_MS * Math.pow(2, attempt),
      MAX_BACKOFF_MS
    )
    return Math.floor(Math.random() * exponentialDelay)
  }

  private isRetryableError(error: unknown, status?: number): boolean {
    if (status !== undefined) {
      if (status === 429 || (status >= 500 && status < 600)) {
        return true
      }
    }
    if (error instanceof Error) {
      return (
        error.name === 'AbortError' ||
        error.message.includes('network') ||
        error.message.includes('timeout') ||
        error.message.includes('ECONNREFUSED')
      )
    }
    return false
  }

  private async request<T>(
    endpoint: string,
    params?: Record<string, string | number | boolean>
  ): Promise<T> {
    const url = new URL(`${this.baseUrl}${endpoint}`)

    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
          url.searchParams.append(key, String(value))
        }
      })
    }

    let lastError: Error | null = null
    let lastStatus: number | undefined

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 30000)

      try {
        const response = await fetch(url.toString(), {
          method: 'GET',
          headers: {
            Authorization: `bearer ${this.accessToken}`,
            'Content-Type': 'application/json',
          },
          signal: controller.signal,
        })

        clearTimeout(timeoutId)

        if (!response.ok) {
          const errorText = await response.text()
          lastStatus = response.status
          lastError = new Error(
            `TANDA API error (${response.status}): ${errorText}`
          )

          if (response.status >= 400 && response.status < 500 && response.status !== 429) {
            throw lastError
          }

          if (attempt < MAX_RETRIES && this.isRetryableError(lastError, response.status)) {
            const delay = this.getBackoffDelay(attempt)
            console.warn(
              `[TANDA] Retry ${attempt + 1}/${MAX_RETRIES} after ${delay}ms for ${endpoint}`
            )
            await new Promise(resolve => setTimeout(resolve, delay))
            continue
          }

          throw lastError
        }

        return response.json()
      } catch (error) {
        clearTimeout(timeoutId)

        if (error instanceof Error && error.name === 'AbortError') {
          lastError = new Error(`TANDA API request timeout after 30s: ${endpoint}`)
        } else if (error instanceof Error) {
          lastError = error
        } else {
          lastError = new Error(String(error))
        }

        if (attempt < MAX_RETRIES && this.isRetryableError(lastError, lastStatus)) {
          const delay = this.getBackoffDelay(attempt)
          console.warn(
            `[TANDA] Retry ${attempt + 1}/${MAX_RETRIES} after ${delay}ms for ${endpoint}`
          )
          await new Promise(resolve => setTimeout(resolve, delay))
          continue
        }

        throw lastError
      }
    }

    throw lastError || new Error('Request failed after retries')
  }

  async testConnection(): Promise<{ success: boolean; message: string }> {
    try {
      await this.request<TandaUser>('/users/me')
      return { success: true, message: 'TANDA API connection successful' }
    } catch (error) {
      return {
        success: false,
        message: error instanceof Error ? error.message : 'Unknown error',
      }
    }
  }

  async getUsers(): Promise<TandaUser[]> {
    return this.request<TandaUser[]>('/users')
  }

  async getUser(userId: number): Promise<TandaUser> {
    return this.request<TandaUser>(`/users/${userId}`)
  }

  async getDepartments(): Promise<TandaDepartment[]> {
    return this.request<TandaDepartment[]>('/departments')
  }

  async getDepartment(departmentId: number): Promise<TandaDepartment> {
    return this.request<TandaDepartment>(`/departments/${departmentId}`)
  }

  async getShifts(from: string, to: string, userIds?: number[]): Promise<TandaShift[]> {
    const params: Record<string, string | number | boolean> = { from, to }
    if (userIds && userIds.length > 0) {
      params.user_ids = userIds.join(',')
    }
    return this.request<TandaShift[]>('/shifts', params)
  }

  async getLeave(from: string, to: string, userIds?: number[]): Promise<TandaLeave[]> {
    const params: Record<string, string | number | boolean> = { from, to }
    if (userIds && userIds.length > 0) {
      params.user_ids = userIds.join(',')
    }
    return this.request<TandaLeave[]>('/leave', params)
  }

  async getSchedules(from: string, to: string, userIds?: number[]): Promise<TandaSchedule[]> {
    const params: Record<string, string | number | boolean> = { from, to }
    if (userIds && userIds.length > 0) {
      params.user_ids = userIds.join(',')
    }
    return this.request<TandaSchedule[]>('/schedules', params)
  }
}

export function createTandaClient(env: Env): TandaClient | null {
  if (!env.TANDA_ACCESS_TOKEN) {
    return null
  }
  try {
    return new TandaClient(env)
  } catch (error) {
    console.error('[TANDA] Failed to create client:', error)
    return null
  }
}
