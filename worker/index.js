import { api } from './api.js';

/** Serves honksaigon.fun: the leaderboard API, HTML or Markdown on the homepage, and real 404s for unknown paths. */
const MARKDOWN = 'text/markdown';
const HTML = 'text/html';
const OFFERED = [HTML, MARKDOWN];

const NOT_FOUND_MARKDOWN = `# 404 Not Found

There is no page at this address on honksaigon.fun. Honk Saigon is a browser game. The game is on the homepage and guides are on the blog.

- Homepage: https://honksaigon.fun/
- Blog: https://honksaigon.fun/blog/
- Markdown overview: https://honksaigon.fun/index.md
- Site summary for AI agents: https://honksaigon.fun/llms.txt
- Sitemap: https://honksaigon.fun/sitemap.xml
`;

const NOT_FOUND_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Page not found | Honk Saigon</title>
<meta name="theme-color" content="#14100c" />
<link rel="icon" href="/favicon.ico" sizes="48x48" />
<link rel="icon" href="/favicon.svg" type="image/svg+xml" />
<link rel="stylesheet" href="/blog/blog.css" />
</head>
<body>
<header class="site-header">
<a class="brand" href="/"><img src="/favicon.svg" width="32" height="32" alt="" />Honk Saigon</a>
<nav class="site-nav" aria-label="Site"><a href="/blog/">Blog</a></nav>
</header>
<main class="index-header">
<p class="kicker">404 Not Found</p>
<h1>This street is not on the map</h1>
<p class="dek">There is no page at this address on honksaigon.fun. Honk Saigon is a browser game about driving a motorbike taxi. The game is on the homepage, and the guides are on the blog.</p>
<p><a class="button" href="/">Play Honk Saigon</a></p>
<p class="byline"><a href="/blog/">Blog</a> <a href="/index.md">Markdown overview</a> <a href="/llms.txt">llms.txt</a> <a href="/sitemap.xml">Sitemap</a></p>
</main>
</body>
</html>
`;

/** Returns the offered media type the Accept header prefers (RFC 9110), HTML when absent, or null when nothing is acceptable. */
export function negotiate(accept) {
  if (!accept || !accept.trim()) return HTML;
  const ranges = accept.split(',').map((part, order) => {
    const [type, ...params] = part.split(';').map((s) => s.trim().toLowerCase());
    const q = params.find((p) => p.startsWith('q='));
    const weight = q ? Number(q.slice(2)) : 1;
    return { type, q: Number.isFinite(weight) ? weight : 0, order };
  });
  const scored = OFFERED.map((offer, rank) => {
    const [major] = offer.split('/');
    const match = [offer, `${major}/*`, '*/*']
      .map((type, i) => ({ range: ranges.find((r) => r.type === type), specificity: 2 - i }))
      .find((m) => m.range);
    return match && { offer, q: match.range.q, specificity: match.specificity, order: match.range.order, rank };
  }).filter((s) => s && s.q > 0);
  scored.sort((a, b) => b.q - a.q || b.specificity - a.specificity || a.order - b.order || a.rank - b.rank);
  return scored[0]?.offer ?? null;
}

function withHeaders(response, headers) {
  const out = new Response(response.body, response);
  for (const [name, value] of Object.entries(headers)) out.headers.set(name, value);
  return out;
}

function text(body, status, type, method) {
  return new Response(method === 'HEAD' ? null : body, {
    status,
    headers: { 'Content-Type': `${type}; charset=utf-8`, Vary: 'Accept', 'Cache-Control': 'no-store' },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/')) return api(request, env, url);
    const type = negotiate(request.headers.get('Accept'));
    if (url.pathname === '/') {
      if (!type) return text(`Not Acceptable. Available representations: ${OFFERED.join(', ')}\n`, 406, 'text/plain', request.method);
      if (type === HTML) return withHeaders(await env.ASSETS.fetch(request), { Vary: 'Accept' });
      const markdown = await env.ASSETS.fetch(new Request(new URL('/index.md', url), request));
      return withHeaders(markdown, { 'Content-Type': `${MARKDOWN}; charset=utf-8`, Vary: 'Accept' });
    }
    return type === MARKDOWN
      ? text(NOT_FOUND_MARKDOWN, 404, MARKDOWN, request.method)
      : text(NOT_FOUND_HTML, 404, HTML, request.method);
  },
};
