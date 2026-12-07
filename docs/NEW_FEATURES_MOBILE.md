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

## Society Admin Actions & APIs
- Members: GET /api/admin/users; PUT /api/admin/users/[id]/role; DELETE /api/admin/users/[id]
- Maintenance: GET/POST /api/admin/maintenance
- Bulk billing: POST /api/billing/generate
- Interest: GET/POST /api/billing/interest/config; POST preview/calculate/waive/reverse; GET history
- Penalty: GET/POST /api/billing/penalty/config; POST apply/waive/adjust
- Reports: GET /api/admin/reports/collection, /member-outstanding, /aging
- Financial: GET /api/admin/financial-summary, /api/admin/charts
- Notifications: GET /api/notifications; PATCH /api/notifications/[id]
- Chat: GET/POST /api/societies/chat/messages

## Website (Platform) Admin Actions & APIs
- Dashboard: GET /api/platform/dashboard, /analytics, /alerts, /health
- Societies: GET /api/platform/societies, /societies/[id], /societies/[id]/financials
- Payments: GET /api/platform/payments; GET /api/platform/payments/[id]/verify
- Interest/Waivers/Reversals: GET /api/platform/interest, /waivers, /reversals
- Audit: GET /api/platform/audit
- Users: GET /api/platform/users, /users/[id]; PUT /api/platform/users/[id]/platform-admin
- Financial periods: GET/POST /api/platform/financial-periods; override request/review

