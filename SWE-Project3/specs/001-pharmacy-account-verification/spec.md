# Feature Specification: Pharmacy Accounts, Registration and Verification

**Feature Branch**: `001-pharmacy-account-verification` (no git branch created; spec directory only)

**Created**: 2026-11-27

**Status**: Draft

**Input**: User description: "Pharmafind pharmacy accounts, registration and verification. Pharmacy staff create an account, log in and reset passwords using emailed security codes. They register their pharmacy with profile details, address, wheelchair accessibility (yes, no or unknown) and a license document, and see status: pending, verified or rejected with a reason. Rejected pharmacies can resubmit. Administrators, whose accounts are pre-created, review the registry result and document, then approve or reject. Only verified pharmacies are visible to consumers. Staff can access only their own pharmacy."

## Clarifications

### Session 2026-11-28

- Q: Should administrators be able to revoke a pharmacy that is already verified, taking it out of consumer search? → A: Yes. An admin can revoke a verified pharmacy with a mandatory reason. It becomes "rejected", leaves search immediately, and staff can resubmit.
- Q: Should the system email pharmacy staff when an administrator approves, rejects, or revokes their pharmacy? → A: Email only on rejection and revocation (including the reason), not on approval.
- Q: Once a pharmacy is verified, can its staff edit contact details and wheelchair accessibility? → A: Yes, but any such change sends the pharmacy back to "pending" for re-review (it leaves consumer search until re-approved). Name, address and license number remain locked while verified.
- Q: What should happen to a new account whose email is never confirmed? → A: It expires after 24 hours and is deleted. A new sign-up with that email before expiry replaces the unconfirmed account and sends a fresh code.
- Q: If the licensing registry says "not found", should an administrator still be able to approve? → A: Yes, but the admin must enter a reason for overriding a "not found" or "unavailable" result, and it is recorded with the decision.

### Session 2026-11-29

- Q: How should the spec handle constitution Principle VII, which requires an administrator to review a pharmacy's wheelchair-accessibility value before consumers see it, at registration and whenever it changes? → A: Amend this spec in a basic way (no accessibility-criteria text for the interface): the administrator reviews the accessibility value as part of the registration decision, and an accessibility-only change on a verified pharmacy is reviewed separately while the pharmacy stays visible with its last reviewed value.
- Q: After planning, should this spec state accessibility criteria for its screens, as constitution Principle VII requires for every spec with a user interface? → A: Yes. The earlier choice to leave them out is reversed: FR-030 and SC-010 state WCAG 2.2 Level AA for all staff and administrator screens, matching what the plan already builds and tests.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Pharmacy staff create an account and sign in (Priority: P1)

A pharmacy manager (such as Patricia) creates a Pharmafind account with an email address and password, proves control of that email with an emailed security code, and can then log in. If they forget their password, they request a security code by email and use it to set a new one.

**Why this priority**: No other pharmacy-side capability can be used without an account. It is the entry point for pharmacy staff.

**Independent Test**: Create an account, confirm the email with the emailed code, log out, log in, then reset the password with a new code and log in with the new password. This delivers a working pharmacy-staff identity on its own.

**Acceptance Scenarios**:

1. **Given** a visitor with no account, **When** they submit a valid email and an acceptable password, **Then** a security code is emailed to them and the account becomes usable only after the correct code is entered.
2. **Given** an account that has been confirmed, **When** the staff member logs in with the correct credentials, **Then** they reach their pharmacy portal.
3. **Given** an account that has been confirmed, **When** the staff member enters the wrong password, **Then** access is denied with a message that does not reveal whether the email exists.
4. **Given** a staff member who forgot their password, **When** they request a reset, **Then** a security code is emailed and entering it lets them choose a new password; the old password stops working.
5. **Given** a security code that has expired, been used already, or is wrong, **When** it is submitted, **Then** it is rejected and the account or password is unchanged.
6. **Given** an email already registered and confirmed, **When** a visitor tries to create another account with it, **Then** the attempt is refused without exposing the existing account's details.
7. **Given** an account whose email has not been confirmed, **When** a new sign-up uses the same email before 24 hours have passed, **Then** the unconfirmed account is replaced, the old password and code stop working, and a fresh code is emailed.
8. **Given** an account whose email has not been confirmed within 24 hours, **When** the time passes, **Then** the account is deleted and cannot be logged into.

---

### User Story 2 - Staff register a pharmacy and submit a license (Priority: P1)

A logged-in staff member registers their pharmacy by entering profile details, a street address, a wheelchair-accessibility answer (yes, no or unknown), and uploading a license document. The pharmacy is saved with status "pending" and the manager is told its listing stays hidden from consumers until it is verified.

**Why this priority**: Registration creates the pharmacy record and the verification request that every later pharmacy feature depends on.

**Independent Test**: Log in as staff with no pharmacy, submit a valid registration with a license document, and confirm the portal shows "pending, listing not live yet" while a consumer search shows nothing for this pharmacy.

**Acceptance Scenarios**:

1. **Given** a logged-in staff member with no pharmacy, **When** they submit complete details and a license document in an accepted file type and size, **Then** the pharmacy is saved as "pending" and the portal shows that status.
2. **Given** an incomplete or invalid submission (missing required field, bad address, unsupported or oversized file, no document), **When** it is submitted, **Then** it is rejected with a clear message saying which items to fix, and nothing is saved.
3. **Given** the accessibility question, **When** the staff member registers, **Then** they can choose only yes, no or unknown, and "unknown" is the default if they make no choice.
4. **Given** a staff member who already has a pharmacy, **When** they try to register a second one, **Then** the attempt is refused.
5. **Given** the address service is unavailable, **When** a staff member submits an otherwise valid registration, **Then** it is saved as "pending", the portal states that the address is still being confirmed, and no error page is shown.
6. **Given** a registration with a wheelchair-accessibility answer, **When** it is saved, **Then** the answer is held as the pharmacy's claim and is not shown to consumers until an administrator has reviewed it as part of the registration decision.

---

### User Story 3 - Administrator reviews and approves or rejects (Priority: P1)

An administrator opens a pending registration and sees the pharmacy's details, the result of the check against the licensing registry (license found or not found), and the uploaded license document. They compare the two, then approve, or reject by giving a reason. The decision is recorded and confirmed to them.

**Why this priority**: Without a decision step, no pharmacy can ever become visible to consumers.

**Independent Test**: With a pending pharmacy and a pre-created admin account, open the request, view the registry result and document, approve it, and confirm the pharmacy's status changes to "verified". Repeat with a second pharmacy and a rejection reason.

**Acceptance Scenarios**:

1. **Given** a pending request, **When** an administrator opens it, **Then** they see the registration details, the registry result, and the license document.
2. **Given** a pending request, **When** the administrator approves it, **Then** the pharmacy's status becomes "verified" and the decision is recorded with the administrator and time.
3. **Given** a pending request, **When** the administrator rejects it with a reason, **Then** the status becomes "rejected" and the reason is stored.
4. **Given** an administrator trying to reject, **When** no reason is given, **Then** the rejection is refused.
5. **Given** a request that has already been decided, **When** an administrator tries to decide it again, **Then** the second decision is refused and the original result stands.
6. **Given** a registry that is unreachable, **When** the administrator opens a request, **Then** they still see the details and document, are told the registry result is unavailable, and can still decide manually.
7. **Given** a user who is not an administrator, **When** they try to open the review or decide a request, **Then** access is denied.
8. **Given** a verified pharmacy, **When** an administrator revokes it with a reason, **Then** its status becomes "rejected", the reason and the revocation are recorded, and it no longer appears in consumer search.
9. **Given** a verified pharmacy, **When** an administrator tries to revoke it without a reason, **Then** the revocation is refused.
10. **Given** a pharmacy that is pending or already rejected, **When** an administrator tries to revoke it, **Then** the attempt is refused, because revocation applies only to verified pharmacies.
11. **Given** a pending request whose location is "not yet confirmed", **When** an administrator opens it, **Then** they see that the location is unconfirmed, the approve action is unavailable with an explanation, and reject is still available.
12. **Given** a request whose registry result is "not found" or "unavailable", **When** an administrator approves it with an override reason, **Then** the pharmacy is verified and the override reason is recorded with the decision.
13. **Given** a request whose registry result is "not found" or "unavailable", **When** an administrator tries to approve it without an override reason, **Then** the approval is refused.
14. **Given** a request whose registry result is "found", **When** an administrator approves it, **Then** no override reason is required.
15. **Given** a pending registration, **When** an administrator opens it, **Then** the pharmacy's wheelchair-accessibility answer is shown among the details to be reviewed, and approving the request also approves that answer.
16. **Given** a registration whose accessibility answer the administrator does not accept, **When** the administrator rejects the request with a reason naming it, **Then** staff see the reason and can correct the answer and resubmit.
17. **Given** a pending accessibility-only change on a verified pharmacy, **When** an administrator opens it, **Then** they see the current reviewed value and the requested new value, and can approve it or reject it with a mandatory reason.
18. **Given** an accessibility change that the administrator approves, **When** the decision is saved, **Then** the new value becomes the reviewed value shown to consumers.
19. **Given** an accessibility change that the administrator rejects, **When** the decision is saved, **Then** the last reviewed value stays in place, the pharmacy stays verified, and staff see the reason.

---

### User Story 4 - Staff see their status and resubmit if rejected (Priority: P2)

Staff can view their pharmacy's verification status at any time: pending, verified, or rejected along with the administrator's reason. If rejected, they can correct their details and/or upload a new license document and resubmit, returning the pharmacy to "pending" for another review.

**Why this priority**: It closes the loop for the manager, but the core approval path in Stories 1 to 3 works without it.

**Independent Test**: Reject a pharmacy with a reason, log in as its staff, confirm the reason is shown, resubmit with a new document, and confirm the status is "pending" again and the admin sees the new request.

**Acceptance Scenarios**:

1. **Given** a pending pharmacy, **When** staff view status, **Then** they see "pending" and that the listing is hidden until verified.
2. **Given** a verified pharmacy, **When** staff view status, **Then** they see "verified and live".
3. **Given** a rejected pharmacy, **When** staff view status, **Then** they see "rejected" with the reason given.
4. **Given** a rejected pharmacy, **When** staff submit corrected details and a license document, **Then** the status returns to "pending" and a new request is available for administrators.
5. **Given** a pending pharmacy, **When** staff try to resubmit, **Then** it is refused, because resubmission is only for rejected pharmacies.
6. **Given** a verified pharmacy, **When** staff change its contact details (with or without a change to wheelchair accessibility) and confirm after being warned, **Then** the changes are saved, the status becomes "pending", the pharmacy disappears from consumer search, and a new request is available for administrators.
7. **Given** a verified pharmacy, **When** staff try to change its name, address or license number, **Then** the change is refused.
8. **Given** a verified pharmacy, **When** staff start an edit but do not confirm the warning that it will leave search, **Then** nothing is changed and the pharmacy stays verified.
9. **Given** a verified pharmacy, **When** staff change only its wheelchair-accessibility answer, **Then** the pharmacy stays verified and visible, staff see "accessibility change under review", and consumers continue to see the last reviewed value until an administrator approves the change.
10. **Given** a pending accessibility change, **When** staff try to change the accessibility answer again, **Then** the new answer replaces the pending one and still awaits review, and the last reviewed value stays visible to consumers.
11. **Given** a pending pharmacy whose address found no match or is not yet confirmed, **When** staff correct the address, **Then** the open request is updated, the address is located again (or retried if the address service is unavailable), no new request is created, and no other detail can be changed this way.

---

### User Story 5 - Only verified pharmacies are visible to consumers (Priority: P1)

When consumers search for medicines, results include only pharmacies whose status is "verified", and each such result shows a "verified pharmacy" badge. Pending and rejected pharmacies never appear. Consumers can search without logging in.

**Why this priority**: This is the guarantee that makes the verification step meaningful to consumers and is a stated rule of the product.

**Independent Test**: With one pending, one rejected and one verified pharmacy all stocking the same medicine, run a consumer search without logging in and confirm only the verified one appears, with the badge.

**Acceptance Scenarios**:

1. **Given** a pending or rejected pharmacy, **When** a consumer searches, **Then** it does not appear in results.
2. **Given** a verified pharmacy, **When** a consumer searches, **Then** it appears with a verified badge.
3. **Given** a pharmacy whose status changes from verified to any other status, **When** a consumer searches, **Then** it no longer appears.
4. **Given** an anonymous consumer, **When** they search, **Then** results load without login and expose no pharmacy-side or admin functions.

---

### User Story 6 - Staff can access only their own pharmacy (Priority: P1)

A staff member can view and change only the pharmacy tied to their own account. Requests that refer to another pharmacy, by guessing or editing an identifier, are denied and reveal nothing about it.

**Why this priority**: It is a stated security rule and a constitutional requirement, and the whole feature is unsafe without it.

**Independent Test**: With two pharmacies and two staff accounts, log in as staff A and try to view, edit or resubmit pharmacy B's registration and status; every attempt is denied and B's data is unchanged.

**Acceptance Scenarios**:

1. **Given** staff of pharmacy A, **When** they request pharmacy B's status, profile or documents, **Then** access is denied.
2. **Given** staff of pharmacy A, **When** they try to change pharmacy B's profile or resubmit B's registration, **Then** it is denied and B is unchanged.
3. **Given** a staff member, **When** they try to reach any administrator function, **Then** it is denied.
4. **Given** a visitor who is not logged in, **When** they try to reach any pharmacy-side function, **Then** they are asked to log in.

---

### Edge Cases

- The email with a security code fails to send: the user is told the code could not be sent and can request another; the account is not left in a broken state.
- A user requests many security codes or makes many wrong guesses in a row: further attempts are temporarily blocked and the user is told to wait.
- A new security code is requested while an earlier one is still valid: the earlier code stops working.
- Two administrators decide the same request at nearly the same time: only the first decision is applied.
- The licensing registry cannot be reached or finds no matching license: the request still reaches the administrator, who decides manually.
- The license document is stored but the registration save fails (or the reverse): no half-registered pharmacy remains; the staff member can try again.
- Staff try to change the name, address or license number of a verified pharmacy: refused (see Assumptions).
- A verified pharmacy's staff edit its accessibility or contact details: the pharmacy goes back to pending and is hidden from consumers until an administrator approves again.
- The pharmacy's address cannot be matched to a location (the address service answers but finds no match): the submission is refused with a request to correct the address, and nothing is saved.
- The address service is unavailable or times out during registration: the registration is still saved as "pending" with its location marked "not yet confirmed"; the staff member is told verification may take longer; the system retries locating the address automatically.
- The rejection or revocation email fails to send: the decision still stands, the portal shows the reason, and the email is retried.
- A verified pharmacy's staff change only its accessibility answer: the pharmacy stays visible, with the last reviewed value shown to consumers, until an administrator approves the change.
- A verified pharmacy's staff change an accessibility answer and contact details together: the pharmacy goes back to pending (hidden) and the accessibility answer is reviewed together with the rest.
- A rejected pharmacy resubmits with the same document and no changes: the resubmission is allowed and goes back to pending.
- The pharmacy's address cannot be understood: the submission is refused with a request to correct the address.

## Requirements *(mandatory)*

### Functional Requirements

**Accounts and access**

- **FR-001**: The system MUST let a visitor create a pharmacy-staff account using an email address and a password that meets stated strength rules, and MUST refuse an email that already has a confirmed account without revealing account details.
- **FR-001a**: An account whose email has not been confirmed MUST expire and be deleted 24 hours after creation, and a new sign-up with the same email before then MUST replace the unconfirmed account and send a fresh security code.
- **FR-002**: The system MUST email a one-time security code to confirm a new account's email, and MUST NOT allow login until the correct code has been entered.
- **FR-003**: The system MUST let confirmed staff log in with email and password, and MUST return the same generic failure message for a wrong password and an unknown email.
- **FR-004**: The system MUST let staff reset a forgotten password through an emailed security code and MUST invalidate the old password once a new one is set.
- **FR-005**: Security codes MUST be single-use, expire after a short fixed period, and be replaced when a new one is requested.
- **FR-006**: The system MUST limit repeated failed logins and repeated security-code requests or guesses for an account or email, temporarily blocking further attempts.
- **FR-007**: The system MUST support three roles: consumer (no login needed to search), pharmacy staff, and administrator.
- **FR-008**: Administrator accounts MUST be pre-created outside the public sign-up flow; the system MUST NOT allow any visitor to create or become an administrator.
- **FR-009**: Passwords MUST never be shown, emailed or recorded in any log.

**Pharmacy registration**

- **FR-010**: A logged-in staff member without a pharmacy MUST be able to register one by providing: pharmacy name, contact details, street address, wheelchair accessibility (yes, no or unknown), and a license document, and at most one pharmacy MUST be linked to each staff account.
- **FR-011**: The system MUST validate the submission before saving: all required fields present, accessibility value one of yes, no or unknown, and the document in an accepted type and within the size limit.
- **FR-011a**: The system MUST locate the pharmacy's address during registration and resubmission. If the address service finds no match, the submission MUST be refused with a request to correct the address. If the address service is unavailable, the submission MUST still be saved as "pending" with location status "not yet confirmed", and the system MUST retry locating it automatically until it succeeds or finds no match.
- **FR-011b**: If a retry finds no match for the address, the pharmacy MUST stay "pending", the staff member MUST see a message asking them to correct the address, and correcting it MUST trigger a new attempt. While a pharmacy is "pending" and its location is "not yet confirmed" or "no match", staff MUST be able to correct its address in place on the open request (no resubmission); the system MUST reset the location status, update the request, and locate the new address at once (or retry if the address service is unavailable). Only the address can be corrected this way.
- **FR-012**: A valid registration MUST be saved with status "pending", create a verification request, and store the license document together with it.
- **FR-013**: A failed registration MUST NOT leave behind a partial pharmacy, request, or stored document.
- **FR-014**: The system MUST show the staff member the current status after submission, stating that the listing is hidden until verified.

**Administrator review**

- **FR-015**: Administrators MUST be able to list pending verification requests and open one to see the registration details, the licensing-registry result (license found, not found, or unavailable), and the uploaded license document.
- **FR-016**: The system MUST check the license number against the licensing registry when an administrator opens a request; if the registry cannot be reached it MUST show "registry result unavailable" and still allow a manual decision.
- **FR-017**: An administrator MUST be able to approve a pending request, setting the pharmacy to "verified", or reject it with a mandatory reason, setting the pharmacy to "rejected". An administrator MUST NOT be able to approve a request while the pharmacy's location is "not yet confirmed"; rejecting MUST remain possible.
- **FR-017b**: When the registry result is "not found" or "unavailable", the system MUST require the administrator to enter an override reason to approve, and MUST record that reason with the decision. When the result is "found", no override reason is required.
- **FR-017c**: A pharmacy's wheelchair-accessibility answer is a claim that an administrator MUST review before consumers see it. The registration decision (approve or reject) MUST include that review: approving a registration approves its accessibility answer, and the administrator MUST be able to reject a registration, with a reason, because of it.
- **FR-017a**: An administrator MUST be able to revoke a "verified" pharmacy by giving a mandatory reason, which sets it to "rejected" (the same status and reason shown to staff as any rejection) and removes it from consumer search immediately. Revocation MUST be refused for pharmacies that are not verified.
- **FR-018**: The system MUST record each decision and each revocation with the acting administrator, the time, and (for rejections and revocations) the reason, and MUST refuse a second decision on an already-decided request.
- **FR-019**: Only administrators MUST be able to view verification requests, record decisions, or revoke verification.

**Status and resubmission**

- **FR-020**: Staff MUST be able to view their pharmacy's status (pending, verified, or rejected) and, when rejected, the stated reason.
- **FR-020a**: When an administrator rejects a request or revokes a verified pharmacy, the system MUST email the pharmacy's staff account stating the outcome and the reason. No email is sent on approval. If the email cannot be sent, the system MUST retry it later, and the status and reason shown in the portal MUST be correct regardless.
- **FR-021**: Staff of a rejected pharmacy MUST be able to edit details and/or upload a new license document and resubmit, which sets the status to "pending" and creates a new request; resubmission MUST be refused for pending pharmacies (the only change allowed while pending is the address correction in FR-011b). Edits to verified pharmacies follow FR-021a.
- **FR-021a**: Staff of a verified pharmacy MUST be able to edit its contact details and wheelchair accessibility. When contact details are changed (with or without accessibility), the system MUST warn them first that saving will return the pharmacy to "pending" and hide it from consumers, MUST apply the change only after they confirm, and on confirmation MUST set the status to "pending" and create a new verification request. The name, address and license number of a verified pharmacy MUST NOT be editable.
- **FR-021b**: When staff change only the wheelchair-accessibility answer of a verified pharmacy, the pharmacy MUST stay "verified" and visible, the change MUST create an accessibility review request for administrators, and consumers MUST keep seeing the last reviewed value until an administrator approves the new one. An administrator MUST be able to approve it, or reject it with a mandatory reason, in which case the last reviewed value stays and staff see the reason; the rejection MUST be emailed like other rejections (FR-020a). A newer answer MUST replace a still-pending one.
- **FR-022**: The system MUST keep the history of requests and decisions for each pharmacy, so earlier rejections and reasons remain available to administrators.

**Visibility and isolation**

- **FR-023**: Consumer search results MUST include only pharmacies with status "verified", and MUST mark each with a "verified pharmacy" badge.
- **FR-023a**: Consumers MUST only ever be shown a wheelchair-accessibility value that an administrator has reviewed. A pharmacy with no reviewed value MUST show no accessibility information (as for unknown).
- **FR-024**: Pharmacies with status "pending" or "rejected" MUST NOT appear in any consumer-facing result, and this MUST take effect within 1 to 2 minutes when status changes.
- **FR-025**: Every read or change of pharmacy-owned data by staff MUST be limited to the pharmacy linked to the logged-in account, determined from the login session and not from any value supplied by the client; other pharmacies' data MUST be indistinguishable from nonexistent data. Access to a pharmacy is determined by the staff account's link to that pharmacy, so that allowing more staff per pharmacy later does not change the access rules.
- **FR-026**: The system MUST deny, with an appropriate message, every request made by a role that lacks permission for it, including anonymous users reaching pharmacy functions and staff reaching administrator functions.
- **FR-027**: Stored license documents MUST be viewable only by administrators and by the staff of the owning pharmacy.

**Reliability**

- **FR-028**: If the email service fails, the system MUST tell the user the email could not be sent and MUST allow requesting it again without corrupting the account state. The system MUST still deliver the same security code later, retrying while the code is valid; a code that has expired or been replaced MUST NOT be sent.
- **FR-029**: Decisions on a request MUST be applied in a way that survives two administrators acting at once: exactly one decision wins.

**Accessibility of the pharmacy portal and admin console (constitution Principle VII)**

- **FR-030**: Every staff and administrator screen in this feature (sign-up, email confirmation, login, password reset, registration, status and resubmission, profile and accessibility edits, request list, request review, decision and revocation) MUST meet WCAG 2.2 Level AA, including full keyboard use with visible focus. Verification status, location status, registry result and accessibility review state MUST be stated in text, never by colour, icon or position alone. Form errors MUST name the field at fault in text and be announced to screen readers. Security-code fields MUST allow pasting and autofill.

### Key Entities *(include if feature involves data)*

- **Staff Account**: A pharmacy-staff login. Email, password (stored protected), confirmation state, linked pharmacy (at most one), role.
- **Administrator Account**: A pre-created login with the administrator role; cannot be created through public sign-up.
- **Security Code**: A single-use, expiring code emailed to a user, with a purpose (confirm email or reset password) and use state.
- **Pharmacy**: A registered pharmacy. Name, contact details, address and location, location status (confirmed, not yet confirmed, no match), wheelchair accessibility (yes, no, unknown), verification status (pending, verified, rejected), latest rejection reason, owning staff account. Wheelchair accessibility is held twice: the claimed answer staff entered, and the reviewed value (yes, no, unknown, or none yet) that an administrator has approved and that consumers see.
- **Verification Request**: One submission for review. It is either a registration or resubmission, or an accessibility-only change on a verified pharmacy (with the current reviewed value and the requested new value). Linked pharmacy, submission time, license document, registry result, decision (approved or rejected), deciding administrator, decision time, reason, and an override reason when approved despite a "not found" or "unavailable" registry result. A revocation of a verified pharmacy is recorded against the request that verified it, with the revoking administrator, time and reason.
- **License Document**: The uploaded proof of license. File and file type, the owning request and pharmacy.
- **Registry Result**: The outcome of checking the license number with the licensing registry: found, not found, or unavailable.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A pharmacy manager can create an account, confirm the email and submit a complete pharmacy registration with a license document in under 10 minutes, without help.
- **SC-002**: At least 90% of managers complete registration on their first attempt without a validation error they cannot understand.
- **SC-003**: A pharmacy manager who forgot their password can regain access in under 3 minutes, provided the email arrives.
- **SC-004**: An administrator can review a request (details, registry result and document) and record a decision in under 3 minutes.
- **SC-005**: In 100% of tested cases, no pharmacy with status pending or rejected appears in consumer search results, and every verified pharmacy shown carries the verified badge.
- **SC-006**: In 100% of tested cross-pharmacy attempts (view, edit, resubmit, or document access by a staff member of another pharmacy), the attempt is denied and the target data is unchanged.
- **SC-007**: In 100% of tested role-violation attempts (anonymous or staff reaching administrator functions, anonymous reaching staff functions), access is denied.
- **SC-008**: A status change made by an administrator is reflected in the manager's view and in consumer search visibility within 1 to 2 minutes.
- **SC-009**: When the licensing registry, address service, or the email service is unavailable, 100% of affected users still reach a clear message and a usable next step (manual decision or retry) rather than an error page.
- **SC-010**: An automated accessibility check of every staff and administrator screen reports zero WCAG 2.2 Level AA violations, and a keyboard-only run and a manual screen-reader pass complete sign-up, registration, administrator decision and password reset without getting stuck.

## Assumptions

- Each staff account manages exactly one pharmacy, and each pharmacy has exactly one staff account for this release. Multiple staff per pharmacy and chain pharmacies are out of scope.
- Administrator accounts already exist in the system (loaded outside this feature), and administrators sign in through the same login with the administrator role. Administrator password reset uses the same emailed-code flow.
- The licensing registry check is performed automatically when an administrator opens a request, using a license number the manager supplies in their registration details. The administrator makes the final decision either way, but approving over a "not found" or "unavailable" result needs a recorded override reason (FR-017b).
- Accepted license documents are common document or image types (for example PDF, JPG, PNG) up to 4 MB, because the hosting platform (Vercel) limits request bodies to about 4.5 MB.
- Security codes are valid for a short period (such as 15 minutes) and attempts are limited (such as 5 failures before a temporary block); exact values are for planning.
- When the address service is unavailable, locating a pharmacy's address is retried automatically at a regular interval (such as every 15 minutes); exact timing is for planning.
- Passwords MUST be at least 8 characters, including at least one uppercase letter, one number and one special character (a character that is not a letter or a number).
- The accessibility review is the administrator's judgment of the answer given (there is no separate accessibility document). Accessibility criteria for the screens are stated in FR-030 and SC-010.
- In the baseline layers, this feature's screens sit in L1, the REST API and access control in L2, registration, verification and notifications in L3, and the database, file storage and the email, license-check and address adapters in L4 (mocks in this demo, each with a defined degraded behaviour).
- Approval is not announced by email; staff see "verified and live" in the portal. Rejection and revocation are emailed (see FR-020a).
- Changing the name, address or license number of an already-verified pharmacy (a pharmacy that has moved or changed hands is handled outside this release), deleting a pharmacy or account, and scheduled re-verification of verified pharmacies are out of scope for this release. Admin revocation of a verified pharmacy is in scope.
- Account details and consumer searching beyond verified-only filtering (ranking, product data, stock freshness) belong to other features; this feature only supplies the verified filter and badge.
- The initial release covers a single city or region, as set out in the baseline requirements.
- This feature relies on the baseline requirements in `docs/baseline/` and the project constitution in `.specify/memory/constitution.md`, including the rule that external systems (email, licensing registry, geocoding for the address) are accessed through replaceable adapters and fail gracefully.


## Baseline Deviations

| Baseline source | Baseline says | This spec says | Reason | Revisit |
|---|---|---|---|---|
| docs/baseline/class_diagram/class_diagram.mmd (`Staff 1..* works-at 1 Pharmacy`) | A pharmacy can have one or more staff accounts | Exactly one staff account per pharmacy in this release | No persona or 1-pager story needs more than one staff member (Patricia manages a single pharmacy alone); adding staff would need an invite and role flow that is out of scope | Future feature: "Additional pharmacy staff" |