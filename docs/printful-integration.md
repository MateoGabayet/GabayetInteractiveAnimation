# Printful integration

The Printful API token is stored only in the ignored local `.env.local` file as
`PRINTFUL_API_TOKEN`. It is read by `lib/printful-server.ts`, which is marked
server-only and exposes GET-only catalog methods. The token is never sent to a
browser, logged, or committed.

The first read-only verification found the connected native store `Gabayet
Objects` (store ID `19249904`). Suitable catalog candidates are:

- Premium cotton: product `733`, Unisex Premium T-Shirt, AS Colour 5001T.
- All-over cotton: product `1414`, All-Over Print Men’s Cotton Crew Neck T-Shirt.

The client can retrieve catalog variants and their sizes, colors, costs, and
Printful availability regions, plus printfiles and layout templates for each
product. Country metadata is available through `getCountries()` for Mexico,
the United States, and European destinations.

The live catalog snapshot found 70 variants for product `733` (XS–3XL, 10
colors, cost range 325–405 in the catalog currency) and 6 variants for product
`1414` (XS–2XL, white, cost range 505–545). Both currently report `US` as their
catalog availability region. Mexico and European countries are recognized by
the country endpoint, but actual delivery options require a live shipping-rate
calculation for a specific variant and destination.

## Currency and shipping snapshot

Printful's v2 variant-prices endpoint returned `MXN` by default for both
medium variants (`18773` for product `733` and `33939` for product `1414`).
Passing `currency=USD` returned `USD`, so the legacy catalog prices above are
MXN, not USD. The quotation endpoint also returned MXN for every destination
because it follows the store's default currency.

The following standard-rate quotations were requested on 2026-12-16 for one
medium shirt. They are estimates, not checkout guarantees:

| Product | Destination | Shipping | Delivery window |
| --- | --- | ---: | --- |
| 733 | Mexico City | MXN 250 | 5–7 days |
| 733 | New York | MXN 100 | 4–6 days |
| 733 | Paris | MXN 99 | 10–25 days |
| 733 | Berlin | MXN 99 | 9–12 days |
| 1414 | Mexico City | MXN 250 | 5–7 days |
| 1414 | New York | MXN 94 | 4–6 days |
| 1414 | Paris | MXN 103 | 10–25 days |
| 1414 | Berlin | MXN 103 | 9–12 days |

The API also returned a carbon-offset alternative for each quote at MXN 1.79
above the standard rate.

## Production specifications

Product `733` exposes front, back, outside-label, inside-label, right-sleeve,
left-sleeve, and DTF inside-label placements. Its main front/back printfile is
1800 × 2400 px at 150 DPI. Label printfiles are 450 × 450 px at 150 DPI and
the sleeve printfile is 600 × 525 px at 150 DPI. The template API reports a
75-DPI minimum and these recurring panel groups:

- 3000 × 3000 template with a 1019 × 1359 print area at left 990, top 451.
- 3000 × 3000 template with a 1019 × 1359 print area at left 990, top 233.
- 3000 × 3000 template with a 731 × 640 print area at left 900, top 1545.
- 3000 × 3000 template with a 731 × 640 print area at left 1366, top 1545.
- 560 × 560 template with a 288 × 288 print area at left 137, top 187.

Product `1414` exposes front, back, left-sleeve, and right-sleeve direct-to-
fabric placements. Front and back use printfile `1340` at 4200 × 5400 px and
the sleeves use printfile `1341` at 3000 × 1800 px, all at 150 DPI with `cover`.
Its template panels are 3000 × 3000 with either a 2332 × 3000 print area at
left 334, top 0, or a 2971 × 1788 print area at left 16, top 605. The template
minimum is 75 DPI. Printful does not expose a separate `bleed` property in
these responses; the template canvas and print-area offsets are the
authoritative panel bounds, so artwork must extend safely through seams without
treating the current editor wrap as a finished bleed specification.

The live 1414 template images were inspected rather than inferred from the
product name. Template `1011156` labels the sleeve “Front left” on the left
and “Back left” on the right. Template `1011157` labels it “Back right” on the
left and “Front right” on the right. The renderer uses independent left and
right side-seam segments in that order. This identifies their visual reading
direction, but does not verify how the editor UV surface maps to factory cut
lines; sleeve outputs remain non-certified.

Calibration 003 confirmed that the right sleeve must use the template's
back-right/front-right order rather than the left sleeve's front-left/back-left
order. The shared mapping now reflects that wearer-relative correspondence:
the viewer-left front torso edge is paired with the right sleeve's back-right
segment, while the viewer-right edge is paired with the left sleeve's
front-left segment. Torso and sleeve exports retain their separate cover
transforms because their Printful printfiles have different aspect ratios.
This is an evidence-based correction, not a production certification: numeric
shoulder, armhole, and side-seam UV coordinates remain unverified.

The templates identify the torso safe areas and the sleeve reading order, but
do not publish numeric shoulder, armhole, or side-seam UV coordinates. The
shared mapping uses those visible order constraints to place independent sleeve
segments around the existing garment wrap. Calibration exports are required to
measure the remaining factory alignment in Design Maker; they do not promote
the candidate mapping to production status.

## Objects export comparison

The current PNG exporter in `app/objects/render.ts` normalizes a single
placement to a maximum 3600-pixel edge. It can make a continuous logical wrap,
but it does not emit Printful's separate panel files, use the product-specific
pixel dimensions, preserve a 150-DPI production target, or encode template
offsets. The 3D preview uses procedural garment geometry with 1040 × 1040
textures in `app/objects/garment-preview.tsx`; it is a visual preview, not a
Printful UV/panel renderer.

Before production artwork is enabled, the editor should add a versioned
Printful profile layer that fetches and caches the selected product metadata,
renders separate transparent PNGs per placement at the exact printfile size,
applies template panel offsets and seam-safe artwork extension, and validates
minimum dimensions before export. Product `1414` additionally needs a true
front/back/sleeve cut-and-sew compositor; duplicating the current two-sided
wrap would place artwork incorrectly across panels. The 3D preview can then
consume those same panel textures while retaining its current private-design
and editor behavior.

The manufacturing renderer now uses one high-resolution logical composition
space for every 1414 panel. Front and back are adjacent viewports into the
same 2:1 wrap. Each sleeve is independently composed from the two side-seam
segments in that shared wrap, in the physical reading order shown by the live
left and right Printful templates. It renders every layer against each segment
instead of assigning layers by centre position, so rotated artwork crossing a
panel or seam boundary is clipped by the output canvas while retaining its
source proportions and colour. The 3D preview uses the same normalized wrap
coordinate source for the torso surfaces, and all manufacturing panels share
the shirt background colour.

The local inspector can export a four-file calibration set with numbered
markers, a grid, and alternating contrasting segment colours. This is intended
for visual evaluation in Printful Design Maker; it is not artwork for an order.
The inspector also includes exact template references and an optional 3D
garment comparison. These guides are inspection aids, not additional Printful
specifications.

The dialog intentionally labels every output as non-certified: the editor-to-
cut-and-sew mapping, the exact width and UV scale of each sleeve segment, sleeve
seam continuity, and a separate bleed specification remain unverified, so no
production-ready claim or order flow is enabled.

Shipping quotations use Printful's documented `/shipping/rates` POST endpoint,
but the integration never creates orders or sends payment-related requests.

## Development checkout

Objects now includes an `Order this T-shirt` review flow. The server reads the
current catalog for products `733` and `1414`, exposes only available variant
metadata and manufacturing prices, calculates a configurable retail estimate,
and requests a live shipping quotation for the selected destination. Retail
markup is configured with `PRINTFUL_RETAIL_MARKUP_BPS` and defaults to 30% when
the setting is absent. The Printful token remains server-side.

The checkout is intentionally development-only: it has no payment form, order
route, fulfillment action, or commercial persistence. The optional Collective
Archive consent is displayed for future purchase integration but is not acted
on here. Guests retain the editor and remix flow; founder publishing and
manufacturing inspection controls appear only after the authenticated founder
session is verified. All-over checkout remains blocked from production approval
until the physical sample validates the panel mapping.
They are live, order-specific estimates and should be refreshed immediately
before any future authorized checkout flow.

Official references:

- https://developers.printful.com/docs/#tag/Store-Information-API/operation/getStores
- https://developers.printful.com/docs/#tag/Catalog-API
- https://developers.printful.com/docs/#tag/Mockup-Generator-API/operation/getProductPrintfiles
- https://developers.printful.com/docs/#tag/Mockup-Generator-API/operation/getProductTemplates
- https://developers.printful.com/docs/#tag/Shipping-Rate-API/operation/calculateShippingRates
