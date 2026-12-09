# Multi-building and flat assignment API

All responses use the existing `{ success, ...data, message }` envelope. Browser requests use the existing httpOnly cookie; native clients send the bearer token returned by mobile login.

## Resident endpoints

- `GET /api/society-structure` — hierarchy for the active society.
- `GET /api/my-flats` — approved flat associations plus flat-scoped bills and legacy maintenance records.
- `GET /api/flat-associations` — the current resident’s association history.
- `POST /api/flat-associations` — submit `{ flatId, relationship }`; status starts as `pending`.
- `POST /api/users/reset-password` — request a reset with `{ email }`; response does not reveal account existence.
- `PATCH /api/users/reset-password` — consume `{ token, newPassword }`.

## Society-admin endpoints

- `POST /api/society-structure` — create a building.
- `PATCH|DELETE /api/society-structure/:buildingId` — update or delete an empty building.
- `POST /api/society-structure/:buildingId/wings` — create a wing.
- `PATCH|DELETE /api/society-structure/wings/:wingId` — update or delete an empty wing.
- `POST /api/society-structure/wings/:wingId/flats` — create one flat or `{ flats: [...] }` in bulk.
- `PATCH|DELETE /api/society-structure/flats/:flatId` — update or delete an unassigned flat.
- `GET /api/flat-associations` — all requests in the active society.
- `PATCH /api/flat-associations/:associationId` — approve/reject with `{ action, remarks? }`.
- `GET|POST /api/maintenance-config` — inspect or create society/building/wing/flat rate configurations.
- `GET|POST /api/society-admin-transfer` — inspect eligible members or atomically transfer the one active admin role.
- `POST /api/billing/generate-flats` — generate one immutable bill and maintenance obligation per approved flat for a billing period, using flat → wing → building → society rate precedence.

## Data compatibility

`Membership.flat`, legacy `Maintenance`, and existing `Bill` records remain valid. New records may additionally carry `flatId`, `associationId`, billing period, and rate snapshot references. No historical bill is recalculated when a future rate is changed.
