# SocietyAI Implementation Roadmap

**Version:** 1.0  
**Date:** 2026-12-02  
**Based On:** Feature Audit, Missing Features Tracker, WhatsApp Implementation Plan, AI PDF Cost Analysis

---

## Roadmap Philosophy

1. **Security First** — Financial integrity, RBAC, audit trails before features
2. **Core Before Extended** — Billing, payments, interest complete before complaints, announcements
3. **Web Before Mobile** — Mobile uses same backend; web UI validates API contracts
4. **Deterministic Before AI** — Financial docs from DB; AI only for narratives
5. **Official APIs Only** — WhatsApp via Meta Cloud API; no unofficial workarounds

---

## Phase 1 — Critical Foundation (Weeks 1-6)

**Goal:** Production-ready core with security, auth, society isolation, financial integrity

### Week 1-2: Security Hardening & Auth
| Task | Owner | Effort | Dependencies |
|------|-------|--------|--------------|
| Password reset email delivery | Backend | 3 days | SMTP config, email template |
| Rate limiting: verify all endpoints covered | Backend | 2 days | `lib/rateLimit.ts` |
| Input validation: audit all Zod schemas | Backend | 2 days | `lib/validation.ts` |
| Webhook signature verification (generic) | Backend | 1 day | For future WhatsApp |
| Secret scanning in CI | DevOps | 1 day | GitHub Actions |
| JWT token rotation strategy | Backend | 1 day | `lib/auth.ts` |
| Audit log: ensure all financial mutations covered | Backend | 2 days | `lib/audit.ts` |

### Week 3-4: Financial Integrity
| Task | Owner | Effort | Dependencies |
|------|-------|--------|--------------|
| Bill amendment workflow (with history) | Backend | 5 days | `models/Bill.ts`, `lib/audit.ts` |
| Bill cancellation & reversal API | Backend | 3 days | `models/Bill.ts`, `lib/interestEngine.ts` |
| Month/year locking (financial periods) | Backend | 5 days | New model: `FinancialPeriod` |
| Reopening periods with approval workflow | Backend | 3 days | `FinancialPeriod`, approval model |
| Duplicate prevention: verify all unique indexes | Backend | 2 days | MongoDB indexes |
| Idempotency key cleanup (TTL) | Backend | 1 day | `models/IdempotencyKey.ts` |

### Week 5-6: Society & Platform Admin
| Task | Owner | Effort | Dependencies |
|------|-------|--------|--------------|
| Society status field (active/inactive/suspended) | Backend | 1 day | `models/Society.ts` |
| Society activation/deactivation API | Backend | 2 days | Platform admin auth |
| Platform admin: society financials detail | Backend | 3 days | `api/platform/societies/[id]/financials` |
| Platform admin: usage monitoring dashboard | Backend | 3 days | New metrics collection |
| Seed script: verify idempotency | Backend | 1 day | `scripts/seed-admin.ts` |

**Phase 1 Deliverables:**
- ✅ All financial mutations audited, reversible, idempotent
- ✅ Financial periods can be locked/reopened with approval
- ✅ Bills can be amended/cancelled with full history
- ✅ Platform admin can manage society lifecycle
- ✅ Security review passed

---

## Phase 2 — Financial Completeness (Weeks 7-12)

**Goal:** Complete billing, interest, expenses, reports, receipts

### Week 7-8: Expense Management
| Task | Owner | Effort | Dependencies |
|------|-------|--------|--------------|
| Expense model (category, vendor, amount, date, attachments) | Backend | 3 days | New models |
| Expense CRUD API (society admin) | Backend | 3 days | Expense model |
| Expense approval workflow | Backend | 2 days | Expense model |
| Vendor management CRUD | Backend | 2 days | Expense model |

### Week 9-10: Reports & Statements
| Task | Owner | Effort | Dependencies |
|------|-------|--------|--------------|
| Outstanding dues report (detailed) | Backend | 2 days | Bill queries |
| Collection report (detailed) | Backend | 2 days | Payment queries |
| Income & expenditure report | Backend | 3 days | Expense + Payment |
| Member account statement API | Backend | 2 days | Bill + Payment + Interest |
| Society financial summary API | Backend | 2 days | Aggregations |

### Week 11-12: Receipts & PDF Generation
| Task | Owner | Effort | Dependencies |
|------|-------|--------|--------------|
| Add `pdf-lib` dependency | Backend | 0.5 day | `package.json` |
| Invoice PDF template (deterministic) | Backend | 3 days | `lib/pdf/templates/invoice.ts` |
| Receipt PDF template (deterministic) | Backend | 2 days | `lib/pdf/templates/receipt.ts` |
| Object storage integration (S3/MinIO) | Backend | 2 days | `FILE_STORAGE_*` |
| Signed URL download endpoints | Backend | 2 days | Auth + storage |
| PDF cache invalidation on bill/payment change | Backend | 1 day | Version in cache key |

**Phase 2 Deliverables:**
- ✅ Full expense tracking with categories, vendors, approvals
- ✅ Complete financial reports (income, expense, collection, dues)
- ✅ Member account statements on-demand
- ✅ Professional PDF invoices & receipts (deterministic)
- ✅ Secure, expiring download URLs with audit logging

---

## Phase 3 — Communication (Weeks 13-20)

**Goal:** Email, WhatsApp Cloud API, templates, webhooks, notifications

### Week 13-14: Email Service
| Task | Owner | Effort | Dependencies |
|------|-------|--------|--------------|
| Email service abstraction (SendGrid/Resend/nodemailer) | Backend | 2 days | `SMTP_*` |
| Transactional email templates | Backend | 3 days | Bill, payment, reminder |
| Email preference per user | Backend | 1 day | User model |
| Email queue & retry | Backend | 2 days | Queue system |

### Week 15-17: WhatsApp Foundation
| Task | Owner | Effort | Dependencies |
|------|-------|--------|--------------|
| Meta Business Verification (external) | Product | 2-4 weeks | **Start immediately** |
| WABA creation & phone registration | Backend | 1 week | Meta approval |
| System user token generation | Backend | 1 day | WABA |
| Webhook endpoint (verify + receive) | Backend | 3 days | `WHATSAPP_WEBHOOK_VERIFY_TOKEN` |
| Signature verification middleware | Backend | 1 day | `WHATSAPP_APP_SECRET` |
| Database models: Config, MessageLog, OptIn, Template | Backend | 2 days | New models |
| WhatsAppService core (send, queue, retry) | Backend | 5 days | Meta API |

### Week 18-20: WhatsApp Notifications & Templates
| Task | Owner | Effort | Dependencies |
|------|-------|--------|--------------|
| 13 template definitions & Meta submission | Product/Backend | 1 week | Meta approval (24-48h each) |
| Template sync from Meta | Backend | 2 days | WhatsAppService |
| Billing integration (bill generated → template) | Backend | 2 days | Billing service |
| Payment integration (payment → template) | Backend | 2 days | Payment service |
| Interest integration (interest → template) | Backend | 1 day | Interest service |
| Scheduled reminders (cron: due soon, overdue) | Backend | 2 days | Cron setup |
| Admin dashboard: connection, templates, logs | Frontend | 5 days | Admin UI components |

**Phase 3 Deliverables:**
- ✅ Email notifications for all transactional events
- ✅ WhatsApp Cloud API fully integrated (official only)
- ✅ 13 approved templates for billing, payments, complaints, announcements
- ✅ Automated reminders via cron
- ✅ Admin dashboard for WhatsApp management

---

## Phase 4 — AI Expansion (Weeks 21-28)

**Goal:** Society AI assistant, secure tools, AI report summaries, WhatsApp AI

### Week 21-22: AI Assistant Core
| Task | Owner | Effort | Dependencies |
|------|-------|--------|--------------|
| Conversation persistence (history) | Backend | 3 days | New model: `Conversation` |
| Streaming responses | Backend | 2 days | LangChain streaming |
| Token usage tracking & limits | Backend | 2 days | New model: `TokenUsage` |
| Admin tools (billing, interest, users) | Backend | 5 days | New AI tools, RBAC |

### Week 23-24: AI Document Enhancement
| Task | Owner | Effort | Dependencies |
|------|-------|--------|--------------|
| Report executive summary generator (Gemini) | Backend | 3 days | `lib/pdf/ai/summaryGenerator.ts` |
| Notice generator (Gemini) | Backend | 2 days | `lib/pdf/ai/noticeGenerator.ts` |
| Bill explanation generator (Gemini) | Backend | 2 days | `lib/pdf/ai/explanationGenerator.ts` |
| AI fallback when quota exceeded | Backend | 1 day | Error handling |

### Week 25-26: WhatsApp AI Assistant
| Task | Owner | Effort | Dependencies |
|------|-------|--------|--------------|
| Inbound message parsing & routing | Backend | 3 days | WhatsApp webhook |
| Phone → User → Membership verification | Backend | 2 days | User, Membership |
| Intent classification (Gemini) | Backend | 3 days | Reuse AI tools |
| Tool integration (reuse existing AI tools) | Backend | 2 days | `lib/ai/tools/*.ts` |
| 2-step confirmation for actions | Backend | 2 days | `lib/ai/pendingActions.ts` |
| Opt-in/opt-out handling | Backend | 1 day | `WhatsAppOptIn` model |

### Week 27-28: WhatsApp AI Polish
| Task | Owner | Effort | Dependencies |
|------|-------|--------|--------------|
| Interactive buttons for quick replies | Backend | 3 days | Meta interactive messages |
| Media support (images for complaints) | Backend | 2 days | File storage |
| Conversation context (multi-turn) | Backend | 2 days | Conversation model |
| Rate limiting per phone | Backend | 1 day | RateLimitBucket |
| Analytics: AI usage via WhatsApp | Backend | 1 day | MessageLog |

**Phase 4 Deliverables:**
- ✅ Persistent AI conversations with history
- ✅ Admin AI tools with full RBAC
- ✅ AI-generated report summaries, notices, explanations (free tier)
- ✅ Full WhatsApp AI assistant with secure verification
- ✅ Interactive buttons, media support, conversation context

---

## Phase 5 — Documents (Weeks 29-34)

**Goal:** PDF templates, automated invoices, receipts, financial reports, download/sharing

### Week 29-30: Statement PDFs
| Task | Owner | Effort | Dependencies |
|------|-------|--------|--------------|
| Outstanding dues statement PDF | Backend | 2 days | `lib/pdf/templates/duesStatement.ts` |
| Member account statement PDF | Backend | 2 days | `lib/pdf/templates/accountStatement.ts` |
| Society financial report PDF | Backend | 3 days | `lib/pdf/templates/financialReport.ts` |
| Income & expenditure report PDF | Backend | 2 days | Expense module |

### Week 31-32: Advanced PDFs
| Task | Owner | Effort | Dependencies |
|------|-------|--------|--------------|
| Annual financial summary PDF | Backend | 2 days | Year-end data |
| Audit report PDF | Backend | 2 days | AuditLog |
| Meeting minutes PDF | Backend | 1 day | Meeting module |
| Society notices PDF | Backend | 1 day | Announcement module |
| Maintenance complaint summary PDF | Backend | 1 day | Complaint module |
| Vendor expense report PDF | Backend | 1 day | Expense module |

### Week 33-34: Delivery & Sharing
| Task | Owner | Effort | Dependencies |
|------|-------|--------|--------------|
| PDF download UI (web) | Frontend | 3 days | Dashboard, maintenance pages |
| Email PDF attachment | Backend | 2 days | Email service |
| WhatsApp PDF delivery | Backend | 3 days | WhatsAppService + media upload |
| Bulk PDF generation (monthly bills) | Backend | 3 days | Background job |
| Scheduled generation cron | Backend | 1 day | Cron setup |
| QR code verification on PDFs | Backend | 2 days | Public verify endpoint |

**Phase 5 Deliverables:**
- ✅ 13+ PDF templates (all deterministic financial docs)
- ✅ AI-enhanced narrative sections where appropriate
- ✅ Secure download, email, WhatsApp delivery
- ✅ Bulk monthly bill generation automated
- ✅ QR verification for document authenticity

---

## Phase 6 — Mobile Completeness (Weeks 35-44)

**Goal:** React Native/Expo app with all resident workflows

### Week 35-36: Mobile Foundation
| Task | Owner | Effort | Dependencies |
|------|-------|--------|--------------|
| Expo project setup (TypeScript, navigation) | Mobile | 3 days | New repo/folder |
| Authentication (JWT Bearer, secure storage) | Mobile | 3 days | Backend ready |
| Biometric auth (FaceID/TouchID) | Mobile | 2 days | Expo local-auth |
| API client with interceptors | Mobile | 2 days | Axios/fetch wrapper |

### Week 37-38: Resident Core
| Task | Owner | Effort | Dependencies |
|------|-------|--------|--------------|
| Dashboard (pending, paid, stats) | Mobile | 3 days | Dashboard API |
| Maintenance dues list & detail | Mobile | 3 days | Billing API |
| Payment flow (method, confirm, receipt) | Mobile | 4 days | Payment API |
| Payment history with filters | Mobile | 2 days | History API |
| Invoice view & PDF download | Mobile | 2 days | Document API |

### Week 39-40: AI & Chat
| Task | Owner | Effort | Dependencies |
|------|-------|--------|--------------|
| AI Assistant chat (streaming) | Mobile | 3 days | AI API |
| Society group chat (polling/WS) | Mobile | 3 days | Chat API |
| Push notifications (FCM/APNs) | Mobile | 3 days | Expo notifications |
| Deep linking (payment confirm, invites) | Mobile | 1 day | URL scheme |

### Week 41-42: Profile & Settings
| Task | Owner | Effort | Dependencies |
|------|-------|--------|--------------|
| Profile management | Mobile | 2 days | Profile API |
| Society switcher | Mobile | 1 day | Societies API |
| Notification preferences | Mobile | 2 days | Preferences API |
| WhatsApp opt-in/opt-out | Mobile | 1 day | WhatsApp API |

### Week 43-44: Polish & Testing
| Task | Owner | Effort | Dependencies |
|------|-------|--------|--------------|
| Offline support (React Query cache) | Mobile | 3 days | React Query |
| E2E tests (Detox) | Mobile | 5 days | Test setup |
| App Store / Play Store build | Mobile | 3 days | Certificates, metadata |
| Beta testing (TestFlight, Internal) | Mobile | 2 days | Testers |

**Phase 6 Deliverables:**
- ✅ Production-ready React Native/Expo app (iOS + Android)
- ✅ All resident workflows: dues, payments, history, invoices, AI, chat
- ✅ Push notifications, deep linking, offline support
- ✅ App Store & Play Store ready

---

## Phase 7 — Platform Administration (Weeks 45-52)

**Goal:** Global controls, monitoring, usage/cost tracking, production readiness

### Week 45-46: Subscription & Monetization
| Task | Owner | Effort | Dependencies |
|------|-------|--------|--------------|
| Subscription plans model (free, pro, enterprise) | Backend | 3 days | New models |
| Billing integration (Stripe/Razorpay) | Backend | 5 days | Payment gateway |
| Usage-based pricing (per society, per member) | Backend | 3 days | Metrics |
| Invoice generation for platform | Backend | 2 days | PDF templates |

### Week 47-48: Monitoring & Observability
| Task | Owner | Effort | Dependencies |
|------|-------|--------|--------------|
| Application monitoring (Sentry/Datadog) | DevOps | 3 days | Accounts |
| Infrastructure monitoring (MongoDB, hosting) | DevOps | 2 days | Cloud provider |
| Custom business metrics dashboard | Backend | 3 days | Platform admin UI |
| Alerting (errors, latency, costs) | DevOps | 2 days | Monitoring |

### Week 49-50: Cost Tracking & Optimization
| Task | Owner | Effort | Dependencies |
|------|-------|--------|--------------|
| AI token usage per society | Backend | 2 days | TokenUsage model |
| WhatsApp conversation costs per society | Backend | 2 days | MessageLog |
| Storage costs per society | Backend | 1 day | File storage |
| Cost allocation reports | Backend | 2 days | Platform admin |

### Week 51-52: Production Hardening
| Task | Owner | Effort | Dependencies |
|------|-------|--------|--------------|
| Backup & restore verification | DevOps | 2 days | MongoDB, storage |
| Disaster recovery runbook | DevOps | 3 days | Runbook |
| Load testing (k6) | QA | 3 days | Staging env |
| Security audit (OWASP) | Security | 5 days | External/internal |
| Documentation & runbooks | All | 3 days | Confluence/Notion |

**Phase 7 Deliverables:**
- ✅ Platform subscription management with billing
- ✅ Full observability (metrics, logs, traces, alerts)
- ✅ Per-society cost tracking (AI, WhatsApp, storage)
- ✅ Disaster recovery tested
- ✅ Security audit passed
- ✅ Production-ready with runbooks

---

## Parallel Tracks (Can Run Concurrently)

| Track | Phases | Team |
|-------|--------|------|
| **Mobile App** | Phase 6 | Mobile developer(s) |
| **WhatsApp Integration** | Phase 3 | Backend developer(s) |
| **PDF Generation** | Phase 2, 5 | Backend developer(s) |
| **AI Enhancement** | Phase 4 | Backend/AI developer(s) |
| **Platform Admin** | Phase 1, 7 | Full-stack developer(s) |

---

## Resource Estimation

| Role | Phase 1-2 | Phase 3-4 | Phase 5-6 | Phase 7 |
|------|-----------|-----------|-----------|---------|
| Backend Engineer | 2 | 2 | 1 | 1 |
| Frontend Engineer | 1 | 1 | 1 | 1 |
| Mobile Engineer | 0 | 0 | 2 | 0 |
| DevOps Engineer | 0.5 | 0.5 | 0.5 | 1 |
| Product Manager | 0.5 | 0.5 | 0.5 | 0.5 |
| QA Engineer | 0.5 | 0.5 | 1 | 1 |

**Total: ~4.5 FTE for 12 months** (or ~2 FTE for 24 months)

---

## Risk Register

| Risk | Impact | Likelihood | Mitigation |
|------|--------|------------|------------|
| Meta Business Verification delayed | High (blocks WhatsApp) | Medium | Start Week 1; have email fallback |
| WhatsApp template rejection | Medium | Medium | Pre-review templates; have backup copy |
| PDF generation performance at scale | Medium | Low | Cache aggressively; background jobs |
| Gemini free tier quota exceeded | Low | Low | Monitor usage; cache AI responses |
| Mobile app store rejection | Medium | Low | Follow guidelines; TestFlight beta first |
| MongoDB Atlas cost overrun | Medium | Medium | Monitor; archive old data |
| Financial data integrity bug | Critical | Low | Comprehensive tests; audit logs; code review |
| Scope creep | High | High | Strict phase gates; decision tracker |

---

## Decision Tracker (To Be Updated)

| Decision | Status | Owner | Date | Notes |
|----------|--------|-------|------|-------|
| Storage backend (S3 vs MinIO vs R2) | Pending | | | |
| Font choice for Devanagari | Pending | | | Noto Sans (free) recommended |
| Opt-in default for WhatsApp | Pending | | | Explicit opt-in recommended |
| Subscription pricing tiers | Pending | | | |
| Digital signature provider | Pending | | | Placeholder for now |
| Backup retention period | Pending | | | Legal: 7-10 years |
| Disaster recovery RPO/RTO | Pending | | | |

---

## Success Criteria by Phase

| Phase | Criteria |
|-------|----------|
| **Phase 1** | Zero critical security findings; all financial mutations audited & reversible; financial periods lockable |
| **Phase 2** | All expense types tracked; reports generate in <2s; PDFs render correctly for 1000+ test cases |
| **Phase 3** | WhatsApp verified; 13 templates approved; notifications deliver in <5s; 99.9% delivery rate |
| **Phase 4** | AI conversation history works; admin tools pass RBAC tests; WhatsApp AI handles 10 intents |
| **Phase 5** | All 13+ PDF templates generate; bulk 5000 bills in <10min; QR verification works |
| **Phase 6** | App Store + Play Store approved; beta testers rate 4.5+; crash-free >99.9% |
| **Phase 7** | Subscriptions billing works; monitoring covers 100% critical paths; DR test passes |

---

## Next Steps (Immediate)

1. **Start Meta Business Verification TODAY** — 2-4 week lead time
2. **Create `docs/DECISIONS.md`** — Track all product decisions
3. **Assign phase owners** — Ensure accountability
4. **Set up project board** — GitHub Projects / Linear / Jira
5. **Schedule weekly sync** — Review progress, unblock decisions
6. **Begin Phase 1 Week 1 tasks** — Security hardening can start immediately

## Correction (2026-12-02)
- Mobile app EXISTS at E:\aiscoietymibileapp; M1-M10 greenfield tasks are invalid. Replace with enhancement milestones M1-M7 in SOCIETYAI_FINAL_IMPLEMENTATION_PLAN.md.
