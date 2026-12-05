# SocietyAI AI PDF Cost Analysis

**Version:** 1.0  
**Date:** 2026-12-02  
**Status:** Analysis Complete — No Implementation Exists

---

## Executive Summary

**Current State:** SocietyAI has **zero PDF generation implementation**. Marketing pages reference "PDF receipts" but no library, service, or API exists. Environment variables for file storage (`FILE_STORAGE_*`) are defined but unused.

**Key Finding:** **AI is NOT required for financial document generation.** Financial documents (bills, receipts, statements) must be **deterministic** — generated from verified database records. AI should only be used for **explanatory content** (summaries, notices, natural-language explanations).

---

## Capability Classification

| Capability | Can Be Free? | Recommended Approach | Dependency |
|------------|--------------|---------------------|------------|
| **Normal PDF generation** | ✅ Yes | Open-source library (pdf-lib) | None |
| **Invoice generation** | ✅ Yes | Deterministic template + data | pdf-lib, Bill data |
| **Receipt generation** | ✅ Yes | Deterministic template + data | pdf-lib, Payment data |
| **Financial statements** | ✅ Yes | Deterministic template + data | pdf-lib, Query results |
| **AI-generated report summaries** | ⚠️ Conditionally | Gemini free tier (limited) | GOOGLE_API_KEY |
| **AI-generated notices** | ⚠️ Conditionally | Gemini free tier (limited) | GOOGLE_API_KEY |
| **AI financial explanations** | ⚠️ Conditionally | Gemini free tier (limited) | GOOGLE_API_KEY |
| **AI document design** | ❌ No | HTML/CSS templates (free) or paid design | Design tools |
| **PDF storage** | ⚠️ Conditionally | Existing hosting / S3-compatible | FILE_STORAGE_* |
| **WhatsApp PDF delivery** | ❌ No | Meta messaging charges + infrastructure | WhatsApp integration |

---

## Free vs Paid Analysis

### Free/Open-Source Options

| Library | License | Bundle Size | Features | Best For |
|---------|---------|-------------|----------|----------|
| **pdf-lib** | MIT | ~200KB | Create/modify PDFs, forms, fonts, Unicode | **Recommended** — Server-side, no browser needed |
| **PDFKit** | MIT | ~500KB | Streaming, vectors, fonts, embedding | Complex layouts, server-side |
| **@react-pdf/renderer** | MIT | ~300KB | React components → PDF | If you want React-style templates |
| **jsPDF** | MIT | ~200KB | Client-side PDF generation | Client-side only |
| **Puppeteer/Playwright** | MIT/Apache | ~200MB + browser | HTML/CSS → PDF (full browser) | Complex HTML layouts, headers/footers |

### Paid/Cloud Options

| Service | Cost Model | Notes |
|---------|------------|-------|
| **PDFShift** | $0.003/page | API, good for HTML→PDF |
| **DocRaptor** | $15-1000/mo | PrinceXML backend, high quality |
| **Adobe PDF Services** | $0.05/transaction | Enterprise, advanced features |
| **Google Cloud Document AI** | $1.50/1000 pages | OCR, parsing, not generation |

---

## Recommended Architecture: Hybrid Approach

```
┌─────────────────────────────────────────────────────────────────────┐
│                    DOCUMENT GENERATION PIPELINE                      │
├─────────────────────────────────────────────────────────────────────┤
│                                                                      │
│  DATABASE (MongoDB)                                                 │
│  ├── Bills, Payments, Invoices, InterestCalculations, etc.         │
│  └── Verified, immutable financial records                          │
│           │                                                         │
│           ▼                                                         │
│  ┌─────────────────────────────────────────────────────────────┐   │
│  │ DETERMINISTIC DATA LAYER (Always Free)                      │   │
│  │ • Query exact amounts, dates, balances                      │   │
│  │ • Calculate totals, interest, allocations                   │   │
│  │ • NO AI — pure math from verified data                      │   │
│  └─────────────────────────────────────────────────────────────┘   │
│           │                                                         │
│           ▼                                                         │
│  ┌─────────────────────────────────────────────────────────────┐   │
│  │ TEMPLATE ENGINE (pdf-lib / PDFKit)                          │   │
│  │ • Pre-designed templates (Invoice, Receipt, Statement)      │   │
│  │ • Fixed layout, dynamic data injection                      │   │
│  │ • Unicode fonts (Devanagari, Latin)                         │   │
│  │ • Digital signature placeholder                             │   │
│  └─────────────────────────────────────────────────────────────┘   │
│           │                                                         │
│           ▼                                                         │
│  ┌─────────────────────────────────────────────────────────────┐   │
│  │ OPTIONAL AI ENHANCEMENT LAYER (Gemini Free Tier)            │   │
│  │ • Executive summary for financial reports                   │   │
│  │ • Natural-language notice generation                        │   │
│  │ • Plain-language bill explanations                          │   │
│  │ • NEVER: amounts, balances, calculations                    │   │
│  └─────────────────────────────────────────────────────────────┘   │
│           │                                                         │
│           ▼                                                         │
│  OUTPUT: PDF (bytes)                                                │
│  ├── Store in object storage (S3/MinIO/GCS)                        │
│  ├── Return download URL (signed, expiring)                        │
│  ├── Email as attachment                                           │
│  └── WhatsApp as media message                                     │
│                                                                      │
└─────────────────────────────────────────────────────────────────────┘
```

---

## Document Types & Generation Strategy

### 1. Deterministic Financial Documents (NO AI)

| Document | Data Source | Template Type | Frequency |
|----------|-------------|---------------|-----------|
| Monthly Maintenance Bill | `Bill` + `Society` + `Membership` | Fixed template | Monthly (bulk) |
| Payment Receipt | `Payment` + `PaymentAllocation` + `Bill` | Fixed template | Per payment |
| Outstanding Dues Statement | `Bill` (unpaid) + `InterestCalculation` | Fixed template | On-demand |
| Member Account Statement | `Bill` + `Payment` + `InterestCalculation` (date range) | Fixed template | On-demand/Monthly |
| Society Financial Report | Aggregated `Bill` + `Payment` + `InterestCalculation` | Fixed template | Monthly/Quarterly |
| Income & Expenditure Report | `Payment` (income) + `Expense` (when built) | Fixed template | Monthly/Annual |
| Annual Financial Summary | Year-end aggregated data | Fixed template | Annually |
| Audit Report | `AuditLog` + financial aggregates | Fixed template | On-demand |

### 2. AI-Enhanced Documents (Optional, Free Tier)

| Document | AI Role | Deterministic Core |
|----------|---------|-------------------|
| Meeting Minutes | Summarize transcript, format | Attendees, date, decisions (manual) |
| Society Notices | Draft from bullet points | Title, date, priority (manual) |
| Financial Report Executive Summary | 2-3 paragraph narrative | All numbers from deterministic layer |
| Bill Explanation (Resident) | "Your bill includes..." | Amount, due date from Bill |
| Vendor Expense Report Summary | Categorize, highlight anomalies | Expense data from Expense module |

---

## Implementation: pdf-lib (Recommended)

### Why pdf-lib?

```typescript
// Server-side only, no browser dependency
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import fs from 'fs';

// Example: Generate invoice
async function generateInvoicePDF(bill: BillData, payment?: PaymentData): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595.28, 841.89]); // A4
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  
  // Header
  page.drawText('MAINTENANCE INVOICE', { x: 50, y: 750, size: 20, font: fontBold, color: rgb(0, 0, 0) });
  page.drawText(bill.societyName, { x: 50, y: 730, size: 14, font: fontBold });
  
  // Bill details table
  const rows = [
    ['Bill Number', bill.billNumber],
    ['Billing Period', bill.billingPeriod],
    ['Flat', bill.flat],
    ['Issue Date', formatDate(bill.issueDate)],
    ['Due Date', formatDate(bill.dueDate)],
    ['Principal', formatINR(bill.principalPaise)],
    ['Interest', formatINR(bill.interestPaise)],
    ['Paid Principal', formatINR(bill.paidPrincipalPaise)],
    ['Paid Interest', formatINR(bill.paidInterestPaise)],
    ['Waived Interest', formatINR(bill.waivedInterestPaise)],
    ['Outstanding', formatINR(bill.outstandingPaise)],
  ];
  
  // Draw table...
  
  if (payment) {
    // Payment receipt section
    page.drawText('PAYMENT RECEIPT', { x: 50, y: 400, size: 16, font: fontBold, color: rgb(0, 0.5, 0) });
    // Payment details...
  }
  
  // Footer with QR code for verification
  // Digital signature placeholder
  
  return pdfDoc.save();
}
```

### Template Structure (Reusable)

```typescript
// lib/pdf/templates.ts
interface InvoiceTemplateData {
  society: { name: string; address: string; gstin?: string };
  bill: BillData;
  payment?: PaymentData;
  resident: { name: string; flat: string; phone: string };
  generatedAt: Date;
  generatedBy: string;
}

function renderInvoiceTemplate(pdfDoc: PDFDocument, data: InvoiceTemplateData): void {
  // Reusable, testable, deterministic
}
```

---

## Cost Analysis by Scale

### Infrastructure Costs (Monthly)

| Component | 100 Residents | 500 Residents | 1,000 Residents | 5,000 Residents |
|-----------|---------------|---------------|-----------------|-----------------|
| **PDF Generation (CPU)** | $0 (included in hosting) | $0 | $0 | $5-10 (if heavy) |
| **PDF Storage (S3/MinIO)** | $0.02 (100 MB) | $0.10 (500 MB) | $0.20 (1 GB) | $1.00 (5 GB) |
| **CDN/Delivery** | $0.01 | $0.05 | $0.10 | $0.50 |
| **Total Infrastructure** | **~$0.03** | **~$0.15** | **~$0.30** | **~$1.50** |

### AI API Costs (Gemini) — Monthly

| Usage | Free Tier | Paid Tier (if exceeded) |
|-------|-----------|-------------------------|
| **Report Summaries** (10/month) | ✅ Free (1,500 req/day) | $0.000125/1K chars |
| **Notice Generation** (20/month) | ✅ Free | $0.000125/1K chars |
| **Bill Explanations** (500/month) | ✅ Free | $0.000125/1K chars |
| **Total AI Cost** | **$0** | **<$5/month** at scale |

**Gemini Free Tier Limits (2024):**
- 1,500 requests/day (Flash)
- 1M tokens/minute
- No cost until exceeded

### WhatsApp Delivery Costs (Meta) — Monthly

| Society Size | Utility Conversations | Monthly Cost (₹) |
|--------------|----------------------|------------------|
| 100 | 400 | ₹200 (after 1000 free) |
| 500 | 2,000 | ₹1,000 |
| 1,000 | 4,000 | ₹2,000 |
| 5,000 | 20,000 | ₹10,000 |

**Note:** Each PDF sent via WhatsApp counts as a **utility conversation** (₹0.50). First 1,000 conversations/month free per WABA.

### Total Monthly Cost Summary

| Society Size | Infrastructure | AI (Gemini) | WhatsApp Delivery | **Total** |
|--------------|----------------|-------------|-------------------|-----------|
| 100 residents | $0.03 | $0 | ₹200 ($2.40) | **~$2.43** |
| 500 residents | $0.15 | $0 | ₹1,000 ($12) | **~$12.15** |
| 1,000 residents | $0.30 | $0 | ₹2,000 ($24) | **~$24.30** |
| 5,000 residents | $1.50 | $0 | ₹10,000 ($120) | **~$121.50** |

**Annual Cost at 5,000 residents: ~$1,458** (almost entirely WhatsApp)

---

## Free Tier Sustainability Analysis

| Service | Free Tier | Production Viability |
|---------|-----------|---------------------|
| **pdf-lib** | ✅ Free forever (MIT) | ✅ Unlimited |
| **MongoDB Atlas** | 512 MB (M0) | ⚠️ Dev only; need paid for production |
| **Vercel/Netlify** | Generous | ✅ Hobby/small production |
| **Gemini API** | 1,500 req/day | ✅ Sufficient for AI summaries |
| **WhatsApp Cloud API** | 1,000 conv/mo | ⚠️ Only for very small societies |
| **File Storage (S3)** | 5 GB (AWS Free Tier) | ⚠️ 12 months only |
| **Email (SendGrid/Resend)** | 100-3000/day | ✅ Sufficient for notifications |

**Production Reality:** You **will pay** for:
- MongoDB Atlas (M10+ = $57/mo)
- WhatsApp conversations (after free tier)
- Domain + SSL
- Monitoring (optional)

---

## Security & Compliance

### PDF Access Control

```typescript
// Signed URL with expiry (e.g., 1 hour)
async function getInvoiceDownloadUrl(billId: string, userId: string): Promise<string> {
  // 1. Verify user owns this bill (or is admin)
  // 2. Generate PDF if not cached
  // 3. Upload to storage (if not exists)
  // 4. Return signed URL: https://storage.xxx/invoice-xxx.pdf?signature=...&expires=...
}
```

### Requirements

| Requirement | Implementation |
|-------------|----------------|
| **Resident access own docs only** | RBAC check before signed URL generation |
| **Admin access all society docs** | `canManageSociety(role)` check |
| **Platform admin access all** | `platformAdmin` flag |
| **No public URLs** | All URLs signed, short expiry (1h) |
| **Audit log on download** | `writeAuditLog({ action: 'document.downloaded', ... })` |
| **Watermarking** | Add "CONFIDENTIAL - {society} - {resident}" footer |
| **Digital signature placeholder** | QR code linking to verification endpoint |

---

## Implementation Roadmap

### Phase 1: Core PDF Engine (Week 1-2)
- [ ] Add `pdf-lib` dependency
- [ ] Create `lib/pdf/` module structure
- [ ] Implement base template class
- [ ] Build Invoice template (deterministic)
- [ ] Build Receipt template (deterministic)
- [ ] Unit tests with snapshot comparison

### Phase 2: Integration & Storage (Week 2-3)
- [ ] `api/documents/invoice/[id]/download` endpoint
- [ ] `api/documents/receipt/[id]/download` endpoint
- [ ] Object storage integration (S3/MinIO/GCS)
- [ ] Signed URL generation with auth
- [ ] Cache generated PDFs (key: `billId_version`)

### Phase 3: Statements & Reports (Week 3-4)
- [ ] Outstanding Dues Statement
- [ ] Member Account Statement
- [ ] Society Financial Report
- [ ] Income & Expenditure Report (when expenses exist)

### Phase 4: AI Enhancement (Week 4-5)
- [ ] Executive summary generator (Gemini)
- [ ] Notice generator (Gemini)
- [ ] Bill explanation generator (Gemini)
- [ ] Token usage tracking
- [ ] Fallback when AI unavailable

### Phase 5: Delivery Channels (Week 5-6)
- [ ] Email attachment (nodemailer/SendGrid)
- [ ] WhatsApp media message (when WhatsApp ready)
- [ ] Bulk generation for monthly bills
- [ ] Scheduled generation (cron)

---

## Code Structure Proposal

```
app/lib/pdf/
├── index.ts              # Exports
├── fonts.ts              # Font loading (Noto Sans Devanagari, etc.)
├── storage.ts            # S3/MinIO/GCS abstraction
├── templates/
│   ├── base.ts           # Base template class
│   ├── invoice.ts        # Maintenance invoice
│   ├── receipt.ts        # Payment receipt
│   ├── duesStatement.ts  # Outstanding dues
│   ├── accountStatement.ts # Member statement
│   ├── financialReport.ts  # Society report
│   └── auditReport.ts      # Audit report
├── generators/
│   ├── invoiceGenerator.ts
│   ├── receiptGenerator.ts
│   ├── statementGenerator.ts
│   └── reportGenerator.ts
└── ai/
    ├── summaryGenerator.ts   # Gemini: report summaries
    ├── noticeGenerator.ts    # Gemini: notices
    └── explanationGenerator.ts # Gemini: bill explanations

app/api/documents/
├── invoice/
│   └── [id]/
│       └── download/route.ts
├── receipt/
│   └── [id]/
│       └── download/route.ts
├── statement/
│   ├── dues/route.ts
│   └── account/route.ts
└── report/
    ├── financial/route.ts
    └── audit/route.ts
```

---

## Key Decisions Required

1. **Storage Backend**: S3 (AWS), MinIO (self-hosted), GCS, Azure Blob, Cloudflare R2?
2. **Font Licensing**: Noto Sans (free) covers Devanagari + Latin; confirm rendering quality
3. **Cache Invalidation**: When bill/payment updates → regenerate PDF (version in key)
4. **Bulk Generation**: Background job for monthly bills (1000s of PDFs)
5. **Digital Signature**: Placeholder now; integrate with DSC provider later?
6. **QR Code**: Link to verification page (public, no auth, shows bill status)
7. **Retention Policy**: How long to keep generated PDFs? (Legal: 7-10 years for financial)

---

## Conclusion

| Question | Answer |
|----------|--------|
| **Can we generate PDFs for free?** | ✅ Yes — `pdf-lib` is MIT, runs on existing hosting |
| **Do we need AI for financial PDFs?** | ❌ No — deterministic from DB is correct & required |
| **Can AI enhance PDFs for free?** | ✅ Yes — Gemini free tier covers summaries/notices |
| **What's the real cost driver?** | WhatsApp delivery (₹0.50/conversation), not PDF generation |
| **Production-ready free stack?** | pdf-lib + existing hosting + Gemini free tier = **Yes** |
| **When do we pay?** | WhatsApp at scale, MongoDB Atlas, custom domain, monitoring |

**Recommendation:** Start with `pdf-lib` deterministic templates immediately. Add AI enhancement layer only for narrative content. Defer WhatsApp PDF delivery until WhatsApp integration is complete.

## Correction (2026-12-02)
- Model: gemini-flash-latest (override GOOGLE_CHAT_MODEL); embeddings gemini-embedding-001.
- No guaranteed fixed free daily quota; free tier is rate-limited. Add token budgets + rate limiting.
- PDF: free-first with pdf-lib (deterministic) or HTML-to-PDF; no paid service required. AI never invents figures.
