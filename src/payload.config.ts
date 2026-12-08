import { sqliteAdapter } from '@payloadcms/db-sqlite'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import path from 'path'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'
import sharp from 'sharp'

import { Users } from './collections/Users'
import { Media } from './collections/Media'
import { Pages } from './collections/Pages'
import { Services } from './collections/Services'
import { Showcases } from './collections/Showcases'
import { Blogs } from './collections/Blogs'
import { Leads } from './collections/Leads'
import { Orders } from './collections/Orders'
import { Products } from './collections/Products'
import { Customers as SalesCustomers } from './collections/Customers'
import { Contacts } from './collections/Contacts'
import { Newsletter } from './collections/Newsletter'
import { LeadSources } from './collections/LeadSources'
import { ContactGroups } from './collections/ContactGroups'
import { Campaigns } from './collections/Campaigns'
import { CampaignMedia } from './collections/CampaignMedia'
import { CampaignTemplates } from './collections/CampaignTemplates'
import { CampaignAnalytics } from './collections/CampaignAnalytics'
import { CampaignEnrollments } from './collections/CampaignEnrollments'
import { Categories } from './collections/Categories'
import { Redirects } from './collections/Redirects'
import { SiteSettings } from './globals/SiteSettings'
import { AppSettings } from './globals/AppSettings'
import { N8NSettings } from './globals/N8NSettings'
import { ExpiryReminders } from './globals/ExpiryReminders'
import { PaymentGateway } from './globals/PaymentGateway'
import { OnboardingEmail } from './globals/OnboardingEmail'
import { BmbFollowupEmail } from './globals/BmbFollowupEmail'
import { runDueScheduledCampaigns, resumeDailyLimitPausedCampaigns } from './lib/campaignSend'
import { runDueAutomationSteps } from './lib/automationSend'
import { runDueExpiryReminders } from './lib/expiryReminders'
import { runDueOnboardingEmails } from './lib/onboardingEmail'
import { runDueBmbFollowupEmails } from './lib/bmbFollowupEmail'
import { createOrderEndpoint, verifyPaymentEndpoint } from './endpoints/razorpay'
import { razorpayWebhookEndpoint } from './endpoints/razorpayWebhook'

const SCHEDULED_CAMPAIGN_CHECK_INTERVAL_MS = 60_000
const AUTOMATION_STEP_CHECK_INTERVAL_MS = 60_000
const DAILY_LIMIT_RESUME_CHECK_INTERVAL_MS = 60_000
const EXPIRY_REMINDER_CHECK_INTERVAL_MS = 60_000
const BMB_FOLLOWUP_CHECK_INTERVAL_MS = 60_000
const ONBOARDING_EMAIL_CHECK_INTERVAL_MS = 60_000

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

export default buildConfig({
  serverURL: process.env.NEXT_PUBLIC_SERVER_URL,
  admin: {
    user: Users.slug,
    importMap: { baseDir: path.resolve(dirname) },
  },
  collections: [
    Users,
    Media,
    Pages,
    Services,
    Showcases,
    Blogs,
    Leads,
    Orders,
    Products,
    SalesCustomers,
    Contacts,
    Newsletter,
    LeadSources,
    ContactGroups,
    Campaigns,
    CampaignMedia,
    CampaignTemplates,
    CampaignAnalytics,
    CampaignEnrollments,
    Categories,
    Redirects,
  ],
  globals: [SiteSettings, AppSettings, N8NSettings, ExpiryReminders, PaymentGateway, OnboardingEmail, BmbFollowupEmail],
  endpoints: [createOrderEndpoint, verifyPaymentEndpoint, razorpayWebhookEndpoint],
  editor: lexicalEditor(),
  secret: process.env.PAYLOAD_SECRET || '',
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  db: sqliteAdapter({
    client: {
      url: process.env.DATABASE_URI || '',
    },
    // WAL lets reads proceed while a write is in flight (readers no longer
    // block behind the single writer) — SQLite is still single-writer, but
    // this is what actually matters under a burst of concurrent lead-form
    // submits/page loads from paid traffic. busyTimeout makes a writer that
    // does have to wait for another writer retry for up to 5s instead of
    // failing immediately with SQLITE_BUSY.
    wal: true,
    busyTimeout: 5000,
  }),
  sharp,
  // Every real frontend origin that reads this API — production, dev, and
  // local — needs to be allowed at once; a single FRONTEND_URL value can
  // only ever satisfy one of them, silently CORS-blocking the others.
  // FRONTEND_URL (if set) is prepended so it always wins as the primary.
  cors: [
    ...(process.env.FRONTEND_URL ? [process.env.FRONTEND_URL] : []),
    'https://nexovah.com',
    'https://dev.nexovah.com',
    'http://localhost:8443',
  ],
  csrf: [
    ...(process.env.FRONTEND_URL ? [process.env.FRONTEND_URL] : []),
    'https://nexovah.com',
    'https://dev.nexovah.com',
    'http://localhost:8443',
  ],
  onInit: async (payload) => {
    // Polls for campaigns whose scheduled send time has arrived. Runs
    // in-process — fine for this app's current scale/deployment shape
    // (a single Next.js server), but won't survive across multiple server
    // instances without a real job queue if this is ever horizontally scaled.
    setInterval(() => {
      runDueScheduledCampaigns(payload).catch((err) => payload.logger.error(`Scheduled campaign check failed: ${err instanceof Error ? err.message : err}`))
    }, SCHEDULED_CAMPAIGN_CHECK_INTERVAL_MS)

    // Polls for drip campaign enrollments whose next step is due. Same
    // in-process caveat as above.
    setInterval(() => {
      runDueAutomationSteps(payload).catch((err) => payload.logger.error(`Drip automation check failed: ${err instanceof Error ? err.message : err}`))
    }, AUTOMATION_STEP_CHECK_INTERVAL_MS)

    // Resumes one-shot campaigns paused mid-send by a provider's daily
    // limit, once a new day has begun.
    setInterval(() => {
      resumeDailyLimitPausedCampaigns(payload).catch((err) => payload.logger.error(`Daily-limit resume check failed: ${err instanceof Error ? err.message : err}`))
    }, DAILY_LIMIT_RESUME_CHECK_INTERVAL_MS)

    // Polls Customers for whoever's package expiry falls exactly 7 days, 3
    // days, or 0 days (today) from now, sending the matching configured
    // reminder template. Same in-process caveat as the others above.
    setInterval(() => {
      runDueExpiryReminders(payload).catch((err) => payload.logger.error(`Expiry reminder check failed: ${err instanceof Error ? err.message : err}`))
    }, EXPIRY_REMINDER_CHECK_INTERVAL_MS)

    // Polls paid Orders for the post-purchase onboarding email — sent once,
    // a fixed delay (default 60s) after the order confirmation email. Same
    // in-process caveat as the others above.
    setInterval(() => {
      runDueOnboardingEmails(payload).catch((err) => payload.logger.error(`Onboarding email check failed: ${err instanceof Error ? err.message : err}`))
    }, ONBOARDING_EMAIL_CHECK_INTERVAL_MS)

    // Polls Build My Business Leads for the package-brochure follow-up
    // email — sent once, a fixed delay (default 60s) after the lead
    // confirmation email. Same in-process caveat as the others above.
    setInterval(() => {
      runDueBmbFollowupEmails(payload).catch((err) => payload.logger.error(`BMB follow-up email check failed: ${err instanceof Error ? err.message : err}`))
    }, BMB_FOLLOWUP_CHECK_INTERVAL_MS)
  },
})
