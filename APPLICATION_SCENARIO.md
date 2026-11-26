# APMS: End-to-End Application Scenario

One system, one set of records, two experiences, seven personas. The question it answers at any time: **who occupies what, under which terms, and until when?**

| Experience | Address | Who uses it |
|---|---|---|
| Admin Panel | `http://localhost:3000/` | Secretary, State Admin, District Officer, Field Officer, Auditor |
| Applicant Portal | `http://localhost:3000/portal` | Applicant, Occupant (stall holder) |

## 1. How the records connect

```mermaid
flowchart LR
  District --> Mandi --> Stall["Asset / stall"]
  Occupant -- allotment: rent, tenure --> Stall
  Occupant --> Licence
  Occupant --> Documents
  Stall --> Rent["Rent demand and receipts"]
  Stall --> Photo["Field photo and inspection"]
  Photo -- area exceeded --> Case["Encroachment case"]
  Rent --> Risk
  Case --> Risk
  Licence --> Risk
  Risk --> Notice["Notices and penalties"]
  Notice -- cancellation --> Vacancy["Vacancy pool"]
  Vacancy --> AllotNotice["Allotment notice"]
  AllotNotice --> Application
  Application --> Draw["Lottery or e-auction"] --> Occupant
```

## 2. The connected workflow

| Step | Admin Panel | Applicant Portal |
|---|---|---|
| 1 | Excel Import, State Admin confirms; Mandi Management; Asset & Stall Registry | |
| 2 | Field Verification: photos approved, encroachments opened | |
| 3 | Vacancies: create a notice; State Admin approves if the workflow requires it | |
| 4 | | Register, set up profile, browse Vacancies |
| 5 | | Apply in four steps with documents, or pay EMD and bid |
| 6 | Applications: check documents, mark eligible or not | My Applications shows progress |
| 7 | Lottery & E-Auction: run the draw or close the auction | Results, EMD refund |
| 8 | | e-Sign the agreement (simulated) |
| 9 | Licences & Allotments: issue the licence | Stall-holder view opens for the same person |
| 10 | Rent & Payments, Dues, Renewals, Risk & Enforcement, Notices | Pay, receipts, renew, acknowledge, requests |

## 3. Admin Panel menu

| Group | Items |
|---|---|
| Overview | Dashboard (Today for field officers), GIS Map, Mandi Overview |
| Asset Management | Mandi Management, Asset & Stall Registry, Occupant Management, Licences & Allotments, Field Verification, Encroachment Management |
| Financial Management | Rent & Payments, Dues & Outstanding, Renewals & Expiry Alerts, Receipts |
| Operations | Vacancies, Applications, Lottery & E-Auction, Risk & Enforcement, Notices & Messaging, Repair Priority, Mandi 360° View |
| Administration | User Management, Role & Permission Management, Reports & Analytics, Audit Trail, Excel Import, Settings & Rules, Phase Plan & Roadmap |

The State Admin sees all of it. Every other role sees the subset it is allowed. Vacant land sits inside Field Verification, messaging inside Notices & Messaging, and the roadmap inside Phase Plan & Roadmap, so nothing is duplicated.

## 4. Roles and permissions

- The seven personas are fixed templates. A template decides the data scope (state, district, assigned Mandis, own records).
- A **custom role** starts from an internal template and can only **narrow** it: choose modules to view and actions to allow. It can never exceed the template.
- The server checks every page, action and file download, and removes buttons, forms and links the role may not use.
- Staff are **invited**: a single-use link, valid for 7 days, activates the account.
- **Approval workflows** are set in Settings & Rules: from which step a notice needs state approval, and whether district allotment notices do.

## 5. Sign-in

The front page (`/`) offers exactly two entry points.

| Entry | Who | How | Opens |
|---|---|---|---|
| **Admin Login** | Department staff and authorised administrators | Mobile and OTP (any 6 digits, simulated), or an invitation link | Admin Panel, limited to the person's role |
| **Applicant Login / Register** | Applicants, bidders and stall holders | Mobile and password; register; forgot password with OTP (simulated) | Applicant Portal (stall holders get their stall-holder view) |

Roles are not chosen at sign-in. They are assigned in User Management. Demo accounts are listed on `/status.html`, not on the sign-in screens. Staff signed in with a demo account can switch demo roles from their name menu; the portal offers no role switching. Passwords are stored only as salted hashes.

## 6. Demo limits and what is not built

**This is a demo, not production security.** OTPs are simulated, so anyone who knows a staff mobile number can sign in as that person, and anyone who knows a portal mobile number can reset its password. Demo staff mobile numbers are published on `/status.html`. A real SMS gateway and real staff authentication are required before any live use.

**Simulated:** OTP, eKYC, SMS, payments, e-sign, licence portal, five-year rent history (comparable stalls stand in), trend charts.

**Not built:** automatic time-driven jobs (monthly demand, 90/60/30/7-day alerts, automatic late fees), generated PDF files (screens print to PDF), merged-stall records, before/after photo comparison, drawing the occupied encroachment polygon, 360° panorama imagery, e-Permit QR image, offline field capture, automatic penalty amounts from the penalty master, saving an unfinished application as a draft, district boundary outlines on the state map.

## 7. Structure

| Part | File |
|---|---|
| Admin Panel and Portal pages | `site/index.html`, `site/portal.html` (shared scripts and styles) |
| Server, sign-in, file access | `server.js` |
| Permissions and menus | `lib/policy.js` |
| Screens | `lib/pages/` |
| Actions, validation, audit | `lib/actions.js` |
| Data, accounts, Excel | `lib/db.js`, `lib/accounts.js`, `lib/importer.js`, `lib/xlsx.js` |
| Tests | `test/apms.test.js` |

Typeface (Public Sans) and colours follow the reference application. Fonts are served locally. The logo is `site/logo.svg`.

## 8. Applicant Portal on web and phone

- **Journey:** account, profile, documents, apply or bid, e-sign. The dashboard shows the next step.
- **My Documents:** identity, address, photograph, category certificate (when the category needs it), bank passbook, business registration. Saved files are attached to new applications; each application keeps its own record of them.
- **Navigation:** collapsible sidebar on desktop; on phones a bottom bar with four tabs and **More**.
- **Demo accounts:** `9000000008` (new applicant, empty journey) and `9000000009` (filled-in applicant, added by `node server.js`). Password `Demo@1234`.
- The phone experience is a responsive web app with a manifest, not a native app. There is no offline mode.
