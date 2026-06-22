import type { FamilyMember } from '@/types/family'
import type { LegacyPlan } from '@/types/legacy'
import type { Photo } from '@/types/photo'
import type { Story } from '@/types/story'
import type { ImportResult, ImportSummary, LegacyTreeExport } from '@/types/import-export'
import { decryptJson, isEncryptedPayload } from './crypto'

interface EncryptedItem {
  id: string
  encrypted: unknown
}

function isEncryptedItem(item: unknown): item is EncryptedItem {
  return Boolean(item && typeof item === 'object' && 'id' in item && 'encrypted' in item && isEncryptedPayload((item as EncryptedItem).encrypted))
}

function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
}

async function decryptItems<T>(items: T[]): Promise<T[]> {
  if (!items.length || !isEncryptedItem(items[0])) return items
  const decrypted = await Promise.all(
    items.map(async (item) => {
      if (!isEncryptedItem(item)) return item
      return decryptJson<T>(item.encrypted)
    })
  )
  return decrypted
}

export async function parseImportFile(file: File): Promise<LegacyTreeExport> {
  const text = await file.text()
  const data = JSON.parse(text) as LegacyTreeExport
  if (!data || typeof data !== 'object' || data.version !== 1) {
    throw new Error('无效的备份文件格式')
  }
  if (data.encrypted) {
    const [family, stories, legacyPlans] = await Promise.all([
      decryptItems<FamilyMember>(data.family),
      decryptItems<Story>(data.stories),
      decryptItems<LegacyPlan>(data.legacyPlans)
    ])
    return { ...data, family, stories, legacyPlans }
  }
  return data
}

function buildMemberIdMap(importedMembers: FamilyMember[], existingMembers: FamilyMember[]): Map<string, string> {
  const idMap = new Map<string, string>()
  const existingByName = new Map(existingMembers.map((m) => [m.name, m.id]))

  for (const member of importedMembers) {
    const existingId = existingByName.get(member.name)
    if (existingId) {
      idMap.set(member.id, existingId)
    } else {
      const newId = generateId()
      idMap.set(member.id, newId)
    }
  }
  return idMap
}

function remapMemberId(id: string, idMap: Map<string, string>): string {
  return idMap.get(id) || id
}

function remapMemberIdsInMember(member: FamilyMember, idMap: Map<string, string>): FamilyMember {
  const newId = remapMemberId(member.id, idMap)
  return {
    ...member,
    id: newId,
    parentId: member.parentId ? remapMemberId(member.parentId, idMap) : '',
    spouseIds: member.spouseIds.map((id) => remapMemberId(id, idMap)),
    childrenIds: member.childrenIds.map((id) => remapMemberId(id, idMap))
  }
}

function remapMemberIdsInStory(story: Story, idMap: Map<string, string>): Story {
  return {
    ...story,
    id: generateId(),
    authorId: remapMemberId(story.authorId, idMap),
    memberId: remapMemberId(story.memberId, idMap)
  }
}

function remapMemberIdsInPhoto(photo: Photo, idMap: Map<string, string>): Photo {
  return {
    ...photo,
    id: generateId(),
    uploaderId: remapMemberId(photo.uploaderId, idMap),
    memberId: remapMemberId(photo.memberId, idMap),
    people: photo.people.map((id) => remapMemberId(id, idMap))
  }
}

function remapMemberIdsInPlan(plan: LegacyPlan, idMap: Map<string, string>): LegacyPlan {
  return {
    ...plan,
    id: generateId(),
    memberId: remapMemberId(plan.memberId, idMap),
    beneficiaries: plan.beneficiaries.map((id) => remapMemberId(id, idMap))
  }
}

function isDuplicateMember(member: FamilyMember, existing: FamilyMember[]): boolean {
  return existing.some((m) => m.name === member.name)
}

function isDuplicateStory(story: Story, existing: Story[]): boolean {
  return existing.some((s) => s.title === story.title && s.date === story.date)
}

function isDuplicatePhoto(photo: Photo, existing: Photo[]): boolean {
  return existing.some((p) => p.caption === photo.caption && p.year === photo.year)
}

function isDuplicatePlan(plan: LegacyPlan, existing: LegacyPlan[]): boolean {
  return existing.some((p) => p.type === plan.type && p.createdAt === plan.createdAt)
}

export function buildImportResult(
  payload: LegacyTreeExport,
  existingMembers: FamilyMember[],
  existingStories: Story[],
  existingPhotos: Photo[],
  existingPlans: LegacyPlan[]
): ImportResult {
  const memberIdMap = buildMemberIdMap(payload.family, existingMembers)

  const newMembers: FamilyMember[] = []
  let duplicateMembers = 0
  for (const member of payload.family) {
    const remapped = remapMemberIdsInMember(member, memberIdMap)
    if (isDuplicateMember(remapped, existingMembers)) {
      duplicateMembers++
    } else {
      newMembers.push(remapped)
    }
  }

  const remappedStories = payload.stories.map((s) => remapMemberIdsInStory(s, memberIdMap))
  const newStories: Story[] = []
  let duplicateStories = 0
  for (const story of remappedStories) {
    if (isDuplicateStory(story, existingStories)) {
      duplicateStories++
    } else {
      newStories.push(story)
    }
  }

  const remappedPhotos = payload.photos.map((p) => remapMemberIdsInPhoto(p, memberIdMap))
  const newPhotos: Photo[] = []
  let duplicatePhotos = 0
  for (const photo of remappedPhotos) {
    if (isDuplicatePhoto(photo, existingPhotos)) {
      duplicatePhotos++
    } else {
      newPhotos.push(photo)
    }
  }

  const remappedPlans = payload.legacyPlans.map((p) => remapMemberIdsInPlan(p, memberIdMap))
  const newPlans: LegacyPlan[] = []
  let duplicatePlans = 0
  for (const plan of remappedPlans) {
    if (isDuplicatePlan(plan, existingPlans)) {
      duplicatePlans++
    } else {
      newPlans.push(plan)
    }
  }

  const summary: ImportSummary = {
    totalMembers: payload.family.length,
    newMembers: newMembers.length,
    duplicateMembers,
    totalStories: payload.stories.length,
    newStories: newStories.length,
    duplicateStories,
    totalPhotos: payload.photos.length,
    newPhotos: newPhotos.length,
    duplicatePhotos,
    totalPlans: payload.legacyPlans.length,
    newPlans: newPlans.length,
    duplicatePlans,
    exportedAt: payload.exportedAt,
    encrypted: payload.encrypted
  }

  return { members: newMembers, stories: newStories, photos: newPhotos, plans: newPlans, summary }
}
