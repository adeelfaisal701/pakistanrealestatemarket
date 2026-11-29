# Phase 6 media reference proposal

This inventory was applied to the configured local development database after ownership verification. A bare PNG filename represents the exact URL path with the prefix `/api/v1/properties/images/`. Absolute URLs are shown as returned. All listed WebP sources were decoded successfully under `assets/` and produced the applied PNGs.

Public property, agent and project IDs were matched through the API. Agency IDs come from the fixture keys; the public endpoint was matched by exact name because it omits the record ID. Five property details returned 404 and the unauthenticated admin endpoint returned 401. Their expected legacy URLs were reconstructed from the original deterministic media keys. A file returning 200 confirms the file exists, while the stored reference still needs an authenticated check. Verify manifest ownership and compare stored values against this proposal before applying any update.

If approved, update each property image list and corresponding image metadata together. Derive filename, checksum, content type, byte count, order and cover flag from the proposed media bytes. Limit agent and agency changes to their image fields. Preserve all unrelated records and private evidence, and verify surviving references before considering a separate cleanup.

## Phase 6 fixtures

### Properties

| Fixture and identifier | Current reference and HTTP status | Proposed reference | Validated source | Phase 6 fixture |
| --- | --- | --- | --- | --- |
| garden-court `00b3107a339866e166f7ecd6` | Cover `bc87fd76-bc6a-414c-871c-89fc8c0030ed.png` (200)<br>Gallery `dafabb00-492b-4b52-82c4-0861f25ebc87.png` (200) | Cover `e7682ce3-e8e4-4822-87cd-c6884a68d30e.png`<br>Gallery `384e4290-09b0-4d34-8002-0d0716504836.png` | `listing-cover-garden-court.webp`<br>`listing-gallery-garden-court.webp` | Yes, API matched |
| corner-plot `26901104d66fd6393cf7c728` | Cover `e37f46e1-cad4-40ad-8fe2-2c2f191a255b.png` (200)<br>Gallery `a4dc8573-fb1c-4c2b-8a4d-92ed885d7f63.png` (200) | Cover `9ebd4a8b-f705-4f1d-8ee0-66bf42a0d90d.png`<br>Gallery `52cad60f-a1b1-4528-8377-4563b59bf717.png` | `listing-cover-corner-plot.webp`<br>`listing-gallery-corner-plot.webp` | Yes, API matched |
| canal-flat `f5d96f66b515f49efe4a4270` | Cover `7f3de38b-be52-418f-8bd2-bae7ded92c82.png` (200) | Cover `383949a9-954f-4423-8695-259fe8383810.png` | `listing-cover-canal-flat.webp` | Yes, API matched |
| bookshop `5bd2901d79a7b94cff0eeb7b` | Cover `456033b7-306b-4368-84ef-383efa3fd83e.png` (200) | Cover `cd489f5d-2122-4f55-8d0d-439bb7f6600d.png` | `listing-cover-bookshop.webp` | Yes, API matched |
| studio-office `674d187845338d4189eed8ea` | Cover `b43685ab-6a92-48e0-8b34-132603d56bf2.png` (200)<br>Gallery `b38598fb-86c2-4a43-8f42-b79d091cefbd.png` (200) | Cover `956adafe-e4f8-481a-80a1-2a0633f92c2e.png`<br>Gallery `a3b70fab-5560-4e1e-832e-f38ec393b362.png` | `listing-cover-studio-office.webp`<br>`listing-gallery-studio-office.webp` | Yes, API matched |
| rail-plaza `61154579bbb3d42c3d80d32b` | Cover `0ebaec11-ec5b-4f22-8263-5739aaa77741.png` (200) | Cover `6157bf6a-3c63-4909-8494-78cb558538f3.png` | `listing-cover-rail-plaza.webp` | Yes, API matched |
| maple-house `9afedfa4d7f2df8d1c917827` | Cover `773ca767-d5c7-4dbf-86a3-a2b164c5e16b.png` (200)<br>Gallery `50460d22-f5b5-4a8d-8bfd-74da21043961.png` (200) | Cover `cab092df-c85a-4c7c-81cd-3d74a9d092f2.png`<br>Gallery `6de6b7a7-4993-42ad-8347-03cd25532477.png` | `listing-cover-maple-house.webp`<br>`listing-gallery-maple-house.webp` | Yes, API matched |
| wide-frontage `f07e6d955610b2a6935adc04` | Cover `be7602d2-53fc-4836-8811-0f5cb813968b.png` (200) | Cover `4f5d8e44-6f7e-4957-8f2d-35642fcce1ed.png` | `listing-cover-wide-frontage.webp` | Yes, API matched |
| compact-flat `2692fda96f36e0e78b7324b3` | Cover `f7f61aa8-d39d-4bfa-866c-9c7a3d70a2e6.png` (200) | Cover `4efac900-00bf-4646-847f-900f3a735015.png` | `listing-cover-compact-flat.webp` | Yes, API matched |
| tailor-unit `142ed0f66ab849ddde9521f8` | Cover `34443c57-b559-4872-8dd9-064b65276138.png` (200) | Cover `0705e39c-83c7-4e0c-8c0d-583b8ce343c0.png` | `listing-cover-tailor-unit.webp` | Yes, API matched |
| clinic `c303fff2792625752a83df2a` | Cover `ba46c11c-dcd0-467f-844a-e0c004396e42.png` (200) | Cover `46660f82-fdac-4932-8712-f61a4c78a77b.png` | `listing-cover-clinic.webp` | Yes, API matched |
| garden-plaza `098f41d6f3e9825525402563` | Cover `0b52f80d-25af-4a71-84b7-7b568af63251.png` (200) | Cover `3d70b902-4d6c-4a47-8c2a-de1d1537779f.png` | `listing-cover-garden-plaza.webp` | Yes, API matched |
| renew-me `2dc1544a98f22905c0bbfcf1` | Cover `4e419703-3773-4c09-868c-abba133acfbc.png` (200) | Cover `f32d6fd8-83bf-4dde-8c4e-0479a13ab346.png` | `listing-cover-renew-me.webp` | Yes, API matched |
| pause-me `38388f31cb6283a58f7d5ff6` | Cover `07e168d4-8ff0-4d6f-8c40-e198a13c3877.png` (200) | Cover `b373e79e-30d0-4205-877f-e4efabcdc364.png` | `listing-cover-pause-me.webp` | Yes, fixture ID; current value inferred |
| hidden-plot `5195c54503dac1035c96af03` | Cover `07903434-2fd8-4607-86d4-25eb5ee4dd39.png` (200) | Cover `4b81aeca-f873-48d8-8e0c-de3587ddfac3.png` | `listing-cover-hidden-plot.webp` | Yes, fixture ID; current value inferred |
| removed-lot `f1a5af2b248a8ea89c22ff38` | Cover `032042a5-2eac-4ad1-8ff2-135bddd4674a.png` (200) | Cover `aa800a4e-a360-422f-8ca7-23bd42c2946a.png` | `listing-cover-removed-lot-vacant-lot.webp` | Yes, fixture ID; current value inferred |
| archived-home `65ddd4a6f633b8a4758ab80b` | Cover `0fb8147f-a917-4c55-886f-a32102dbbf07.png` (200) | Cover `abf5211c-d65d-48c0-8bca-42b05ddd0624.png` | `listing-cover-archived-home.webp` | Yes, fixture ID; current value inferred |
| inventory-shop `a139182b1ff312a8bdb43075` | Cover `6db45a5c-46e6-4a8c-88d9-a63623751289.png` (200) | Cover `49c8cbec-0c6e-45d2-8aeb-17306271ea20.png` | `listing-cover-inventory-shop.webp` | Yes, fixture ID; current value inferred |

### Agents

| Fixture and identifier | Current reference and HTTP status | Proposed reference | Validated source | Phase 6 fixture |
| --- | --- | --- | --- | --- |
| Sana Mirza `483ca83b42effbf1ad475b7a` | Avatar `1ca8cbfd-2970-4b10-830e-201c4ca1dfaf.png` (200) | Avatar `e0cbf474-5d94-4158-8b53-b4d2d3b042b9.png` | `avatar-0.webp` | Yes, API matched |
| Hamza Latif `070e152b35475bf59b9ad911` | Avatar `5393d21e-30ad-453d-858f-df3ce50dcb58.png` (200) | Avatar `547df69c-db26-406b-8589-a54d1a5a3e9d.png` | `avatar-1.webp` | Yes, API matched |
| Zoya Tariq `4d1e77431e27aa63c98ab439` | Avatar `b0135180-7ea1-4639-84f1-e4eafc7e474d.png` (200) | Avatar `76cef678-7f49-4680-8216-b6e6a27004bf.png` | `avatar-2.webp` | Yes, API matched |
| Bilal Nadeem `b8a478f65130f63e41bc8503` | Avatar `edcee5e9-0198-480c-8e80-511044b1275f.png` (200) | Avatar `9f0ba05d-2f27-47e3-8b6e-a82f1546a732.png` | `avatar-3.webp` | Yes, API matched |
| Iman Siddiqui `6d11eb2b7e027cee1236ef43` | Avatar `f11ade61-0863-4c7b-83cc-aae023f3928d.png` (200) | Avatar `df76740c-e2ee-4561-84d7-7e0a6e28462b.png` | `avatar-4.webp` | Yes, API matched |
| Rehan Qureshi `77740f0492b88d690497de87` | Avatar `b9b373a9-8408-46be-8c27-81098fdde082.png` (200) | Avatar `eb35cde7-ab36-4f41-8b5a-653f236c5462.png` | `avatar-5.webp` | Yes, API matched |

### Agencies

| Fixture and identifier | Current reference and HTTP status | Proposed reference | Validated source | Phase 6 fixture |
| --- | --- | --- | --- | --- |
| Canal & Courtyard Realty (Demo) `007b051258f23bdb84c1cf76` | Logo `a1986b8f-0c57-4157-81d9-10db9d794c3e.png` (200)<br>Cover `2776fd64-f1b1-4bd2-8b44-50c0b516c466.png` (200)<br>Gallery `0fec0008-c3e6-4d29-8c58-5e73536df817.png` (200) | Logo `148abc2c-fccd-4cb9-8a8f-533b618fef60.png`<br>Cover `b1bd4546-503c-4a7f-84c8-838779b2633d.png`<br>Gallery `15c78df1-d9f4-4ea3-8360-ae7b49c38f2e.png` | `logo-0.webp`<br>`cover-0.webp`<br>`agency-gallery-0.webp` | Yes, API matched |
| Old Garden Property Desk (Demo) `c0a0862e0f045c58d8d4ee94` | Logo `ca50bcb7-65ad-42f0-8f86-030af18cf01a.png` (200)<br>Cover `c1ded3ab-06c4-41ee-8421-27c7c52c1f82.png` (200)<br>Gallery `0fec0008-c3e6-4d29-8c58-5e73536df817.png` (200) | Logo `d147408c-3147-4d88-8b46-7b49c0a68425.png`<br>Cover `fc82a709-67d3-4856-82b2-04375c679b01.png`<br>Gallery `6ab8b1dd-2111-4608-8d44-971eacb470b4.png` | `logo-1.webp`<br>`cover-1.webp`<br>`agency-gallery-1.webp` | Yes, API matched |
| Avenue Keys Advisory (Demo) `5c637c03d542a44a3f4c8646` | Logo `9867fe8f-0492-4059-8dc2-1781e464618f.png` (200)<br>Cover `2776fd64-f1b1-4bd2-8b44-50c0b516c466.png` (200)<br>Gallery `cd096eee-3c71-4cc4-8e9e-ec4089076f02.png` (200) | Logo `eeff6080-9244-41e5-85f7-a2c97cec894f.png`<br>Cover `0d60f55e-2895-4fd5-8577-78c033ba6e87.png`<br>Gallery `82aaaa65-3751-46bd-8782-720ba3bd2858.png` | `logo-2.webp`<br>`cover-2.webp`<br>`agency-gallery-2.webp` | Yes, API matched |

### Projects

| Fixture and identifier | Current reference and HTTP status | Proposed reference | Validated source | Phase 6 fixture |
| --- | --- | --- | --- | --- |
| phase6-demo-canal-terraces `4fa3654c79fd7dcae2b98fd5` | Cover `7d7cc97d-1219-44b3-83e5-84a19578637d.png` (200) | Cover `cb04a1a4-d960-448e-82fc-f4b465d50f44.png` | `apartments.webp` | Yes, API matched |
| phase6-demo-avenue-arcade `b9fb4f8999a7047cc2482ecf` | Cover `d9b3b69b-b7c0-4c07-87e5-ee2f45c4f1fa.png` (200) | Cover `d5043b42-1a74-4b3c-8bac-adfedc946bfe.png` | `plaza.webp` | Yes, API matched |

## Non-fixture records

The fourth agency is identified by its exact public lookup name because the endpoint does not expose its ID.

| Entity | Identifier | Current reference | HTTP status | Original under local uploads | Proposed replacement | Phase 6 fixture |
| --- | --- | --- | --- | --- | --- | --- |
| Agent | `6af44c5dedb11ebfffd9fb3f` | Avatar `http://localhost:5000/api/v1/properties/images/72adab43-9c23-48a2-802e-01c7254790bd.png` | 404 | Missing | None. Recover original upload. | No |
| Agency | `Zulfi Real Estate & Builders` | Logo `http://localhost:5000/api/v1/properties/images/37be5225-8fd4-470e-bccd-bbe5a484a0fc.png` | 404 | Missing | None. Recover original upload. | No |
| Agency | `Zulfi Real Estate & Builders` | Cover `http://localhost:5000/api/v1/properties/images/dfad45b8-5b69-47f9-b447-eebb30b14bf8.png` | 404 | Missing | None. Recover original upload. | No |

## Verification

- 24 fixture details observed, 5 non-public property references inferred.
- 39 approved public PNGs were published to the configured property-image directory. The local backend and the Next.js proxy each returned PNG HTTP 200 for every applied URL.
- Public lookups of old and proposed private-evidence filenames: 404, 404, 404, 404.
- Local website requests: / 200, /properties 200, /agents 200, /agencies 200, /projects 200. The existing property image returned 200 through the Next.js proxy.
- The existing web and mobile featured sections use the shared API references. Live API fields now match the applied mapping. Android device validation remains pending. Explore by Type is untouched.
