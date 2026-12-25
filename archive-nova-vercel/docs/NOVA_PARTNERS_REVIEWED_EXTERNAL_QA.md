# Nova Partners: reviewed external destinations (editor release)

This additive change does **not** edit the currently published announcement or
its internal /partners destination. Existing internal destinations and legacy
save RPC remain available. The existing public ad/campaign API and local
banner/pop-up studio remain unchanged.

## What the reviewed-link editor supports

- Select **URL externa revisada** in Admin Center > Nova Partners.
- Only exact canonical HTTPS resources: Gutenberg numbered ebook pages
  (www.gutenberg.org/ebooks/<number>), Open Library works
  (openlibrary.org/works/OL<number>W), and the exact ArchiveNova GitHub repository.
- No arbitrary hosts, protocol-relative URLs, credentials, ports, queries,
  fragments, tracking, URL shorteners, redirects supplied by the user, invite
  URLs, adult community links or HTML. The URL is stored separately from
  plain-text title/body. A preview link opens in a new tab with noopener and
  noreferrer; neither the destination nor any embed is fetched automatically.
- Saving an external draft does not publish it. A separate trusted operator
  must independently review the exact destination and the exact public copy.
  The private review table is initially empty and inaccessible via application
  roles, including administrators; there is no approval toggle in the UI.
- Even a legacy admin publishing client must pass the server review gate.
  After separate review the administrator must reload, see the reviewed
  draft, and confirm publication through the existing dialog. Changes to
  the draft require a fresh matching review. Revoking approval hides the
  external announcement on the next public read.
- The public external CTA is “Follow the link” only for an enabled,
  published, exact operator-reviewed notice supplied by the public read RPC.
  The normal /partners CTA remains “Learn more”. Other QA and teaser flags
  remain disabled in the normal build.

## Release and rollback

Migration 20261226000100 is additive, does not change existing singleton
revision/data, and creates no review approvals. This release candidate enables the editor but not any external campaign.
Apply the migration before rollout only under the separately authorized
production release procedure; it creates no approvals. Test with an
ephemeral database and a synthetic browser fixture.
No real advertising budget, payment, adult marketing, partner invitation or
external request is authorized by these tests.

An operator-authorized review process must verify the complete public message,
destination ownership/relevance, age suitability, and actual current URL
behavior before approving any particular creative. Web destination behavior
can change; approval may be revoked independently. The exact approved copy and
URL match is enforced server-side. This is a deliberately small allowlist,
not a general-purpose advertising redirect system. Future legitimate hosts
require explicit review and matched validation in both TypeScript and SQL.

For normal rollback, keep the existing internal published notice or disable
the external notice with the existing revision-controlled save/publish flow.
Revoking review immediately hides any external notice from subsequent public
reads. Do not remove the additive schema during an incident while a review is
active; restore the previous application build and ensure the public notice
is internal or disabled.
