# Collective Archive — database setup (development)

This migration creates the shared archive only. The live app and browser-local
My designs library are not modified by it. No database credentials belong in Git.

1. Create a dedicated free Supabase project called `gabayet-objects-dev`.
2. In its SQL Editor, run the contents of
   `supabase/migrations/202612150001_collective_designs.sql` once.
3. Obtain the project URL and publishable API key from the Connect dialog.
   A server-side secret key is needed only later for authorized publishing.
   Keep secrets in local environment variables and deployment environment settings,
   never in Git, client-side code, chat, or screenshots. Do not overwrite existing
   .env.local values.
4. Verify that Table Editor shows collective_designs, with RLS enabled, and no
   rows initially.

## Connect the local archive

Add these public configuration values to `.env.local`, preserving every existing
variable. Use the URL and publishable key from the development project's Connect
dialog:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
```

Only use a publishable key for this browser-facing configuration. Never use a
secret or service-role key. `.env.local` is ignored by Git.

Run `npm test` and `npm run check`, then start the app with `npm run dev`. Restart
the development server after changing configuration and open `/objects/archive`.
The read-only archive fetches published compositions directly from Supabase. An
empty database should display “The archive is connected. No published compositions
yet.” Existing browser-local designs remain private and are not uploaded.

Next.js embeds these public values in the client bundle. Any future production
build needs its intended environment configured before building.

## Data model and publishing rules

- A composition is a versioned, editable snapshot of the existing Draft model.
  Reuse readDraft and validate against the known stencil IDs on the server before
  inserting anything; the SQL size and shape checks are only a second line of defense.
- The database allocates an immutable identity number, unique across users.
  Format it as OBJECT No. 000001 in the UI. Numbers may have gaps.
- A remix creates a new snapshot and records the original UUID in remix_of.
- Private local drafts stay on the user's device.
- Only published rows are readable through the public API. Public clients cannot
  insert or modify rows. No unauthenticated publishing endpoint is part of this change.
- Initial publication is restricted to an authorized founder workflow with explicit
  consent. Later customer publication requires explicit consent and a verified order.
  The app must enforce both authorization and order verification server-side.
- No customer contact, payment, shipping data, or private account identifiers go in
  this table or the composition JSON. Construct a whitelist of permitted fields
  before publishing. Do not persist arbitrary request JSON.
- Use the existing stencil assets to render lightweight previews on demand.
  Production print templates and order handling are later milestones.

## Founder publication

The existing migration is sufficient; the application only inserts new rows and
never updates or deletes a published composition. Public numbers come from the
database identity sequence and are read as text to preserve bigint precision.

Add the following server-only values to `.env.local`, without changing existing
variables. Never prefix these with `NEXT_PUBLIC_` or commit their values:

```dotenv
SUPABASE_SECRET_KEY=YOUR_SERVER_SECRET_KEY
OBJECTS_FOUNDER_USER_ID=YOUR_SUPABASE_AUTH_USER_UUID
OBJECTS_FOUNDER_EMAIL=YOUR_FOUNDER_EMAIL
OBJECTS_APP_ORIGIN=http://localhost:3000
```

Create the founder's email user in Supabase Authentication, or use an existing
account. The UUID must identify that specific account, not the Supabase project
owner's dashboard account. Leave email authentication enabled. Set Authentication
→ URL Configuration → Site URL to `http://localhost:3000` for this development
project (the default), or allow `http://localhost:3000/` as a redirect URL. The
standard magic-link email template works without modification. Supabase's default
email provider restricts recipients and email volume; use an authorized project
team email during development or configure SMTP before broader use.

On macOS, the setup helper can provision the email user and append missing local
settings. Copy only the development secret API key to the clipboard, then run
`node scripts/setup-founder.mjs YOUR_FOUNDER_EMAIL`. It never prints the key,
changes existing values, confirms email ownership, or grants database access to
the user. Confirming email ownership still requires the normal sign-in link.

Restart the app and open `/objects/founder` on the configured origin. Request a
sign-in link using the founder email and open that link in the same browser within
10 minutes. The email link returns to `/`, which forwards its one-use code to the
authentication callback. PKCE binds that code to the requesting browser. The
server verifies both the immutable user UUID and confirmed email with Supabase
Auth before granting access. No client metadata can grant founder privileges.

Sessions use HttpOnly, SameSite cookies, Secure on HTTPS, and expire within one
hour. Access and refresh tokens are never returned to client JavaScript; refresh
tokens are discarded, so expired sessions require another sign-in. Every publish
request checks the current user with Supabase Auth, the exact configured Origin,
JSON content type, request size, and explicit consent. The secret API key is used
only for the final server-side insert. Auth and public reads use the publishable
key. The server module is protected by `server-only`.

After signing in, select one saved composition and review it. Publication includes
only the selected product, its front and back, and its continuous wrap. Other
products, arbitrary metadata, private layer IDs, and customer information are
excluded. Consent is off initially and resets when the selection changes. Only
the explicit Publish button submits a snapshot. The private library is never
written by the publisher.

The insert UUID is derived from the founder, local saved-design ID and canonical
artwork snapshot. Concurrent requests and retries recover the same public number
without updating the original, including when an insert succeeds but the response
is lost. A separately saved composition gets a new identity. A hidden snapshot
cannot be republished by retrying it. Sequence gaps are normal.

## Public remixing

The archive's Open & remix link opens `/objects/remix/[id]` in another tab, leaving
any existing editor open. Only published rows can load. The full editor starts
with a detached copy; no local storage or remote row is written on opening or
editing it. Save design appends a new private snapshot, preserving the original
library. The source UUID survives local save/reload and undo/redo. If the founder
later explicitly publishes that saved remix, it receives its own number and
records `remix_of`; the server checks the source is still public. The 3D editor,
both printing views and PNG export use the existing rendering pipeline.

## Verification and release boundaries

Run `npm test`, `npm run check`, and `npm run build`. Automated tests exercise
authorization, CSRF, email verification, PKCE, consent, payload limits, field
whitelisting, database-generated numbering, concurrent retries, lost responses,
remix lineage and private-library preservation against a simulated Supabase API.
These tests never publish private designs or write to the real project. Verify
the live development database and browser separately before release.

Only founder publication exists. Visitors and authenticated non-founders cannot
publish, even if they submit consent, a claimed purchase or a founder role in
metadata. Customer publishing must be a separate authorized server workflow with
explicit consent and a purchase verified against the order provider; no client
purchase flag is trusted.

Before any production deployment, configure the production origin, authentication
redirects and credentials separately, add shared rate limiting (current limits
are per server process, in addition to Supabase Auth's limits), moderation,
consent withdrawal and a removal workflow. Do not enable anonymous writes or
alter the migration's read-only public grants.

`vercel.json` disables automatic Git deployments specifically for
`objects-recovery`, so pushing this development milestone does not deploy it.
Other branches keep their existing behavior. Remove this branch restriction only
when deployment is explicitly approved. See Vercel's
[Git configuration](https://vercel.com/docs/project-configuration/git-configuration).
