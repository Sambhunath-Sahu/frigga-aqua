# Supplier verification

This is the platform's operating policy, not legal advice. Have a professional confirm the current rules before launch. An admin marking a document "verified" means your team checked it. It does not make the document legally sufficient.

| Applies to | Must be verified before going live |
|---|---|
| Every supplier | Owner identity proof, business registration or trade licence |
| Drinking water | FSSAI licence or registration |
| Each tanker | Vehicle registration certificate, civic body tanker registration |
| Potable claim | Water quality report with an expiry date, plus a separate admin decision |

Change the lists in `server/src/constants.js`. Expired required documents remove the supplier or tanker from search automatically, and Admin > Compliance shows what expires within 30 days.

## What the research found (December 2026)

- **BIS mark:** no longer mandatory for packaged drinking water since October 2024, so it is not required here. FSSAI now treats the product as high-risk, with inspections and audits. Sources: [FSSAI testing scheme notice](https://www.fssai.gov.in/upload/advisories/2025/12/6944f19f64122Scheme%20of%20Testing%20PDW%20MW.pdf), [Business Standard](https://business-standard.com/india-news/packaged-drinking-water-in-india-is-now-a-high-risk-food-here-s-why-124120300791_1.html).
- **Tanker registration:** Bengaluru made it mandatory in March 2024. A BWSSB portal, Sanchari Cauvery, was announced later. Sources: [The Hindu](https://inkl.com/news/bbmp-makes-registration-of-water-tankers-mandatory), [Deccan Herald](https://www.deccanherald.com/amp/story/india%2Fkarnataka%2Fbengaluru%2Fnow-an-app-website-for-drinking-water-from-bwssb-3477247).
- **Tanker price caps:** set in March 2024 for four months. The app does not enforce a cap. Source: [The News Minute](https://thenewsminute.com/amp/story/karnataka/bengaluru-district-administration-introduces-fixed-rates-for-water-tankers).

## Ask a professional

1. Which body registers tankers today, and what proof does a supplier hold?
2. Is any tanker price cap in force now?
3. Does the marketplace itself need FSSAI registration as an e-commerce food business?
4. GST on commission, tax collected at source for e-commerce operators, and invoicing.
5. Consumer Protection (E-Commerce) Rules: seller details, grievance officer, response times.
6. Digital Personal Data Protection Act: consent, retention and deletion.
