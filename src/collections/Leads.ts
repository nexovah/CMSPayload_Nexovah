import type { CollectionConfig } from 'payload'
import { syncContactAfterLeadChange } from '../hooks/syncContact'
import { defaultLeadSourceToWebsite } from '../hooks/defaultLeadSource'
import { sendLeadAutoReply } from '../hooks/sendLeadAutoReply'
import { forwardLeadToN8n } from '../hooks/n8nWebhook'
import { sendMetaLeadCapiEvent } from '../hooks/metaCapi'
import { computeLeadQualification } from '../hooks/leadQualification'
import { enforceLeadRequiredFields } from '../hooks/enforceLeadRequiredFields'

// The "CRM" — every Contact form + Get a Quote form submission lands here,
// tagged by formType so the two are filterable without needing two collections.
export const Leads: CollectionConfig = {
  slug: 'leads',
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'status', 'formType', 'qualified', 'source', 'email', 'phone', 'companyName', 'serviceCategory', 'createdAt'],
    group: 'CRM',
    listSearchableFields: ['name', 'email', 'phone', 'companyName', 'message', 'utmSource', 'utmCampaign'],
  },
  access: {
    read: ({ req }) => Boolean(req.user),
    create: () => true, // public form submissions
    update: ({ req }) => Boolean(req.user),
    delete: ({ req }) => Boolean(req.user),
  },
  fields: [
    { name: 'name', type: 'text', required: true },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'new',
      options: [
        { label: 'New', value: 'new' },
        { label: 'Contacting', value: 'contacting' },
        { label: 'In Progress', value: 'in-progress' },
        { label: 'Follow-Up Later', value: 'follow-up-later' },
        { label: 'Qualified', value: 'qualified' },
        { label: 'Not a Fit', value: 'not-a-fit' },
        { label: 'Converted', value: 'converted' },
      ],
      admin: {
        description: 'Flag where this lead stands. Editable directly from the table (no need to open the lead) or from this detail view.',
        components: {
          Cell: '/components/admin/leads/LeadStatusCell#LeadStatusCell',
        },
      },
    },
    // Not required — Design My Website's step 2 makes email optional by
    // design (WhatsApp number is the real contact channel there).
    { name: 'email', type: 'email' },
    { name: 'phone', type: 'text' },
    {
      name: 'formType',
      type: 'select',
      required: true,
      options: [
        { label: 'Contact Form', value: 'contact' },
        { label: 'Get a Quote', value: 'quote' },
        { label: 'Design My Website Form (legacy)', value: 'design-my-website' },
        { label: 'Build My Business Form', value: 'build-my-business' },
        { label: 'CRM Form', value: 'crm' },
      ],
    },
    { name: 'companyName', type: 'text' },
    {
      name: 'website',
      type: 'text',
      admin: { description: 'e.g. https://example.com — must include a valid domain extension (.com, .in, .eu, etc).' },
      validate: (value: string | null | undefined) => {
        if (!value) return true
        const domainPattern = /^(https?:\/\/)?(www\.)?[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+([/?#].*)?$/
        return domainPattern.test(value) || 'Enter a valid website URL (e.g. https://example.com, .in, .eu).'
      },
    },
    {
      name: 'serviceCategory',
      type: 'select',
      admin: { description: 'Step 2 of the Get a Quote form — optional.' },
      options: [
        { label: 'UI/UX Design', value: 'ui-ux-design' },
        { label: 'Web Design', value: 'web-design' },
        { label: 'Application Development', value: 'application-development' },
        { label: 'AI Powered Website', value: 'ai-powered-website' },
        { label: 'AI Powered Social Media Design', value: 'ai-powered-social-media-design' },
        { label: 'Mobile App Development', value: 'mobile-app-development' },
        { label: 'Automation Service Integration', value: 'automation-service-integration' },
        { label: 'Branding Design', value: 'branding-design' },
        { label: 'Custom Services', value: 'custom-services' },
        { label: 'Other', value: 'other' },
      ],
    },
    {
      name: 'timelineDays',
      type: 'number',
      label: 'Timeline (days)',
      admin: { description: 'Requested project timeline, in total days — Get a Quote step 2, optional.' },
    },
    {
      name: 'budgetCurrency',
      type: 'select',
      admin: { description: 'Auto-detected from the visitor\'s country (India = INR, elsewhere = USD) at submission time.' },
      options: [
        { label: 'INR', value: 'INR' },
        { label: 'USD', value: 'USD' },
      ],
    },
    {
      name: 'budget',
      type: 'select',
      admin: { description: 'Get a Quote step 2, optional. Options shown to the visitor depend on budgetCurrency.' },
      options: [
        { label: 'Under 5K INR', value: 'inr-under-5k' },
        { label: '5K-30K INR', value: 'inr-5k-30k' },
        { label: '30K-100K INR', value: 'inr-30k-100k' },
        { label: '1L+ INR', value: 'inr-1l-plus' },
        { label: '5L+ INR', value: 'inr-5l-plus' },
        { label: '10L+ INR', value: 'inr-10l-plus' },
        { label: 'Below $100', value: 'usd-under-100' },
        { label: '$100 - $500', value: 'usd-100-500' },
        { label: '$500 - $1000', value: 'usd-500-1000' },
        { label: '$1000 - $2000', value: 'usd-1000-2000' },
        { label: '$2000 - $5000', value: 'usd-2000-5000' },
        { label: '$5000 - $10000', value: 'usd-5000-10000' },
        { label: '$10000 Above', value: 'usd-10000-above' },
      ],
    },
    {
      name: 'message',
      type: 'textarea',
      label: 'Message / Project Scope',
      admin: { description: 'Labeled "Message" on the Contact form, "Project Scope" on the Get a Quote form.' },
    },
    {
      name: 'businessRole',
      type: 'select',
      admin: { description: 'Build My Business qualifying question — "You are:"' },
      options: [
        { label: 'Owner / Founder', value: 'owner' },
        { label: 'Manager / Partner', value: 'manager' },
        { label: 'Freelancer / Agency', value: 'freelancer' },
      ],
    },
    {
      name: 'registrationStatus',
      type: 'select',
      admin: { description: 'Build My Business qualifying question — is the business registered?' },
      options: [
        { label: 'Yes, registered', value: 'registered' },
        { label: 'Applied', value: 'applied' },
        { label: 'Not yet', value: 'not-yet' },
      ],
    },
    {
      name: 'goLiveTimeline',
      type: 'select',
      admin: { description: 'Build My Business qualifying question — when do they want to go live?' },
      options: [
        { label: 'This week', value: 'this-week' },
        { label: 'Next week', value: 'next-week' },
        { label: 'This month', value: 'this-month' },
        // Kept only so leads saved before 10 Dec 2026 still display; no longer offered on the form.
        { label: 'No Time Limit (old form)', value: 'exploring' },
      ],
    },
    // The two fields below belong to the previous version of the form
    // (before 10 Dec 2026). Kept read-only so older leads keep their answers.
    {
      name: 'businessStage',
      type: 'select',
      admin: { description: 'Old form (before 10 Dec 2026) — is the business running yet?', readOnly: true },
      options: [
        { label: "Yes, it's running", value: 'running' },
        { label: 'Launching soon', value: 'launching' },
        { label: 'Just an idea', value: 'idea' },
      ],
    },
    {
      name: 'budgetFit',
      type: 'select',
      admin: { description: 'Old form (before 10 Dec 2026) — is ₹9,999/year within budget?', readOnly: true },
      options: [
        { label: 'Yes, ready', value: 'yes' },
        { label: 'Need to discuss', value: 'discuss' },
        { label: 'Partial Payment', value: 'no' },
      ],
    },
    {
      name: 'qualified',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        description: 'Set automatically from the 3 qualifying answers above — true only if all 3 are serious answers. Unqualified Build My Business submissions are still saved here but are not reported to Meta/GA4 as a conversion.',
        readOnly: true,
      },
    },
    {
      name: 'source',
      type: 'relationship',
      relationTo: 'lead-sources',
      admin: { description: 'Where this lead came from. Use "+ Add new" in this field to create a new source on the fly.' },
    },
    { name: 'sourcePage', type: 'text' },
    { name: 'utmSource', type: 'text' },
    { name: 'utmMedium', type: 'text' },
    { name: 'utmCampaign', type: 'text' },
    {
      name: 'metaEventId',
      type: 'text',
      admin: {
        hidden: true,
        description: 'Client-generated id sent with the form submission — reused as the Meta Pixel event_id so the browser-side fbq(\'track\', \'Lead\') and this server-side Conversions API send get deduplicated as one event, not counted twice.',
      },
    },
    {
      name: 'whatsappOptIn',
      type: 'checkbox',
      defaultValue: false,
      admin: { description: 'Design My Website step 2 — customer explicitly ticked the WhatsApp consent checkbox (required by Meta before a business can message first).' },
    },
    { name: 'optInAt', type: 'date', admin: { description: 'Timestamp the consent checkbox was ticked, read-only.', readOnly: true } },
    { name: 'optInText', type: 'text', admin: { description: 'Exact consent label text shown to the customer at the time — kept verbatim for compliance, not re-derived later if the copy changes.', readOnly: true } },
    { name: 'contact', type: 'relationship', relationTo: 'contacts', admin: { readOnly: true } },
    { name: 'note', type: 'richText', admin: { description: 'Internal note — not shown to the lead/contact.' } },
    {
      name: 'bmbFollowupSentAt',
      type: 'date',
      admin: { description: 'Timestamp the BMB package-brochure follow-up email was sent — read-only, set by the scheduler.', readOnly: true, hidden: true },
    },
  ],
  hooks: {
    beforeChange: [defaultLeadSourceToWebsite, enforceLeadRequiredFields, computeLeadQualification],
    afterChange: [syncContactAfterLeadChange, sendLeadAutoReply, forwardLeadToN8n, sendMetaLeadCapiEvent],
  },
}
