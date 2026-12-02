# SocietyAI Missing Features Tracker

**Generated from:** Feature Audit (2026-12-02)  
**Total Missing Features:** 67  
**Total Partial Features:** 23  

---

## Priority Classification

- **P0 — Critical/Blocker**: Must have for production, blocks other features
- **P1 — High**: Core product functionality, significant user impact
- **P2 — Medium**: Important but not blocking, enhances core workflows
- **P3 — Low**: Nice to have, future enhancements
- **P4 — Optional**: Not confirmed as requirement, experimental

---

## Missing Features by Category

### 1. Mobile Application (P0 — Critical)

| # | Feature | Priority | Complexity | Dependencies | Estimated Effort |
|---|---------|----------|------------|--------------|------------------|
| M1 | React Native/Expo project setup | P0 | High | None | 2-3 weeks |
| M2 | Mobile authentication (JWT Bearer + biometric) | P0 | Medium | M1, backend ready | 1-2 weeks |
| M3 | Resident dashboard (mobile) | P0 | Medium | M1, M2 | 2-3 weeks |
| M4 | Maintenance dues view & payment | P0 | Medium | M1, M2, M3 | 2 weeks |
| M5 | Payment history & invoice view | P0 | Medium | M1, M3 | 1-2 weeks |
| M6 | AI assistant chat (mobile) | P1 | Medium | M1, M3, AI backend | 2 weeks |
| M7 | Society group chat (mobile) | P1 | Medium | M1, M3 | 1-2 weeks |
| M8 | Push notifications (FCM/APNs) | P1 | High | M1, notification backend | 2-3 weeks |
| M9 | Offline support & sync | P2 | High | M1 | 3-4 weeks |
| M10 | Deep linking (payment confirm, invites) | P2 | Medium | M1 | 1 week |

**Total Mobile Effort:** ~16-24 weeks (single developer)

---

### 2. WhatsApp Business Integration (P0 — Critical)

| # | Feature | Priority | Complexity | Dependencies | Estimated Effort |
|---|---------|----------|------------|--------------|------------------|
| W1 | Meta Developer App setup & WABA creation | P0 | Low | Business verification | 1-2 weeks (external) |
| W2 | Phone number registration & verification | P0 | Low | W1 | 1 week |
| W3 | WhatsApp Cloud API service (send/receive) | P0 | High | W1, W2 | 2-3 weeks |
| W4 | Webhook endpoint (incoming messages, status) | P0 | High | W3 | 1-2 weeks |
| W5 | Template management (create, approve, sync) | P0 | High | W3 | 2 weeks |
| W6 | Message queue & retry logic | P0 | Medium | W3, W4 | 1-2 weeks |
| W7 | Delivery status tracking & logging | P0 | Medium | W3, W4 | 1 week |
| W8 | Idempotency & deduplication | P0 | Medium | W3, W6 | 1 week |
| W9 | Rate limiting (Meta limits) | P0 | Medium | W3 | 1 week |
| W10 | Admin dashboard (connection, templates, logs) | P1 | High | W3, W5, W7 | 2-3 weeks |
| W11 | Resident opt-in/opt-out management | P1 | Medium | W3, User model | 1 week |
| W12 | Per-society configuration | P1 | Medium | W3, Society model | 1 week |

#### Notification Templates (P1 — High)

| # | Template | Priority | Variables |
|---|----------|----------|-----------|
| W13 | Monthly maintenance bill generated | P1 | name, flat, amount, due_date, bill_number |
| W14 | Payment received confirmation | P1 | name, amount, date, transaction_id |
| W15 | Payment receipt available | P1 | name, receipt_url, amount |
| W16 | Outstanding dues reminder | P1 | name, flat, outstanding, due_date |
| W17 | Overdue maintenance reminder | P1 | name, flat, outstanding, days_overdue |
| W18 | Interest applied notification | P1 | name, bill_number, interest_amount, total_due |
| W19 | Payment confirmation | P1 | name, amount, method, transaction_id |
| W20 | Maintenance complaint created | P2 | name, complaint_id, category |
| W21 | Complaint status updated | P2 | name, complaint_id, status |
| W22 | Complaint resolved | P2 | name, complaint_id, resolution |
| W23 | Society announcements | P2 | title, message, priority |
| W24 | Emergency announcements | P2 | title, message, contact |
| W25 | Meeting notifications | P3 | title, date, time, location |
| W26 | Important administrative updates | P3 | title, message |

#### WhatsApp AI Assistant (P2 — Medium)

| # | Feature | Priority | Complexity | Security Requirements |
|---|---------|----------|------------|----------------------|
| W27 | Phone number → resident mapping | P2 | Medium | Verify registered phone, society isolation |
| W28 | Outstanding balance query | P2 | Medium | Never expose other resident data |
| W29 | Latest bill retrieval | P2 | Medium | Authorization required |
| W30 | Payment receipt delivery | P2 | High | Explicit confirmation, PDF delivery |
| W31 | Complaint status query | P2 | Medium | Complaint module needed first |
| W32 | Create maintenance complaint | P2 | High | Explicit confirmation, validation |
| W33 | Society meeting info | P3 | Low | Meeting module needed first |
| W34 | Payment history | P2 | Medium | Pagination, authorization |

**Total WhatsApp Effort:** ~14-20 weeks (excluding Meta approval time)

---

### 3. Financial Management — Missing Core Features

| # | Feature | Priority | Complexity | Dependencies | Estimated Effort |
|---|---------|----------|------------|--------------|------------------|
| F1 | Bill amendments with complete history | P1 | High | Bill model, audit log | 2-3 weeks |
| F2 | Bill cancellation & reversal workflow | P1 | High | Bill model, payments | 2 weeks |
| F3 | Month/year locking (financial periods) | P1 | High | New model/fields | 2-3 weeks |
| F4 | Reopening periods with authorized approval | P1 | High | F3, approval workflow | 2 weeks |
| F5 | Duplicate prevention enhancements | P1 | Medium | Existing unique indexes | 1 week |
| F6 | Society expenses (CRUD) | P1 | High | New models: Expense, Category, Vendor | 3-4 weeks |
| F7 | Expense categories & vendor management | P1 | Medium | F6 | 1-2 weeks |
| F8 | Expense attachments (file upload) | P2 | High | F6, file storage | 2 weeks |
| F9 | Income & expense reports | P1 | High | F6, reporting engine | 2-3 weeks |
| F10 | Financial summaries (per society) | P1 | Medium | Existing analytics | 1-2 weeks |
| F11 | Outstanding dues reports (detailed) | P1 | Medium | Bill queries | 1 week |
| F12 | Collection reports (detailed) | P1 | Medium | Payment queries | 1 week |
| F13 | Financial year close/reopen workflow | P2 | High | F3, F4 | 2 weeks |

---

### 4. Financial Management — Security & Compliance

| # | Feature | Priority | Complexity | Dependencies | Estimated Effort |
|---|---------|----------|------------|--------------|------------------|
| F14 | Immutable financial audit log enhancements | P1 | Medium | Existing AuditLog | 1 week |
| F15 | Locked financial periods (enforcement) | P1 | High | F3 | 1-2 weeks |
| F16 | Approval workflows for sensitive actions | P1 | High | New model: ApprovalRequest | 2-3 weeks |
| F17 | No silent modifications enforcement | P1 | Medium | Audit triggers | 1 week |
| F18 | Proper reversal (no destructive deletion) | P1 | Medium | Existing reversal logic | 1 week |
| F19 | PCI-DSS considerations for payment data | P2 | High | External audit | 4+ weeks |

---

### 5. Resident & Society Admin Features

| # | Feature | Priority | Complexity | Dependencies | Estimated Effort |
|---|---------|----------|------------|--------------|------------------|
| R1 | Society configuration UI | P1 | Medium | Society model | 2 weeks |
| R2 | Member management UI (invite, role, remove) | P1 | Medium | Membership API | 2 weeks |
| R3 | Flat/unit management UI | P1 | Medium | Membership model | 1 week |
| R4 | Owner/tenant relationships | P2 | Medium | New model fields | 2 weeks |
| R5 | Complaint management (create, track, resolve) | P1 | High | New models: Complaint, Category | 3-4 weeks |
| R6 | Announcements (create, schedule, target) | P2 | Medium | New model: Announcement | 2 weeks |
| R7 | Meeting management (schedule, RSVP, minutes) | P2 | Medium | New model: Meeting | 2-3 weeks |
| R8 | Document management (upload, categorize, share) | P2 | High | File storage, new model | 3-4 weeks |
| R9 | Visitor management (pre-register, logs, passes) | P3 | Medium | New model: Visitor | 2-3 weeks |
| R10 | Facility booking (calendar, conflicts, approval) | P3 | High | New model: Facility, Booking | 3-4 weeks |
| R11 | Parking management (slots, assignments, visitors) | P3 | Medium | New model: ParkingSlot | 2-3 weeks |
| R12 | Emergency contacts (society, personal) | P2 | Low | New model: EmergencyContact | 1 week |
| R13 | Notification preferences (email, push, WhatsApp) | P1 | Medium | W11, notification backend | 2 weeks |

---

### 6. Communication Features

| # | Feature | Priority | Complexity | Dependencies | Estimated Effort |
|---|---------|----------|------------|--------------|------------------|
| C1 | Email notification service | P1 | High | SMTP config, template engine | 2-3 weeks |
| C2 | In-app notifications (real-time) | P2 | High | WebSockets/SSE, new model | 3-4 weeks |
| C3 | Push notifications (mobile) | P1 | High | M8, notification backend | 2-3 weeks |
| C4 | Notification templates (email, push, WhatsApp) | P1 | Medium | C1, C2, C3, W13-W26 | 2 weeks |
| C5 | Notification preferences per user | P1 | Medium | C4, User model | 1 week |
| C6 | Announcement broadcast (email + push + WhatsApp) | P2 | Medium | C1, C3, W3 | 1-2 weeks |

---

### 7. Document & PDF Generation

| # | Feature | Priority | Complexity | Dependencies | Estimated Effort |
|---|---------|----------|------------|--------------|------------------|
| D1 | PDF generation library selection & setup | P1 | Medium | pdf-lib / Puppeteer | 1 week |
| D2 | Invoice PDF template (deterministic) | P1 | Medium | D1, Bill data | 1-2 weeks |
| D3 | Receipt PDF template (deterministic) | P1 | Medium | D1, Payment data | 1 week |
| D4 | Outstanding dues statement PDF | P1 | Medium | D1, Bill queries | 1 week |
| D5 | Member account statement PDF | P1 | Medium | D1, Bill + Payment data | 1-2 weeks |
| D6 | Society financial report PDF | P1 | High | D1, Analytics data | 2 weeks |
| D7 | Income & expenditure report PDF | P1 | High | D1, Expense module (F6) | 2 weeks |
| D8 | Annual financial summary PDF | P1 | Medium | D1, Year-end data | 1-2 weeks |
| D9 | Audit report PDF | P2 | Medium | D1, AuditLog data | 1 week |
| D10 | Meeting minutes PDF | P2 | Low | D1, Meeting module (R7) | 1 week |
| D11 | Society notices PDF | P2 | Low | D1, Announcement module (R6) | 1 week |
| D12 | Maintenance complaint summary PDF | P2 | Low | D1, Complaint module (R5) | 1 week |
| D13 | Vendor expense report PDF | P2 | Low | D1, Expense module (F6) | 1 week |
| D14 | PDF download & sharing (web) | P1 | Medium | D2-D13 | 1 week |
| D15 | PDF storage & retrieval | P2 | Medium | D2-D13, file storage | 1-2 weeks |
| D16 | WhatsApp PDF delivery | P1 | High | D2-D13, W3, W6 | 1-2 weeks |
| D17 | Email PDF attachment | P1 | Medium | D2-D13, C1 | 1 week |

**Total PDF Effort:** ~18-24 weeks (depends on template complexity)

---

### 8. AI Assistant Enhancements

| # | Feature | Priority | Complexity | Dependencies | Estimated Effort |
|---|---------|----------|------------|--------------|------------------|
| A1 | Conversation persistence (history) | P1 | Medium | New model: Conversation, Message | 2 weeks |
| A2 | Admin tools (billing, interest, users) | P2 | High | New tools, RBAC | 3-4 weeks |
| A3 | Complaint-related tools | P2 | Medium | R5, new tools | 1-2 weeks |
| A4 | Token usage tracking & limits | P2 | Medium | New model: TokenUsage | 1-2 weeks |
| A5 | Streaming responses | P2 | Medium | LangChain streaming | 1 week |
| A6 | Multi-language support | P3 | High | i18n, prompts | 3-4 weeks |
| A7 | Voice input/output (mobile) | P3 | High | M6, speech APIs | 3-4 weeks |

---

### 9. Platform Administration

| # | Feature | Priority | Complexity | Dependencies | Estimated Effort |
|---|---------|----------|------------|--------------|------------------|
| P1 | Society activation/deactivation | P1 | Medium | Society model status field | 1 week |
| P2 | Subscription management (plans, billing) | P2 | High | New models: Plan, Subscription | 4-6 weeks |
| P3 | Global configuration UI | P2 | Medium | New model: PlatformConfig | 2 weeks |
| P4 | WhatsApp integration oversight dashboard | P1 | Medium | W10 | 1-2 weeks |
| P5 | Usage & cost monitoring (AI, WhatsApp, storage) | P1 | High | New models, external APIs | 3-4 weeks |
| P6 | Platform-level backup/restore | P2 | High | MongoDB, file storage | 2-3 weeks |
| P7 | Multi-region deployment support | P3 | High | Infrastructure | 4+ weeks |

---

### 10. Background Jobs & Automation

| # | Feature | Priority | Complexity | Dependencies | Estimated Effort |
|---|---------|----------|------------|--------------|------------------|
| B1 | Automated monthly bill generation (cron) | P1 | High | Billing service, scheduler | 2 weeks |
| B2 | Overdue reminders (email + WhatsApp) | P1 | Medium | B1, C1, W3 | 1-2 weeks |
| B3 | Interest calculation scheduling | P1 | Medium | Interest engine, scheduler | 1 week |
| B4 | Webhook processing queue | P1 | High | W4, queue system | 2 weeks |
| B5 | Rate limit bucket cleanup (already has TTL) | — | — | — | Done |
| B6 | Idempotency key cleanup | P2 | Low | TTL index | 1 week |
| B7 | Audit log archival | P2 | Medium | AuditLog, cold storage | 2 weeks |
| B8 | Database backup verification | P2 | Medium | MongoDB, monitoring | 1 week |

---

### 11. Testing & Quality Assurance

| # | Feature | Priority | Complexity | Dependencies | Estimated Effort |
|---|---------|----------|------------|--------------|------------------|
| T1 | E2E tests (Playwright/Cypress) | P1 | High | Test infrastructure | 3-4 weeks |
| T2 | API contract tests | P1 | Medium | OpenAPI spec | 2 weeks |
| T3 | Mobile app tests | P1 | High | M1-M10 | 3-4 weeks |
| T4 | Load/performance testing | P2 | Medium | k6/JMeter | 2 weeks |
| T5 | Security testing (OWASP) | P1 | High | External tools | 2-3 weeks |
| T6 | CI/CD pipeline (GitHub Actions/GitLab) | P1 | Medium | Repository, environments | 2 weeks |
| T7 | Preview deployments | P2 | Medium | T6, Vercel/Netlify | 1 week |
| T8 | Automated dependency updates | P3 | Low | Dependabot/Renovate | 1 week |

---

## Summary by Priority

| Priority | Count | Estimated Total Effort |
|----------|-------|------------------------|
| P0 (Critical) | 22 | 30-44 weeks |
| P1 (High) | 38 | 52-74 weeks |
| P2 (Medium) | 24 | 28-42 weeks |
| P3 (Low) | 8 | 12-18 weeks |
| P4 (Optional) | 0 | — |

**Grand Total: ~122-178 weeks** (3-4 years for single developer; 1-1.5 years for team of 4)

---

## Recommended Implementation Order

1. **Phase 1 (Weeks 1-8)**: Mobile foundation (M1-M3), WhatsApp setup (W1-W2), PDF library (D1), Email service (C1)
2. **Phase 2 (Weeks 9-16)**: Mobile core features (M4-M6), WhatsApp service (W3-W8), Invoice/Receipt PDFs (D2-D3)
3. **Phase 3 (Weeks 17-24)**: Financial completeness (F1-F5, F14-F18), WhatsApp templates (W13-W19), Mobile AI (M6)
4. **Phase 4 (Weeks 25-32)**: Expenses (F6-F10), Complaints (R5), Announcements (R6), Remaining PDFs (D4-D13)
5. **Phase 5 (Weeks 33-40)**: WhatsApp AI (W27-W34), Platform admin (P1-P5), Background jobs (B1-B4)
6. **Phase 6 (Weeks 41-48)**: Advanced features (R7-R13, A1-A4), Testing (T1-T6), Hardening

---

## Dependency Graph (Critical Path)

```
M1 → M2 → M3 → M4,M5,M6,M7
W1 → W2 → W3 → W4,W5,W6 → W7,W8,W9 → W10,W13-W26
D1 → D2,D3 → D4-D13 → D14,D15,D16,D17
F3 → F4 → F13
F6 → F7,F8,F9,F10,F11,F12
C1 → C4,C6
W3 → W16,W17,W18 (reminders need WhatsApp)
B1 → B2 (overdue reminders need bills)
R5 → R12 (complaints need emergency contacts)
P5 → W10 (cost monitoring needs WhatsApp dashboard)
```

---

## Notes

- **Meta WhatsApp Approval**: Can take 2-4 weeks for business verification; start W1 immediately
- **Mobile & WhatsApp Parallel**: These are independent tracks; can run in parallel with different developers
- **PDF Before WhatsApp Delivery**: D2-D3 must complete before D16 (WhatsApp PDF delivery)
- **Expenses Before Advanced Reports**: F6-F10 required for D7, D13
- **Complaints Before WhatsApp AI**: R5 required for W31, W32