/**
 * Hardware & Building Materials packages (December 2026 catalogues):
 * social media marketing (HAR-SM), business systems (HAR-SYS) and websites (HAR-WEB).
 * Seeded once and linked to the Hardware campaign; management edits them in DP ONE afterwards.
 */
export interface HardwarePackage {
  code: string; name: string; serviceCategory: string; tier: string; billingCycle: string; priceType: 'Fixed' | 'From';
  price: string; promoLabel?: string; idealFor: string; features: string; exclusions: string; terms: string;
  deliverables?: { contentTypeKey: string; quantity: number }[];
}

const SM_CATEGORY = 'Social media marketing';
const SYS_CATEGORY = 'Business systems';
const WEB_CATEGORY = 'Website development';

const SM_EXTRAS = 'Additional services (separately charged): professional on-site photography, videography and travel; additional content, platforms, languages, subscriptions and development. Client supplies suitable footage and verifies prices, stock, offers and product claims.';
const SM_TERMS = `All prices are LKR per four-week cycle. Each package covers one business and one branch and one selected language (Sinhala or English). Maximum five slides per carousel; standard reels up to 30 seconds. All publishing is subject to client approval; client staff handle messages, quotations, orders, delivery and fulfilment. Introductory offers apply to the first cycle only, subject to written confirmation. Two consolidated revision rounds per content batch. Paid media, ongoing ad management, travel, on-site shooting, subscriptions and custom development are excluded unless agreed. No guaranteed sales, revenue, enquiries, bookings or follower counts. Payment terms and final add-on fees are confirmed in the service quotation.`;

const SYS_TERMS = `One-time implementation charge for the agreed software scope. Works in desktop, tablet and mobile browsers. Hosting, ongoing support, devices and third-party fees (subscriptions, payment, SMS, WhatsApp, GPS and API usage) are separate. Data migrations and integrations are quoted separately and depend on provider API access. Higher packages include the features of the previous package; selected extra features can be bought without upgrading where modules are available. Taxes, usage rights and ongoing service terms are confirmed in the final quotation.`;

const WEB_BASICS = `Basic features in every package: professional mobile-friendly design and branding; product catalogue with categories, images, descriptions, codes, units, prices or "Request price" and search; WhatsApp links, enquiry form, email notifications, Google Maps and social links; basic SEO, sitemap, Google Analytics and Search Console; HTTPS, basic security and speed optimisation; first 12 months of basic hosting and a domain allowance up to LKR 5,000; one language, agreed revisions and 30 days of defect support.`;
const WEB_TERMS = `One-time website development charge in LKR. Extra features, paid software licences, provider fees and renewals are charged separately. Product details, prices and photos are supplied by the customer; import limits are initial records, not permanent capacity limits (variants count as separate records). Payment gateways and integrations require provider approval and compatible systems. Heavy goods may need a manual delivery quotation. Extra work and applicable taxes are stated in the final quotation.`;

export const HARDWARE_PACKAGES: HardwarePackage[] = [
  // ------------------------------------------------------------------ Social media marketing (per four-week cycle)
  {
    code: 'HAR-SM-01', name: 'Hardware Social Media · Essential | Digital Presence', serviceCategory: SM_CATEGORY, tier: 'Essential', billingCycle: 'monthly', priceType: 'Fixed', price: '28900',
    idealFor: 'Small hardware shops, paint shops, electrical and plumbing suppliers, and new businesses. Objective: establish your online presence.',
    features: `8 feed creatives / 2 edited reels / 4 story frames per four-week cycle
A. Content creation: 8 designed feed posts (static or simple carousels), 2 edited product reels from client footage, 4 Story designs; product introductions, new stock and store awareness; captions, hashtags, calls to action, brand colours, one language
B. Social media management: Facebook and Instagram management, approved scheduling and publishing; basic profile optimisation (description, contact, WhatsApp and location links); four-week content calendar
C. Research: initial business understanding, basic social media audit, priority product categories, basic local audience understanding
D. Acquisition: organic product awareness and store-visit promotions; WhatsApp and phone enquiry calls to action; one basic paid campaign setup only with the ad-management add-on
E. Reporting: end-of-cycle report (reach, engagement, follower growth) with next-cycle recommendations
Optional advertising: suggested media budget LKR 5,000; ad management LKR 5,000 (includes one basic setup); example total LKR 38,900`,
    exclusions: `Detailed competitor research, scheduled strategy consultations, lead tracking and contractor campaigns. ${SM_EXTRAS}`, terms: SM_TERMS,
    deliverables: [{ contentTypeKey: 'static_post', quantity: 8 }, { contentTypeKey: 'reel', quantity: 2 }, { contentTypeKey: 'story', quantity: 4 }],
  },
  {
    code: 'HAR-SM-02', name: 'Hardware Social Media · Starter | Store Visibility', serviceCategory: SM_CATEGORY, tier: 'Starter', billingCycle: 'monthly', priceType: 'Fixed', price: '42500', promoLabel: 'First-cycle offer: LKR 39,900',
    idealFor: 'Established local hardware stores, paint dealers, tile shops, power tool and construction material retailers. Objective: reach more local customers.',
    features: `12 feed creatives / 4 edited reels / 6 story frames per four-week cycle
A. Content creation: 12 static posts and carousels, 4 product reels, 6 Stories; reel concepts, scripts and filming guidance; category promotions, features, comparisons, educational content, seasonal offers, new stock and testimonials
B. Social media management: Facebook and Instagram, initial audit and profile optimisation; strategic content calendar, approval, scheduling and publishing; cover, WhatsApp link and basic Instagram Highlights setup
C. Research: business, product range and category analysis; target customers; basic local competitor review; promotional opportunities
D. Acquisition: organic strategy, local targeting, store awareness, product enquiry and seasonal offer campaigns; one Meta campaign setup if advertising is selected; WhatsApp and Messenger response templates
E. Reporting: biweekly performance checks, ad analysis with the management add-on, one 30-minute strategy consultation and an end-of-cycle report
Optional advertising: suggested media budget LKR 10,000; ad management LKR 8,000; example total LKR 60,500 (first cycle LKR 57,900)`,
    exclusions: `Ongoing advertising management (separate add-on), contractor lead campaigns and quotation lead forms. ${SM_EXTRAS}`, terms: SM_TERMS,
    deliverables: [{ contentTypeKey: 'static_post', quantity: 12 }, { contentTypeKey: 'reel', quantity: 4 }, { contentTypeKey: 'story', quantity: 6 }],
  },
  {
    code: 'HAR-SM-03', name: 'Hardware Social Media · Growth | Contractor Leads', serviceCategory: SM_CATEGORY, tier: 'Growth', billingCycle: 'monthly', priceType: 'Fixed', price: '69500', promoLabel: 'First-cycle offer: LKR 59,900',
    idealFor: 'Established hardware dealers, roofing, timber and construction suppliers serving retail and trade customers. Objective: generate enquiries and bulk quotation requests.',
    features: `16 feed creatives / 6 edited reels / 8 story frames per four-week cycle
A. Content creation: 16 strategic posts and carousels, 6 reels, 8 Stories; advanced reel concepts, scripts and product demonstrations; comparisons, educational construction content, contractor and bulk-order promotions; delivery/project proof and testimonials; separate retail and contractor creatives; TikTok-ready adaptations
B. Social media management: detailed profile and content audit, Highlights optimisation, scheduling and publishing; basic comment monitoring and enquiry forwarding; WhatsApp Business catalogue recommendations
C. Research: detailed local hardware/construction market analysis; homeowner, retail, contractor and construction company segmentation; detailed competitor review; seasonal demand and priority categories
D. Acquisition: separate retail and contractor strategies; up to two Meta campaign group setups; contractor lead generation and bulk quotation campaigns with WhatsApp and Meta lead forms; lead qualification, sales handoff and weekly enquiry tracking; weekly optimisation with ad management
E. Reporting: weekly monitoring and enquiry tracking; spend, cost-per-enquiry and qualified enquiry analysis; two 30-minute consultations; detailed end-of-cycle report
Optional advertising: suggested media budget LKR 20,000; ad management LKR 12,000; example total LKR 101,500 (first cycle LKR 91,900)`,
    exclusions: `TikTok account management (adaptations only), Google Business Profile support, retargeting and wholesale targeting. ${SM_EXTRAS}`, terms: SM_TERMS,
    deliverables: [{ contentTypeKey: 'static_post', quantity: 16 }, { contentTypeKey: 'reel', quantity: 6 }, { contentTypeKey: 'story', quantity: 8 }],
  },
  {
    code: 'HAR-SM-04', name: 'Hardware Social Media · Premium | Category Leader', serviceCategory: SM_CATEGORY, tier: 'Premium', billingCycle: 'monthly', priceType: 'Fixed', price: '109500', promoLabel: 'First-cycle offer: LKR 94,900',
    idealFor: 'Large hardware stores, wholesalers, importers, distributors and multi-category construction suppliers. Objective: expand your market and strengthen your brand.',
    features: `20 feed creatives / 8 edited reels / 12 story frames per four-week cycle
A. Content creation: 20 strategic posts and carousels, 8 reels, 12 Stories; advanced concepts, scripts and visual storytelling; multi-category campaigns, launches and wholesale promotions; retail and contractor creatives; brand storytelling and platform-specific adaptations
B. Social media management: Facebook, Instagram and TikTok management; comprehensive audit; Highlights management and basic Google Business Profile support; comment and enquiry monitoring within agreed hours
C. Research: comprehensive business, brand and market analysis; monthly competitor monitoring; segmentation of homeowners, contractors, trades, wholesalers and B2B buyers; buying behaviour, market gaps and seasonal trends
D. Acquisition: organic and paid strategy with separate retail, contractor and wholesale plans; up to three Meta campaign group setups; quotation lead forms, qualification and CRM handoff; retargeting where eligible; weekly A/B testing with ad management; retention and repeat-purchase promotions; website and catalogue conversion recommendations
E. Reporting: weekly KPI dashboard, enquiry tracking and spend analysis; cost-per-enquiry, qualified lead and enquiry-to-sale analysis; four weekly consultations up to 20 minutes; monthly competitor review and strategic action plan
Optional advertising: suggested media budget LKR 35,000; ad management from LKR 18,000; example total from LKR 162,500 (first cycle from LKR 147,900)`,
    exclusions: `Website implementation and CRM development. ${SM_EXTRAS}`, terms: SM_TERMS,
    deliverables: [{ contentTypeKey: 'static_post', quantity: 20 }, { contentTypeKey: 'reel', quantity: 8 }, { contentTypeKey: 'story', quantity: 12 }],
  },

  // ------------------------------------------------------------------ Business systems (one-time implementation)
  {
    code: 'HAR-SYS-01', name: 'Hardware Business System · Smart Billing (Basic)', serviceCategory: SYS_CATEGORY, tier: 'Basic', billingCycle: 'one-time', priceType: 'Fixed', price: '95000',
    idealFor: 'A single hardware shop that needs to manage daily sales and stock.',
    features: `Dashboard: sales, stock, low-stock items and customer balances
Products and prices: names, codes, categories, buying/selling prices and selling units
Stock control: opening stock, goods received, deduction after sales, adjustments with reasons; low-stock alerts
POS billing: search or scan products, decimal quantities, discounts and totals; cash, card or bank transfer payments with change calculation
Basic credit sales with partial payments and balances; invoices, receipts and multi-item quotations (convert to invoices)
Customer records and history; suppliers and simple purchases; product returns
Basic reports (sales, stock, purchases, profit, amounts due) with CSV export; secure login, standard roles and activity history
Included limits: 1 location, 3 staff accounts, 1,500 clean product records for initial import, 1 training session; one standard invoice, receipt and quotation layout
Running costs: hosting LKR 18,000 / year; optional support LKR 3,000 / month`,
    exclusions: 'Physical devices, full accounting, multi-unit conversions, purchase orders, multi-branch stock, offline POS and online payment gateways. Compatible barcode scanners and printers supported; equipment is extra.', terms: SYS_TERMS,
  },
  {
    code: 'HAR-SYS-02', name: 'Hardware Business System · Retail Operations (Standard)', serviceCategory: SYS_CATEGORY, tier: 'Standard', billingCycle: 'one-time', priceType: 'Fixed', price: '145000',
    idealFor: 'Established shops that need more control over purchasing and expenses.',
    features: `Everything in Smart Billing, plus:
Purchase orders to suppliers with pending/completed tracking
Goods Received Notes (GRN), including partial deliveries
Supplier payments: amounts owed, payments made and balances
Multi-unit conversions (buy in boxes, sell in pieces)
Stock counting: compare physical and system stock and record differences
Expense management (electricity, transport, rent and more)
Purchase and supplier reports
Included limits: 1 location, 5 staff accounts, 3,000 clean initial product records, 2 training sessions
Running costs: hosting LKR 24,000 / year; optional support LKR 5,000 / month`,
    exclusions: 'Wholesale and contractor price groups, advanced credit limits, branch transfers, warehouse workflows and full accounting.', terms: SYS_TERMS,
  },
  {
    code: 'HAR-SYS-03', name: 'Hardware Business System · Trade & Credit (Growth)', serviceCategory: SYS_CATEGORY, tier: 'Growth', billingCycle: 'one-time', priceType: 'Fixed', price: '195000',
    idealFor: 'Hardware wholesalers and suppliers selling to contractors on credit.',
    features: `Everything in Retail Operations, plus:
Wholesale pricing and contractor pricing; customer price groups (retail, wholesale, contractor)
Credit limits that flag or block sales above the approved limit
Credit ledger with invoices, partial payments and due dates; debt ageing
Cheque management including post-dated cheques
Customer account statements; trade reports by customer group
Included limits: 1 location, 8 staff accounts, 5,000 clean initial product records, 2 training sessions
Running costs: hosting LKR 30,000 / year; optional support LKR 7,500 / month`,
    exclusions: 'Multi-branch management, live bank reconciliation, automated collections, warehouse and delivery management.', terms: SYS_TERMS,
  },
  {
    code: 'HAR-SYS-04', name: 'Hardware Business System · Multi-Branch Operations (Premium)', serviceCategory: SYS_CATEGORY, tier: 'Premium', billingCycle: 'one-time', priceType: 'Fixed', price: '285000',
    idealFor: 'Businesses operating more than one hardware shop.',
    features: `Everything in Trade & Credit, plus:
Two business locations in one connected system with a central product register
Branch stock balances and stock transfers between branches
Branch sales and purchases; central dashboard; branch comparison reports
Branch access: staff assigned to permitted locations
Included limits: 2 locations, 10 staff accounts, 7,500 clean initial product records, 3 training sessions
Running costs: hosting LKR 42,000 / year; optional support LKR 10,000 / month`,
    exclusions: 'Advanced warehouse layouts, delivery scheduling, project-specific quote approvals and locations beyond the allowance.', terms: SYS_TERMS,
  },
  {
    code: 'HAR-SYS-05', name: 'Hardware Business System · Distribution Management (Advanced)', serviceCategory: SYS_CATEGORY, tier: 'Advanced', billingCycle: 'one-time', priceType: 'From', price: '395000',
    idealFor: 'Established distributors, larger hardware businesses and warehouse operators.',
    features: `Everything in Multi-Branch Operations, plus the agreed standard distribution workflows:
Warehouse management across agreed locations; purchase approvals; stock transfer controls
Project quotations linked to customers or construction projects, with approvals and revision history
Delivery management (pending, dispatched, delivered) and printable delivery notes
Collection follow-ups for overdue payments; advanced permissions and audit history
Advanced dashboards by location, category, customer, supplier and staff
Included limits: up to 4 locations, 15 staff accounts, 15,000 clean initial product records, 3 training sessions; final workflow and limits agreed before implementation
Running costs: hosting from LKR 60,000 / year; optional support from LKR 15,000 / month`,
    exclusions: 'Full accounting, payroll, live GPS tracking, rack-level warehouse management, offline POS and complex integrations unless separately quoted.', terms: SYS_TERMS,
  },

  // ------------------------------------------------------------------ Websites (one-time development)
  {
    code: 'HAR-WEB-01', name: 'Hardware Website · Essential | Digital Catalogue', serviceCategory: WEB_CATEGORY, tier: 'Essential', billingCycle: 'one-time', priceType: 'Fixed', price: '70000',
    idealFor: 'Small hardware shops that want customers to find products and ask for prices.',
    features: `Up to 5 pages, 75 initial products, 10 initial categories
Pages: Home, About, Products, Gallery or Services, and Contact
Product listings with name, brand, description, SKU and one photo; units (pieces, bags, boxes, kg, metres, litres)
Fixed price, estimated price or "Request price"; categories and search by name or code
Product enquiries via website or WhatsApp; contact form, location, Google Maps and social links
One homepage section for offers or featured products
${WEB_BASICS}
Included limits: one language, two revision rounds, first-year basic hosting and domain allowance
Hosting renewal from year 2: LKR 8,000 / year`,
    exclusions: 'Admin dashboard, quotation cart, online shopping, customer accounts and online payments. The shop confirms prices, stock and sales manually.', terms: WEB_TERMS,
  },
  {
    code: 'HAR-WEB-02', name: 'Hardware Website · Standard | Smart Catalogue', serviceCategory: WEB_CATEGORY, tier: 'Standard', billingCycle: 'one-time', priceType: 'Fixed', price: '100000',
    idealFor: 'Businesses that need to update products, prices and stock status without a developer.',
    features: `Up to 7 pages, 250 initial products, 20 initial categories
All Essential features, plus an admin dashboard for one administrator
Product management: add, edit, hide or remove products; update images and descriptions
Price management with sale prices; category and featured product management
Product filters (category, brand, size, price) and technical specifications
Manual in-stock / out-of-stock display; CSV import and export for bulk updates
One online training session
${WEB_BASICS}
Included limits: one admin account, one language, two revision rounds, 250 clean initial records
Hosting renewal from year 2: LKR 12,000 / year`,
    exclusions: 'Multi-product quote requests, customer accounts, checkout, online payments and automatic stock synchronisation.', terms: WEB_TERMS,
  },
  {
    code: 'HAR-WEB-03', name: 'Hardware Website · Growth | B2B Quote Pro', serviceCategory: WEB_CATEGORY, tier: 'Growth', billingCycle: 'one-time', priceType: 'Fixed', price: '165000',
    idealFor: 'Suppliers and wholesalers who receive bulk requests from contractors and companies.',
    features: `Up to 8 pages, 500 initial products, 30 initial categories
All Standard features, plus enhanced filters (up to five attribute groups)
Quotation cart for several products and quantities in one request
Quote request form (contact, company, project location, requirements) with one PDF or spreadsheet upload
Unique request reference with customer and staff email notices
Quotation dashboard (new, reviewing, quoted, closed) and quotation history
Standard branded PDF quotation; basic Meta Pixel and quotation conversion tracking
${WEB_BASICS}
Included limits: up to two admin accounts, one training session, three revision rounds, one PDF quotation template
Hosting renewal from year 2: LKR 18,000 / year`,
    exclusions: 'Online checkout, online payments, trade accounts, advanced wholesale pricing and automatic warehouse synchronisation.', terms: WEB_TERMS,
  },
  {
    code: 'HAR-WEB-04', name: 'Hardware Website · Premium | E-Commerce', serviceCategory: WEB_CATEGORY, tier: 'Premium', billingCycle: 'one-time', priceType: 'Fixed', price: '200000',
    idealFor: 'Hardware retailers that want customers to order and pay online.',
    features: `Up to 10 pages, 750 initial products, 40 initial categories
All Growth features, plus shopping cart and checkout
Payment methods: one compatible online gateway, cash on delivery and bank transfer
Customer accounts with delivery details and order history
Order management with customer and staff email notices
Website stock quantities, supported stock deduction and low-stock alerts
Discount coupons; up to three delivery zones and one pickup location
Basic sales reports and checkout/purchase tracking
${WEB_BASICS}
Included limits: up to three admin accounts, two training sessions, three revision rounds; gateway setup depends on provider approval
Hosting renewal from year 2: from LKR 24,000 / year`,
    exclusions: 'Live POS/ERP stock sync, trade credit, multiple warehouses and complex heavy-material delivery calculations.', terms: WEB_TERMS,
  },
  {
    code: 'HAR-WEB-05', name: 'Hardware Website · Advanced | Trade Commerce Pro', serviceCategory: WEB_CATEGORY, tier: 'Advanced', billingCycle: 'one-time', priceType: 'Fixed', price: '265000',
    idealFor: 'Distributors who sell to retail customers, contractors and wholesale buyers.',
    features: `Up to 12 pages, 1,500 initial products, 60 initial categories
All Premium features, plus product variants (sizes, colours, specifications)
Trade accounts: contractor and dealer registration, approval and customer groups
Group-based wholesale prices, quantity discounts and minimum order quantities
Bulk order upload by CSV; quotation-to-order conversion; repeat past orders
Specification comparison and technical document downloads; customer dashboard
Up to five delivery zones and two pickup locations; enhanced retail and wholesale sales summaries; staff permissions
${WEB_BASICS}
Included limits: up to five admin accounts, three training sessions, three revision rounds
Hosting renewal from year 2: from LKR 30,000 / year`,
    exclusions: 'Full ERP, credit accounts, accounting automation, live multi-warehouse inventory and custom POS integrations.', terms: WEB_TERMS,
  },
];
