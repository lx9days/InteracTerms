# InteracTerms

Explore 8,535 vocabulary usages from 327 indexed PDFs (8,359 main entries and 176 grouped expressions), 23 ambiguity cases and 37 underspecified expressions. The two case collections preserve their recorded interpretations and limitations. A missing component in a name can still be explained in the paper.

The former classification column now contains an expandable action/feedback template. The filter selects template review status; original evidence review status remains separate. Previous classifications are retained in the detail panel. The 2026-12-02 pass migrates existing paper reviews for all entries and adds source-specific mechanism judgments to 25 entries. The remaining 8,510 model assignments are explicitly pending. `template-contexts.json` retains the full context records and provenance. The source snapshot, template schema, coverage checks and 16 discussion groups are in `../research-output/template-review-2026-12-02/`. This snapshot migration does not silently reclassify new upstream records; regenerate and reconcile templates when upstream review content changes.

Usages with included PDFs appear first. Open one to read the indexed page immediately, or select **Included PDFs only** to filter the table. The [included papers](pdfs/README.md) retain their original author credits and license notices. Other entries link to the publisher and accept a matching local PDF. Local files stay in the browser for this session. Comparison panels open the recorded source and page for each side. The reader loads precomputed highlights by paper.

Review notes are saved in this browser profile. Export notes downloads a JSON backup. Clearing site storage removes saved notes.

## Build and preview

With Node.js 22, run `npm ci --ignore-scripts` and `npm run build`. Serve the resulting dist directory using a static web server on localhost or HTTPS. GitHub Actions builds and deploys main to GitHub Pages.
