# Barlow (self-hosted)

Barlow by Jeremy Tribby, licensed under the SIL Open Font License 1.1 (`OFL.txt`, copied byte-for-byte from
google/fonts `ofl/barlow/OFL.txt`; Copyright 2017 The Barlow Project Authors, https://github.com/jpt/barlow).
No Reserved Font Name is declared, and these files are used unmodified.

## What `size-adjust: 104%` is

Barlow's letters are a little smaller than Inter/Manrope's at the same pixel size. `size-adjust` (set once in each
`@font-face` block in `css/fonts.css`) scales ONLY Barlow — buttons, inputs and everything else included, icons and
emoji untouched — so capitals and digits come out within 1% of the height they had before (owner decision D1-B,
docs/barlow/PLAN.md). The number lives in all 18 blocks AND in `SIZE_ADJUST` in `test/fonts.test.js`; change them
together, and re-compare screenshots first because it resizes every word in the app. Safari before 17 ignores it
(text is then ~4% smaller than intended — harmless).

## Where the font is wired

- `css/fonts.css` — the 18 `@font-face` blocks (pure `@font-face`; no BOM; linked BEFORE `styles.css` in all three HTML files).
- `css/styles.css` — `--font-sans` (use this in new code); `--font-body` / `--font-headline` are legacy aliases of the same font.
- The three HTML files — Tailwind's `font-headline` / `font-body` both resolve to `var(--font-sans)`; three `preload` links (latin 400/600/700).
- `sw.js` — precaches `css/fonts.css` + the latin and vietnamese files; serves `/fonts/` cache-first.

## How these files were obtained

- CSS: `https://fonts.googleapis.com/css2?family=Barlow:wght@300;400;500;600;700;800&display=swap`
- Fetched with an **iPad Safari user agent** (`Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1`)
  so Google serves the **unhinted** files (~181 KB for all 18 vs roughly 270 KB hinted; hinting is useless on iOS/Android).
- Date: 2026-12-09 (font version 1.408, gstatic path v13). Each woff2 was downloaded into a scratch folder and checked
  (`wOF2` header, declared length = file size, weight class matches the name, Barlow copyright, and — for the latin files —
  a `tnum` feature in GSUB) before being copied here.
- `test/fonts.test.js` re-runs those checks, so a corrupted, truncated or swapped file fails the test suite.

## To refresh or replace a font file

1. Download the new file(s) into a scratch folder with the same user agent; do NOT run or edit them.
2. Give each changed file a **NEW filename** (e.g. `barlow-latin-400-v2.woff2`) — never overwrite one in place. The service
   worker serves fonts cache-first and its install step can pick up a stale HTTP-cached copy (Pages caches 10 min), so a
   same-named file could stay pinned on a device. Update `css/fonts.css`, the HTML preloads, the `sw.js` PRECACHE list,
   `fileName()` in `test/fonts.test.js` and the Bytes / SHA-256 / Source columns below, and delete the old file.
3. Run `node --test-force-exit --test test/fonts.test.js test/sw-fonts.test.js` — it re-checks length, weight, copyright,
   `tnum`, the hashes and the wiring.
4. Bump the version trio (`js/app/config.js`, `version.json`, `sw.js` CACHE_NAME) so devices pick the change up, deploy after
   closing, and wait ~10 minutes (GitHub Pages caches for 10 min) before tapping Update on a device.

## Files

| File | Bytes | SHA-256 | Source |
|---|---|---|---|
| `barlow-latin-300.woff2` | 15568 | `13717d5594b6e729cff8be73b468d332afa6015dbd9ce79464bbca245eb26a9a` | https://fonts.gstatic.com/s/barlow/v13/7cHqv4kjgoGqM7E3p-ks51ostz0rdg.woff2 |
| `barlow-latin-400.woff2` | 15656 | `7a686e76312866b7d506c103e51a829d4c96a0b4576835128d3b7b53801c095a` | https://fonts.gstatic.com/s/barlow/v13/7cHpv4kjgoGqM7E_DMs5ynghnQ.woff2 |
| `barlow-latin-500.woff2` | 15640 | `80e7dc5605dd451bb9b092d7f46704f08bf39d2866cb981aa8caddc016716aed` | https://fonts.gstatic.com/s/barlow/v13/7cHqv4kjgoGqM7E3_-gs51ostz0rdg.woff2 |
| `barlow-latin-600.woff2` | 15832 | `488b58098126c00b8fa77f4d58b0a4bc982e81e4c83323c1a73d9f1a67c15971` | https://fonts.gstatic.com/s/barlow/v13/7cHqv4kjgoGqM7E30-8s51ostz0rdg.woff2 |
| `barlow-latin-700.woff2` | 15744 | `98aa8b5c2582107d73a6f1254f08b152b0c037ae5626a902dd44af8c781e0e6d` | https://fonts.gstatic.com/s/barlow/v13/7cHqv4kjgoGqM7E3t-4s51ostz0rdg.woff2 |
| `barlow-latin-800.woff2` | 15652 | `621caf4a8ff40e97b7b6f8571cfb9dbe7062c2c4fff9d341297834bba0df3e41` | https://fonts.gstatic.com/s/barlow/v13/7cHqv4kjgoGqM7E3q-0s51ostz0rdg.woff2 |
| `barlow-latin-ext-300.woff2` | 9620 | `d9a34b35abd6d3f5f30bc2cd0b48acdba78e07d30f33b850a6b70d14a79d4640` | https://fonts.gstatic.com/s/barlow/v13/7cHqv4kjgoGqM7E3p-ks6Vostz0rdom9.woff2 |
| `barlow-latin-ext-400.woff2` | 9632 | `bac411df68fa3d93ee4b12309c4df075c791d0390b536ca8d803890f889b76b4` | https://fonts.gstatic.com/s/barlow/v13/7cHpv4kjgoGqM7E_Ass5ynghnQci.woff2 |
| `barlow-latin-ext-500.woff2` | 9712 | `7985f1abf1d07b81181090dffaa1f7c3dde03eaa524d41e5bebd39ea5d3090de` | https://fonts.gstatic.com/s/barlow/v13/7cHqv4kjgoGqM7E3_-gs6Vostz0rdom9.woff2 |
| `barlow-latin-ext-600.woff2` | 9888 | `67dfa555a72fdd7506b4e9a97e2b0307b6b15e3d689ef4c372ef47a0597d94db` | https://fonts.gstatic.com/s/barlow/v13/7cHqv4kjgoGqM7E30-8s6Vostz0rdom9.woff2 |
| `barlow-latin-ext-700.woff2` | 9888 | `2b0e32435d0c87bc0d68f2522c6a7dceb8a2ac9cd0f8d9df7e5c162f778416c4` | https://fonts.gstatic.com/s/barlow/v13/7cHqv4kjgoGqM7E3t-4s6Vostz0rdom9.woff2 |
| `barlow-latin-ext-800.woff2` | 9784 | `a28a4c8343ba18a61270d2141dfaba3876eac448c18c8f08be345828aab84935` | https://fonts.gstatic.com/s/barlow/v13/7cHqv4kjgoGqM7E3q-0s6Vostz0rdom9.woff2 |
| `barlow-vietnamese-300.woff2` | 4636 | `027d2a375807ebb882d467affcdd59b801c45f210b5e376ec3aa0825f2727d0a` | https://fonts.gstatic.com/s/barlow/v13/7cHqv4kjgoGqM7E3p-ks6Fostz0rdom9.woff2 |
| `barlow-vietnamese-400.woff2` | 4624 | `3dd62fbbcd748024be8d57b0d9d72c0d38b07b35024daad7f108c4f348c34fdc` | https://fonts.gstatic.com/s/barlow/v13/7cHpv4kjgoGqM7E_A8s5ynghnQci.woff2 |
| `barlow-vietnamese-500.woff2` | 4764 | `2e9076077ee0824f953a795d32ba020651bf1b55d8d981b1b94c12fa03a95d8b` | https://fonts.gstatic.com/s/barlow/v13/7cHqv4kjgoGqM7E3_-gs6Fostz0rdom9.woff2 |
| `barlow-vietnamese-600.woff2` | 4800 | `95da6188105a522bc7a736fac7869b531eaedd9e1ed7efaa318547c87cdaba09` | https://fonts.gstatic.com/s/barlow/v13/7cHqv4kjgoGqM7E30-8s6Fostz0rdom9.woff2 |
| `barlow-vietnamese-700.woff2` | 4796 | `892f58db77d3cf09ac112950ed83544d73b6bb1e1b528958eeef38980c1404ef` | https://fonts.gstatic.com/s/barlow/v13/7cHqv4kjgoGqM7E3t-4s6Fostz0rdom9.woff2 |
| `barlow-vietnamese-800.woff2` | 4772 | `4c58cff0c465863f5fa836b2ea0cf9b92daaa39fd27a1c27b064a3135c82a589` | https://fonts.gstatic.com/s/barlow/v13/7cHqv4kjgoGqM7E3q-0s6Fostz0rdom9.woff2 |

Subsets: `latin` (basic Latin + punctuation + digits), `latin-ext`, `vietnamese` (needed for Vietnamese
names: precomposed letters and the combining marks U+0300/0301). The browser downloads only the subsets/weights a page
actually uses (`unicode-range`). The service worker precaches latin + vietnamese (`sw.js`).

## What this does NOT fix (be honest in release notes)

Only the lettering is self-hosted. These are still loaded from the internet on every page, and the service worker
ignores cross-origin requests, so they are not available offline: the **Tailwind CDN script** (`cdn.tailwindcss.com` —
without it every utility class is lost and the layout breaks), and the **Material Symbols icon font** (CSS from
`fonts.googleapis.com` + the font file from `fonts.gstatic.com` — offline, icons show as their ligature words).
Google therefore still sees every page load. The printed price menu / App Guide window loads its own Jost + Cormorant
fonts from Google and is unchanged by this release.

---

## Plus Jakarta Sans (check-in workbench only)

A **second** self-hosted family, used *only* by the front-desk check-in workbench and its pop-ups
(`.muse-modal-typography` in `css/styles.css`). The rest of the app stays Barlow. @font-face blocks live in
`css/fonts.css` after Barlow's; the licence ships as `fonts/OFL-PlusJakartaSans.txt`.

**Variable font — one file per subset.** Plus Jakarta Sans is a variable font: Google serves the **same** woff2 for
every weight in a subset (identical bytes for 400…800), so each subset is a single `@font-face` with a `font-weight: 400 800`
range, not one file per weight. Three files total (latin, latin-ext, vietnamese). The service worker precaches latin +
vietnamese; latin-ext is served cache-first on first use (`sw.js`).

- CSS: `https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap`
- Fetched with the same **iPad Safari user agent** (unhinted files); date 2026-12-16, gstatic path **v12**. Each file was checked
  (`wOF2` header, declared length = file size, `fvar` table present → really variable, Plus Jakarta Sans copyright) before
  being copied here. `test/fonts.test.js` re-runs those checks.
- To refresh: same rule as Barlow above — new filename, never overwrite; update `css/fonts.css`, the `sw.js` PRECACHE list,
  `pjsFile()` in `test/fonts.test.js`, and the rows below.

| File | Bytes | SHA-256 | Source |
|---|---|---|---|
| `plusjakartasans-latin.woff2` | 27272 | `cd8db90cd950e26bc8761f65d323588bd5cd112d326d6d322bc7c8ea86771215` | https://fonts.gstatic.com/s/plusjakartasans/v12/LDIoaomQNQcsA88c7O9yZ4KMCoOg4Ko20yygg_vb.woff2 |
| `plusjakartasans-latin-ext.woff2` | 21688 | `0303e02b53b0298fb26a0193941a2e8754f0f9a9fce50d90b178d8da3424873f` | https://fonts.gstatic.com/s/plusjakartasans/v12/LDIoaomQNQcsA88c7O9yZ4KMCoOg4Ko40yygg_vbd-E.woff2 |
| `plusjakartasans-vietnamese.woff2` | 8292 | `5c913fc1b1f86f4b475e5df45a796aa480d1f7f0891ed6f1a5991d6d1be887c3` | https://fonts.gstatic.com/s/plusjakartasans/v12/LDIoaomQNQcsA88c7O9yZ4KMCoOg4Ko50yygg_vbd-E.woff2 |
