# GEO / AEO Analysis: honksaigon.fun

Date: 2026-12-23, last changed 2026-12-24 (see "Round 3" at the end). Scope: the repo source (index.html, public/, worker/). The live site was not crawled.

Google's position is that GEO and AEO are still SEO, so every finding below is a normal SEO basic applied to AI search.

## GEO readiness score: 86/100 (was about 55)

Update, same day: the blog, gameplay screenshots and launch drafts are now in place. See "Round 2" at the end.

| Area | Weight | Before | After |
| --- | --- | --- | --- |
| Citability | 25 | 14 | 21 |
| Structural readability | 20 | 12 | 18 |
| Multi-modal | 15 | 8 | 8 |
| Authority and brand | 20 | 8 | 12 |
| Technical accessibility | 20 | 13 | 19 |

These are judgment scores, not measurements. They are from 23 December and were not given again after Round 3.

## Platform breakdown

| Platform | Score | Notes |
| --- | --- | --- |
| Google AI Overviews / AI Mode | 75 | Googlebot renders JavaScript. Before this change, `main.ts` emptied `#app`, so the rendered page had no text at all. Fixed. |
| ChatGPT Search | 80 | Reads the raw HTML (no JavaScript), plus `/index.md` and `Accept: text/markdown`. Needs brand mentions to be cited. |
| Perplexity | 75 | Same as ChatGPT. Leans on Reddit, so a Reddit launch post would help more than any page change. |

## AI crawler access

`robots.txt` has `User-agent: * / Allow: /`, so every crawler that follows robots.txt is allowed. Each one is listed separately:

| Crawler | What it controls | Status |
| --- | --- | --- |
| Googlebot | Google Search, AI Overviews, AI Mode | Allowed |
| OAI-SearchBot | Citations in ChatGPT Search | Allowed |
| Claude-SearchBot | Citations in Claude's search | Allowed |
| PerplexityBot | Perplexity search | Allowed |
| Applebot | Siri, Spotlight, Safari | Allowed |
| GPTBot | OpenAI model training | Allowed |
| ClaudeBot | Anthropic model training | Allowed |
| Google-Extended | Gemini/Vertex training and grounding (not Search) | Allowed |
| Applebot-Extended | Apple Intelligence training | Allowed |
| CCBot | Common Crawl training | Allowed |

No change needed. If you ever want to block training but stay citable, disallow GPTBot, ClaudeBot, Google-Extended, Applebot-Extended and CCBot only.

## llms.txt

Present and valid. Its summary includes the number and length of the levels, the modes, author, license and an update date. Google Search ignores llms.txt ([Google's guide to AI features](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)), so this file only matters for other AI tools.

## Brand mentions

Not checked (needs live lookups). Known profiles: GitHub repo, X @code_kartik. No Wikipedia, Reddit or YouTube presence was confirmed. **Brand mentions are the biggest gap you have left, and no code change can fix it.**

## Passage-level citability

- The first paragraph is a self-contained "Honk Saigon is..." definition of 100 words. It covers price, platform, modes and what you need to play.
- Question-shaped H2s match how people ask: "How do you play Honk Saigon?", "What levels are there?", "What modes are there besides the levels?".
- The FAQ has 13 questions. Every answer says the main thing in its first sentence and makes sense on its own, in 29 to 49 words.
- The level table (time limit, VND goal, what is special) is data you can't find anywhere else, and AI tools like citing that.

## Server-side rendering check

- Raw HTML: the full text is in the static HTML, so crawlers that skip JavaScript see it. OK.
- Rendered DOM (the root cause, now fixed): `src/main.ts` calls `root.replaceChildren()` on `#app`, which used to delete the about text. `<main class="about">` now sits outside `#app`. A headless Chrome DOM dump went from 0 matches to a match, and the canvas still renders.
- A new test assertion stops the text from being moved back inside `#app`.

## Top 5 highest-impact changes

1. Done: keep the page text in the rendered DOM so Googlebot, and with it AI Overviews, can index it.
2. Done: bring the content up to date (Night Shift, Daily Shift, garage, contacts, ride twists, chains, time bonus). It was missing everything from the last several feature merges.
3. Done: question headings and a FAQ.
4. Done: freshness signals: a visible "Last updated" `<time>`, JSON-LD `datePublished`/`dateModified`, sitemap `lastmod`.
5. To do (off-site): post on r/WebGames, r/indiegaming, r/VietNam and Show HN, and record a 30 to 60 second gameplay video for YouTube. In the Ahrefs data, YouTube mentions were the signal most linked to AI citations.

## Schema recommendations

- Done: `VideoGame` now has `datePublished`, `dateModified` and `author.sameAs` (X, GitHub).
- Done: `screenshot` lists four pictures from the game. `og.jpg` shows the name over the street.
- Optional: add a `trailer` (VideoObject) once a gameplay video exists.
- Skipped: `FAQPage` JSON-LD. Google stopped showing FAQ rich results on 7 May 2026 ([Google Search updates](https://developers.google.com/search/updates#removing-faq-rich-result)), and AI tools read the visible FAQ anyway. The test also allows only one JSON-LD block.

## Content reformatting suggestions

- Done: the about text shows four pictures from the game, each with alt text.
- Every time you ship a feature, update the about block, `public/index.md`, the `dateModified` field and the sitemap `lastmod` together. Pages that sit unchanged for 6 months or more get cited much less. `npm test` fails when a level table, a star target or a challenge in the texts no longer matches the code, or when `public/index.md` says something else than the about block.

## Round 2 (2026-12-23)

- **Blog.** Four posts in `content/blog/`, built by `npm run blog` into `public/blog/`. Each has a `BlogPosting` and `BreadcrumbList` JSON-LD block, a canonical URL, Open Graph tags, a Markdown copy, and a sitemap and `llms.txt` entry. The posts are "Why you should play Honk Saigon", "How to play Honk Saigon", "How to get 3 stars on every level" and "What is a xe om?". Every game number in them was checked against the source code. The two real-world claims (the xe om etymology and the 2007 helmet law) link to sources.
- **Gameplay screenshots.** Six real frames in `public/screenshots/`, captured with `tools/brand/screenshots.mjs`. The `VideoGame` JSON-LD now lists four of them under `screenshot`, and the homepage text shows one.
- **Off-site drafts.** `LAUNCH-POSTS.md` has drafts for Reddit, Show HN, a YouTube Short script and X. Nothing was posted.
- **Still open.** You have to post the launch drafts yourself, and only real brand mentions will move the Authority score. The blog pages do not negotiate `Accept: text/markdown`, because the Worker only runs on `/`. Each one links its Markdown copy with `<link rel="alternate">` instead.

## Round 3 (2026-12-24)

- **Why.** The game was rebuilt with ten levels, a boost, ramps and a new look, while every page still described the five-level game, with a green arrow and a pink marker that no longer exist.
- **Homepage.** `index.html` and `public/index.md` cover all ten levels, the three extra modes, the boost, ramps, perfect stops and the wishes of the passengers. The FAQ grew from 6 to 13 questions. Without JavaScript the page scrolls now. Before, the game's stylesheet kept it from scrolling.
- **Blog.** The four posts are corrected, and "All ten levels of Honk Saigon and how to beat them" is new: the time, goal, rule and challenges of each level, and how to beat it. The blog and the 404 page have the look of the game's own screens.
- **Tests.** `test/pages.test.mjs` compares every level table, star target and challenge in the texts with `src/levels.ts` and `src/goals.ts`. It also follows every link, anchor and picture on the pages.
- **Schema.** Nothing new was needed. The `VideoGame` block and the `BlogPosting` blocks have new descriptions, dates and pictures.
- **Still open.** The drafts in `LAUNCH-POSTS.md` fit the new game. Posting them, and a gameplay video, are still the steps that can move the Authority score.
