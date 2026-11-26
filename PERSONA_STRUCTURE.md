# APMS: Persona, Dashboard, Navigation and User-Flow Structure

Status: **implemented**. This is the analysis written before the build, so its "current app" and "decisions needed" sections describe the earlier version. See `APPLICATION_SCENARIO.md` for what is built now.

Sources: `Ref/Asset Mangament - WB.md` (roles §6, requirements §8, journeys §10, screens Part 4, demo script Part 5), the 10-page deck, `Asset Management.png`, and the current app in `site/`.

Screen codes (A1, B3, C2, D1) are the ones in the spec's Part 4. No new modules are proposed. Phase labels remain as rollout badges only and do not affect grouping or access.

Items marked **(proposed)** are not defined in the spec and need your approval.

## 1. The seven personas at a glance

| # | Persona | Demo user | Data scope | Nature of access | Device |
|---|---|---|---|---|---|
| 1 | Secretary / Executive | Abhinav Chandra | All 22 districts, incl. financials | View only | Desktop |
| 2 | State Admin (Directorate / Board) | Director's Office | All districts | Full control, rules, users, approvals | Desktop |
| 3 | District Officer (RMC) | Subhasis Ghosh (Hooghly), Mitali Sen (Nadia) | Own district | Day-to-day data entry and action | Desktop, Android |
| 4 | Field / Inspection Officer | Arup Mondal | Assigned Mandis (HGL-KB01 to 03) | Capture and verify | Mobile |
| 5 | Auditor | Audit Cell | All, read only | Review and verify | Desktop |
| 6 | Occupant / Stall holder | Ramesh Saha | Own stalls | Pay, renew, upload, request | Mobile, Bengali first |
| 7 | Applicant / Bidder (public) | Pampa Das (SHG) | Public vacancy data and own applications | Register, apply, bid | Mobile |

**Common to all:** one login (A0), one header (department branding, EN/বাংলা, notifications bell, role switcher for the demo), one footer, one set of records. The role decides the landing screen, menu, data and buttons.

## 2. Persona detail

### 2.1 Secretary / Executive

**Responsibilities and access:** final decision-maker; wants a financial view of all Mandis. Reads everything. No create, edit or delete. The spec mentions "approve policy items (optional)", but the permission table gives no approve right.

**Dashboard (A1, state view)**
- Money first **(proposed order)**: monthly demand, collected, collection %, outstanding.
- Estate: Mandis, total assets, occupied, vacant, occupancy %.
- Exceptions: renewals due in 30 days, Red-tier occupants, encroachment cases, photo refresh overdue.
- Mini map, district league table, 12-month collection and occupancy trends, alerts panel.

**Navigation:** Dashboard · GIS map · Mandis · Occupants · Rent & collections · Reports · Audit log · Settings (read) · Roadmap · Phase plan

**Journey** (journey 2)
1. Log in and see state totals.
2. Open the map and spot red (non-performing) pins.
3. Click a district, then a Mandi, then a stall record.
4. Check dues, outstanding and risk.
5. Export the demand-collection-balance report.
6. Review the roadmap view.

**Key actions:** drill down, filter, export. Nothing that changes data.

### 2.2 State Admin

**Responsibilities and access:** runs the system for the state. Full create/edit/delete, rules and thresholds, users, approvals, publishing lotteries and auctions, confirming imported data.

**Dashboard (A1, state view)**
- Same tiles, map, league table and trends as the Secretary.
- "Waiting for you" queue on top **(proposed layout)**: import batches to confirm, penalties and notices to approve, lotteries and auctions to approve or publish, escalated alerts (unresolved 15 days), photos to review.

**Navigation (grouped, grouping is proposed)**

| Group | Items |
|---|---|
| Overview | Dashboard, GIS map |
| Registry | Mandis, Occupants, Licences, Bulk import, Vacant land |
| Verification | Photo approvals, Encroachments |
| Rent | Rent & collections, Renewals |
| Enforcement | Risk & enforcement, Notices |
| Allotment | Vacancy pool & notices, e-Auctions, Repair priority |
| Administration | Reports, Messages, Settings, Users, Audit log |
| Reference | Roadmap, Phase plan |

**Journey** (journeys 1, 5, 6, 7)
1. Open the approval queue.
2. Confirm a district's imported batch so it goes live.
3. Approve show-cause, penalty or waiver.
4. Publish an allotment notice; oversee lottery or auction and results.
5. Maintain rules, penalty master and users.
6. Broadcast messages and check the audit log.

### 2.3 District Officer

**Responsibilities and access:** primary daily user. Creates and updates assets, occupants, licences and rent in own district; imports Excel; raises notices; approves level-1 penalties and geo-photos; runs lotteries with state approval. Sees only own district. Edits own Mandi details but cannot create or delete Mandis. Settings are read only.

**Dashboard (A1, district view)**
- Same KPI tiles, limited to the district.
- Mandi list with assets, occupants, paid, vacant (replaces the district league table).
- "Today's work" **(proposed layout)**: photos to approve, encroachment cases, renewals, defaulters, Red occupants, overdue photos, unbid stalls, batches pending confirmation.

**Navigation:** same groups as State Admin, **without Users**; Settings read only; Audit log limited to own district; no Roadmap; Phase plan stays.

**Journey** (journeys 1, 3, 4, 5, 6, 9, 10)
1. Onboard: download template, upload, map columns, fix errors, import, wait for state confirmation.
2. Maintain: add or edit stall, occupant, licence, allotment.
3. Collect: review defaulters, record offline payment.
4. Verify: approve field photos, open or act on encroachment cases.
5. Renew: auto-renew eligible ones, review the rest.
6. Enforce: draft notice, send for state approval at steps that need it.
7. Fill vacancies: publish notice, scrutinise applications, run lottery.

### 2.4 Field / Inspection Officer

**Responsibilities and access:** visits assigned Mandis; takes geo-tagged photos, runs inspections, verifies occupants, reports encroachment and vacant space. Reads assets, occupants, licences and notices; updates only geo and photo data. **No rent, dues or payment information.**

**Dashboard (B1, "Today")**
- Assigned Mandis.
- Tasks: photos due (12 in the demo), inspections, encroachment follow-ups.
- Offline sync status.

**Navigation (bottom bar, proposed arrangement):** Today · Mandis & stalls (B2) · Vacant space (B6) · Map (A2) · Submitted (B7)

Capture, Verify and Report encroachment (B3 to B5) are steps inside a stall task, not menu items.

**Journey** (journey 3)
1. Open Today and pick a stall that is due.
2. Capture: geofence check, live photo, GPS and time stamp. Outside the Mandi, capture is blocked.
3. Verify: occupant present, trade, area, sub-letting or merging, condition.
4. If the area is not as allotted, report encroachment.
5. Submit; it waits for District Officer approval.
6. Optionally draw vacant space.

### 2.5 Auditor

**Responsibilities and access:** reads everything; reviews the audit log and flagged cases; verifies waivers. No data changes.

**Dashboard (A1, read only; the spec defines no auditor-specific one)**
- Standard KPI tiles including financials.
- Audit panel **(proposed)**: waivers to review, flagged cases (Red occupants, encroachments, merged stalls), recent sensitive changes. All drawn from existing screens.

**Navigation:** Dashboard · GIS map · Mandis · Occupants · Licences · Rent & collections · Encroachments · Risk & enforcement · Notices · Reports · Audit log · Settings (read) · Phase plan

**Journey** (assembled from the role description; the spec has no written journey)
1. Open flagged cases and waivers.
2. Open the occupant or asset record and its history.
3. Check before and after values in the audit log.
4. Check the waiver reason and approver.
5. Export the audit trail or penalties-and-waivers report.

### 2.6 Occupant / Stall holder

**Responsibilities and access:** pays rent and penalties, renews, uploads documents, acknowledges notices, raises requests. Sees only own records.

**Dashboard (C1, Home)**
- My stall card with photo.
- Amount due and due date, large "Pay now" button.
- Licence and tenure validity, notice count, standing badge.

**Navigation (bottom bar, proposed split):** Home · Pay · Receipts · Notices · More (Renew, Documents, e-Permit, Requests)

**Journey** (journeys 4, 8)
1. Log in and switch to Bengali if wanted.
2. See the due amount, pay by UPI or net banking (simulated).
3. Download the receipt; the ledger updates.
4. When renewal is due, check eligibility and revised rent, then e-sign with OTP (simulated).
5. Upload expiring documents, acknowledge notices, download e-Permit.
6. Raise a repair, transfer or complaint request.

### 2.7 Applicant / Bidder

**Responsibilities and access:** registers with mobile and eKYC, applies in lotteries, pays fee or EMD, bids in e-auctions. Sees public vacancy information and own results only. No occupant names or financial records.

**Dashboard (D1, Vacancies)**
- Published notices and a map of available stalls with photos, 360° view, size, base or reserve rent.
- My applications and bid status strip **(proposed; reuses D4 and D5)**.

**Navigation:** Vacancies (D1) · My applications / Apply (D3) · e-Auction (D4) · Results (D5). Register (D2) is a one-time step.

**Journey** (journeys 6, 7)
1. Browse vacancies without logging in.
2. Register: OTP, eKYC, category.
3. Lottery: choose stall, upload documents, pay fee, see scrutiny and draw result.
4. Auction: pay EMD, bid, see leading or outbid.
5. Winner: allotment letter and agreement e-sign, then becomes an Occupant. Others: EMD refund.

## 3. Access matrix for navigation

✓ = in menu · R = read only · own = limited to own district · — = hidden

| Screen | Sec | State | District | Field | Audit |
|---|---|---|---|---|---|
| Dashboard (A1) | R | ✓ | own | — (uses B1) | R |
| GIS map (A2, A3) | R | ✓ | own | assigned | R |
| Mandis and asset record (A4 to A6) | R | ✓ | own | assigned, no money | R |
| Occupants (A7) | R | ✓ | own | assigned, no money | R |
| Licences (A8) | — | ✓ | own | — | R |
| Rent & collections (A9) | R | ✓ | own | — | R |
| Renewals (A10) | — | ✓ | own | — | — |
| Bulk import (A11) | — | ✓ | own | — | — |
| Photo approvals (A12) | — | ✓ | own | — | — |
| Encroachments (A13) | — | ✓ | own | — (uses B5) | R |
| Vacant land (A14) | — | ✓ | own | — (uses B6) | — |
| Risk & enforcement, Notices (A15, A16) | — | ✓ | own | — | R |
| Allotment, Auctions, Repair priority (A17 to A20) | — | ✓ | own | — | — |
| Reports (A21) | R | ✓ | own | — | R |
| Messages (A22) | — | ✓ | own | — | — |
| Settings (A23) | R | ✓ | R | — | R |
| Users (A24) | — | ✓ | — | — | — |
| Audit log (A25) | R | R | own | — | R |
| 360° view (A26, opened from a Mandi) | R | ✓ | own | assigned | R |
| Roadmap (A27) | R | ✓ | — | — | — |
| Phase plan (A28) | R | R | R | R | R |

Occupant uses only C1 to C8. Applicant uses only D1 to D5.

## 4. Current app compared with this structure

**Built:** Dashboard, GIS map, Mandi list and detail, asset record, occupants and profile, rent, renewals, phase plan, search, record payment, role switcher.

| Persona | Today |
|---|---|
| Secretary | Available |
| District Officer | Available (Hooghly, Nadia) |
| State Admin, Field Officer, Auditor, Occupant, Applicant | Not available |

**Problems to fix during implementation**
1. The view-only Secretary can use "Record payment".
2. The Secretary sees Renewals, which the spec limits to State Admin and District Officer.
3. Both existing roles see the same menu.
4. Role filtering happens only in the browser. The spec requires enforcement in the data layer, which needs a backend.
5. The dashboard lacks the "photo refresh overdue" tile, mini map, occupancy trend and a full alerts panel.

**Not yet built:** login, licences, import, photo approvals, encroachments, vacant land, risk, notices, allotment, auctions, repair priority, reports, messages, settings, users, audit log, 360° view, roadmap, field, occupant and applicant screens, Bengali toggle.

## 5. Decisions needed before building

| # | Question | Recommendation |
|---|---|---|
| 1 | The screen list is stricter than the permission table. It hides Licences from the Secretary, Allotment from the Secretary and Auditor, Notices from the Field Officer, and Users from the District Officer and Auditor, although the table lets them read these. Which wins? | Follow the screen list for menus; allow read access through record pages. |
| 2 | Can the State Admin approve geo-photos? The screen list says yes; the permission table says read/delete only. | District approves; State Admin approves only escalated ones. |
| 3 | Occupants can raise requests (C8), but no officer screen receives them. | Show them as a list inside the District Officer's existing Messages screen. |
| 4 | The Auditor must "verify waivers" but is read only. | Allow a single "Verified" mark that is itself audit-logged. |
| 5 | The style notes list "Assets" in the sidebar, but there is no asset list screen. | Do not add one; reach assets through Mandis and search. |
| 6 | Rent is due on the 10th, yet the demo expects November rent to be "Due, not overdue" on about 25 November. | Department to confirm the rule. |
| 7 | Keep the static prototype, or move to the spec's stack with a database? | Needed if real role enforcement, import and saved changes matter for the demo. |

## 6. Suggested build order (one dashboard at a time)

1. Shared role shell: role switcher with all seven, per-role menu and permissions (fixes problems 1 to 3).
2. District Officer (most used, most journeys).
3. State Admin.
4. Secretary.
5. Field Officer.
6. Occupant.
7. Applicant.
8. Auditor (mostly read-only views of what exists by then).
