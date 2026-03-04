/**
 * Salesforce API Client
 * Handles OAuth authentication and SOQL queries
 */

import type { Env } from '../types'
import type { SalesforceAuthResponse, SalesforceQueryResponse, DailyCaseCounts } from './types'

const DEFAULT_LOGIN_URL = 'https://login.salesforce.com'
const API_VERSION = 'v62.0'

export class SalesforceClient {
  private env: Env
  private accessToken: string | null = null
  private instanceUrl: string | null = null

  constructor(env: Env) {
    this.env = env
  }

  private async authenticate(): Promise<void> {
    if (this.accessToken && this.instanceUrl) {
      return
    }

    const loginUrl = this.env.SF_LOGIN_URL || DEFAULT_LOGIN_URL
    const tokenUrl = `${loginUrl}/services/oauth2/token`

    const params = new URLSearchParams({
      grant_type: 'password',
      client_id: this.env.SF_CLIENT_ID,
      client_secret: this.env.SF_CLIENT_SECRET,
      username: this.env.SF_USERNAME,
      password: `${this.env.SF_PASSWORD}${this.env.SF_SECURITY_TOKEN}`,
    })

    const response = await fetch(tokenUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    })

    if (!response.ok) {
      const errorText = await response.text()
      throw new Error(`Salesforce auth failed (${response.status}): ${errorText}`)
    }

    const auth = await response.json() as SalesforceAuthResponse
    this.accessToken = auth.access_token
    this.instanceUrl = auth.instance_url
  }

  async query<T = Record<string, unknown>>(soql: string): Promise<SalesforceQueryResponse<T>> {
    await this.authenticate()

    const url = `${this.instanceUrl}/services/data/${API_VERSION}/query?q=${encodeURIComponent(soql)}`

    const response = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        'Content-Type': 'application/json',
      },
    })

    if (!response.ok) {
      const errorText = await response.text()
      throw new Error(`Salesforce query failed (${response.status}): ${errorText}`)
    }

    return response.json() as Promise<SalesforceQueryResponse<T>>
  }

  /**
   * Get case counts created on a specific date
   */
  async getCasesCreatedOnDate(date: string): Promise<number> {
    const soql = `
      SELECT COUNT(Id) cnt
      FROM Case
      WHERE RecordType.Name = 'Customer Support'
        AND CreatedDate >= ${date}T00:00:00Z
        AND CreatedDate < ${date}T23:59:59Z
    `
    const result = await this.query<{ cnt: number }>(soql)
    return result.records[0]?.cnt || 0
  }

  /**
   * Get case counts resolved (closed) on a specific date
   */
  async getCasesResolvedOnDate(date: string): Promise<number> {
    const soql = `
      SELECT COUNT(Id) cnt
      FROM Case
      WHERE RecordType.Name = 'Customer Support'
        AND ClosedDate >= ${date}T00:00:00Z
        AND ClosedDate < ${date}T23:59:59Z
    `
    const result = await this.query<{ cnt: number }>(soql)
    return result.records[0]?.cnt || 0
  }

  /**
   * Get case counts by skill group for a date range
   */
  async getCaseCountsBySkillGroup(
    startDate: string,
    endDate: string
  ): Promise<{ created: Map<string, number>; resolved: Map<string, number> }> {
    // Cases created
    const createdSoql = `
      SELECT Skill_Group__c, COUNT(Id) cnt
      FROM Case
      WHERE RecordType.Name = 'Customer Support'
        AND CreatedDate >= ${startDate}T00:00:00Z
        AND CreatedDate <= ${endDate}T23:59:59Z
      GROUP BY Skill_Group__c
    `
    const createdResult = await this.query<{ Skill_Group__c: string | null; cnt: number }>(createdSoql)

    // Cases resolved
    const resolvedSoql = `
      SELECT Skill_Group__c, COUNT(Id) cnt
      FROM Case
      WHERE RecordType.Name = 'Customer Support'
        AND ClosedDate >= ${startDate}T00:00:00Z
        AND ClosedDate <= ${endDate}T23:59:59Z
      GROUP BY Skill_Group__c
    `
    const resolvedResult = await this.query<{ Skill_Group__c: string | null; cnt: number }>(resolvedSoql)

    const created = new Map<string, number>()
    const resolved = new Map<string, number>()

    for (const r of createdResult.records) {
      const key = r.Skill_Group__c || 'Unknown'
      created.set(key, r.cnt)
    }

    for (const r of resolvedResult.records) {
      const key = r.Skill_Group__c || 'Unknown'
      resolved.set(key, r.cnt)
    }

    return { created, resolved }
  }

  /**
   * Get daily case counts for a date range
   */
  async getDailyCaseCounts(startDate: string, endDate: string): Promise<DailyCaseCounts[]> {
    // Cases created by day
    const createdSoql = `
      SELECT DAY_ONLY(CreatedDate) createdDay, Skill_Group__c, COUNT(Id) cnt
      FROM Case
      WHERE RecordType.Name = 'Customer Support'
        AND CreatedDate >= ${startDate}T00:00:00Z
        AND CreatedDate <= ${endDate}T23:59:59Z
      GROUP BY DAY_ONLY(CreatedDate), Skill_Group__c
      ORDER BY DAY_ONLY(CreatedDate)
    `
    const createdResult = await this.query<{
      createdDay: string
      Skill_Group__c: string | null
      cnt: number
    }>(createdSoql)

    // Cases resolved by day
    const resolvedSoql = `
      SELECT DAY_ONLY(ClosedDate) closedDay, Skill_Group__c, COUNT(Id) cnt
      FROM Case
      WHERE RecordType.Name = 'Customer Support'
        AND ClosedDate >= ${startDate}T00:00:00Z
        AND ClosedDate <= ${endDate}T23:59:59Z
      GROUP BY DAY_ONLY(ClosedDate), Skill_Group__c
      ORDER BY DAY_ONLY(ClosedDate)
    `
    const resolvedResult = await this.query<{
      closedDay: string
      Skill_Group__c: string | null
      cnt: number
    }>(resolvedSoql)

    // Aggregate by date
    const dailyMap = new Map<string, DailyCaseCounts>()

    for (const r of createdResult.records) {
      const date = r.createdDay
      if (!dailyMap.has(date)) {
        dailyMap.set(date, { date, created: 0, resolved: 0, bySkillGroup: {} })
      }
      const day = dailyMap.get(date)!
      day.created += r.cnt
      const sg = r.Skill_Group__c || 'Unknown'
      if (!day.bySkillGroup[sg]) {
        day.bySkillGroup[sg] = { created: 0, resolved: 0 }
      }
      day.bySkillGroup[sg].created += r.cnt
    }

    for (const r of resolvedResult.records) {
      const date = r.closedDay
      if (!dailyMap.has(date)) {
        dailyMap.set(date, { date, created: 0, resolved: 0, bySkillGroup: {} })
      }
      const day = dailyMap.get(date)!
      day.resolved += r.cnt
      const sg = r.Skill_Group__c || 'Unknown'
      if (!day.bySkillGroup[sg]) {
        day.bySkillGroup[sg] = { created: 0, resolved: 0 }
      }
      day.bySkillGroup[sg].resolved += r.cnt
    }

    return Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date))
  }
}

export function createSalesforceClient(env: Env): SalesforceClient | null {
  if (!env.SF_USERNAME || !env.SF_PASSWORD || !env.SF_CLIENT_ID || !env.SF_CLIENT_SECRET) {
    return null
  }
  return new SalesforceClient(env)
}
