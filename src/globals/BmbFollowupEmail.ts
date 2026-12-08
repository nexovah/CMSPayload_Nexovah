import type { GlobalConfig } from 'payload'

// The Build My Business "package brochure" follow-up — sent once per Lead, a
// fixed delay after the Lead's own confirmation email (buildBmbEmailHtml in
// leadAutoReply.ts). Content/layout is hardcoded in lib/bmbFollowupEmail.ts
// (same brand shell as the confirmation email) — this global only holds the
// timing and the Razorpay checkout link, so the link can be swapped any time
// with no redeploy.
export const BmbFollowupEmail: GlobalConfig = {
  slug: 'bmb-followup-email',
  label: 'BMB Follow-up Email',
  admin: {
    description:
      'Sent automatically a fixed delay after a Build My Business lead\'s confirmation email — summarizes the full package and ends with a Buy button to the Razorpay payment page.',
    group: 'Sales',
  },
  access: { read: ({ req }) => Boolean(req.user) },
  fields: [
    { name: 'enabled', type: 'checkbox', defaultValue: true, label: 'Send this email' },
    {
      name: 'delaySeconds',
      type: 'number',
      defaultValue: 60,
      label: 'Delay After Lead Confirmation (seconds)',
      admin: { description: 'How long after the lead confirmation email this one goes out. Checked every 60 seconds, so actual timing can run up to a minute later than this value.' },
    },
    {
      name: 'razorpayLink',
      type: 'text',
      label: 'Razorpay Payment Page Link',
      defaultValue: 'https://rzp.io/rzp/SqaWYXST',
      admin: { description: 'The Buy button at the end of the email links here. Update any time with no redeploy.' },
    },
    {
      name: 'subject',
      type: 'text',
      defaultValue: 'Here\'s everything in your ₹9,999/year Business Growth Package | Nexovah Technology',
    },
    { name: 'buttonLabel', type: 'text', defaultValue: 'Buy Now — ₹9,999/year' },
  ],
}
