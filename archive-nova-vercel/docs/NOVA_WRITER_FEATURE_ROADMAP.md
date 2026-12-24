# Writer upgrade — product comparison and roadmap

Gabriel asked to compare our editor with document and fiction-writing tools, and especially allow insertion and positioning of images.

## Baseline (source audit)
Existing: rich text, fonts, sizes, headings, colors, highlighting, tables, page breaks, indent/alignment, find/replace, keyboard operations, local and cloud drafts, revisions/snapshots, chapter order, import, word goals, story assets/notes, beta feedback, publication/scheduling. Export currently renders mainly plain text into TXT/DOCX/PDF/EPUB; image import was intentionally discarded by the secure importer. Current editor schema has no image node and sanitizer originally removed images.

## References and concrete gaps
- [Microsoft Word: picture placement](https://support.microsoft.com/en-us/word/wrap-text-and-move-pictures-in-word) — resize, text flow, alignment, page or margin anchoring.
- [Google Docs: image options](https://support.google.com/docs/answer/97447) — drag, resize, wrap and break text; fixed page positioning is available in paged layouts, not pageless docs.
- [Scrivener: writing project tools](https://www.literatureandlatte.com/scrivener/overview) and [binder/corkboard/outliner](https://www.literatureandlatte.com/blog/integrating-scrivener-s-binder-corkboard-and-outliner) — chapter planning, synopses, movable scene cards, targets and research.
- [Tiptap image extension docs](https://tiptap.dev/docs/editor/extensions/nodes/image) — image schema and resize integration, but uploads require our own storage workflow.

## Priorities
1. Insert local image files (authenticated owner), compress to limited raster size, private draft storage, authorized access in published work, alternate text and captions. Never hotlink arbitrary external images.
2. Click image to select, set width, align left/center/right, flow text around left/right, reorder within document; mobile collapses wrapped images to fit. Use responsive relative width, not arbitrary pixel positioning on a fixed canvas.
3. Follow up image-aware export (DOCX/PDF/EPUB), optional image import, offline explicit public copies; validate collaboration and deleted/hidden work behavior. These are not equivalent to a working image node and must be tested separately.
4. Scene board/corkboard using chapter synopses and reorder, outline and navigation by headings, chapter templates, character/location research cards, timeline, distraction-free writing and keyboard shortcuts.
5. Author editing tools (spelling/dictionary, writing style metrics, comments/change tracking and search across manuscript), page preview and export formatting.
6. Later: paged layout, fixed-position images, layering and advanced crop. Do not introduce fixed overlays into reading views before mobile compatibility is proven.
No paid service. Stage new image capability behind a flag until free storage quota, private permissions, editor/reader tests and actual QA are verified. Preserve all existing manuscripts and original style.
