import type { Payload } from 'payload'
import { substituteMergeTags } from './campaignSend'
import { sendEmail } from './sendEmail'

// Which template each form's auto-reply uses — matched by NAME, not a
// hardcoded id. Ids differ between environments (a template created on live
// after a DB sync won't exist locally with the same id, and vice versa), so
// a name lookup is the only thing that survives that.
const TEMPLATE_NAME_BY_FORM_TYPE: Record<string, string> = {
  quote: 'Get a Quote Response Template',
  contact: 'Contact Form Response Template',
}

const SERVICE_CATEGORY_LABELS: Record<string, string> = {
  'ui-ux-design': 'UI/UX Design',
  'web-design': 'Web Design',
  'application-development': 'Application Development',
  'ai-powered-website': 'AI Powered Website',
  'ai-powered-social-media-design': 'AI Powered Social Media Design',
  'mobile-app-development': 'Mobile App Development',
  'automation-service-integration': 'Automation Service Integration',
  'branding-design': 'Branding Design',
  'custom-services': 'Custom Services',
  other: 'Other',
}

const BUDGET_LABELS: Record<string, string> = {
  'inr-under-5k': 'Under 5K INR',
  'inr-5k-30k': '5K-30K INR',
  'inr-30k-100k': '30K-100K INR',
  'inr-1l-plus': '1L+ INR',
  'inr-5l-plus': '5L+ INR',
  'inr-10l-plus': '10L+ INR',
  'usd-under-100': 'Below $100',
  'usd-100-500': '$100 - $500',
  'usd-500-1000': '$500 - $1000',
  'usd-1000-2000': '$1000 - $2000',
  'usd-2000-5000': '$2000 - $5000',
  'usd-5000-10000': '$5000 - $10000',
  'usd-10000-above': '$10000 Above',
}

type LeadLike = {
  id: string | number
  name: string
  email: string
  phone?: string | null
  message?: string | null
  formType?: string | null
  companyName?: string | null
  website?: string | null
  serviceCategory?: string | null
  timelineDays?: number | null
  budget?: string | null
  businessRole?: string | null
  registrationStatus?: string | null
  businessStage?: string | null
  goLiveTimeline?: string | null
  budgetFit?: string | null
  qualified?: boolean | null
  createdAt?: string
}

const BUSINESS_STAGE_LABELS: Record<string, string> = {
  running: "Yes, it's running",
  launching: 'Launching soon',
  idea: 'Just an idea',
}
const BUSINESS_ROLE_LABELS: Record<string, string> = {
  owner: 'Owner / Founder',
  manager: 'Manager / Partner',
  freelancer: 'Freelancer / Agency',
}
const REGISTRATION_STATUS_LABELS: Record<string, string> = {
  registered: 'Yes, registered',
  applied: 'Applied',
  'not-yet': 'Not yet',
}
const GO_LIVE_TIMELINE_LABELS: Record<string, string> = {
  'this-week': 'This week',
  'next-week': 'Next week',
  'this-month': 'This month',
  exploring: 'No Time Limit',
}
const BUDGET_FIT_LABELS: Record<string, string> = {
  yes: 'Yes, ready',
  discuss: 'Need to discuss',
  no: 'Partial Payment',
}

async function findTemplateByName(payload: Payload, name: string) {
  const res = await payload.find({ collection: 'campaign-templates', where: { name: { equals: name } }, limit: 1 })
  return res.docs[0]
}

// e.g. "24 Aug 2026, 4:32 PM IST" — the actual send-time timestamp, per the
// template's own comment: "{{submission_date}} must be populated ... with
// the actual enquiry date & time at send time."
function formatSubmissionDate(iso?: string): string {
  const date = iso ? new Date(iso) : new Date()
  const formatted = new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  }).format(date)
  return `${formatted} IST`
}

// Fills the tags substituteMergeTags (the shared campaign engine) doesn't
// know about — these are specific to the lead-reply templates (Get a Quote's
// step-2 "Project details" fields, plus the date/recipient/unsubscribe tags
// every lead-reply template shares).
function fillLeadOnlyTags(
  html: string,
  lead: LeadLike,
  recipientEmail: string,
  headlineLink: string,
  unsubscribeUrl: string,
): string {
  return html
    .replace(/\{\{\s*submission_date\s*\}\}/gi, formatSubmissionDate(lead.createdAt))
    .replace(/\{\{\s*recipient_email\s*\}\}/gi, recipientEmail)
    .replace(/\{\{\s*company_name\s*\}\}/gi, lead.companyName || '—')
    .replace(/\{\{\s*website\s*\}\}/gi, lead.website || '—')
    .replace(/\{\{\s*service_category\s*\}\}/gi, (lead.serviceCategory && SERVICE_CATEGORY_LABELS[lead.serviceCategory]) || '—')
    .replace(/\{\{\s*timeline_days\s*\}\}/gi, lead.timelineDays != null ? String(lead.timelineDays) : '—')
    .replace(/\{\{\s*budget_range\s*\}\}/gi, (lead.budget && BUDGET_LABELS[lead.budget]) || '—')
    .replace(/\{\{\s*headline_link\s*\}\}/gi, headlineLink)
    .replace(/\{\{\s*unsubscribe_url\s*\}\}/gi, unsubscribeUrl)
}

const FORM_TYPE_LABELS: Record<string, string> = {
  'design-my-website': 'Build My Business',
  crm: 'CRM Form',
}

// Plain internal "new lead" alert for formTypes with no customer-facing
// auto-reply template (see the TEMPLATE_NAME_BY_FORM_TYPE check above) —
// built from the Lead's own fields rather than a campaign template, since
// there's no marketing-reply template to borrow admin-copy HTML from.
async function notifyAdminsOfUntemplatedLead(payload: Payload, lead: LeadLike): Promise<void> {
  const appSettings = await payload.findGlobal({ slug: 'app-settings' })
  const siteSettings = await payload.findGlobal({ slug: 'site-settings' })
  const adminEmails = (appSettings.adminNotificationEmails || siteSettings.contactEmail || '')
    .split(',')
    .map((s: string) => s.trim())
    .filter(Boolean)
  if (adminEmails.length === 0) return

  const formLabel = FORM_TYPE_LABELS[lead.formType || ''] || lead.formType || 'Website'
  const subject = `[New Lead] ${lead.name} — ${formLabel}`
  const rootUrl = appSettings.rootUrl || process.env.NEXT_PUBLIC_SERVER_URL || 'https://cms.nexovah.com'
  const adminLeadUrl = `${rootUrl}/admin/collections/leads/${lead.id}`
  const rows: [string, string | null | undefined][] = [
    ['Name', lead.name],
    ['Email', lead.email],
    ['Phone', lead.phone],
    ['Message / Industry', lead.message],
    ...(lead.businessRole ? ([['You are', BUSINESS_ROLE_LABELS[lead.businessRole] || lead.businessRole]] as [string, string][]) : []),
    ...(lead.registrationStatus ? ([['Business registered?', REGISTRATION_STATUS_LABELS[lead.registrationStatus] || lead.registrationStatus]] as [string, string][]) : []),
    ...(lead.businessStage ? ([['Business running?', BUSINESS_STAGE_LABELS[lead.businessStage] || lead.businessStage]] as [string, string][]) : []),
    ...(lead.goLiveTimeline ? ([['Go-live timeline', GO_LIVE_TIMELINE_LABELS[lead.goLiveTimeline] || lead.goLiveTimeline]] as [string, string][]) : []),
    ...(lead.budgetFit ? ([['Budget fit', BUDGET_FIT_LABELS[lead.budgetFit] || lead.budgetFit]] as [string, string][]) : []),
    ['Submitted', formatSubmissionDate(lead.createdAt)],
  ]
  // Same brand palette/shell as the Contact/Quote reply templates
  // (#FAFFFB/#E7ECE3 panels, #013025/#00D45F accents, rounded 16px card,
  // logo header) — just a leaner internal-alert layout, no marketing copy.
  const html = `
    <div style="margin:0; padding:0; background-color:#E7ECE3; font-family:'Inter',Arial,Helvetica,sans-serif;">
      <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color:#E7ECE3;">
        <tr>
          <td align="center" style="padding:32px 12px;">
            <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="600" style="max-width:600px; width:100%; background-color:#FAFFFB; border-radius:16px; overflow:hidden;">
              <tr>
                <td align="center" style="padding:32px 40px 20px 40px;">
                  <img src="https://cms.nexovah.com/api/campaign-media/file/Email_Logo_Nexovah.png" alt="Nexovah Technology" width="140" style="display:block; width:140px; height:auto;">
                </td>
              </tr>
              <tr>
                <td style="padding:8px 40px 28px 40px;">
                  <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                    <tr>
                      <td style="background-color:#E7ECE3; border-radius:8px; padding:8px 14px;">
                        <span style="font-size:13px; font-weight:600; color:#013025;">${formLabel} form</span>
                      </td>
                    </tr>
                  </table>
                  <h1 style="margin:18px 0 20px 0; font-size:24px; font-weight:800; line-height:1.3; color:#013025; letter-spacing:-0.3px;">
                    New lead from ${lead.name}
                  </h1>
                  <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="border-collapse:collapse;">
                    ${rows
                      .filter(([, value]) => value)
                      .map(
                        ([label, value], i) =>
                          `<tr>
                            <td style="padding:12px 0; ${i > 0 ? 'border-top:1px solid #E7ECE3;' : ''} font-size:14px; font-weight:600; color:#6b6b6b; width:140px; vertical-align:top;">${label}</td>
                            <td style="padding:12px 0; ${i > 0 ? 'border-top:1px solid #E7ECE3;' : ''} font-size:14px; color:#013025;">${value}</td>
                          </tr>`,
                      )
                      .join('')}
                  </table>
                  <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin-top:28px;">
                    <tr>
                      <td align="center" bgcolor="#00D45F" style="border-radius:8px;">
                        <a href="${adminLeadUrl}" target="_blank" style="display:block; padding:12px 22px; font-size:14px; font-weight:700; color:#013025; text-decoration:none; white-space:nowrap;">
                          View Lead in CMS →
                        </a>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </div>`

  for (const adminEmail of adminEmails) {
    await sendEmail(payload, { to: adminEmail, subject, html })
  }
}

// Everything the Build My Business 2-step form actually collects, decoded
// from the Lead's fields for display: step 1's industry chip (stored as the
// first line of `message` — see DesignMyWebsitePage.tsx's handleStep2Submit)
// and the 3 qualifying answers, plus step 2's name/email/phone. Used by both
// the submitter confirmation and the admin alert so neither ever shows a
// blank "Project Brief" again.
function decodeBmbMessage(message?: string | null): string {
  if (!message) return '—'
  const firstLine = message.split('\n')[0] || ''
  return firstLine.replace(/^\[Low intent[^\]]*\]\s*/i, '').trim() || '—'
}

function isBuildMyBusinessLead(lead: LeadLike): boolean {
  return lead.formType === 'design-my-website' || (lead.formType === 'contact' && /\[Low intent/i.test(lead.message || ''))
}

function buildBmbFieldRows(lead: LeadLike): [string, string | null | undefined][] {
  return [
    ['Business Name', lead.companyName],
    ['Industry', decodeBmbMessage(lead.message)],
    ['You are', lead.businessRole ? BUSINESS_ROLE_LABELS[lead.businessRole] || lead.businessRole : undefined],
    ['Business registered?', lead.registrationStatus ? REGISTRATION_STATUS_LABELS[lead.registrationStatus] || lead.registrationStatus : undefined],
    ['Business running today?', lead.businessStage ? BUSINESS_STAGE_LABELS[lead.businessStage] || lead.businessStage : undefined],
    ['Go-live timeline', lead.goLiveTimeline ? GO_LIVE_TIMELINE_LABELS[lead.goLiveTimeline] || lead.goLiveTimeline : undefined],
    ['₹9,999/year within budget?', lead.budgetFit ? BUDGET_FIT_LABELS[lead.budgetFit] || lead.budgetFit : undefined],
    ['Name', lead.name],
    ['Email', lead.email],
    ['Phone', lead.phone],
  ]
}

function bmbFieldRowsHtml(rows: [string, string | null | undefined][]): string {
  return rows
    .filter(([, value]) => value)
    .map(
      ([label, value], i) =>
        `<tr>
          <td style="padding:12px 0; ${i > 0 ? 'border-top:1px solid #E7ECE3;' : ''} font-size:14px; font-weight:600; color:#6b6b6b; width:180px; vertical-align:top;">${label}</td>
          <td style="padding:12px 0; ${i > 0 ? 'border-top:1px solid #E7ECE3;' : ''} font-size:14px; font-weight:600; color:#013025;">${value}</td>
        </tr>`,
    )
    .join('')
}

// Branded confirmation for the Build My Business form — same card shell as
// the admin alert, headline banner in the brand's lime-to-green gradient
// (matching the price card / CTA buttons on /build-my-business itself) so
// every touchpoint — page, admin alert, customer email — reads as one
// product, not three different templates bolted together.
function buildBmbEmailHtml(lead: LeadLike, opts: { forAdmin: boolean; adminLeadUrl?: string }): string {
  const rows = buildBmbFieldRows(lead)
  const heading = opts.forAdmin ? `New Build My Business lead — ${lead.name}` : `We've Got Your Business Details!`
  const intro = opts.forAdmin
    ? 'A new Build My Business enquiry just came in with the details below.'
    : "Thanks for telling us about your business — here's what you submitted. Our team will follow up on WhatsApp shortly to get your website live."

  return `
    <div style="margin:0; padding:0; background-color:#E7ECE3; font-family:'Inter',Arial,Helvetica,sans-serif;">
      <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color:#E7ECE3;">
        <tr>
          <td align="center" style="padding:32px 12px;">
            <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="600" style="max-width:600px; width:100%; background-color:#FAFFFB; border-radius:16px; overflow:hidden;">
              <tr>
                <td align="center" style="padding:32px 40px 0 40px;">
                  <img src="https://cms.nexovah.com/api/campaign-media/file/Email_Logo_Nexovah.png" alt="Nexovah Technology" width="140" style="display:block; width:140px; height:auto;">
                </td>
              </tr>
              <tr>
                <td style="padding:24px 40px 0 40px;">
                  <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%">
                    <tr>
                      <td align="center" bgcolor="#58E860" style="background:linear-gradient(107deg, #C3ED5E 24.966%, #58E860 65.821%, #29D541 91.241%); border-radius:12px; padding:18px 24px;">
                        <span style="font-size:11px; font-weight:800; letter-spacing:0.06em; text-transform:uppercase; color:#013025;">Build My Business</span>
                        <div style="margin-top:4px; font-size:20px; font-weight:800; color:#013025; line-height:1.3;">${heading}</div>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
              <tr>
                <td style="padding:20px 40px 28px 40px;">
                  <p style="margin:0 0 20px 0; font-size:14px; line-height:21px; color:#013025;">${intro}</p>
                  <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="border-collapse:collapse;">
                    ${bmbFieldRowsHtml(rows)}
                  </table>
                  ${
                    opts.forAdmin && opts.adminLeadUrl
                      ? `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin-top:28px;">
                          <tr>
                            <td align="center" bgcolor="#00D45F" style="border-radius:8px;">
                              <a href="${opts.adminLeadUrl}" target="_blank" style="display:block; padding:12px 22px; font-size:14px; font-weight:700; color:#013025; text-decoration:none; white-space:nowrap;">
                                View Lead in CMS →
                              </a>
                            </td>
                          </tr>
                        </table>`
                      : `<p style="margin:24px 0 0 0; font-size:13px; line-height:19px; color:#6b6b6b;">Submitted ${formatSubmissionDate(lead.createdAt)}</p>`
                  }
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </div>`
}

export async function sendLeadAutoReplyEmail(payload: Payload, lead: LeadLike): Promise<void> {
  if (isBuildMyBusinessLead(lead)) {
    const appSettings = await payload.findGlobal({ slug: 'app-settings' })
    const siteSettings = await payload.findGlobal({ slug: 'site-settings' })
    const rootUrl = appSettings.rootUrl || process.env.NEXT_PUBLIC_SERVER_URL || 'https://cms.nexovah.com'
    const adminLeadUrl = `${rootUrl}/admin/collections/leads/${lead.id}`
    const subject = `We've received your business details — Nexovah Technology`

    if (lead.email) {
      await sendEmail(payload, { to: lead.email, subject, html: buildBmbEmailHtml(lead, { forAdmin: false }) })
    }

    const adminEmails = (appSettings.adminNotificationEmails || siteSettings.contactEmail || '')
      .split(',')
      .map((s: string) => s.trim())
      .filter(Boolean)
    for (const adminEmail of adminEmails) {
      await sendEmail(payload, {
        to: adminEmail,
        subject: `[New Lead] ${lead.name} — Build My Business`,
        html: buildBmbEmailHtml(lead, { forAdmin: true, adminLeadUrl }),
      })
    }
    return
  }

  const templateName = TEMPLATE_NAME_BY_FORM_TYPE[lead.formType || '']
  if (!templateName) {
    // formType has no customer-facing auto-reply template (Design My
    // Website contacts leads over WhatsApp, not email — email is even
    // optional on that form; 'crm' has no reply flow either). The team
    // still needs to know a lead came in, so send a plain internal alert
    // to Email Settings → admin_notification_emails instead of returning
    // silently.
    await notifyAdminsOfUntemplatedLead(payload, lead)
    return
  }

  const template = await findTemplateByName(payload, templateName)
  if (!template?.rawHtml) {
    throw new Error(`Campaign template "${templateName}" not found — cannot send lead auto-reply.`)
  }

  const appSettings = await payload.findGlobal({ slug: 'app-settings' })
  const siteSettings = await payload.findGlobal({ slug: 'site-settings' })
  // rootUrl is the public marketing site (nexovah.com), used for the
  // template's own asset/link tags — server_url stays the CMS's own URL,
  // used internally for any {{server_url}}-tagged asset paths.
  const headlineLink = siteSettings.baseUrl || appSettings.rootUrl || 'https://nexovah.com'
  const serverUrl = appSettings.rootUrl || process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3456'

  const subject =
    lead.formType === 'quote'
      ? "We've received your quote request — Nexovah Technology"
      : "We've received your message — Nexovah Technology"

  // Synced Contact record for the unsubscribe link — looked up independently
  // rather than relying on doc.contact from an earlier afterChange hook in
  // the same chain, since syncContactAfterLeadChange updates the DB directly
  // without mutating the doc object passed on to later hooks.
  let unsubscribeUrl = `${headlineLink}/contact`
  try {
    const found = await payload.find({ collection: 'contacts', where: { email: { equals: lead.email } }, limit: 1 })
    const contactId = found.docs[0]?.id
    if (contactId) unsubscribeUrl = `${serverUrl}/api/contacts/${contactId}/unsubscribe`
  } catch {
    // keep the /contact fallback
  }

  // Shared merge tags (name/email/phone/message) filled once — the
  // per-recipient tags (recipient_email, etc) are filled separately below
  // for each send, since {{recipient_email}} must differ per recipient.
  const baseHtml = substituteMergeTags(
    template.rawHtml,
    { name: lead.name, email: lead.email, phone: lead.phone },
    subject,
    lead.message || '',
    serverUrl,
  )

  // 1. To the person who submitted the form.
  const submitterHtml = fillLeadOnlyTags(baseHtml, lead, lead.email, headlineLink, unsubscribeUrl)
  await sendEmail(payload, { to: lead.email, subject, html: submitterHtml })

  // 2. To the configured admin notification address(es) — falls back to the
  // public site's contact email if none are set in Email Settings.
  const adminEmails = (appSettings.adminNotificationEmails || siteSettings.contactEmail || '')
    .split(',')
    .map((s: string) => s.trim())
    .filter(Boolean)

  for (const adminEmail of adminEmails) {
    const adminHtml = fillLeadOnlyTags(baseHtml, lead, adminEmail, headlineLink, unsubscribeUrl)
    await sendEmail(payload, { to: adminEmail, subject: `[New Lead] ${subject}`, html: adminHtml })
  }
}
