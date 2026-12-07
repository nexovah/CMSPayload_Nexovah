import type { CollectionBeforeChangeHook } from 'payload'

const SERIOUS: Record<string, string[]> = {
  businessStage: ['running', 'launching'],
  goLiveTimeline: ['this-week', 'this-month'],
  budgetFit: ['yes', 'discuss'],
}

// Derives Leads.qualified from the 3 Build My Business qualifying answers —
// computed server-side (not trusted from the client) so it can't be spoofed,
// and kept in sync whenever any of the 3 answers changes. Leads from other
// forms (no qualifying answers at all) are left qualified=false but that
// flag is only ever read for formType "design-my-website" leads.
export const computeLeadQualification: CollectionBeforeChangeHook = ({ data }) => {
  const allAnswered = Object.keys(SERIOUS).every((key) => data[key])
  data.qualified = allAnswered && Object.entries(SERIOUS).every(([key, ok]) => ok.includes(data[key]))
  return data
}
