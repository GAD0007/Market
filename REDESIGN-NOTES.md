# MarketMadeEasyAbj — Modern commerce frontend update

This package is based on the supplied Market-main.zip (commit 4d2bfa0883b94f2d1b217ae2d74a0103ddfa7eb4). It is not a replacement demo app.

## What's changed
- Compact white header, delivery-district selector linked to the existing selection state, mobile bottom navigation, quick access to search, tracking and accounts.
- Green-led, photo-forward hero, simplified copy and WhatsApp action.
- Catalogue moved ahead of the market previews; compact grid, category filtering, product detail dialog, existing add/remove handlers, full unit labels and actual merged catalog prices.
- Individual product-focused crops of all 14 default product images. These are illustrative crops from the original bundled images, not newly verified product photography. Firestore custom images are still supported. Replace with merchant photographs when available.
- Compact market previews and truthful availability labels; an actual Firestore live session can open its real existing call flow, default showcase channels lead to the stall-check/video page instead of pretending to be a live feed.
- Restyled existing custom list, checkout, login, coverage and supporting storefront pages. Original payment requirements remain unchanged: signed-in customer for OPay, custom items require confirmed pricing; WhatsApp remains available. Guest online payment and handwritten-list upload were not added because the current backend does not support them.
- Existing testimonials retained from the supplied application; their authenticity was not independently verified.

## Run and deploy
Use Node 24+ (as required by the original README), the original Firebase/Vercel environment variables, and the existing package lockfile. `npm ci`, `npm run lint`, `npm run build`, and `npm run dev`.

Do not overwrite your deployed environment variables with `.env.example`. Keep your existing Firebase security rules, payment callback URL, and Vercel environment. Deploy to a separate preview branch first. Verify login, order creation, OPay, receipt confirmation, shopper calls, saved lists, admin updates, and layout at 360/390/430/768/1024/1440/1920 widths before production.

## Validation and limitations
All TypeScript/TSX files were parsed successfully using the installed TypeScript parser. Full type checking, Vite production build and live browser testing were blocked: the environment cannot reach npm registry, dependencies are not cached, and the required Firebase deployment variables are not included. No claim of production-readiness or pixel-verified preview is made. No external services were contacted using credentials, and the repository was not pushed or deployed.

API, server, Firestore rules/indexes, Firebase setup, Vercel config and dependency manifests were preserved byte-for-byte. See original README for service configuration.
