/**
 * Reference content for sales campaigns, the 14-day trial and sales training.
 * Seeded once (create-only), then edited by management in the app, so later
 * edits are never overwritten. Prices and rules come from the December 2026
 * management documents (trial workflow, development specification and the
 * post-trial package guide). Nothing here invents performance claims.
 */

export interface SeedPackage { code: string; name: string; group: 'A' | 'B'; tier: string; price: string; features: string; idealFor: string; exclusions: string; terms: string; deliverables: { contentTypeKey: string; quantity: number }[] }

const A_TERMS = 'Four-week cycle. Facebook, Instagram, TikTok and ongoing ad management included; client-funded media spend is separate. LinkedIn optional at LKR 10,000 per cycle. One business, one branch and one language (Sinhala or English) unless agreed. Two consolidated revision rounds per content batch. No guaranteed sales, enquiries or follower counts.';
const B_TERMS = 'Monthly content package. Advertising and boosting budgets excluded. Account management, publishing, ad management and reporting are NOT included unless separately approved in writing. Offered to non-converted trial clients after the decision period — not an automatic discount.';
const REELS = 'Reel options within the allowance: AI-generated video; client product footage edited with optional AI voice-over; client-recorded presenter video. DP presenter or on-site filming by separate quotation.';

export const PACKAGES: SeedPackage[] = [
  { code: 'SMM-A-ESSENTIAL', name: 'Package A · Essential', group: 'A', tier: 'Essential', price: '28900', idealFor: 'Businesses establishing a professional online presence.',
    features: `8 posts / 2 reels / 4 stories per four weeks\nRecommended media budget: LKR 10,000 (total with ads LKR 38,900)\nFacebook, Instagram and TikTok management, basic profile optimisation\nFour-week content calendar, approval, scheduling and publishing\nInitial business understanding and basic account audit\nOne basic Meta campaign setup + ongoing ad management\nEnd-of-cycle reach, engagement and follower report\n${REELS}`,
    exclusions: 'Detailed competitor research, scheduled strategy consultation, lead tracking.', terms: A_TERMS,
    deliverables: [{ contentTypeKey: 'static_post', quantity: 8 }, { contentTypeKey: 'reel', quantity: 2 }, { contentTypeKey: 'story', quantity: 4 }] },
  { code: 'SMM-A-STARTER', name: 'Package A · Starter (recommended)', group: 'A', tier: 'Starter', price: '42500', idealFor: 'Recommended continuation package for businesses seeking consistent visibility and more enquiries.',
    features: `14 posts / 4 reels / 6 stories per four weeks (feed: 4, 3, 3, 4 posts by week)\nRecommended media budget: LKR 15,000 (total with ads LKR 57,500)\nFacebook, Instagram and TikTok; initial audit, profile/cover optimisation, WhatsApp links, Highlights setup\nReel concepts, scripts and filming guidance\nBasic local competitor review and target customer identification\nOne Meta campaign setup if advertising is selected; WhatsApp/Messenger response templates\nBiweekly performance checks, one 30-minute strategy consultation, end-of-cycle report\n${REELS}`,
    exclusions: 'Lead forms and weekly enquiry tracking (Growth and above).', terms: A_TERMS,
    deliverables: [{ contentTypeKey: 'static_post', quantity: 14 }, { contentTypeKey: 'reel', quantity: 4 }, { contentTypeKey: 'story', quantity: 6 }] },
  { code: 'SMM-A-GROWTH', name: 'Package A · Growth', group: 'A', tier: 'Growth', price: '69500', idealFor: 'Businesses expanding reach with a structured customer acquisition strategy.',
    features: `18 posts / 6 reels / 8 stories per four weeks\nRecommended media budget: LKR 20,000 (total with ads LKR 89,500)\nDetailed audit, Highlights optimisation, basic comment monitoring and enquiry forwarding\nDetailed market analysis, audience segmentation, competitor positioning\nUp to two Meta campaign group setups, lead forms, weekly enquiry tracking and ad optimisation\nWeekly performance tracking, two 30-minute consultations, detailed final report\n${REELS}`,
    exclusions: 'Google Business Profile support, retargeting (Premium).', terms: A_TERMS,
    deliverables: [{ contentTypeKey: 'static_post', quantity: 18 }, { contentTypeKey: 'reel', quantity: 6 }, { contentTypeKey: 'story', quantity: 8 }] },
  { code: 'SMM-A-PREMIUM', name: 'Package A · Premium', group: 'A', tier: 'Premium', price: '99500', idealFor: 'Brands strengthening positioning and scaling customer acquisition.',
    features: `22 posts / 8 reels / 12 stories per four weeks\nRecommended media budget: LKR 30,000 (total with ads LKR 129,500)\nComprehensive audit and optimisation; basic Google Business Profile support (subject to access)\nComment and enquiry monitoring during agreed hours\nMonthly competitor monitoring, customer segmentation and journey analysis\nUp to three Meta campaign group setups; conditional retargeting; weekly A/B testing when ads are active\nWeekly KPI dashboard, four weekly consultations (up to 20 min), comprehensive final report and action plan\n${REELS}`,
    exclusions: 'Paid media, on-site production, travel, subscriptions and custom development.', terms: A_TERMS,
    deliverables: [{ contentTypeKey: 'static_post', quantity: 22 }, { contentTypeKey: 'reel', quantity: 8 }, { contentTypeKey: 'story', quantity: 12 }] },
  { code: 'SMM-B-MINI', name: 'Package B · Mini Presence', group: 'B', tier: 'Mini Presence', price: '8000', idealFor: 'Fallback for non-converted trial clients with a very small budget.', features: '4 AI-designed posts per month\nNo promotional videos', exclusions: 'Account management, publishing, ad management and reporting.', terms: B_TERMS, deliverables: [{ contentTypeKey: 'static_post', quantity: 4 }] },
  { code: 'SMM-B-ESSENTIAL', name: 'Package B · Essential', group: 'B', tier: 'Essential', price: '15000', idealFor: 'Fallback content package.', features: '6 AI-designed posts per month\n2 AI promotional videos (15–20 sec)', exclusions: 'Account management, publishing, ad management and reporting.', terms: B_TERMS, deliverables: [{ contentTypeKey: 'static_post', quantity: 6 }, { contentTypeKey: 'ai_video', quantity: 2 }] },
  { code: 'SMM-B-GROWTH', name: 'Package B · Growth', group: 'B', tier: 'Growth', price: '20000', idealFor: 'Fallback content package.', features: '8 AI-designed posts per month\n2 AI promotional videos (15–30 sec)', exclusions: 'Account management, publishing, ad management and reporting.', terms: B_TERMS, deliverables: [{ contentTypeKey: 'static_post', quantity: 8 }, { contentTypeKey: 'ai_video', quantity: 2 }] },
  { code: 'SMM-B-BUSINESS', name: 'Package B · Business', group: 'B', tier: 'Business', price: '30000', idealFor: 'Fallback content package.', features: '12 AI-designed posts per month\n3 AI promotional videos (15–30 sec)', exclusions: 'Account management, publishing, ad management and reporting.', terms: B_TERMS, deliverables: [{ contentTypeKey: 'static_post', quantity: 12 }, { contentTypeKey: 'ai_video', quantity: 3 }] },
  { code: 'SMM-B-PREMIUM', name: 'Package B · Premium', group: 'B', tier: 'Premium', price: '42500', idealFor: 'Fallback content package.', features: '16 AI-designed posts per month\n4 AI promotional videos (15–30 sec)', exclusions: 'Account management, publishing, ad management and reporting.', terms: B_TERMS, deliverables: [{ contentTypeKey: 'static_post', quantity: 16 }, { contentTypeKey: 'ai_video', quantity: 4 }] },
];

/** Optional add-ons from the package guide (suggested fees, final scope confirmed in the quotation). */
export const ADD_ONS: [string, string][] = [
  ['Additional static post', 'LKR 1,500'], ['Additional carousel (up to 5 slides)', 'LKR 3,000'], ['Additional Story', 'LKR 750'], ['Additional edited reel', 'LKR 3,500'],
  ['Additional AI-generated reel', 'From LKR 5,000'], ['Facebook cover design', 'LKR 2,500'], ['WhatsApp catalogue setup', 'From LKR 5,000'], ['Google Business Profile setup', 'From LKR 5,000'],
  ['Additional Meta campaign setup', 'From LKR 4,000'], ['LinkedIn management (per four-week cycle)', 'LKR 10,000'], ['Other additional platform management', 'From LKR 8,000'],
  ['Additional language adaptation', 'From LKR 5,000'], ['Additional branch management', 'From LKR 10,000'], ['Customer message management', 'From LKR 15,000'],
  ['Professional product photography', 'From LKR 15,000'], ['Professional on-site videography', 'From LKR 25,000'], ['Company-provided presenter (per reel)', 'Separate quotation'],
  ['Catalogue, website, CRM or inventory system', 'Separate quotation'], ['Package B custom: individual AI-designed post', 'LKR 2,000'], ['Package B custom: individual AI promotional reel', 'LKR 5,000'],
];

export const TEMPLATES: { name: string; category: string; channel: string; body: string }[] = [
  { name: 'Trial · Initial WhatsApp', category: 'trial', channel: 'whatsapp', body: 'Hello {{name}}, thank you for applying for Dulan Progiciel’s 14-day complimentary digital marketing trial. Could you share a convenient time for a short call to discuss your business and how the trial works?' },
  { name: 'Trial · Information pack', category: 'trial', channel: 'whatsapp', body: 'Hello {{name}}, we are sharing our trial structure, service packages and examples of our work for your review. The trial has no service fees; a minimum USD 20 advertising budget is required. Please let us know a convenient time to discuss.' },
  { name: 'Trial · Day 1 welcome', category: 'trial', channel: 'whatsapp', body: 'Hello {{name}}, welcome to your 14-day complimentary digital marketing trial with Dulan Progiciel! Your trial starts today ({{startDate}}). Over the next two weeks we will publish 4 promotional posts and 2 reels on Facebook and Instagram and manage your Meta ads. We will share your first-week report on Day 7.' },
  { name: 'Trial · Day 7', category: 'trial', channel: 'whatsapp', body: 'Your first week is complete! Please find your week-one performance report and our paid package options attached. We would be happy to discuss your feedback and future marketing goals.' },
  { name: 'Trial · Day 12', category: 'trial', channel: 'whatsapp', body: 'Your complimentary trial is nearing completion. We have attached our package options again for your review. Please let us know if you would like to discuss continuing after the trial.' },
  { name: 'Trial · Day 14', category: 'trial', channel: 'whatsapp', body: 'Your 14-day trial is now complete. Complimentary posting, reels and advertising management have ended. Could you share a convenient meeting time to discuss results and next steps? Your full report will be sent on Day 15.' },
  { name: 'Trial · Day 15', category: 'trial', channel: 'whatsapp', body: 'Please find your complete trial performance report attached. You have one week after Day 15 (until {{deadline}}) to confirm whether you wish to continue under a paid package. No additional complimentary services are provided during this period.' },
  { name: 'Trial · Fallback offer', category: 'trial', channel: 'whatsapp', body: 'We understand that budgets vary. In addition to our standard packages, we can offer budget-friendly content packages or a custom quotation. Please review the attached options. Trial services have already concluded.' },
  { name: 'Trial · Final notice', category: 'trial', channel: 'whatsapp', body: 'As no paid continuation has been confirmed, we are closing your trial engagement in accordance with the agreement. Our marketing services ended on Day 14 and no ongoing management is provided. Any designated company-owned trial resources will be handled under the agreed account terms. Thank you for the opportunity to support your business.' },
  { name: 'Sales · Outbound introduction email', category: 'sales', channel: 'email', body: 'Subject: An idea for {{business}}\n\nDear {{name}},\n\nMy name is {{rep}} from Dulan Progiciel, a Sri Lankan company that builds websites, business systems and custom software, and manages social media marketing for local businesses.\n\nWhile looking at {{business}} I noticed [specific, verified observation from your research]. We have helped businesses solve similar problems with [relevant service].\n\nWould you be open to a 15-minute call this week to see whether it could be useful for you?\n\nKind regards,\n{{rep}}\nDulan Progiciel — Custom Software. Smarter Business.' },
  { name: 'Sales · LinkedIn connection note', category: 'sales', channel: 'email', body: 'Hello {{name}}, I work with Sri Lankan businesses on websites, business systems and social media marketing. I came across {{business}} and noticed [observation]. I would be glad to connect and share an idea that may help.' },
];

// ------------------------------------------------------------------ training
type Q = { q: string; choices: string[]; correct: number; explain?: string };
export interface SeedModule { day: number; position: number; title: string; track: 'all' | 'inbound' | 'outbound'; minutes: number; content: string; script?: string; quiz?: Q[]; practical?: string }

export const TRAINING_PROGRAM = {
  seedKey: 'sales-onboarding-v1',
  title: 'Sales Representative Onboarding (Inbound & Outbound)',
  description: 'Five-day self-paced programme for new inbound and outbound sales representatives: our company and services, the 14-day free trial, Package A and B, approved sales scripts, objection handling, the rules we never break and a final assessment. One day opens at a time; finish each day’s lessons and quizzes to unlock the next.',
  audience: 'all', durationDays: 5, passMark: 80,
};

export const TRAINING_MODULES: SeedModule[] = [
  // ---------------------------------------------------------------- Day 1
  { day: 1, position: 1, track: 'all', minutes: 20, title: 'Welcome to Dulan Progiciel',
    content: `# Who we are
Dulan Progiciel (Pvt) Ltd is a Sri Lankan technology and marketing company. Our line is “Custom Software. Smarter Business.” We help local businesses grow with software and digital marketing.

# What we sell — three service categories
- Website Development — business websites and online catalogues.
- Business Systems & Custom Software — management systems, CRM, inventory and custom software built for the client’s process.
- Social Media Management — content, publishing, Meta advertising management and reporting (Package A), plus budget-friendly content packages (Package B).

# Our current campaigns
- 14-Day Free Digital Marketing Trial — open to eligible businesses in every industry. Applicants come from Meta (Facebook/Instagram) lead forms.
- Hardware & Tourism acquisition — 6 December 2026 to 28 February 2027. We offer websites, business systems and social media management to hardware businesses and tourism businesses (hotels, villas, tour operators).

# Your role
- Inbound representatives contact screened trial applicants (WhatsApp first, then a call) and guide them into the trial and then a paid package.
- Outbound representatives contact researched, approved prospects by phone, email or LinkedIn and turn them into proposals and paid work.
- Everyone records every conversation in DP ONE. If it is not in the system, it did not happen.

# How we sell
We sell honestly. We explain what is included and what is not, we never guarantee sales, enquiries or follower numbers, and we never invent results. Clients stay with us because the work is good and the promises are true.`,
    quiz: [
      { q: 'Which three service categories does Dulan Progiciel sell?', choices: ['Website Development; Business Systems & Custom Software; Social Media Management', 'Printing; Hardware supply; Tourism packages', 'Only social media posts', 'Accounting; HR; Payroll services'], correct: 0 },
      { q: 'Which industries does the Hardware & Tourism campaign target?', choices: ['All industries', 'Hardware and Tourism only', 'Restaurants and retail', 'Education'], correct: 1 },
      { q: 'A client asks: “Can you guarantee 100 new customers a month?” What is our position?', choices: ['Yes, promise it to close the sale', 'Promise it only for Premium', 'We never guarantee sales, enquiries or follower numbers', 'Say “probably” and move on'], correct: 2, explain: 'Our package terms state clearly: no guaranteed sales, revenue, enquiries, bookings or follower counts.' },
      { q: 'Where must every call and WhatsApp conversation be recorded?', choices: ['In a personal notebook', 'In DP ONE on the lead record', 'Nowhere — only the result matters', 'In a personal WhatsApp group'], correct: 1 },
    ] },
  { day: 1, position: 2, track: 'all', minutes: 20, title: 'Your daily routine in DP ONE',
    content: `# Start of day
- Open Campaigns → choose your campaign → Leads. Filter to “My leads”.
- Work the “Next action” column from the top: overdue first (red), then today.
- Check Notifications for new assignments, booked calls and trial milestones due.

# Every contact gets logged
- After sending a WhatsApp message, press the matching button (Intro sent, Information pack sent) so the follow-up clock starts from the real send time.
- After a call, log the outcome: answered, no answer, reschedule or declined. A reply from the client stops the no-response sequence automatically.
- Always set the next follow-up date. A lead with no next step is a lost lead.

# Statuses tell the truth
New → Contact requested → Information sent / Call booked → Qualified → Awaiting agreement / payment → Ready to start → Trial enrolled. Alternative outcomes are Not interested, Disqualified and Waiting list — these always need a reason.

# Never create duplicates
Before adding a lead, search by phone, email and business name. If the business already exists, DP ONE links your campaign to the existing record instead of creating a new one. Ask your manager if someone else owns it.

# Templates and resources
Approved WhatsApp/email templates, package prices and PDFs live in the campaign’s “Packages & scripts” tab. Use them — they are the versions management approved.`,
    quiz: [
      { q: 'You sent the information pack by WhatsApp. What must you do in DP ONE?', choices: ['Nothing', 'Press “Information pack sent” so the 2-day call reminder starts from the real send time', 'Mark the lead Won', 'Delete the lead'], correct: 1 },
      { q: 'Which statuses always require a reason?', choices: ['New and Qualified', 'Not interested, Disqualified and Waiting list', 'Only Won', 'None'], correct: 1 },
      { q: 'You find the business already exists in DP ONE. What do you do?', choices: ['Create a new lead anyway', 'Link to the existing record (and ask your manager if it has another owner)', 'Change the business name slightly and save', 'Ignore the lead'], correct: 1 },
    ] },
  // ---------------------------------------------------------------- Day 2
  { day: 2, position: 1, track: 'all', minutes: 25, title: 'The 14-Day Free Digital Marketing Trial',
    content: `# What the client gets — free of service fees
- Facebook and Instagram only during the trial.
- 4 promotional posts and 2 promotional reels.
- Business and competitor research, audience targeting and a marketing strategy.
- Meta ads management (Facebook and Instagram).
- A week-one insights report (Day 7) and a full final report (Day 15).

# What the client pays
- No service fee (LKR 0).
- A minimum advertising budget of USD 20 (or the agreed LKR equivalent), paid by the client and used only for ads — standard split USD 10 per week × 2.
- Spent advertising funds are non-refundable.

# Before the trial can start (all required)
1. Signed trial agreement uploaded.
2. Finance has verified the USD 20 advertising budget. A payment reference or screenshot alone is not enough.
3. Business details, branding, footage and page access collected; we record whether the pages are client-owned or company-owned trial resources.
4. Team assigned and the official start date confirmed.

# The timeline (Day 1 = confirmed start date)
- Day 1: welcome message, content and ads start.
- Day 7: week-one report + Package A prices.
- Day 12: “trial ending soon” reminder + Package A again.
- End of Day 14: ALL free posting, reels and ad management stop.
- Day 15: full final report to every client — even if they never replied.
- Decision period: one week after Day 15. Example: start 8 Dec → Day 14 is 21 Dec → Day 15 is 22 Dec → decision deadline 29 Dec.

# What is not included
Company presenter, on-site filming, photography/travel and extra content need a separate quotation approved by the client before production. There is no automatic renewal and no free extension.`,
    quiz: [
      { q: 'What does the client pay for the 14-day trial?', choices: ['LKR 28,900 service fee', 'No service fee, but a minimum USD 20 advertising budget', 'Nothing at all', 'USD 20 per day'], correct: 1 },
      { q: 'Which platforms are included in the trial?', choices: ['Facebook, Instagram and TikTok', 'Facebook and Instagram only', 'LinkedIn only', 'All platforms'], correct: 1 },
      { q: 'How much content is included?', choices: ['8 posts, 2 reels, 4 stories', '4 promotional posts and 2 reels', '1 post per day', 'Unlimited'], correct: 1 },
      { q: 'A trial starts on 8 December. When is the decision deadline?', choices: ['21 December', '22 December', '29 December', '5 January'], correct: 2, explain: 'Day 15 = 22 Dec; deadline = Day 15 + 7 days = 29 Dec.' },
      { q: 'The client sent a payment screenshot. Can the trial start?', choices: ['Yes, immediately', 'Only after Finance verifies the payment and the signed agreement is uploaded', 'Yes, if the client is friendly', 'Only on weekends'], correct: 1 },
    ] },
  { day: 2, position: 2, track: 'all', minutes: 20, title: 'Package A — full social media management',
    content: `# Package A (per four-week cycle, LKR)
- Essential — 28,900 · 8 posts / 2 reels / 4 stories · recommended ads 10,000 (total 38,900)
- Starter (recommended) — 42,500 · 14 / 4 / 6 · recommended ads 15,000 (total 57,500)
- Growth — 69,500 · 18 / 6 / 8 · recommended ads 20,000 (total 89,500)
- Premium — 99,500 · 22 / 8 / 12 · recommended ads 30,000 (total 129,500)

# Included in every Package A tier
- Facebook, Instagram and TikTok management and ongoing ad management. Only the client-funded ad spend is separate.
- Content creation, scheduling and publishing after client approval.
- LinkedIn is optional at LKR 10,000 per cycle.

# How the tiers differ (key points)
- Starter adds reel scripts, basic competitor review, biweekly checks and one 30-minute consultation.
- Growth adds lead forms, weekly enquiry tracking, up to two Meta campaign groups and two consultations.
- Premium adds basic Google Business Profile support, comment monitoring during agreed hours, retargeting (conditional) and four weekly consultations.

# When to present Package A
At the information/call stage, on Day 7 and on Day 12. Recommend Starter for most businesses that want consistent visibility.

# Add-ons (suggested fees)
Extra static post 1,500 · carousel 3,000 · story 750 · edited reel 3,500 · AI reel from 5,000 · Facebook cover 2,500 · on-site videography from 25,000 · company presenter by quotation. Final add-on fees are confirmed in the quotation.`,
    quiz: [
      { q: 'Which Package A tier do we recommend for most businesses?', choices: ['Essential', 'Starter', 'Growth', 'Premium'], correct: 1 },
      { q: 'What is the Starter service fee per four-week cycle?', choices: ['LKR 28,900', 'LKR 42,500', 'LKR 57,500', 'LKR 69,500'], correct: 1 },
      { q: 'Is TikTok included in paid Package A?', choices: ['Yes, in every tier', 'Only Premium', 'No', 'Only with LinkedIn'], correct: 0 },
      { q: 'Is the advertising media spend included in the Package A fee?', choices: ['Yes', 'No — ad management is included, the media spend is client-funded and separate', 'Only for Growth', 'Only in the first month'], correct: 1 },
    ] },
  { day: 2, position: 3, track: 'all', minutes: 15, title: 'Package B, custom quotations and our other services',
    content: `# Package B — budget-friendly content (monthly, LKR)
- Mini Presence 8,000 · 4 AI posts · no videos
- Essential 15,000 · 6 AI posts · 2 × 15–20 sec AI videos
- Growth 20,000 · 8 AI posts · 2 × 15–30 sec
- Business 30,000 · 12 AI posts · 3 × 15–30 sec
- Premium 42,500 · 16 AI posts · 4 × 15–30 sec
Custom: individual AI-designed post LKR 2,000; individual AI promotional reel LKR 5,000.

# Rules for Package B
- Offer it only after the one-week decision period, to trial clients who did not convert. It is a fallback, not an automatic discount.
- Package B does NOT include account management, publishing, ad management or reporting unless management approves it in writing.
- Always say the group: “Package A Essential” and “Package B Essential” are different packages.
- Do not quote savings figures — only the approved prices.

# Websites and business systems
Website Development and Business Systems & Custom Software are quoted per project. Find out the problem, the users, the must-have features and the budget, then create a proposal in DP ONE for management approval. Never promise a price or a deadline before the proposal is approved.`,
    quiz: [
      { q: 'When may you offer Package B to a trial client?', choices: ['At the first call', 'On Day 7', 'After the one-week decision period if they have not converted', 'Whenever they hesitate'], correct: 2 },
      { q: 'Does Package B include publishing and ad management?', choices: ['Yes, always', 'No, unless separately approved in writing', 'Only Premium', 'Only for hardware businesses'], correct: 1 },
      { q: 'A hardware business wants an inventory system. What do you do?', choices: ['Quote LKR 42,500', 'Collect requirements and create a proposal for approval', 'Offer Package B', 'Tell them we do not do that'], correct: 1 },
    ] },
  // ---------------------------------------------------------------- Day 3
  { day: 3, position: 1, track: 'inbound', minutes: 30, title: 'Inbound scripts — Meta trial applicants',
    content: `# The contact sequence (applies to every screened applicant)
1. Immediately (T0): send the WhatsApp introduction and press “Intro sent”.
2. No reply after 1 day: send the information pack (trial structure, Package A prices, examples of our work, call invitation) and press “Information pack sent”.
3. No reply 2 days after the information pack: call. Log answered / no answer / reschedule / declined.
4. Final call unanswered: mark Disqualified — no response. Stop outreach. If they reply later, your manager can reopen the lead.
A reply or a booked call stops the no-response steps.

# First call — structure
1. Open and confirm: who you are, why you are calling, permission to talk.
2. Discover: business, customers, current marketing, goals, monthly marketing budget.
3. Explain the trial in plain words (what is free, what they fund, what happens after 14 days).
4. Confirm budget and decision-maker.
5. Agree next step: send the agreement and payment details, or book a follow-up.`,
    script: `WHATSAPP INTRODUCTION (send immediately)
Hello [Name], thank you for applying for Dulan Progiciel’s 14-day complimentary digital marketing trial. Could you share a convenient time for a short call to discuss your business and how the trial works?

FIRST CALL
Opening: “Hello [Name], this is [Your name] from Dulan Progiciel. You applied for our 14-day free digital marketing trial — is now a good time for about ten minutes?”
(If not: “No problem — when would suit you better today or tomorrow?” Book it and log it.)

Discovery:
• “Tell me a little about [Business] — what do you sell and who are your main customers?”
• “How do customers find you today? Do you post on Facebook or Instagram?”
• “What would a successful month look like for you — more calls, more WhatsApp enquiries, more walk-ins?”
• “Roughly how much do you spend on marketing each month, including any boosting?”
• “Who else is involved in decisions about marketing?”

Explain the trial:
“For 14 days our team manages your Facebook and Instagram. We research your business and competitors, create 4 promotional posts and 2 reels, and run Meta ads for you. There is no service fee. The only cost is the advertising budget — a minimum of 20 US dollars, which goes directly into your ads. On Day 7 you get a first-week report, and on Day 15 a full report. After that, you decide whether to continue with one of our paid packages — there is no automatic renewal.”

Confirm and close:
“Does that sound useful for [Business]?” → “Great. I will send you the short trial agreement and the payment details for the ad budget. Once the agreement is signed and our finance team confirms the ad budget, we confirm your start date.”

NO-ANSWER CALL (after the information pack)
Leave a short message if possible: “Hello [Name], this is [Your name] from Dulan Progiciel about your free trial application. I sent our details on WhatsApp — please reply there with a good time to talk.”`,
    quiz: [
      { q: 'An applicant has not replied 1 day after your intro. What next?', choices: ['Disqualify them', 'Send the information pack and log it', 'Call ten times', 'Wait two weeks'], correct: 1 },
      { q: 'The 2-day wait before the call is measured from…', choices: ['the application date', 'the actual information-pack send time', 'the campaign start date', 'Day 1 of the trial'], correct: 1 },
      { q: 'The applicant replies on WhatsApp before your call. What happens to the no-response sequence?', choices: ['It continues', 'It stops — agree a call time and log it', 'They are disqualified', 'Nothing changes'], correct: 1 },
    ] },
  { day: 3, position: 1, track: 'outbound', minutes: 30, title: 'Outbound scripts — researched prospects',
    content: `# Rule number one: approval before outreach
Outbound prospects come from the Lead Research Executive. Contact a prospect only after the research is approved and the lead is assigned to you. Read the research notes first — your opening must mention something specific and true about their business.

# Channels
- Phone first for owner-managed businesses (hardware shops, small hotels, tour operators).
- Email or LinkedIn for larger companies or when the decision-maker is not reachable by phone.
- Log every attempt; follow up at least three times over two weeks before marking Not interested, and always record the reason.

# What to offer
- Hardware: a website or online catalogue, a stock/inventory or billing system, and social media management to promote products and offers.
- Tourism: a booking-ready website, social media and Meta ads to reach travellers, and systems to manage bookings and enquiries.
- Any business ready to try social media marketing: the 14-day free trial.`,
    script: `HARDWARE — COLD CALL OPENER
“Good morning, may I speak to the owner or the person who handles marketing? … Hello [Name], this is [Your name] from Dulan Progiciel. We build websites, business systems and run social media marketing for Sri Lankan businesses. I noticed [specific observation — e.g. your Facebook page has not posted since June / customers can’t see your product range online]. Many hardware businesses we speak to want more customers to see their stock before they visit. Could I ask two quick questions to see if we can help?”

Questions:
• “How do customers usually find out what you have in stock?”
• “How do you track stock and billing today — on paper, Excel or a system?”
• “Is getting more enquiries or saving time on stock the bigger priority right now?”

TOURISM — COLD CALL OPENER
“Hello [Name], this is [Your name] from Dulan Progiciel. I was looking at [Hotel/Villa/Tour company] and saw [observation — e.g. guests can only book by phone / your Instagram has great photos but few recent posts]. We help tourism businesses reach more travellers through social media, Meta ads and booking-ready websites. Would a 15-minute call this week be useful?”

GATEKEEPER
“I understand the owner is busy. Could you tell me the best time to call, or an email address where I can send a short note? It is about getting more customers online.”

CLOSE THE CALL
“Thank you, [Name]. I will send a short summary by email/WhatsApp today and call you on [day] to discuss a proposal.” → Log the call and set the follow-up date in DP ONE.

FOLLOW-UP EMAIL — use the approved template “Sales · Outbound introduction email” and replace the [observation] with a verified finding from the research report.`,
    quiz: [
      { q: 'When may you contact an outbound prospect?', choices: ['As soon as you find them', 'Only after the research is approved and the lead is assigned to you', 'After posting on their Facebook page', 'Any time'], correct: 1 },
      { q: 'What should your opening mention?', choices: ['A generic AI-written compliment', 'A specific, true observation from the approved research', 'A guaranteed sales number', 'Competitor prices'], correct: 1 },
      { q: 'A prospect says “not now”. What do you record?', choices: ['Nothing', 'The outcome, the reason and the next follow-up date', 'Mark the lead Won', 'Delete the lead'], correct: 1 },
    ] },
  { day: 3, position: 2, track: 'all', minutes: 20, title: 'Discovery and qualification',
    content: `# Qualify every lead on facts
Record in DP ONE:
- Actual monthly marketing budget (including advertising).
- Business authenticity — real business, real page or premises.
- Decision-maker — who signs and pays.
- Social page URLs.
- Goals — what result they want.
- Asset readiness — logo, photos, product footage, page access.
- Willingness to fund the USD 20 trial ad budget (trial campaign).

# Qualification outcome
Choose one, with a note: Qualified · Needs review · Waiting list · Not qualified. Budget helps prioritise — it is not an automatic yes or no.

# Good discovery questions
- “What is the one thing you would most like to improve in the next three months?”
- “What have you tried before? What worked, what didn’t?”
- “If we do this well, what changes for your business?”
- “Who else needs to agree before you start?”
Listen more than you talk. Write the client’s own words in the notes — the marketing team uses them.`,
    quiz: [
      { q: 'Which of these is NOT part of our qualification checklist?', choices: ['Decision-maker', 'Willingness to fund the USD 20 trial ad budget', 'The client’s personal home address', 'Social page URLs'], correct: 2 },
      { q: 'A lead has a small budget. What do you do?', choices: ['Reject automatically', 'Use budget to prioritise and record the facts; choose the right outcome with a note', 'Promise a discount', 'Ignore them'], correct: 1 },
      { q: 'Why write the client’s own words in the notes?', choices: ['It is not useful', 'The marketing team uses them for strategy and content', 'To fill space', 'For legal reasons only'], correct: 1 },
    ] },
  // ---------------------------------------------------------------- Day 4
  { day: 4, position: 1, track: 'all', minutes: 30, title: 'Handling objections',
    content: `# The method: Listen → Acknowledge → Clarify → Respond → Confirm
Never argue. Understand the real concern first, answer honestly, then check that the answer helped.

Use the approved responses in the script panel. If a client asks for something outside our approved terms (a discount, a free extension, a guarantee), do not agree on the spot — say you will check with your manager, and log it.`,
    script: `“IT’S TOO EXPENSIVE.”
“I understand — every rupee has to work. Can I ask what you are comparing it with? … Starter is LKR 42,500 for four weeks and includes 14 posts, 4 reels, 6 stories, Facebook, Instagram and TikTok management and ad management. If that is more than you want to invest right now, Essential starts at LKR 28,900. Which matters more to you — the number of posts or the advertising support?”

“I NEED TO THINK ABOUT IT.”
“Of course. So I can help, what part would you like to think over — the price, the timing or whether it will work for your business?” (Answer that point, then agree a specific follow-up date and log it.)

“WHY DO I HAVE TO PAY USD 20 IF THE TRIAL IS FREE?”
“Our service is free for 14 days — the strategy, the 4 posts, the 2 reels and managing your ads. The USD 20 is not our fee; it goes directly into your Facebook and Instagram ads so real customers see your business.”

“CAN YOU GUARANTEE RESULTS?”
“No honest agency can guarantee sales or follower numbers, and we won’t. What we do guarantee is the agreed work, a clear report and honest recommendations. Your Day 7 and Day 15 reports show exactly what happened.”

“I ALREADY HAVE SOMEONE DOING MY PAGE.”
“That’s great. Many clients use the trial to compare. Would it be useful to see a strategy and two weeks of results side by side, with no service fee?”

“I CAN BOOST POSTS MYSELF.”
“You can, and many owners do. The difference is research, targeting and creative made for your customers — and someone watching and adjusting the ads every week.”

“SEND ME DETAILS ON WHATSAPP.”
“Happy to — I’ll send the trial structure and our packages now. When can I call you to answer questions — tomorrow morning or afternoon?”

“CAN YOU EXTEND MY FREE TRIAL?”
“The trial is 14 days under the agreement, and free services stop at the end of Day 14. I can make sure your full report reaches you on Day 15 and help you choose the right package.”`,
    quiz: [
      { q: 'A client asks for a guaranteed number of sales. Best answer?', choices: ['Promise a number', 'Explain we never guarantee results, but we guarantee the agreed work and honest reports', 'Hang up', 'Offer a refund'], correct: 1 },
      { q: '“Why pay USD 20 if the trial is free?” Correct explanation?', choices: ['It is our service fee', 'It goes directly into the client’s ads; our service is free for 14 days', 'It is a deposit we keep', 'It is a tax'], correct: 1 },
      { q: 'A client asks for a free one-week extension. What do you do?', choices: ['Agree immediately', 'Explain the agreed 14 days, do not promise; check with your manager if needed and log it', 'Extend secretly', 'Cancel the trial'], correct: 1 },
      { q: 'What is the first step when you hear an objection?', choices: ['Argue', 'Listen and acknowledge', 'Offer a discount', 'Change the subject'], correct: 1 },
    ] },
  { day: 4, position: 2, track: 'all', minutes: 25, title: 'Trial follow-ups and converting to paid',
    content: `# The conversations that convert
- Day 7: share the week-one report and Package A. Ask what they liked and what they want next.
- Day 12: the trial ends soon — resend Package A, suggest a meeting.
- Day 14: services stop; ask for a meeting time to review results.
- Day 15: full report to every client; state the decision deadline.
- Check-in around Day 15 + 3: ask for the decision.
- Deadline passed without a decision: management decides on the fallback offer (Package B / custom) and closure.

# Converting to paid — the steps in DP ONE
1. Record the meeting outcome and the selected package (group A or B and the tier).
2. Record the agreed scope, fee, ad budget and start date. Custom packages need an approved quotation.
3. Send the paid terms and get written acceptance.
4. Finance issues the invoice and verifies payment. A verbal “yes” or a payment reference is not activation.
5. Finance activates the paid cycle — the same client record continues (no duplicates) and a new four-week project is created.`,
    script: `DAY 7 CALL
“Hello [Name], your first week is complete! I’ve sent your week-one report on WhatsApp. What stood out for you? … Based on what we’re seeing, Starter would keep this momentum going after the trial — 14 posts, 4 reels and ad management every four weeks. Shall we set a time on Day 14 or 15 to review the full results together?”

DAY 15 / DECISION CALL
“Hello [Name], I hope you received the full report. Looking at the results, which package feels right for [Business] — Essential, Starter, Growth or Premium? … Great. I’ll send the paid terms today. Once you confirm in writing, our finance team will send the invoice, and we start your first four-week cycle on [date].”

IF THEY SAY YES VERBALLY
“Thank you! To start, I’ll send the written terms now — please reply to confirm. As soon as finance confirms payment, we schedule your start date.”`,
    quiz: [
      { q: 'The client says “yes, let’s continue” on the phone. Is the paid package active?', choices: ['Yes', 'No — written acceptance, invoice and verified payment come first', 'Yes, if you mark it Won', 'Only on Mondays'], correct: 1 },
      { q: 'Who receives the Day 15 full report?', choices: ['Only clients who replied', 'Every trial client, including non-responders', 'Only Premium clients', 'No one'], correct: 1 },
      { q: 'On conversion, what happens to the client record?', choices: ['A new client is created', 'The same client record continues with a new paid cycle', 'The record is deleted', 'Nothing'], correct: 1 },
    ] },
  // ---------------------------------------------------------------- Day 5
  { day: 5, position: 1, track: 'all', minutes: 20, title: 'Rules we never break',
    content: `# Honesty
- Never guarantee sales, revenue, enquiries, bookings or follower counts.
- Never invent, round up or “estimate” report numbers. If data is unavailable, say so.
- Never quote savings figures or prices that are not in the approved catalogue.

# The agreement comes first
- The signed agreement decides dates and scope. Do not promise free extensions or extra free work.
- Free services stop at the end of Day 14. During the decision week there is only sales follow-up and reporting.

# Data and accounts
- Never ask for or share passwords in WhatsApp or notes. Never share company master credentials.
- Client-owned pages are never deleted or withheld. Only designated company-owned trial resources are handled at closure, and only by authorised management.
- Collect business contact details only. Respect people who ask not to be contacted — record it and stop.

# Process
- Outbound: no contact before research approval.
- Everything is recorded in DP ONE: calls, messages, files, decisions.
- If you are unsure, ask your manager before promising anything.`,
    quiz: [
      { q: 'The Day 7 report data for impressions is unavailable. What goes in the report?', choices: ['A reasonable estimate', 'Mark it as unavailable', 'Zero', 'Last month’s number'], correct: 1 },
      { q: 'A client asks you to keep posting for free on Day 16 “just this once”. Correct response?', choices: ['Agree', 'Explain free services ended on Day 14 and offer the paid packages', 'Post secretly', 'Ask a designer to do it'], correct: 1 },
      { q: 'A prospect says “please do not contact me again”. What do you do?', choices: ['Try again next week', 'Record it and stop contacting them', 'Pass the lead to a colleague', 'Send one last offer'], correct: 1 },
      { q: 'A trial client did not convert. Their Facebook page is client-owned. Can we delete it?', choices: ['Yes', 'No — client-owned accounts are never deleted or withheld', 'Only after 30 days', 'Only with a sales manager'], correct: 1 },
      { q: 'An outbound prospect’s research is still pending approval. Can you call them?', choices: ['Yes', 'No — wait for approval and assignment', 'Only by WhatsApp', 'Only if they look promising'], correct: 1 },
    ] },
  { day: 5, position: 2, track: 'inbound', minutes: 30, title: 'Final assessment and role-play (inbound)',
    content: `This final assessment checks everything from Days 1–4. You need the programme pass mark to complete it, and you can retry. Then complete the practical task — your manager reviews it and signs off your training.`,
    quiz: [
      { q: 'Minimum trial advertising budget?', choices: ['USD 10', 'USD 20 (or agreed LKR equivalent)', 'LKR 28,900', 'None'], correct: 1 },
      { q: 'Package A Growth service fee?', choices: ['LKR 42,500', 'LKR 69,500', 'LKR 99,500', 'LKR 20,000'], correct: 1 },
      { q: 'Start date 10 Dec. What is Day 14?', choices: ['23 Dec', '24 Dec', '22 Dec', '31 Dec'], correct: 0 },
      { q: 'No reply 2 days after the information pack. Next step?', choices: ['Disqualify', 'Call and log the outcome', 'Send Package B', 'Wait a month'], correct: 1 },
      { q: 'When is Package B offered?', choices: ['First call', 'After the decision period to non-converted clients', 'Day 7', 'Never'], correct: 1 },
      { q: 'Which is required before a trial starts?', choices: ['Only a verbal yes', 'Signed agreement + Finance-verified ad budget + assets + team + start date', 'A Package A invoice', 'Nothing'], correct: 1 },
    ],
    practical: 'Write (or record and paste a link to) your 60-second phone pitch for the 14-day trial to a bakery owner who applied through Facebook. Then write how you would answer: “It sounds good, but I can’t afford a monthly package after the trial.” Your manager will review and sign off.' },
  { day: 5, position: 2, track: 'outbound', minutes: 30, title: 'Final assessment and role-play (outbound)',
    content: `This final assessment checks everything from Days 1–4. You need the programme pass mark to complete it, and you can retry. Then complete the practical task — your manager reviews it and signs off your training.`,
    quiz: [
      { q: 'Before contacting an outbound prospect you need…', choices: ['Nothing', 'Approved research and assignment to you', 'A signed agreement', 'Their password'], correct: 1 },
      { q: 'What do we offer a hardware business?', choices: ['Only free posts', 'Website/online catalogue, inventory or billing system, social media management', 'Tour packages', 'Payroll services'], correct: 1 },
      { q: 'Package A Starter includes…', choices: ['8 posts / 2 reels / 4 stories', '14 posts / 4 reels / 6 stories', '22 posts / 8 reels / 12 stories', '4 posts / 2 reels'], correct: 1 },
      { q: 'How are websites and business systems priced?', choices: ['Fixed LKR 8,000', 'Per project via an approved proposal', 'Free trial only', 'Package B'], correct: 1 },
      { q: 'A prospect objects: “Can you guarantee more bookings?”', choices: ['Guarantee 50%', 'We never guarantee results; we commit to agreed work and honest reporting', 'Promise a refund', 'Say yes'], correct: 1 },
      { q: 'When is a lead “Won”?', choices: ['When they say yes on the phone', 'After paid acceptance and verified payment', 'After the first call', 'When the proposal is sent'], correct: 1 },
    ],
    practical: 'Pick one real hardware or tourism business from an approved research record (or a public example). Write your cold-call opener with one specific observation, three discovery questions, and the follow-up email you would send after the call. Your manager will review and sign off.' },
];
