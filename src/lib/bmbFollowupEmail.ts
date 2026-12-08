import type { Payload } from 'payload'
import { sendEmail } from './sendEmail'

// The condensed email version of the Business Growth Package brochure —
// same brand shell (logo, lime-to-green gradient banner, #FAFFFB card,
// #013025 text) as buildBmbEmailHtml in leadAutoReply.ts, so this reads as
// the same product/brand as the confirmation email that precedes it, just
// with a feature list + Buy button instead of the submitted-answers table.
const FEATURE_GROUPS: { title: string; items: string[] }[] = [
  {
    title: 'Complete Website',
    items: [
      'Professionally designed business website',
      'Fully mobile responsive on every device',
      'SSL security + fast, reliable hosting included',
      'Unlimited pages and sections as your business grows',
      'Optimized for fast loading speed',
    ],
  },
  {
    title: 'AI Automation — Limited Offer',
    items: [
      'AI Search Visibility — discoverable on ChatGPT, Perplexity & AI search',
      'WhatsApp AI Agent that replies to customers automatically',
      'Leads, Booking + CRM system built in',
      'Email Automation sequences for new leads',
      'AI chatbot on your site to capture every visitor',
    ],
  },
  {
    title: 'Marketing & Visibility',
    items: [
      'SEO, AEO & GEO optimization for search + AI answer engines',
      'GA4 Analytics dashboard to track every visitor',
      'Google Business Profile setup & optimization',
      'Social media integration across your pages',
      'Monthly performance report',
    ],
  },
]

type LeadLike = {
  id: string | number
  name: string
  email: string
  formType?: string | null
  createdAt?: string
  bmbFollowupSentAt?: string | null
}

function buildButtonHtml(url: string, label: string): string {
  return `
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:8px; width:100%;">
      <tr>
        <td align="center" bgcolor="#58E860" style="background:linear-gradient(107deg, #C3ED5E 24.966%, #58E860 65.821%, #29D541 91.241%); border-radius:12px;">
          <a href="${url}" target="_blank" style="display:block; padding:18px 24px; font-size:17px; font-weight:800; color:#013025; text-decoration:none; white-space:nowrap; font-family:'Inter',Arial,Helvetica,sans-serif;">
            ${label}
          </a>
        </td>
      </tr>
    </table>`
}

function featureGroupHtml(group: { title: string; items: string[] }): string {
  return `
    <div style="margin:0 0 18px 0;">
      <div style="font-size:12px; font-weight:800; letter-spacing:0.05em; text-transform:uppercase; color:#013025; margin-bottom:8px;">${group.title}</div>
      <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="border-collapse:collapse;">
        ${group.items
          .map(
            (item) => `<tr>
              <td style="padding:5px 0; width:22px; vertical-align:top; font-size:14px; color:#29D541;">●</td>
              <td style="padding:5px 0; font-size:14px; line-height:20px; color:#013025;">${item}</td>
            </tr>`,
          )
          .join('')}
      </table>
    </div>`
}

export function buildBmbFollowupEmailHtml(lead: LeadLike, razorpayLink: string, buttonLabel: string): string {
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
                        <div style="margin-top:4px; font-size:20px; font-weight:800; color:#013025; line-height:1.3;">Here's Everything You're Getting, ${lead.name.split(' ')[0]}</div>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
              <tr>
                <td style="padding:20px 40px 0 40px;">
                  <p style="margin:0 0 20px 0; font-size:14px; line-height:21px; color:#013025;">
                    Your website + AI agent that sells for you, live in 7 days — all 15 features below are included in your plan.
                  </p>
                  ${FEATURE_GROUPS.map(featureGroupHtml).join('')}
                  <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="border-collapse:collapse; margin:4px 0 20px 0;">
                    <tr>
                      <td style="background-color:#E7ECE3; border-radius:10px; padding:14px 18px;">
                        <span style="font-size:13px; color:#6b6b6b; text-decoration:line-through;">Worth ₹49,999</span>
                        <span style="margin-left:8px; font-size:18px; font-weight:800; color:#013025;">₹9,999/year</span>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
              <tr>
                <td style="padding:0 40px 32px 40px;">
                  ${buildButtonHtml(razorpayLink, buttonLabel)}
                  <p style="margin:14px 0 0 0; font-size:12px; line-height:18px; color:#6b6b6b; text-align:center;">Secure payment via Razorpay. Questions? Reply to this email or message us on WhatsApp.</p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </div>`
}

function isBuildMyBusinessLead(lead: LeadLike): boolean {
  return lead.formType === 'design-my-website'
}

// Guards against two ticks overlapping — a slow send batch (many leads at
// once, or a slow SMTP round trip) could otherwise still be running when
// the next 60s interval fires, and both runs would pick up the same
// not-yet-flagged leads before either write lands, double-sending. This is
// exactly what happened the first time this scheduler went live against a
// backlog of historical leads.
let isRunning = false

// Runs on the same 60s-tick pattern as onboardingEmail/expiryReminders —
// checks every Build My Business Lead that hasn't had this email sent yet,
// and sends it once `delaySeconds` has elapsed since the Lead's own
// createdAt (the confirmation email fires synchronously on lead creation,
// so createdAt is effectively "confirmation email sent at"). DB-backed
// (bmbFollowupSentAt on the Lead), not an in-memory setTimeout.
export async function runDueBmbFollowupEmails(payload: Payload): Promise<void> {
  if (isRunning) return
  isRunning = true
  try {
    await runDueBmbFollowupEmailsInner(payload)
  } finally {
    isRunning = false
  }
}

async function runDueBmbFollowupEmailsInner(payload: Payload): Promise<void> {
  const settings = await payload.findGlobal({ slug: 'bmb-followup-email' })
  if (!settings.enabled) return
  if (!settings.razorpayLink) return

  const delayMs = (settings.delaySeconds ?? 30) * 1000
  const subject = settings.subject || "Here's everything in your ₹9,999/year Business Growth Package | Nexovah Technology"
  const buttonLabel = settings.buttonLabel || 'Buy Now — ₹9,999/year'

  const { docs: leads } = await payload.find({
    collection: 'leads',
    where: {
      formType: { equals: 'design-my-website' },
      bmbFollowupSentAt: { exists: false },
      email: { exists: true },
    },
    limit: 1000,
    depth: 0,
  })

  for (const lead of leads as LeadLike[]) {
    if (!isBuildMyBusinessLead(lead) || !lead.email || !lead.createdAt) continue
    const dueAt = new Date(lead.createdAt).getTime() + delayMs
    if (Date.now() < dueAt) continue

    const html = buildBmbFollowupEmailHtml(lead, settings.razorpayLink, buttonLabel)

    try {
      await sendEmail(payload, { to: lead.email, subject, html })
      await payload.update({
        collection: 'leads',
        id: lead.id,
        data: { bmbFollowupSentAt: new Date().toISOString() },
      })
      payload.logger.info(`BMB follow-up email sent for lead ${lead.id} (${lead.email}).`)
    } catch (err) {
      payload.logger.error(`BMB follow-up email failed for lead ${lead.id}: ${err instanceof Error ? err.message : err}`)
    }
  }
}
