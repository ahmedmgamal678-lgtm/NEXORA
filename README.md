# NEXORA Management System

Private internal management system. No deployment or remote publishing is performed by this project workflow.

## Run locally
Use Node.js 22 and PostgreSQL 16. Copy `.env.example` to `.env`, set `DATABASE_URL` and the private storage credentials when you are ready to enable document uploads, then run:

```bash
npm install
npm run migrate
npm run dev
```

Open http://localhost:3000. The first visit creates the administrator account. Never use production data for the smoke-test database.

## Validation
- `npm run typecheck` checks TypeScript.
- `npm test` runs the API/database smoke suite. First start the app with `npm run dev` in another terminal and make sure `.env` points to a separate, empty test database (never Production); the suite creates and modifies records.
- `npm run build` creates the production build.

## Current modules
- Authentication and role-based access (admin, manager, member)
- Dashboard with live PostgreSQL metrics
- Clients: search, create, edit, archive
- Sales & Leads: pipeline stages and prospect records
- Projects: status, progress, budgets and deadlines
- Tasks: assignment, due dates and completion
- Team: user accounts, roles and contractor flag (admin only)
- Team Operations: manager/admin-only workload overview, weekly capacity, overdue tasks, estimated open hours and skills coverage (migration 010)
- Proposals, contracts and approval-status tracking, invoices, payments and expenses
- Dedicated admin-only Finance workspace at `/workspace/finance` with outstanding invoice balances, six-month cash flow, project operating results and pending expense visibility
- Documents: metadata records linked to clients/projects
- Quality Control: append-only review records
- Notifications: persistent per-user inbox with deduplicated task due/overdue reminders and admin invoice due/overdue reminders
- Reports: live sales pipeline, project status, task performance, admin-only financial summaries and role-restricted UTF-8 CSV exports
- Settings: admin-only company profile, currency/timezone and workspace preferences
- Contracts: client/project-linked contract register with status, dates, value and internal notes
- Security: authenticated password changes revoke all active sessions; staff can request one-time password recovery links through Resend (migration 018); admin-only read-only database audit log and staff security-event history (latest 250 records each, migration 016); persistent PostgreSQL rate limits for staff/client-portal sign-in, client/staff messaging, CRUD APIs and report exports

## Important implementation notes
- All records are persisted through the PostgreSQL API; the UI does not seed demo records.
- Financial pages are restricted to admins; team management is admin-only.
- Quality reviews are append-only; delivered projects require an approved review.
- Issued invoices are locked; payments cannot exceed invoice balance.
- Documents support private binary uploads to an S3-compatible object store. Contracts track references, values, dates and decision status; they are operational records, not legal advice or e-signatures.
- Reports are read-only live summaries with CSV export for clients, leads, projects, tasks and (admins only) finance. Export endpoints enforce role checks, member task exports are limited to the signed-in member, and CSV cells are escaped against spreadsheet formula injection.
- Notifications are generated when the inbox is opened. Optional staff email delivery is supported through Resend when `RESEND_API_KEY` and `NOTIFICATION_FROM_EMAIL` are configured; delivery is queued with retry tracking in migration 013. SMS and WhatsApp delivery are not integrated.
- Persistent PostgreSQL rate limits protect sign-in/setup attempts, client-portal sign-in, client/staff messaging, generic CRUD APIs and report exports; apply migration 012 before using the updated APIs.
- Dedicated client and project detail pages show linked projects, tasks, project stages/history, documents and internal client notes. Currency and date-format preferences are applied to finance/report views and generic module labels/date columns; timezone-aware formatting is used in finance views. Some older screens still need a full formatting pass. Password changes sign out all sessions. Staff can review and revoke individual devices or all other active sessions at `/workspace/sessions` (migration 017). The admin audit screen is read-only and shows the latest 250 database-triggered changes plus staff sign-in, sign-out, initial setup and password-change events. Security events include IP address and browser user-agent where supplied by the request.
- Add schema changes as new numbered SQL migrations. Never edit an already-applied migration.

## Document file storage (migration 006)
- Admins and managers can upload PDF, PNG, JPG, TXT, DOCX and XLSX files up to 12 MB. Upload requests are capped at 20 per staff user per hour and oversized declared request bodies are rejected before multipart parsing.
- Binary files are stored in a **private S3-compatible bucket**; the database stores only the object key and metadata, including size and SHA-256 digest.
- Downloads are streamed through authenticated server routes. Staff downloads require an admin/manager session; client downloads additionally require the document to be explicitly shared and owned by that client.
- Configure `AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, and `NEXORA_STORAGE_BUCKET` from a private bucket. Never commit real credentials. The NEXORA Neon production branch currently has a private `nexora-private` bucket provisioned in `eu-central-1`; the matching scoped storage credential and Vercel environment variables have been configured for Production, Preview and Development. For new Neon branches/environments, declare the bucket in `neon.ts` (for example `buckets: { "nexora-private": {} }`), install `@neon/config`, link the project, run `neon deploy`, then pull the branch environment with `neon env pull`. Object Storage is available only in supported Neon regions.
- Do not use a public bucket for client documents. Back up PostgreSQL metadata and the object-storage bucket according to the company's retention policy.

## Client portal (migrations 007, 009 and 011)
- Separate client portal authentication and seven-day sessions; staff sessions are not shared with portal sessions.
- Admin-only portal account creation and account listing at `/workspace/portal-accounts`; admins can send one-time, seven-day activation invitations through Resend, and clients choose their own password.
- Clients can view their projects, issued invoices, contracts and documents explicitly shared by staff; authorized downloads use private object storage.
- Clients can send project messages and submit project-specific change requests. Admins/managers can reply, update request status, add an internal-only note and send a separate client-visible response from `/workspace/communication`.
- Staff can switch document visibility between private and shared from the document library. Documents remain private by default.
- Run `npm run migrate` after configuring `DATABASE_URL` to apply all pending migrations, including migration 013. Create a portal account from the admin workspace and share its initial credentials through a separate secure channel.
- Client portal invitations use one-time seven-day activation links through the configured Resend sender and require migration 015. Password recovery uses one-time 30-minute links and requires migration 014. Portal invitation and password-reset links are single-use; account activation revokes any existing portal sessions.

## Custom project workflows (migration 008)
- Each project can define its own stages; no global or pre-filled workflow templates are created.
- Stage records have project ownership, display order, color, and optional terminal marker.
- Projects can point to one current stage; stage changes are recorded in append-only project stage history.
- Tasks may optionally link to a stage belonging to the same project; database constraints/triggers reject cross-project links.
- Manage stages at `/workspace/stages`. Create stages with the project ID and position; existing projects remain valid without stages.
- Run `npm run migrate` before using custom stages.


## Client communication (migration 009)
- Client portal users can send project messages and submit project-specific change requests.
- Messages are append-only; client submissions are scoped to the authenticated user's client and its projects.
- Admins and managers can review requests, update their status, and send project replies from `/workspace/communication`; portal users can see request status and the conversation.
- Documents are private to staff by default. Staff must explicitly set `shared_with_client` before a document appears in the portal or can be downloaded by a client.
- Client downloads are authorized against the signed-in client's document/project ownership and stream through the private S3-compatible storage adapter.
- Apply the new migration with `npm run migrate` before using these features.


## Team profiles and time entry
- Manager/admin-only profile workspace at `/workspace/team-profiles`.
- Add a specialist skill and proficiency to an active team member. Duplicate skills are rejected.
- Record work time against a real task and active team member; hours are limited to 24 per entry and records are append-only through the database audit/refusal triggers.
- The workspace shows the skills directory and the latest 100 work logs. Uses migration 010; no new migration is required.

## Optional email notifications

Set `RESEND_API_KEY` and a verified sender in `NOTIFICATION_FROM_EMAIL` to enable staff email delivery. If either variable is absent, the in-app notification inbox continues to work without attempting email delivery. Email delivery uses a PostgreSQL outbox with retries; SMS and WhatsApp providers are not configured.
