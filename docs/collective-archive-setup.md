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

## Remaining work

Build read-only archive page and a reusable thumbnail, then implement authenticated
founder seeding and remixing. Test that anonymous requests cannot write or see pending
or hidden rows. Before a public launch add authorization, rate limits, moderation,
consent management and a removal workflow. This schema has not yet been applied or
integration tested.
