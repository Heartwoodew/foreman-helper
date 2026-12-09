# Foreman Field Helper

A mobile-first field aide for Alex Daly, industrial development foreman, Civcorp, Yatala. It covers South East Queensland warehouse pads and their services: dewatering, acid sulfate soils, stormwater pipes and pits, QA records, and traffic on a live site.

The notes come from the December 2026 crash course. Calculators, checklists and logs were added for the phone. It is not a specification. If a number disagrees with the project spec or the ITP, use those.

Records stay on this phone until you sign in. An optional account syncs logs, checklists, diary, quiz scores, settings, hours and the weather place to that account. Photos small enough to fit are included. Without an account, or without signal, the phone still works on its own. Signing out clears that account’s copy from the phone. The home-page forecast sends a location to Open-Meteo when there is signal, then keeps the last forecast on the phone.

## Run it locally

```bash
npm install
npm test
npm run dev
```

`npm test` checks every calculator against a hand-worked example. The same checks are on the **Worked examples** page in the app.

Production files are static:

```bash
npm run build
npm run preview
```

Open the built site through a local server. A service worker will not install from a `file://` address.

## Form reading

A prestart or costing photo is read with Firebase AI Logic. App Check is on for that API. The phone build needs a reCAPTCHA Enterprise site key. Set the GitHub Actions repository variable `RECAPTCHA_ENTERPRISE_SITE_KEY` (it is public, so it is a variable, not a secret). The Pages workflow passes it as `VITE_RECAPTCHA_ENTERPRISE_SITE_KEY`. You can instead paste the same key into `RECAPTCHA_ENTERPRISE_SITE_KEY` in `src/lib/appcheck.config.ts`. If neither is set, App Check is skipped and form reading stays off while the rest of the app works.

The Windows app cannot run reCAPTCHA from its `tauri://` origin. Its build uses a debug token. See the desktop README.

## GitHub Pages

The site uses relative asset paths, so it works on a user site or a project site.

This copy lives in `src-app` of [Heartwoodew/foreman-helper](https://github.com/Heartwoodew/foreman-helper). The live site is the built files at the repository root:

https://heartwoodew.github.io/foreman-helper/

Pages uses **Deploy from a branch**, branch **main**, folder **/ (root)**, with a `.nojekyll` file. That is the same built-in `pages-build-deployment` setup as fardriver-dash. The workflow in `.github/workflows/pages.yml` is kept with the source and is not the deployment for this repository, because it is not at the repository root.

To publish a new build, run `npm run build` here and copy the contents of `dist` to the repository root. Leave `.nojekyll` in place.

The first visit needs a signal so the app and the service worker can be stored. After that, add it to the home screen and it opens with no signal.

- iPhone: Share, then **Add to Home Screen**.
- Android: the browser menu, then **Install app** or **Add to Home screen**.

Open the installed icon once after an update, while you have signal, so the new version can replace the stored one.

## What’s in the app

- Quick-reference cards for the five topics, a glossary, and search.
- Calculators: pipe grade and inverts, trench and backfill, cut and fill, ASS lime dosing, an indicative dewatering estimate, compaction and moisture, truck cycles, and concrete for pits and headwalls. Each one shows the formula and the units.
- Logs you can tick, date, note and photograph: prestart, dewatering and water quality, ASS treatment, pipe lots, compaction tests, traffic inspection, and a daily diary. Each log exports to CSV and to a print view. Use the phone’s print dialog and choose Save as PDF.
- A full backup and restore as one JSON file.
- Quiz flashcards and multiple choice, with a score and weak topics.
- First-week checklist, hold-point reminders, a toolbox-talk picker, a units converter, and a plant and crew hours tally.
- A five-day forecast on the home page, from the phone’s location or a suburb search. Wet days and high-wind days are flagged as indicative.
- An optional account (email or Google) with sync for one person’s records. The phone still works signed out.
- Light theme for the sun, and a dark option. Large tap targets and a bottom tab bar.

## Rules of thumb

Trench widths, a 1.2 × DN outside diameter, bulking, backfill import, dewatering seepage bands, and a 5% concrete waste allowance are rules of thumb. The app says so on the screen. Lime dosing uses the published Queensland Soil Management Guidelines factors (30.59, 1.02, 623.7, safety factor 1.5) and still has to follow the ASS management plan.
