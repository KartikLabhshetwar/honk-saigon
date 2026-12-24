/** Builds the Honk Saigon blog and the privacy page from content/ into public/, plus the sitemap and llms.txt. */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = 'https://honksaigon.fun';
const AUTHOR = {
  '@type': 'Person',
  name: 'Kartik Labhshetwar',
  url: 'https://x.com/code_kartik',
  sameAs: ['https://x.com/code_kartik', 'https://github.com/KartikLabhshetwar'],
};
const REPO = 'https://github.com/KartikLabhshetwar/honk-saigon';
const WORDS_PER_MINUTE = 220;
const REQUIRED_KEYS = ['title', 'description', 'published', 'image', 'imageAlt'];
const KNOWN_KEYS = [...REQUIRED_KEYS, 'updated'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const BLOG_TITLE = 'Honk Saigon Blog: guides, tips and Saigon street culture';
const BLOG_DESCRIPTION = 'Guides, tips and Saigon street culture from the seat of a motorbike taxi, by the maker of Honk Saigon, a free browser game.';
const BLOG_INTRO = 'Guides for new riders, tips for chasing three stars, and notes on the Saigon street life the game is built from. Written by the person who makes Honk Saigon.';
const OLD_LLMS_SENTENCE = 'The whole game is one page at https://honksaigon.fun/.';
const NEW_LLMS_SENTENCE = 'The game is the homepage at https://honksaigon.fun/, and a blog with guides and tips lives at https://honksaigon.fun/blog/.';

/** Escapes text for safe use in HTML text and attribute values. */
export function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function slugify(text) {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[`*_[\]()!]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function isInternal(href) {
  return href.startsWith('/') || href.startsWith('#') || href.startsWith(SITE);
}

function sizeAttrs(size) {
  return size ? ` width="${size.width}" height="${size.height}"` : '';
}

function renderInline(text, sizes) {
  const stash = [];
  const keep = (html) => `\u0000${stash.push(html) - 1}\u0000`;
  const out = text
    .replace(/`([^`]+)`/g, (_, code) => keep(`<code>${escapeHtml(code)}</code>`))
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, src) => keep(`<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}"${sizeAttrs(sizes[src])} loading="lazy">`))
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) =>
      keep(`<a href="${escapeHtml(href)}"${isInternal(href) ? '' : ' rel="noopener"'}>`) + label + keep('</a>'));
  return escapeHtml(out)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/\u0000(\d+)\u0000/g, (_, i) => stash[i]);
}

function splitRow(line) {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim());
}

const TABLE_SEPARATOR = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/;
const LIST_ITEM = { ul: /^\s*-\s+(.*)$/, ol: /^\s*\d+\.\s+(.*)$/ };
const LONE_IMAGE = /^!\[([^\]]*)\]\(([^)\s]+)\)$/;

/** Renders the blog's Markdown subset to HTML, sizing images found in sizes (src to { width, height }). */
export function renderMarkdown(markdown, sizes = {}) {
  const lines = markdown.replace(/\r\n?/g, '\n').replace(/\u0000/g, '').split('\n');
  const ids = new Map();
  const uniqueId = (text) => {
    const base = slugify(text) || 'section';
    const n = (ids.get(base) ?? 0) + 1;
    ids.set(base, n);
    return n === 1 ? base : `${base}-${n}`;
  };
  const html = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    const heading = /^(#{2,3})\s+(.+?)\s*#*$/.exec(trimmed);
    const listType = Object.keys(LIST_ITEM).find((type) => LIST_ITEM[type].test(line));
    if (!trimmed) {
      i++;
    } else if (heading) {
      const level = heading[1].length;
      html.push(`<h${level} id="${uniqueId(heading[2])}">${renderInline(heading[2], sizes)}</h${level}>`);
      i++;
    } else if (LONE_IMAGE.test(trimmed)) {
      const [, alt, src] = LONE_IMAGE.exec(trimmed);
      html.push(`<figure><img loading="lazy" src="${escapeHtml(src)}" alt="${escapeHtml(alt)}"${sizeAttrs(sizes[src])}><figcaption>${escapeHtml(alt)}</figcaption></figure>`);
      i++;
    } else if (trimmed.startsWith('>')) {
      const quoted = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) quoted.push(lines[i++].trim().replace(/^>\s?/, ''));
      html.push(`<blockquote>${renderMarkdown(quoted.join('\n'), sizes)}</blockquote>`);
    } else if (trimmed.startsWith('|') && TABLE_SEPARATOR.test(lines[i + 1] ?? '')) {
      const head = splitRow(line);
      const rows = [];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|')) rows.push(splitRow(lines[i++]));
      const cells = (row, tag) => row.map((cell) => `<${tag}>${renderInline(cell, sizes)}</${tag}>`).join('');
      html.push(
        `<div class="table-scroll" tabindex="0"><table><thead><tr>${cells(head, 'th')}</tr></thead><tbody>${rows
          .map((row) => `<tr>${cells(row, 'td')}</tr>`)
          .join('')}</tbody></table></div>`,
      );
    } else if (listType) {
      const items = [];
      while (i < lines.length) {
        const match = LIST_ITEM[listType].exec(lines[i]);
        if (match) items.push(match[1]);
        else if (/^\s+\S/.test(lines[i]) && items.length) items[items.length - 1] += ` ${lines[i].trim()}`;
        else break;
        i++;
      }
      html.push(`<${listType}>${items.map((item) => `<li>${renderInline(item, sizes)}</li>`).join('')}</${listType}>`);
    } else {
      const paragraph = [];
      while (i < lines.length && lines[i].trim() && !startsBlock(lines, i)) paragraph.push(lines[i++].trim());
      html.push(`<p>${renderInline(paragraph.join(' '), sizes)}</p>`);
    }
  }
  return html.join('\n');
}

function startsBlock(lines, i) {
  const trimmed = lines[i].trim();
  return (
    /^#{2,3}\s/.test(trimmed) ||
    trimmed.startsWith('>') ||
    LONE_IMAGE.test(trimmed) ||
    Object.values(LIST_ITEM).some((re) => re.test(lines[i])) ||
    (trimmed.startsWith('|') && TABLE_SEPARATOR.test(lines[i + 1] ?? ''))
  );
}

/** Parses one post file into a post record, throwing on a bad slug, frontmatter key or date. */
export function parsePost(filename, source) {
  const slug = filename.replace(/\.md$/, '');
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) throw new Error(`${filename}: slug must be lowercase letters, digits and single hyphens`);
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(source);
  if (!match) throw new Error(`${filename}: missing frontmatter block between --- lines`);
  const meta = {};
  for (const line of match[1].split(/\r?\n/).filter((l) => l.trim())) {
    const pair = /^([A-Za-z]+):\s*(.*)$/.exec(line);
    if (!pair) throw new Error(`${filename}: bad frontmatter line "${line}"`);
    const [, key, raw] = pair;
    if (!KNOWN_KEYS.includes(key)) throw new Error(`${filename}: unknown frontmatter key "${key}"`);
    meta[key] = raw.trim().replace(/^(["'])(.*)\1$/, '$2');
  }
  for (const key of REQUIRED_KEYS) if (!meta[key]) throw new Error(`${filename}: missing required frontmatter key "${key}"`);
  meta.updated ||= meta.published;
  for (const key of ['published', 'updated']) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(meta[key])) throw new Error(`${filename}: "${key}" must be a YYYY-MM-DD date`);
  }
  if (meta.updated < meta.published) throw new Error(`${filename}: "updated" is earlier than "published"`);
  return { slug, ...meta, body: match[2].trim() };
}

/** Sorts posts newest published first, ties broken by title. */
export function sortPosts(posts) {
  return [...posts].sort((a, b) => b.published.localeCompare(a.published) || a.title.localeCompare(b.title));
}

function readImageSize(path) {
  const bytes = readFileSync(path);
  if (bytes.toString('latin1', 1, 4) === 'PNG' && bytes.toString('latin1', 12, 16) === 'IHDR') {
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  }
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return undefined;
  let offset = 2;
  while (offset + 9 < bytes.length && bytes[offset] === 0xff) {
    const marker = bytes[offset + 1];
    const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isFrame) return { width: bytes.readUInt16BE(offset + 7), height: bytes.readUInt16BE(offset + 5) };
    offset += 2 + bytes.readUInt16BE(offset + 2);
  }
  return undefined;
}

/** Maps each local hero and body image of a post to its pixel size, skipping files that are missing or unreadable. */
export function imageSizes(post, publicDir) {
  const sources = [post.image, ...[...post.body.matchAll(/!\[[^\]]*\]\(([^)\s]+)\)/g)].map((m) => m[1])];
  const sizes = {};
  for (const src of sources.filter((s) => s.startsWith('/'))) {
    const file = join(publicDir, src);
    const size = existsSync(file) ? readImageSize(file) : undefined;
    if (size) sizes[src] = size;
  }
  return sizes;
}

/** Reads every post in dir, attaching imageSizes read from the image files in publicDir. */
export function loadPosts(dir, publicDir) {
  if (!existsSync(dir)) return [];
  const posts = readdirSync(dir)
    .filter((name) => name.endsWith('.md'))
    .map((name) => {
      const post = parsePost(name, readFileSync(join(dir, name), 'utf8'));
      return { ...post, imageSizes: imageSizes(post, publicDir) };
    });
  return sortPosts(posts);
}

function wordCount(markdown) {
  const text = markdown.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\]\([^)]*\)/g, ' ');
  return text.split(/\s+/).filter((token) => /[\p{L}\p{N}]/u.test(token)).length;
}

function formatDate(iso) {
  const [year, month, day] = iso.split('-').map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

function absolute(url) {
  return url.startsWith('/') ? SITE + url : url;
}

function homepageParts(homepageHtml) {
  const icons = [...homepageHtml.matchAll(/<link rel="(?:icon|apple-touch-icon)"[^>]*>/g)].map((m) => m[0]);
  const ld = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(homepageHtml);
  const modified = ld && JSON.parse(ld[1]).dateModified;
  if (!/^\d{4}-\d{2}-\d{2}/.test(modified ?? '')) throw new Error('index.html: JSON-LD needs a "dateModified" YYYY-MM-DD value for the sitemap');
  return { icons: icons.join('\n'), modified: modified.slice(0, 10) };
}

function jsonLd(data) {
  return `<script type="application/ld+json">\n${JSON.stringify(data, null, 2).replace(/</g, '\\u003c')}\n</script>`;
}

function heroSizeAttrs(post) {
  return sizeAttrs(post.imageSizes?.[post.image]);
}

function head(page, parts) {
  const meta = (attr, key, value) => `<meta ${attr}="${key}" content="${escapeHtml(value)}">`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<script defer src="/consent.js"></script>
<title>${escapeHtml(page.title)}</title>
${meta('name', 'description', page.description)}
<link rel="canonical" href="${page.url}">
<meta name="theme-color" content="#14100c">
<link rel="preload" as="font" type="font/woff2" href="/fonts/bevietnam-800.woff2" crossorigin>
${parts.icons}
${[
  meta('property', 'og:type', page.ogType),
  meta('property', 'og:url', page.url),
  meta('property', 'og:site_name', 'Honk Saigon'),
  meta('property', 'og:title', page.socialTitle),
  meta('property', 'og:description', page.description),
  meta('property', 'og:image', page.image),
  meta('property', 'og:image:alt', page.imageAlt),
  ...page.extraMeta,
  meta('name', 'twitter:card', 'summary_large_image'),
  meta('name', 'twitter:title', page.socialTitle),
  meta('name', 'twitter:description', page.description),
  meta('name', 'twitter:image', page.image),
  meta('name', 'twitter:image:alt', page.imageAlt),
].join('\n')}
<link rel="alternate" type="text/markdown" href="${page.markdownHref}">
<link rel="stylesheet" href="/blog/blog.css">
${jsonLd(page.ld)}
</head>`;
}

const SITE_HEADER = `<a class="skip button" href="#main">Skip to content</a>
<header class="site-header">
<a class="brand" href="/"><img src="/favicon.svg" width="32" height="32" alt="">Honk Saigon</a>
<nav class="site-nav" aria-label="Site">
<a href="/blog/">Blog</a>
<a class="button" href="/">Play free</a>
</nav>
</header>`;

const CTA = `<aside class="cta" aria-label="Play the game">
<p class="cta-kicker">Your shift starts now</p>
<p class="cta-text">Play Honk Saigon free in your browser. No download, no account.</p>
<a class="button" href="/">Play Honk Saigon</a>
</aside>`;

const SITE_FOOTER = `<footer class="site-footer">
<nav aria-label="Footer">
<a href="/">Home</a>
<a href="/blog/">Blog</a>
<a href="${REPO}" rel="noopener">GitHub</a>
<a href="/privacy/">Privacy</a>
</nav>
<p>Made by <a href="${AUTHOR.url}" rel="author noopener">Kartik Labhshetwar</a></p>
</footer>`;

function card(post, headingLevel) {
  return `<li class="card">
<img class="card-image" src="${escapeHtml(post.image)}" alt="${escapeHtml(post.imageAlt)}"${heroSizeAttrs(post)} loading="lazy">
<div class="card-body">
<time class="card-date" datetime="${post.published}">${formatDate(post.published)}</time>
<h${headingLevel} class="card-title"><a href="/blog/${post.slug}/">${escapeHtml(post.title)}</a></h${headingLevel}>
<p class="card-description">${escapeHtml(post.description)}</p>
</div>
</li>`;
}

/** Puts every h2 and what follows it into a section, so that the page can set the heading beside its text. */
function inSections(html) {
  return html
    .split(/\n(?=<h2 )/)
    .map((part) => (part.startsWith('<h2 ') ? part.replace(/<\/h2>\n?/, '</h2>\n<div>\n') : `<div>\n${part}`))
    .map((part) => `<section>\n${part}\n</div>\n</section>`)
    .join('\n');
}

function breadcrumbs(trail) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: trail.map(([name, item], index) => ({ '@type': 'ListItem', position: index + 1, name, item })),
  };
}

function postUrl(post) {
  return `${SITE}/blog/${post.slug}/`;
}

function postPage(post, posts, parts) {
  const url = postUrl(post);
  const words = wordCount(post.body);
  const minutes = Math.max(1, Math.round(words / WORDS_PER_MINUTE));
  const others = posts.filter((p) => p.slug !== post.slug);
  const updated = post.updated !== post.published
    ? ` <span>Updated <time datetime="${post.updated}">${formatDate(post.updated)}</time></span>`
    : '';
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BlogPosting',
        headline: post.title,
        description: post.description,
        image: absolute(post.image),
        datePublished: post.published,
        dateModified: post.updated,
        author: AUTHOR,
        publisher: AUTHOR,
        mainEntityOfPage: url,
        inLanguage: 'en',
        wordCount: words,
        about: { '@type': 'VideoGame', name: 'Honk Saigon', url: `${SITE}/` },
      },
      breadcrumbs([['Home', `${SITE}/`], ['Blog', `${SITE}/blog/`], [post.title, url]]),
    ],
  };
  const page = {
    title: `${post.title} | Honk Saigon`,
    socialTitle: post.title,
    description: post.description,
    url,
    ogType: 'article',
    image: absolute(post.image),
    imageAlt: post.imageAlt,
    extraMeta: [
      `<meta property="article:published_time" content="${post.published}">`,
      `<meta property="article:modified_time" content="${post.updated}">`,
    ],
    markdownHref: `/blog/${post.slug}/index.md`,
    ld,
  };
  const more = others.length
    ? `<section class="more" aria-labelledby="more-heading">
<h2 id="more-heading">More from the blog</h2>
<ul class="cards" role="list">
${others.map((p) => card(p, 3)).join('\n')}
</ul>
</section>`
    : '';
  return `${head(page, parts)}
<body data-asks>
${SITE_HEADER}
<main id="main">
<article class="post">
<header class="scene">
<img class="hero" src="${escapeHtml(post.image)}" alt="${escapeHtml(post.imageAlt)}"${heroSizeAttrs(post)} fetchpriority="high">
<div class="scene-text">
<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> <span aria-hidden="true">/</span> <a href="/blog/">Blog</a></nav>
<h1>${escapeHtml(post.title)}</h1>
<p class="dek">${escapeHtml(post.description)}</p>
<p class="byline"><span>By <a href="${AUTHOR.url}" rel="author noopener">${AUTHOR.name}</a></span> <time datetime="${post.published}">${formatDate(post.published)}</time>${updated} <span>${minutes} min read</span></p>
</div>
</header>
<div class="prose">
${inSections(renderMarkdown(post.body, post.imageSizes))}
</div>
</article>
${CTA}
${more}
</main>
${SITE_FOOTER}
</body>
</html>
`;
}

function indexPage(posts, parts) {
  const url = `${SITE}/blog/`;
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Blog',
        name: 'Honk Saigon Blog',
        url,
        description: BLOG_DESCRIPTION,
        inLanguage: 'en',
        author: AUTHOR,
        blogPost: posts.map((p) => ({ '@type': 'BlogPosting', headline: p.title, url: postUrl(p), datePublished: p.published })),
      },
      breadcrumbs([['Home', `${SITE}/`], ['Blog', url]]),
    ],
  };
  const page = {
    title: BLOG_TITLE,
    socialTitle: BLOG_TITLE,
    description: BLOG_DESCRIPTION,
    url,
    ogType: 'website',
    image: `${SITE}/og.jpg`,
    imageAlt: 'Honk Saigon: a motorbike taxi rider in a green jacket heads up a Saigon street into the low sun',
    extraMeta: [],
    markdownHref: '/blog/index.md',
    ld,
  };
  const list = posts.length
    ? `<ul class="cards cards-index" role="list">\n${posts.map((p) => card(p, 2)).join('\n')}\n</ul>`
    : '<p class="empty">The first posts are on their way. Until then, the streets are open.</p>';
  return `${head(page, parts)}
<body data-asks>
${SITE_HEADER}
<main id="main">
<header class="index-header">
<p class="kicker">From the xe om seat</p>
<h1>Honk Saigon blog</h1>
<p class="dek">${BLOG_INTRO}</p>
</header>
${list}
${CTA}
</main>
${SITE_FOOTER}
</body>
</html>
`;
}

const CHOICE = `<section>
<h2 id="your-choice">Your choice</h2>
<div>
<p>May Google Analytics, Microsoft Clarity and Databull set cookies in this browser? The game works the same without them.</p>
<p class="choice"><button type="button" class="button" data-consent="no" aria-pressed="false">No</button> <button type="button" class="button" data-consent="yes" aria-pressed="false">Yes</button></p>
<noscript><p>JavaScript is off, so none of them load.</p></noscript>
</div>
</section>`;

function privacyPage(privacy, parts) {
  const url = `${SITE}/privacy/`;
  const page = {
    title: `${privacy.title} | Honk Saigon`,
    socialTitle: `${privacy.title} | Honk Saigon`,
    description: privacy.description,
    url,
    ogType: 'website',
    image: absolute(privacy.image),
    imageAlt: privacy.imageAlt,
    extraMeta: [],
    markdownHref: '/privacy/index.md',
    ld: {
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'WebPage', name: privacy.title, description: privacy.description, url, dateModified: privacy.updated, inLanguage: 'en', publisher: AUTHOR },
        breadcrumbs([['Home', `${SITE}/`], [privacy.title, url]]),
      ],
    },
  };
  return `${head(page, parts)}
<body>
${SITE_HEADER}
<main id="main">
<header class="index-header">
<h1>${escapeHtml(privacy.title)}</h1>
<p class="dek">${escapeHtml(privacy.description)}</p>
<p class="byline">Last changed <time datetime="${privacy.updated}">${formatDate(privacy.updated)}</time></p>
</header>
<div class="prose">
${CHOICE}
${inSections(renderMarkdown(privacy.body))}
</div>
</main>
${SITE_FOOTER}
</body>
</html>
`;
}

function privacyMarkdown(privacy) {
  return `# ${privacy.title}

${privacy.body}

You can change your answer about cookies on the web at [honksaigon.fun/privacy/](${SITE}/privacy/).
`;
}

function postMarkdown(post) {
  return `# ${post.title}

${post.body}

Read this post on the web at [honksaigon.fun/blog/${post.slug}/](${postUrl(post)}), or [play Honk Saigon](${SITE}/) free in your browser.
`;
}

function indexMarkdown(posts) {
  const list = posts.length
    ? posts.map((p) => `- [${p.title}](${SITE}/blog/${p.slug}/index.md) (${p.published}): ${p.description}`).join('\n')
    : 'No posts yet.';
  return `# Honk Saigon blog

${BLOG_INTRO}

${list}

Read the blog on the web at [honksaigon.fun/blog/](${SITE}/blog/), or [play Honk Saigon](${SITE}/) free in your browser.
`;
}

function sitemap(posts, homepageModified, privacy) {
  const entry = (loc, lastmod) => `  <url>\n    <loc>${loc}</loc>\n${lastmod ? `    <lastmod>${lastmod}</lastmod>\n` : ''}  </url>`;
  const newest = posts.map((p) => p.updated).sort().at(-1);
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[entry(`${SITE}/`, homepageModified), entry(`${SITE}/blog/`, newest), ...posts.map((p) => entry(postUrl(p), p.updated)), entry(`${SITE}/privacy/`, privacy.updated)].join('\n')}
</urlset>
`;
}

/** Rewrites llms.txt so it mentions the blog and lists every post in a Blog section after Docs. */
export function updateLlms(llms, posts) {
  const blog = [
    '## Blog',
    '',
    `- [Blog index](${SITE}/blog/index.md): every post on guides, tips and Saigon street culture`,
    ...posts.map((p) => `- [${p.title}](${SITE}/blog/${p.slug}/index.md): ${p.description}`),
    '',
  ].join('\n');
  const sections = llms.replace(OLD_LLMS_SENTENCE, NEW_LLMS_SENTENCE).split(/\n(?=## )/).filter((s) => !s.startsWith('## Blog\n'));
  const docs = sections.findIndex((s) => s.startsWith('## Docs\n'));
  if (docs === -1) throw new Error('llms.txt: no "## Docs" section to place the Blog section after');
  sections.splice(docs + 1, 0, blog);
  return sections.join('\n');
}

/** Returns every generated file as a Map of repo-relative path to contents. */
export function buildSite(posts, homepageHtml, llmsTxt, privacy) {
  const sorted = sortPosts(posts);
  const parts = homepageParts(homepageHtml);
  const files = new Map();
  for (const post of sorted) {
    files.set(`public/blog/${post.slug}/index.html`, postPage(post, sorted, parts));
    files.set(`public/blog/${post.slug}/index.md`, postMarkdown(post));
  }
  files.set('public/blog/index.html', indexPage(sorted, parts));
  files.set('public/blog/index.md', indexMarkdown(sorted));
  files.set('public/sitemap.xml', sitemap(sorted, parts.modified, privacy));
  files.set('public/privacy/index.html', privacyPage(privacy, parts));
  files.set('public/privacy/index.md', privacyMarkdown(privacy));
  files.set('public/llms.txt', updateLlms(llmsTxt, sorted));
  return files;
}

/** Builds the site from the repo at root and writes it, removing post folders whose source is gone. */
export function main(root) {
  const read = (path) => readFileSync(join(root, path), 'utf8');
  const posts = loadPosts(join(root, 'content/blog'), join(root, 'public'));
  const files = buildSite(posts, read('index.html'), read('public/llms.txt'), parsePost('privacy.md', read('content/privacy.md')));
  const blogDir = join(root, 'public/blog');
  const slugs = new Set(posts.map((p) => p.slug));
  if (existsSync(blogDir)) {
    for (const entry of readdirSync(blogDir, { withFileTypes: true })) {
      if (entry.isDirectory() && !slugs.has(entry.name)) rmSync(join(blogDir, entry.name), { recursive: true });
    }
  }
  for (const [path, contents] of files) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), contents);
  }
  console.log(`blog: ${posts.length} post${posts.length === 1 ? '' : 's'}, ${files.size} files written`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(fileURLToPath(new URL('../../', import.meta.url)));
