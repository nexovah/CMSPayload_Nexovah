import type { CollectionBeforeChangeHook } from 'payload'

// Client-side form validation only stops a real visitor in a real browser —
// the public POST /api/leads endpoint (required so the form can submit
// without logging in) is just as reachable directly by a script, bypassing
// every "required" check in DesignMyWebsitePage.tsx entirely. This is the
// server-side half: a "design-my-website" lead is rejected at creation
// unless every field the 2-step form collects is actually present, so a
// forged/partial submission can never reach the CRM, the admin email, or
// (via sendMetaLeadCapiEvent) Meta's Conversions API as a counted Lead.
const REQUIRED_FOR_DESIGN_MY_WEBSITE = ['name', 'email', 'phone', 'businessRole', 'registrationStatus', 'goLiveTimeline'] as const

export const enforceLeadRequiredFields: CollectionBeforeChangeHook = ({ data, operation }) => {
  if (operation !== 'create') return data
  if (data.formType !== 'design-my-website') return data

  const missing = REQUIRED_FOR_DESIGN_MY_WEBSITE.filter((field) => {
    const value = data[field]
    return value === undefined || value === null || String(value).trim() === ''
  })

  if (missing.length > 0) {
    throw new Error(`Build My Business lead is missing required field(s): ${missing.join(', ')}`)
  }

  if (!data.whatsappOptIn) {
    throw new Error('Build My Business lead requires WhatsApp consent (whatsappOptIn) to be accepted.')
  }

  return data
}
