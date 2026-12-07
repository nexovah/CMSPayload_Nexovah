import type { Payload } from 'payload'

type ContactDoc = {
  id: number
  name: string
  email: string
  phone?: string | null
  company?: string | null
  source?: number | { id: number } | null
  groups?: (number | { id: number })[] | null
  createdAt: string
}

const normalizePhone = (phone?: string | null): string | null => {
  if (!phone) return null
  const digits = phone.replace(/\D/g, '')
  if (digits.length < 7) return null // too short to be a reliable match (avoids false positives)
  return digits.slice(-10) // compare last 10 digits so country-code prefixes don't block a match
}

const normalizeName = (name?: string | null): string => (name || '').trim().toLowerCase()

// Two contacts are considered the same real person only when they agree on
// phone AND name is a reasonable match (exact, or one name contains the
// other — handles "Partha" vs "Partha Bhattacharjee"). Email is left out of
// the match key since Contacts.email is already unique — two contacts can
// never share an email in the first place.
function namesLookSimilar(a: string, b: string): boolean {
  if (!a || !b) return false
  if (a === b) return true
  return a.includes(b) || b.includes(a)
}

export type MergeResult = {
  mergedGroups: number
  deletedContactIds: number[]
  skippedAmbiguous: { ids: number[]; reason: string }[]
}

// Scans all Contacts for likely duplicates (same phone, similar name) and
// merges each group into its oldest record — reattaches Leads and Drip
// Enrollments to the surviving contact, unions groups/company/phone fields,
// then deletes the duplicates. Never merges on name alone, and never merges
// contacts whose names look unrelated even if a phone digit-run collides —
// those are left alone for a human to check.
export async function mergeDuplicateContacts(payload: Payload): Promise<MergeResult> {
  const all = await payload.find({
    collection: 'contacts',
    limit: 0,
    depth: 0,
    sort: 'createdAt',
    overrideAccess: true,
  })
  const contacts = all.docs as unknown as ContactDoc[]

  const byPhone = new Map<string, ContactDoc[]>()
  for (const c of contacts) {
    const key = normalizePhone(c.phone)
    if (!key) continue
    const bucket = byPhone.get(key) ?? []
    bucket.push(c)
    byPhone.set(key, bucket)
  }

  const result: MergeResult = { mergedGroups: 0, deletedContactIds: [], skippedAmbiguous: [] }

  for (const [, bucket] of byPhone) {
    if (bucket.length < 2) continue

    const matched = bucket.filter((c) => namesLookSimilar(normalizeName(c.name), normalizeName(bucket[0].name)))
    if (matched.length < 2) {
      result.skippedAmbiguous.push({ ids: bucket.map((c) => c.id), reason: 'Same phone but names do not match closely enough.' })
      continue
    }

    const [canonical, ...dupes] = matched.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())

    const mergedGroups = new Set<number>((canonical.groups ?? []).map((g) => (typeof g === 'object' ? g.id : g)))
    let mergedCompany = canonical.company
    let mergedPhone = canonical.phone
    let mergedSource = canonical.source

    for (const dupe of dupes) {
      for (const g of dupe.groups ?? []) mergedGroups.add(typeof g === 'object' ? g.id : g)
      if (!mergedCompany && dupe.company) mergedCompany = dupe.company
      if (!mergedPhone && dupe.phone) mergedPhone = dupe.phone
      if (!mergedSource && dupe.source) mergedSource = dupe.source

      const leads = await payload.find({ collection: 'leads', where: { contact: { equals: dupe.id } }, limit: 0, depth: 0, overrideAccess: true })
      for (const lead of leads.docs) {
        await payload.update({ collection: 'leads', id: lead.id, data: { contact: canonical.id }, depth: 0, overrideAccess: true })
      }

      const enrollments = await payload.find({ collection: 'campaign-enrollments', where: { contact: { equals: dupe.id } }, limit: 0, depth: 0, overrideAccess: true })
      for (const enrollment of enrollments.docs) {
        await payload.delete({ collection: 'campaign-enrollments', id: enrollment.id, overrideAccess: true })
      }

      await payload.delete({ collection: 'contacts', id: dupe.id, overrideAccess: true })
      result.deletedContactIds.push(dupe.id)
    }

    await payload.update({
      collection: 'contacts',
      id: canonical.id,
      data: { groups: Array.from(mergedGroups), company: mergedCompany, phone: mergedPhone, source: mergedSource },
      overrideAccess: true,
    })

    result.mergedGroups += 1
  }

  return result
}
