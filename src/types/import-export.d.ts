import type { FamilyMember } from './family'
import type { LegacyPlan } from './legacy'
import type { Photo } from './photo'
import type { Story } from './story'

export interface LegacyTreeExport {
  version: 1
  exportedAt: string
  encrypted: boolean
  family: FamilyMember[]
  stories: Story[]
  photos: Photo[]
  legacyPlans: LegacyPlan[]
}

export interface ImportSummary {
  totalMembers: number
  newMembers: number
  duplicateMembers: number
  totalStories: number
  newStories: number
  duplicateStories: number
  totalPhotos: number
  newPhotos: number
  duplicatePhotos: number
  totalPlans: number
  newPlans: number
  duplicatePlans: number
  exportedAt: string
  encrypted: boolean
}

export interface ImportResult {
  members: FamilyMember[]
  stories: Story[]
  photos: Photo[]
  plans: LegacyPlan[]
  summary: ImportSummary
}
