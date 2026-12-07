import type { CollectionBeforeDeleteHook } from 'payload'

// Deleting a Contact used to fail with a foreign-key error: Leads.contact and
// CampaignEnrollments.contact both point at this row, and SQLite rejects the
// delete while those references still exist. Clear them first so the delete
// actually goes through — Leads keep their own full record (name/email/phone
// etc. live on the Lead itself), they just lose the Contact link; drip
// enrollments for a deleted contact have nothing left to enroll, so they're
// removed outright.
export const detachContactReferencesBeforeDelete: CollectionBeforeDeleteHook = async ({ id, req }) => {
  const { payload } = req

  const leads = await payload.find({
    collection: 'leads',
    where: { contact: { equals: id } },
    limit: 0,
    depth: 0,
    overrideAccess: true,
  })
  for (const lead of leads.docs) {
    await payload.update({ collection: 'leads', id: lead.id, data: { contact: null }, depth: 0, overrideAccess: true })
  }

  const enrollments = await payload.find({
    collection: 'campaign-enrollments',
    where: { contact: { equals: id } },
    limit: 0,
    depth: 0,
    overrideAccess: true,
  })
  for (const enrollment of enrollments.docs) {
    await payload.delete({ collection: 'campaign-enrollments', id: enrollment.id, overrideAccess: true })
  }
}
