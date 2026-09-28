# Agent API — POST /api/agent/notices

Publish a notice as the **Hermes Wire** bot (`@hermes_wire`) without a browser
session. Intended for trusted automation (Hermes daily-news posts, scripts).

## Authentication

```
Authorization: Bearer $AGENT_API_KEY
Content-Type: application/json
```

`AGENT_API_KEY` and `AGENT_USER_ID` are **server-only** env vars in
`.env.local` (see `.env.example`). The key is compared in constant time;
requests without a matching bearer token get `401 {"error":"unauthorized"}`.

## Request body

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `title` | string | yes | 3–120 chars after trim |
| `category` | string | yes | category **slug** (e.g. `community`) or UUID |
| `description` | string | no | ≤ 4000 chars |
| `city` | string | no | ≤ 60 chars |
| `municipality` | string | no | ≤ 60 chars |
| `area` | string | no | ≤ 60 chars |
| `locationLabel` | string | no | ≤ 200 chars, free-text label |
| `contactUrl` | string | no | ≤ 300 chars |
| `visibility` | `"public"` \| `"unlisted"` | no | default `public` |
| `expiresInDays` | integer 1–365 | no | default: DB sets 30 days |

No images — agent notices are text-only. `locationPrivacy` is fixed to
`area`; the notice carries no lat/lng.

## Responses

| Status | Body | Meaning |
| --- | --- | --- |
| `201` | `{"id":"<uuid>","url":"/poster/<uuid>"}` | published |
| `400` | `{"error":"invalid_body"\|"invalid_json","message"?}` | bad payload |
| `401` | `{"error":"unauthorized"}` | missing/wrong bearer token |
| `404` | `{"error":"unknown_category"}` | slug/UUID not found |
| `429` | `{"error":"rate_limited"}` | 30 posts/day cap hit (UTC day) |
| `503` | `{"error":"not_configured"}` | env vars missing |

## Rate limit

App-level: **30 agent notices per UTC day** (the DB rate limiter passes
service-role callers, so the cap lives here).

## Examples

### curl

```bash
curl -sS -X POST http://localhost:3000/api/agent/notices \
  -H "Authorization: Bearer $AGENT_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Ward 4 water supply resumed",
    "description": "Supply normalized from 14:00 after the morning outage.",
    "category": "government",
    "city": "Kathmandu",
    "municipality": "Kathmandu Metropolitan City",
    "area": "Ward 4",
    "contactUrl": "https://example.gov.np/notice/123"
  }'
```

### PowerShell

```powershell
$body = @{
  title        = "Ward 4 water supply resumed"
  description  = "Supply normalized from 14:00 after the morning outage."
  category     = "government"
  city         = "Kathmandu"
  municipality = "Kathmandu Metropolitan City"
  area         = "Ward 4"
} | ConvertTo-Json

Invoke-RestMethod -Method Post `
  -Uri http://localhost:3000/api/agent/notices `
  -Headers @{ Authorization = "Bearer $env:AGENT_API_KEY" } `
  -ContentType "application/json" `
  -Body $body
```

Successful response:

```json
{ "id": "6f1c0f7e-…", "url": "/poster/6f1c0f7e-…" }
```

## Category slugs

`jobs`, `rooms-flats`, `property`, `education`, `tuition`, `events`,
`business`, `services`, `buy-sell`, `lost-found`, `community`,
`announcements`, `emergency`, `offers`, `vehicles`, `food`, `sports`,
`technology`, `travel`, `opportunities`, `government`, `organizations`,
`other`.
