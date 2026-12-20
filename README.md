# Pageora

An offline-capable PDF library built with React, TypeScript and Vite. Imported PDFs, notes, progress, favorites and collections stay in the current browser profile. No server-side code, credentials or paid APIs are required.

## Getting started

Use Node.js 22.13+ or a newer supported LTS version with npm.

```sh
npm ci
npm run dev
```

Open the URL Vite prints. Drag one or more PDFs onto the library or use **Add PDFs**. The initial shelf includes twelve removable editions of classic novels. Only reading activity generates progress and history. Book options are under the three dots by each title.

## Reading

- Click or drag an outer page edge, swipe on a touch screen or use the arrow keys. A spread starts with the cover alone. Click a page in a spread to make it the target for bookmarks and rotation.
- Type a page number and press Enter. The left panel offers lazy thumbnails, embedded outlines and bookmarks. The search button scans text progressively. Choose a matching page to visit it.
- Use the wheel or pinch to zoom. Drag with the hand tool to pan. Fit width keeps normal wheel scrolling available. Use Ctrl and wheel to zoom in that mode.
- Select text for markup or a dictionary definition. Select a color from the toolbar. Click with the sticky note tool to start a note, drag its pin to move it and click the pin to edit. Erasing removes the intersected annotation. The right panel lists annotations and provides navigation and deletion.
- Choose **Rotate pages** for the current page, a range such as `1, 3-5, 8`, or the whole book. Resetting a correction keeps the original orientation on those pages, including on subsequent visits.
- Open **Appearance** for lighting, paper, desk backgrounds, animation speed, sounds, automatic orientation, auto-hide and margin cropping. Simple 2D mode disables turns and book shadows. Smaller screens default to one page. Swipe the horizontal tool strip for additional controls.
- Default keyboard shortcuts are **B** for bookmarks, **F** for focus, **R** for rotation and **/** for search. Change them in library settings. Use **Ctrl/Cmd+Z** to undo and add **Shift** to redo.
- Reading time pauses when hidden or after three minutes without interaction. Remaining time starts at an estimated 65 seconds per page and adapts after three turns.

## Production and offline use

```sh
npm run build
npm run preview
```

Publish the contents of **dist** at the root of a static HTTPS origin. The repository includes Netlify and Vercel configuration. For a Git-based deployment, choose the project root, run `npm run build` and publish `dist`. You can also drop the entire built folder onto a static host. Opening index.html directly from disk will not start the app.

Use a dedicated origin for the library. The build derives `dist/_headers` for Cloudflare Pages and Netlify from `vercel.json`. Include that file when publishing. On other hosts, configure the same response headers on the server. The HTML fallback cannot enforce framing restrictions. The policy allows same-origin scripts, workers and connections, WebAssembly for PDF and OCR processing, and inline styles for the reader. Check the homepage response headers and offline reload after deployment.

The production service worker preloads the interface, twelve PDFs, fonts, dictionary, PDF.js worker and Tesseract orientation model. Allow about 35 MB for initial caching. Check **Settings → Available offline** before disconnecting. Offline support is active on HTTPS and localhost in production builds. The development server intentionally skips service worker registration. Each origin, including each port, has a separate library.

## Privacy and recovery

- IndexedDB holds imported file blobs separately from book metadata, annotations and daily reading totals. Lightweight preferences use localStorage. All app resources are served from the same origin. Speech is limited to voices the browser reports as local. No analytics or PDF upload endpoint is included.
- **Settings → Export backup** saves a ZIP with the library, original imports, annotations, progress, preferences and history. Built-in titles use references to their bundled editions. **Import backup** replaces the current library after confirmation. Only restore backups you trust. The ZIP, titles, notes, selected passages and reading history are unencrypted. Password-protected PDFs retain their original encryption. Pageora does not save passwords.
- Protected PDFs have a generic cover. If a previous version saved a first-page preview, unlocking the document once replaces that preview in the library. Old ZIPs may still contain previews. New backups omit imported previews. Restore regenerates covers from unlocked PDFs and checks password-protected page counts on the next unlock.
- This version reads v1 and v2 backups and writes v2. Use this build or a compatible newer version to restore a new backup. The in-memory backup limits are 512 MiB for the ZIP and its expanded contents, 32 MiB for metadata, 10,000 imported PDFs and 100,000 pages per book. Keep original files separately, especially for larger libraries. Low-memory devices may run out of space below these limits.
- Storage estimates are approximate. Private browsing, site-data clearing or quota pressure may erase books. Save backups regularly, especially before changing host. **Clear local data** erases the library, history and preferences, leaving the offline application files cached.
- **Export** in the reader creates a JSON annotation file or an annotated PDF copy. Drawings and text marks become page graphics. Sticky notes are PDF comments, whose appearance varies by viewer. A password-protected document requires explicit confirmation to create an unprotected rasterized copy. The stored source PDF remains unchanged.

## Implementation and limits

- PDF.js runs parsing in a worker. Only the current spread is mounted. Nearby page handles are prefetched and thumbnails use IntersectionObserver. A custom canvas renderer projects narrow strips of a turning page with varying angles, depth and shadows. No WebGL context is needed. Marks use normalized page coordinates shared by rotation, cropping, zoom and export.
- Orientation runs on viewed imports. The reader weights PDF text baselines and uses Tesseract OSD on image-heavy pages without usable text. Low-confidence or sparse pages can need manual correction. Cropping trims symmetric white margins and blank detection is a visual estimate.
- Scans need an existing text layer for search, selection, speech and word lookup. Orientation detection does not transcribe a scanned book. The dictionary provides historical English definitions and has limited coverage of modern words. Speech and full-screen availability depend on the browser and device.
- Large files still need memory for the PDF bytes. Full-library ZIP creation, restoration and exporting protected PDFs can require substantially more memory than reading. Backup and annotation export are local operations.

## Tests

Build first. Playwright uses an installed Windows Chrome at the standard path if available. Else install its Chromium runtime.

```sh
npm run build
npx playwright install chromium
npm test
```

The suite starts its own preview server on port 5297. It covers real PDF rendering, text and image orientation, selection geometry, drawing, sticky notes, undo/redo, annotated export, storage round trips, offline reload, large-book navigation, password handling, corner dragging, keyboard shortcuts and emulated mobile gestures. Security regression checks cover response headers online and offline, rejected backups, rollback on storage failure and protected PDF privacy across export and restore.

## Assets and sources

The static editions in `public/books` were typeset with PDFKit from the Project Gutenberg plain-text editions of [The Great Gatsby](https://www.gutenberg.org/ebooks/64317), [Pride and Prejudice](https://www.gutenberg.org/ebooks/1342), [Moby Dick](https://www.gutenberg.org/ebooks/2701), [The Secret Garden](https://www.gutenberg.org/ebooks/17396), [The Time Machine](https://www.gutenberg.org/ebooks/35) and [The Adventures of Sherlock Holmes](https://www.gutenberg.org/ebooks/1661). The text preparation script omits front matter and illustration markers. [Artwork prompts and file locations](ARTWORK.md) document the cover sources, generated landscape and desktop texture.

The second set includes [Alice’s Adventures in Wonderland](https://www.gutenberg.org/ebooks/11), [Dracula](https://www.gutenberg.org/ebooks/345), [Treasure Island](https://www.gutenberg.org/ebooks/120), [The Wonderful Wizard of Oz](https://www.gutenberg.org/ebooks/55), [The Picture of Dorian Gray](https://www.gutenberg.org/ebooks/174) and [Anne of Green Gables](https://www.gutenberg.org/ebooks/45). Project Gutenberg lists these texts as public domain in the United States. Check local copyright terms before distributing them elsewhere. Existing libraries that retain any of the first six titles receive the second set once. Cleared libraries and removed titles stay removed.

The offline definitions are extracted from [Webster’s Unabridged Dictionary](https://www.gutenberg.org/ebooks/29765). To regenerate the compressed index, save that edition’s UTF-8 plain text to `work/webster.txt` and run `node tools/dictionary.mjs`. Optional book regeneration uses `tools/books.mjs` with the original numbered text files in `work` and the existing cover JPEGs in `public/books`. The ready-built assets are included, so normal installation needs no content downloads. Third-party package notices are generated at `public/notices.txt` during the production build.

