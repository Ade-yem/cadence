# Staff application

Canonical routes cover Production, Reception, Disbursement and Procurement under `/workspace/:department`. Existing Cadence Ops typography, Logo, Button, layouts, route boundaries and workflow forms are retained.

Runtime demo authentication and seeded data have been removed. Cookie sign-in, verified workspace selection, catalogues and supported supplier/customer entry connect to the supplied Cadence API. See `../api/README.md` for coverage and verification. No server success is simulated.

The API-backed operational pages live in `live/` and are served through `../api/LiveWorkspace.tsx`: Store (deliveries, receiving ledger, petty cash), Production (batches), Disbursement (incoming stock, fulfilment, counts, petty cash) and Reception (orders, push to Dispatch, customer credit, petty cash). `live/operational-pages.tsx` lists each page and the permission it needs. Every submission carries an `Idempotency-Key`, keeps a draft on the device until the server confirms it, and is disabled while offline. There is no queued outbox yet.

The older adapter-based workspaces in this folder are not used when an API client is supplied. Handovers, schedules and history still show unavailable states. See `../integration/README.md` for contracts and preservation of old device evidence.
