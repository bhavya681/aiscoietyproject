# SocietyAI WhatsApp Implementation Plan

**Version:** 1.0  
**Date:** 2026-12-02  
**Status:** Design Phase — Not Implemented

---

## Executive Summary

This document provides a complete design for integrating Meta WhatsApp Business Platform (WhatsApp Cloud API) into SocietyAI. The integration must use **only official Meta APIs** — no unofficial automation, browser scraping, WhatsApp Web bots, or personal WhatsApp accounts.

**Current State:** Only environment variables defined in `.env.example`. No service, webhook, UI, or database implementation exists.

---

## A. Meta Setup Requirements

### A.1 Prerequisites

| Requirement | Description | Status |
|-------------|-------------|--------|
| Meta Developer Account | Business-verified Meta account | ❌ Not started |
| Business Portfolio | Container for business assets | ❌ Not started |
| WhatsApp Business Account (WABA) | Created within Business Portfolio | ❌ Not started |
| Phone Number | Registered to WABA (not personal WhatsApp) | ❌ Not started |
| Phone Number ID | Unique identifier for the registered number | ❌ Not started |
| WhatsApp Business Account ID | WABA identifier | ❌ Not started |
| System User Access Token | Permanent token (never expires) | ❌ Not started |
| Webhook Callback URL | HTTPS endpoint for incoming events | ❌ Not implemented |
| Webhook Verify Token | Random string for webhook verification | ❌ Not generated |
| App Secret | For webhook signature validation | ❌ Not configured |

### A.2 Required Permissions (Meta App)

| Permission | Purpose |
|------------|---------|
| `whatsapp_business_management` | Manage WABA, phone numbers, templates |
| `whatsapp_business_messaging` | Send/receive messages, media |

### A.3 Environment Variables (Already Defined)

```env
WHATSAPP_ACCESS_TOKEN=          # System user permanent token
WHATSAPP_PHONE_NUMBER_ID=       # Phone Number ID from Meta
WHATSAPP_BUSINESS_ACCOUNT_ID=   # WABA ID
WHATSAPP_WEBHOOK_VERIFY_TOKEN=  # Random string for webhook verification
WHATSAPP_APP_SECRET=            # App secret for X-Hub-Signature-256
```

### A.4 Meta Test Number Issues — Troubleshooting Checklist

**Reported Errors:**
- "Couldn't create the test account"
- "Couldn't claim a WhatsApp test number"
- "Unknown error while claiming the number"

**Possible Causes & Solutions:**

| Cause | Solution |
|-------|----------|
| Business not verified | Complete Business Verification in Meta Business Settings before creating WABA |
| Phone number already registered | Ensure number is not linked to any WhatsApp account (personal or business) |
| Number format incorrect | Use E.164 format: `+[country code][number]` (e.g., `+919876543210`) |
| Rate limiting on test numbers | Meta limits test number claims; wait 24h or use production number |
| App in Development mode | Switch app to Live mode after verification |
| Missing permissions | Ensure `whatsapp_business_management` and `whatsapp_business_messaging` are approved |
| Webhook not responding 200 OK | Webhook must respond within 20s with 200 OK during verification |
| Incorrect verify token | Token in webhook config must match `WHATSAPP_WEBHOOK_VERIFY_TOKEN` |
| Firewall/CDN blocking Meta IPs | Allow Meta webhook IPs (see Meta docs for current ranges) |

**Verification Steps:**
1. Business Verification complete in Meta Business Settings
2. App is in **Live** mode (not Development)
3. Phone number is **not** registered on WhatsApp (personal or business)
4. Webhook URL is publicly accessible HTTPS endpoint
5. Webhook returns `challenge` parameter within 20 seconds
6. System user has `Admin` role on WABA
7. Access token generated for System User (not User Token)

---

## B. WhatsApp Notifications Design

### B.1 Notification Categories

| Category | Templates | Trigger |
|----------|-----------|---------|
| **Billing** | 4 | Bill generation, due reminder, overdue, interest |
| **Payments** | 3 | Received, receipt, confirmation |
| **Complaints** | 3 | Created, status update, resolved |
| **Announcements** | 3 | General, emergency, meetings |
| **Total** | **13** | — |

### B.2 Template Definitions (Meta Template Format)

Each template requires Meta approval (~24-48 hours). Templates use **header + body + footer + buttons** structure.

#### Template 1: Monthly Maintenance Bill Generated
```
Name: maintenance_bill_generated
Category: UTILITY
Language: en (add hi, mr, etc. as needed)
Header: 📄 New Maintenance Bill
Body: 
Hi {{1}}, your maintenance bill for {{2}} has been generated.
Flat: {{3}}
Amount: ₹{{4}}
Due Date: {{5}}
Bill Number: {{6}}
Footer: SocietyAI - {{7}} Society
Buttons: 
  - "View Bill" (URL: https://app.societyai.com/maintenance/invoice/{{8}})
  - "Pay Now" (QUICK_REPLY: PAY_{{6}})
```

#### Template 2: Payment Received
```
Name: payment_received
Category: UTILITY
Header: ✅ Payment Received
Body:
Hi {{1}}, we've received your payment of ₹{{2}} for {{3}}.
Transaction ID: {{4}}
Date: {{5}}
Method: {{6}}
Footer: Thank you for your payment!
Buttons:
  - "Download Receipt" (URL: https://app.societyai.com/maintenance/invoice/{{7}})
```

#### Template 3: Payment Receipt Available
```
Name: payment_receipt_ready
Category: UTILITY
Header: 🧾 Receipt Ready
Body:
Hi {{1}}, your payment receipt for ₹{{2}} is ready.
Bill: {{3}}
Transaction: {{4}}
Footer: SocietyAI
Buttons:
  - "Download PDF" (URL: https://app.societyai.com/maintenance/invoice/{{5}})
```

#### Template 4: Outstanding Dues Reminder
```
Name: outstanding_dues_reminder
Category: UTILITY
Header: ⏰ Payment Reminder
Body:
Hi {{1}}, you have outstanding dues of ₹{{2}} for {{3}}.
Flat: {{4}}
Due Date: {{5}} ({{6}} days ago)
Footer: Please pay to avoid late fees.
Buttons:
  - "Pay Now" (QUICK_REPLY: PAY_DUES)
  - "View Details" (URL: https://app.societyai.com/maintenance)
```

#### Template 5: Overdue Maintenance Reminder
```
Name: overdue_maintenance_reminder
Category: UTILITY
Header: ⚠️ Overdue Payment
Body:
Hi {{1}}, your maintenance payment of ₹{{2}} is {{3}} days overdue.
Flat: {{4}}
Original Due: {{5}}
Late Fee: ₹{{6}}
Total Due: ₹{{7}}
Footer: Immediate payment required.
Buttons:
  - "Pay Now" (QUICK_REPLY: PAY_OVERDUE)
  - "Contact Admin" (QUICK_REPLY: CONTACT_ADMIN)
```

#### Template 6: Interest Applied Notification
```
Name: interest_applied
Category: UTILITY
Header: 📊 Interest Applied
Body:
Hi {{1}}, interest of ₹{{2}} has been applied to your bill {{3}}.
Principal: ₹{{4}}
Interest: ₹{{5}}
Total Due: ₹{{6}}
As of: {{7}}
Footer: Contact admin for waiver requests.
Buttons:
  - "View Bill" (URL: https://app.societyai.com/maintenance/invoice/{{8}})
```

#### Template 7: Payment Confirmation
```
Name: payment_confirmation
Category: UTILITY
Header: ✅ Payment Confirmed
Body:
Hi {{1}}, your payment of ₹{{2}} has been confirmed.
Bill: {{3}}
Transaction: {{4}}
Date: {{5}}
Footer: Your account is up to date.
Buttons:
  - "View History" (URL: https://app.societyai.com/maintenance/history)
```

#### Template 8: Maintenance Complaint Created
```
Name: complaint_created
Category: UTILITY
Header: 🔧 Complaint Registered
Body:
Hi {{1}}, your complaint has been registered.
Complaint ID: {{2}}
Category: {{3}}
Description: {{4}}
Status: {{5}}
Footer: We'll update you on progress.
Buttons:
  - "Track Status" (URL: https://app.societyai.com/complaints/{{2}})
```

#### Template 9: Complaint Status Updated
```
Name: complaint_status_updated
Category: UTILITY
Header: 🔄 Complaint Update
Body:
Hi {{1}}, your complaint {{2}} status changed.
New Status: {{3}}
Update: {{4}}
Footer: SocietyAI
Buttons:
  - "View Details" (URL: https://app.societyai.com/complaints/{{2}})
```

#### Template 10: Complaint Resolved
```
Name: complaint_resolved
Category: UTILITY
Header: ✅ Complaint Resolved
Body:
Hi {{1}}, your complaint {{2}} has been resolved.
Resolution: {{3}}
Resolved By: {{4}}
Date: {{5}}
Footer: Please rate your experience.
Buttons:
  - "Rate Service" (QUICK_REPLY: RATE_{{2}})
```

#### Template 11: Society Announcement
```
Name: society_announcement
Category: MARKETING
Header: 📢 {{1}}
Body:
{{2}}
Footer: {{3}} Society
Buttons:
  - "Read More" (URL: https://app.societyai.com/announcements/{{4}})
```

#### Template 12: Emergency Announcement
```
Name: emergency_announcement
Category: UTILITY
Header: 🚨 EMERGENCY
Body:
{{1}}
{{2}}
Footer: {{3}} Society - {{4}}
Buttons:
  - "Emergency Contact" (PHONE_NUMBER: {{5}})
```

#### Template 13: Meeting Notification
```
Name: meeting_notification
Category: UTILITY
Header: 📅 Society Meeting
Body:
Hi {{1}}, a society meeting is scheduled.
Title: {{2}}
Date: {{3}}
Time: {{4}}
Location: {{5}}
Agenda: {{6}}
Footer: {{7}} Society
Buttons:
  - "RSVP" (QUICK_REPLY: RSVP_{{8}})
  - "Add to Calendar" (URL: {{9}})
```

### B.3 Template Variables Mapping

| Variable | Source | Example |
|----------|--------|---------|
| `{{1}}` | Resident name | "Rajesh Kumar" |
| `{{2}}` | Billing period / Complaint ID / Meeting title | "2026-01" / "CMP-2026-001" / "AGM 2026" |
| `{{3}}` | Society name / Category / Description | "Palm Grove Residency" / "Plumbing" |
| `{{4}}` | Flat number / Status / Date | "B-402" / "Pending" / "2026-01-15" |
| `{{5}}` | Amount / Days overdue / Time | "4000" / "5" / "10:00 AM" |
| `{{6}}` | Due date / Late fee / Location | "2026-01-10" / "200" / "Clubhouse" |
| `{{7}}` | Bill number / Total due / Agenda | "BILL-PGR-202601-A1B2" / "4200" |
| `{{8}}` | Invoice URL / Meeting ID / Calendar URL | "https://..." |
| `{{9}}` | Method / Resolver / Phone number | "UPI" / "Admin" / "+919876543210" |

---

## C. WhatsApp AI Assistant Design

### C.1 Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    WhatsApp Webhook                              │
│  POST /api/whatsapp/webhook                                     │
└────────────────────────────┬────────────────────────────────────┘
                             │
                    ┌────────▼────────┐
                    │  Message Router  │
                    │  (verify sig,    │
                    │   parse type)    │
                    └────────┬────────┘
                             │
              ┌──────────────┼──────────────┐
              ▼              ▼              ▼
       ┌────────────┐ ┌────────────┐ ┌────────────┐
       │  Template  │ │   Free-form │ │  Interactive │
       │  Response  │ │   Message   │ │   (Buttons)  │
       └─────┬──────┘ └─────┬──────┘ └─────┬──────┘
             │              │              │
             ▼              ▼              ▼
       ┌──────────────────────────────────────────┐
       │         Intent Classifier (Gemini)        │
       │  - Categorize: balance, bill, receipt,    │
       │    complaint, meeting, payment, other     │
       └────────────────────┬─────────────────────┘
                            │
              ┌─────────────┼─────────────┐
              ▼             ▼             ▼
       ┌──────────┐  ┌──────────┐  ┌──────────┐
       │  Tools   │  │  Tools   │  │  Tools   │
       │ (Read)   │  │ (Action) │  │ (Admin)  │
       └────┬─────┘  └────┬─────┘  └────┬─────┘
            │             │             │
            ▼             ▼             ▼
       ┌──────────────────────────────────────────┐
       │        Response Formatter                 │
       │  - Template message or free-form text     │
       │  - Button quick replies for actions       │
       └────────────────────┬─────────────────────┘
                            │
                            ▼
                    ┌────────────────┐
                    │ Send to Meta   │
                    │ Cloud API      │
                    └────────────────┘
```

### C.2 Security Requirements (MANDATORY)

| Requirement | Implementation |
|-------------|----------------|
| **Phone → Resident Mapping** | Query `User` by `phone` + `Membership` by `societyId` + `status=active` |
| **Society Isolation** | Every query scoped to `societyId` from membership; never cross-society |
| **No Trust on Sender ID** | WhatsApp `from` field is **not** authorization; must verify against DB |
| **Explicit Confirmation** | Financial actions require 2-step: `request` → `confirm` (like web AI) |
| **Rate Limiting** | Per-phone-number limits (Meta: 1000 msg/day/user; implement stricter) |
| **Opt-in Required** | `Membership.whatsappOptIn` boolean; default false; admin can't override |
| **Audit Logging** | Every WhatsApp interaction logged to `AuditLog` with `entityType=WhatsAppMessage` |
| **Data Minimization** | Only send requested data; never include other residents' info |

### C.3 Supported Intents & Tools

| Intent | Tool | Confirmation Required | Response Type |
|--------|------|----------------------|---------------|
| `balance` | `get_pending_maintenance` | No | Template + buttons |
| `latest_bill` | `get_invoice` (no args) | No | Template + PDF link |
| `receipt` | `get_invoice` (paid) | No | Template + PDF link |
| `payment_history` | `get_maintenance_history` | No | Paginated list |
| `complaint_status` | `get_complaint_status` | No | Template |
| `create_complaint` | `create_complaint` | **Yes** (2-step) | Interactive buttons |
| `meeting_info` | `get_upcoming_meetings` | No | Template |
| `pay_maintenance` | `request_payment` | **Yes** (2-step) | Interactive buttons |

### C.4 Conversation Flow Example

```
User: "What is my outstanding maintenance?"

System:
1. Verify phone → User → Membership(societyId, role=resident, status=active)
2. Call get_pending_maintenance tool (scoped to societyId)
3. Format response as template message:
   "Hi Rajesh, your outstanding balance is ₹4,000 for Jan 2026.
   Due: Jan 10 (5 days ago).
   [Pay Now] [View Bill] [History]"

User: "Pay now"

System:
1. Check pending action exists for this user/society
2. Call request_payment tool → returns confirmationId
3. Send: "Confirm payment of ₹4,000 via UPI? Reply YES to confirm."
   (Or use interactive buttons: [Confirm] [Cancel])

User: "YES"

System:
1. Handle confirmation (existing paymentConfirmation logic)
2. Record payment → generate receipt
3. Send payment_received template with receipt link
```

### C.5 Pending Actions for WhatsApp

Reuse existing `PendingAction` model with `source: "whatsapp"`:

```typescript
// Extend PendingAction schema
source: { type: String, enum: ["web", "whatsapp"], default: "web" }
whatsappMessageId: String  // For deduplication
```

---

## D. Message Infrastructure Design

### D.1 Database Models (New)

```typescript
// WhatsAppConfig - Per-society configuration
{
  societyId: ObjectId,
  enabled: Boolean,
  phoneNumberId: String,        // Override global if needed
  templates: [{
    name: String,               // Meta template name
    language: String,
    category: "UTILITY|MARKETING|AUTHENTICATION",
    status: "APPROVED|PENDING|REJECTED",
    lastSyncedAt: Date
  }],
  notificationSettings: {
    billGenerated: Boolean,
    paymentReceived: Boolean,
    duesReminder: Boolean,
    overdueReminder: Boolean,
    interestApplied: Boolean,
    complaintUpdates: Boolean,
    announcements: Boolean,
    meetings: Boolean
  },
  aiAssistantEnabled: Boolean,
  optInRequired: Boolean,
  createdAt: Date,
  updatedAt: Date
}

// WhatsAppMessageLog - Every inbound/outbound message
{
  societyId: ObjectId,
  userId: ObjectId,              // Null if unknown sender
  direction: "inbound" | "outbound",
  messageId: String,             // Meta message ID
  type: "text" | "template" | "interactive" | "media",
  templateName: String,          // If template
  content: String,               // Text content
  status: "sent" | "delivered" | "read" | "failed" | "pending",
  metaStatus: String,            // Raw Meta status
  errorCode: Number,
  errorMessage: String,
  retryCount: Number,
  idempotencyKey: String,
  relatedEntityType: String,     // Bill, Payment, Complaint, etc.
  relatedEntityId: ObjectId,
  sentAt: Date,
  deliveredAt: Date,
  readAt: Date,
  createdAt: Date
}

// WhatsAppOptIn - Resident consent
{
  societyId: ObjectId,
  userId: ObjectId,
  phoneNumber: String,
  optedIn: Boolean,
  optedInAt: Date,
  optedOutAt: Date,
  ipAddress: String,
  userAgent: String,
  createdAt: Date,
  updatedAt: Date
}

// WhatsAppTemplate - Template registry
{
  societyId: ObjectId,           // Null = global
  name: String,
  language: String,
  category: String,
  components: Mixed,             // Full Meta template structure
  status: "APPROVED" | "PENDING" | "REJECTED" | "DISABLED",
  metaTemplateId: String,
  rejectedReason: String,
  variables: [String],           // Variable names for validation
  createdAt: Date,
  updatedAt: Date
}
```

### D.2 Core Services

#### WhatsAppService (Central)

```typescript
class WhatsAppService {
  // Outbound
  async sendTemplate(to: string, templateName: string, language: string, components: any[]): Promise<MessageResult>
  async sendText(to: string, text: string): Promise<MessageResult>
  async sendInteractive(to: string, header: string, body: string, footer: string, buttons: Button[]): Promise<MessageResult>
  async sendMedia(to: string, mediaUrl: string, caption?: string): Promise<MessageResult>
  
  // Template management
  async syncTemplates(): Promise<void>           // Fetch from Meta
  async createTemplate(template: TemplateInput): Promise<Template>
  async updateTemplateStatus(name: string, status: string): Promise<void>
  
  // Webhook handling
  async handleInboundMessage(payload: WebhookPayload): Promise<void>
  async handleStatusUpdate(payload: StatusPayload): Promise<void>
  
  // Queue & Retry
  async queueMessage(message: QueuedMessage): Promise<void>
  async processQueue(): Promise<void>
  async retryFailed(limit: number): Promise<void>
  
  // Opt-in
  async checkOptIn(societyId: string, phone: string): Promise<boolean>
  async recordOptIn(societyId: string, userId: string, phone: string): Promise<void>
  async recordOptOut(societyId: string, phone: string): Promise<void>
}
```

#### Message Queue (Redis or MongoDB-based)

```typescript
interface QueuedMessage {
  id: string;
  societyId: string;
  to: string;
  type: "template" | "text" | "interactive" | "media";
  payload: any;
  priority: "high" | "normal" | "low";
  attempts: number;
  maxAttempts: number;
  scheduledAt: Date;
  idempotencyKey: string;
  relatedEntityType?: string;
  relatedEntityId?: string;
}
```

**Queue Processing:**
- Priority: high (OTP, payment confirm) > normal (notifications) > low (marketing)
- Retry: exponential backoff (1m, 5m, 15m, 1h, 6h, 24h)
- Dead letter after maxAttempts (5)
- Rate limit: respect Meta limits (80 msg/sec for business, 1000/day/user)

### D.3 Webhook Endpoint

```
POST /api/whatsapp/webhook
```

**Verification (GET):**
```
GET /api/whatsapp/webhook?hub.mode=subscribe&hub.challenge=CHALLENGE&hub.verify_token=VERIFY_TOKEN
→ Return CHALLENGE if verify_token matches WHATSAPP_WEBHOOK_VERIFY_TOKEN
```

**Inbound Message Payload:**
```json
{
  "object": "whatsapp_business_account",
  "entry": [{
    "id": "WABA_ID",
    "changes": [{
      "value": {
        "messaging_product": "whatsapp",
        "metadata": { "display_phone_number": "919876543210", "phone_number_id": "PHONE_ID" },
        "contacts": [{ "profile": { "name": "User Name" }, "wa_id": "919876543210" }],
        "messages": [{
          "from": "919876543210",
          "id": "wamid.xxx",
          "timestamp": "1700000000",
          "type": "text",
          "text": { "body": "What is my balance?" }
        }]
      },
      "field": "messages"
    }]
  }]
}
```

**Status Update Payload:**
```json
{
  "entry": [{
    "changes": [{
      "value": {
        "messaging_product": "whatsapp",
        "metadata": { "phone_number_id": "PHONE_ID" },
        "statuses": [{
          "id": "wamid.xxx",
          "status": "delivered",
          "timestamp": "1700000000",
          "recipient_id": "919876543210"
        }]
      },
      "field": "messages"
    }]
  }]
}
```

### D.4 Rate Limiting

| Limit | Scope | Implementation |
|-------|-------|----------------|
| 80 msg/sec | Business account | Token bucket in `RateLimitBucket` |
| 1000 msg/day | Per user | Per-phone bucket in `RateLimitBucket` |
| 256 msg/sec | Per phone number | Meta enforced; queue respects |
| Template msg/day | Per template | Meta enforced; monitor via logs |

### D.5 Idempotency

- Every outbound message gets `idempotencyKey = sha256(societyId + entityType + entityId + action + timestamp)`
- Store in `WhatsAppMessageLog` with unique index on `idempotencyKey`
- Retry same key → return existing message ID (no duplicate send)
- Inbound: Meta guarantees `message.id` uniqueness; deduplicate on `message.id`

### D.6 Failure Handling

| Failure Type | Handling |
|--------------|----------|
| Meta API 429 (rate limit) | Re-queue with backoff; alert admin if persistent |
| Meta API 400 (invalid template) | Log error; mark template as DISABLED; alert admin |
| Meta API 401 (token expired) | Refresh system user token; re-queue |
| Network timeout | Retry up to 3x; then dead letter |
| Webhook signature mismatch | Reject with 403; log security event |
| Unknown phone number | Log; send "Please register with society" template |

---

## E. WhatsApp Admin Dashboard

### E.1 Required UI Components

| Component | Data Source | Features |
|-----------|-------------|----------|
| Connection Status | `WhatsAppConfig` | Green/red indicator; last sync time |
| Business Number Details | Meta API + config | Phone number, display name, quality rating |
| Template Management | `WhatsAppTemplate` | List, create, sync, status, preview |
| Notification Config | `WhatsAppConfig.notificationSettings` | Toggle per notification type |
| Message History | `WhatsAppMessageLog` | Filter by date, direction, status, user |
| Delivery Status | `WhatsAppMessageLog` | Real-time status badges |
| Failed Messages | `WhatsAppMessageLog` (status=failed) | Retry button, error details |
| Retry Queue | `QueuedMessage` | Pending count, processing status |
| Usage Statistics | Aggregated logs | Daily/weekly/monthly sent, delivered, read, failed |
| Estimated Costs | Meta pricing + usage | Conversation-based pricing calculator |
| Opt-in Management | `WhatsAppOptIn` | List, export, manual opt-in/out |

### E.2 API Endpoints (Admin)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/admin/whatsapp/status` | Connection status + config |
| GET | `/api/admin/whatsapp/templates` | List templates |
| POST | `/api/admin/whatsapp/templates` | Create template |
| POST | `/api/admin/whatsapp/templates/sync` | Sync from Meta |
| GET | `/api/admin/whatsapp/messages` | Paginated message log |
| GET | `/api/admin/whatsapp/messages/failed` | Failed messages |
| POST | `/api/admin/whatsapp/messages/[id]/retry` | Retry failed |
| GET | `/api/admin/whatsapp/stats` | Usage statistics |
| GET | `/api/admin/whatsapp/optins` | Opt-in list |
| POST | `/api/admin/whatsapp/optins` | Manual opt-in |
| GET | `/api/admin/whatsapp/costs` | Estimated costs |

### E.3 Security

- **Never expose access tokens** in frontend responses or logs
- Token stored only in server env / secure vault
- Admin dashboard shows only last 4 chars of phone number ID
- All admin actions audit logged

---

## F. Implementation Phases

### Phase 1: Foundation (Weeks 1-3)
- [ ] Meta Developer App setup & Business Verification
- [ ] WABA creation & phone number registration
- [ ] System user token generation
- [ ] Webhook endpoint implementation (verify + receive)
- [ ] Database models: `WhatsAppConfig`, `WhatsAppMessageLog`, `WhatsAppOptIn`, `WhatsAppTemplate`
- [ ] `WhatsAppService` core (send, verify signature)

### Phase 2: Outbound Messaging (Weeks 3-5)
- [ ] Template message sending (all 13 templates)
- [ ] Template sync from Meta
- [ ] Message queue with priority & retry
- [ ] Rate limiting implementation
- [ ] Idempotency & deduplication
- [ ] Delivery status webhook handling

### Phase 3: Notifications Integration (Weeks 5-7)
- [ ] Integrate with billing service (bill generated → queue template)
- [ ] Integrate with payment service (payment → queue template)
- [ ] Integrate with interest service (interest → queue template)
- [ ] Scheduled reminders (cron: overdue, due soon)
- [ ] Admin dashboard: connection, templates, message log

### Phase 4: Inbound & AI Assistant (Weeks 7-10)
- [ ] Inbound message parsing & routing
- [ ] Phone → User → Membership verification
- [ ] Intent classification (Gemini)
- [ ] Tool integration (reuse existing AI tools)
- [ ] 2-step confirmation for actions
- [ ] Opt-in/opt-out handling

### Phase 5: Admin Dashboard & Monitoring (Weeks 10-12)
- [ ] Complete admin UI
- [ ] Usage statistics & cost estimation
- [ ] Failed message retry UI
- [ ] Alerting on failures
- [ ] Documentation & runbooks

---

## G. Cost Estimation (Meta WhatsApp Business Platform)

### Pricing Model (2024-2025)

| Conversation Type | Rate (India) | Notes |
|-------------------|--------------|-------|
| **Utility** (billing, payments, reminders) | ₹0.50/conversation | First 1000/month free |
| **Authentication** (OTP) | ₹0.10/conversation | First 1000/month free |
| **Marketing** (announcements) | ₹1.00/conversation | First 1000/month free |
| **Service** (user-initiated, 24h window) | Free | User messages you |

### Monthly Cost Projection

| Society Size | Utility Conversations | Marketing Conversations | Estimated Monthly Cost |
|--------------|----------------------|------------------------|------------------------|
| 100 residents | 400 (4/week × 100) | 50 | ₹225 (after free tier) |
| 500 residents | 2,000 | 250 | ₹1,125 |
| 1,000 residents | 4,000 | 500 | ₹2,250 |
| 5,000 residents | 20,000 | 2,500 | ₹11,250 |

**Notes:**
- Utility: bill generated, payment received, reminder, overdue, interest = ~4-5/resident/month
- Marketing: announcements, meetings = ~0.5/resident/month
- Free tier: 1000 conversations/month per WABA (all types combined)
- Costs scale linearly; negotiate volume discounts with Meta for >10k/month

---

## H. Security Checklist

- [ ] Webhook signature verification on every request
- [ ] Phone number verification against registered users
- [ ] Society isolation on every query
- [ ] Opt-in required before any outbound (except transactional)
- [ ] Rate limiting per phone & per society
- [ ] Audit logging for all WhatsApp interactions
- [ ] Access token rotation & secure storage
- [ ] Template variable sanitization (no injection)
- [ ] Encryption at rest for message logs
- [ ] PII minimization in logs (mask phone numbers)
- [ ] Admin actions require platform admin auth
- [ ] Regular penetration testing of webhook endpoint

---

## I. Testing Strategy

| Test Type | Coverage |
|-----------|----------|
| Unit Tests | `WhatsAppService` methods, signature verification, template rendering |
| Integration Tests | Webhook handling (inbound, status), template sync, send queue |
| Contract Tests | Meta API request/response schemas |
| E2E Tests | Full flow: bill → template → delivery → status → retry |
| Load Tests | 1000 concurrent outbound messages |
| Security Tests | Signature bypass, phone enumeration, template injection |
| Chaos Tests | Meta API down, rate limited, network partition |

---

## J. Rollback Plan

| Scenario | Rollback Action |
|----------|-----------------|
| Meta API changes break sending | Disable `WhatsAppConfig.enabled` per society |
| Template rejection wave | Fallback to email/SMS for affected notifications |
| Webhook flood (spam) | Rate limit at CDN/WAF; block offending IPs |
| Token compromise | Revoke system user token in Meta; generate new |
| Cost overrun | Disable marketing templates; keep utility only |

---

## K. Open Questions for Product Decision

1. **Opt-in default**: Should new members be opted in by default (with easy opt-out) or explicit opt-in required?
2. **Language support**: Which languages for templates? (English, Hindi, Marathi, Gujarati, etc.)
3. **AI Assistant scope**: Should WhatsApp AI have same capabilities as web AI, or limited?
4. **Conversation window**: Use 24h service conversation for AI replies (free) or utility templates (paid)?
5. **Media support**: Support image/document uploads for complaints via WhatsApp?
6. **Group notifications**: Send to society WhatsApp group (if exists) vs individual?
7. **Fallback channel**: If WhatsApp fails, auto-fallback to email/SMS?
8. **Data retention**: How long to keep `WhatsAppMessageLog`? (Meta recommends 30 days; we need audit trail longer)

---

## Appendix: Meta API References

- [WhatsApp Cloud API Docs](https://developers.facebook.com/docs/whatsapp/cloud-api)
- [Message Templates](https://developers.facebook.com/docs/whatsapp/message-templates)
- [Webhooks](https://developers.facebook.com/docs/whatsapp/cloud-api/webhooks)
- [Rate Limits](https://developers.facebook.com/docs/whatsapp/cloud-api/reference/rate-limits)
- [Pricing](https://developers.facebook.com/docs/whatsapp/pricing)

## Correction (2026-12-02)
- Use official Meta per-message pricing (India): marketing/utility/authentication/service differ.
- Test-number provisioning UNVERIFIED (prior claiming failed). Do not claim configured.
- Setup checklist: Meta App, Business Portfolio, WABA, test number, production number, Phone Number ID, tokens, webhooks, permissions, template approval, business verification.
