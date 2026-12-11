# 1.0 release preparation

## Build and smoke test

```sh
python3 -B build.py
python3 -B build.py --check
python3 -B build.py --web-dir dist/web
python3 -B tests/offline_browser.py
python3 -B tests/leaderboard_browser.py
python3 -B tests/release_browser.py .
```

The build requires Python 3.10 or later. Browser tests use Playwright and Chromium. GitHub Actions checks the tracked root page and its asset bundles byte for byte, enforces a 100 MiB per-bundle limit and builds the standalone game at `dist/offline/index.html`. A manual workflow run also assembles the offline game, static web build and source archive as review artifacts.

## Distribution

- The Pages workflow publishes the root web build on each push to `master`. [Play on GitHub Pages](https://muriloq.github.io/gunner-1944/).

- Offer the offline HTML in a package with [third-party notices](third-party-notices.html), the corresponding source archive and any applicable license texts. Keep the source download beside the game download. The source archive contains the original aircraft source ZIPs, converter scripts, credits and build inputs.
- Publish the root `index.html` and its `web-assets/` folder together. Use `python3 build.py --web-dir dist/web` to export just those files. Enable compression for HTML and JavaScript. Serve the entry page with revalidation and its content-hashed bundles with long-lived immutable caching.
- The public static build omits shared score submission. The localhost Python server is useful for a casual board and labels scores as self-reported. A public competitive board needs a service that verifies results.
- The cutaways remain in the release candidate. Record publication permission for the retained B-17F illustration and period handbook plates, and confirm the provenance and redistribution terms of the supplied v7 package before distributing its source archive. The package includes its own viewer and reference images beyond those used by the game. Modern gallery photographs with unconfirmed or limited release terms open at their sources. The [notices](third-party-notices.html) identify the bundled artwork and audio sources.
- Confirm the license grant for the project’s own code with its owner before publication. The third-party GPL, Creative Commons and MIT notices cover their respective materials.

## Acceptance on supported devices

Run the standalone and static builds in Chrome, Firefox and Safari on desktop, plus Safari on an iPhone and Chrome on an Android phone with a real GPU. Check the opening screen, all three dismissal inputs, voice and music, cockpit views, stage transition, context-loss recovery and History links. On a physical gamepad, check both triggers and switching stations. Profile a busy late-stage formation on mobile before deciding whether the smaller views need lower-detail aircraft. Record browser versions, device models and results for the release.
