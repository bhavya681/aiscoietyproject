# Newly Added Features & APIs (Mobile Integration Guide)

## Admin Financial Insights
- GET /api/admin/financial-summary — society financial summary
- GET /api/admin/charts — billed/collected/outstanding by period (ChartPoint[] + totals)

## Notification Management
- GET /api/notifications — list user notifications
- PATCH /api/notifications/[id] — mark read

## Penalty Management
- GET/POST /api/billing/penalty/config
- POST /api/billing/penalty/apply, /waive, /adjust

## Interest Management
- GET/POST /api/billing/interest/config
- POST /api/billing/interest/preview, /calculate
- GET /api/billing/interest/history
- POST /api/billing/interest/waive, /reverse

## Society Chat
- GET/POST /api/societies/chat/messages

## Reports
- GET /api/admin/reports/collection, /member-outstanding, /aging

## Platform Admin
- GET /api/platform/dashboard, /societies, /payments, /interest, /waivers, /reversals, /audit, /users, /analytics, /alerts, /health
- GET/POST /api/platform/financial-periods, override request/review

## UI Updates
- PageHeader component added to admin pages
- View mode toggle (Society Admin / Website Admin)
- Branding: SocietyAI logo replaces Building2 icon
