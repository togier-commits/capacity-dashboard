/**
 * Salesforce API Type Definitions
 */

export interface SalesforceAuthResponse {
  access_token: string
  instance_url: string
  id: string
  token_type: string
  issued_at: string
  signature: string
}

export interface SalesforceQueryResponse<T = Record<string, unknown>> {
  totalSize: number
  done: boolean
  records: T[]
  nextRecordsUrl?: string
}

export interface CaseRecord {
  Id: string
  CaseNumber: string
  Subject?: string
  Status: string
  CreatedDate: string
  ClosedDate?: string
  OwnerId: string
  Skill_Group__c?: string
  Category_Level1__c?: string
  Category_Level2__c?: string
  Category_Level3__c?: string
}

export interface CaseCountResult {
  skill_group: string | null
  count: number
}

export interface DailyCaseCounts {
  date: string
  created: number
  resolved: number
  bySkillGroup: Record<string, { created: number; resolved: number }>
}
