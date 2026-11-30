/**
 * JSON-LD for a blog post, derived entirely from the post's frontmatter and body so
 * every current and future article gets the same graph with no per-article code.
 *
 * Shape: one @graph per page. BaseLayout supplies the business, owner, website, blog,
 * page (WebPage + FAQPage) and breadcrumb nodes; this module supplies the post's own
 * nodes (BlogPosting, primary ImageObject) and the page-level extras (dates and
 * primaryImageOfPage), all linked by @id.
 *
 * Pure: no astro:content import, so vitest can load it.
 */
import { join } from 'node:path';
import { SERVICE_AREAS } from './business-facts';
import { readImageSize } from './image-size';
import { BLOG_ID, SITE_URL, absoluteUrl, businessRef, ownerRef, pageIds } from './schema-graph';

export interface PostSchemaInput {
  slug: string;
  title: string;
  /** Publication date from frontmatter (a calendar day, parsed as UTC midnight). */
  date: Date;
  category: string;
  tags?: string[];
  coverImage?: string;
  seo: { title: string; description: string };
  /** Markdown body, for the word count. */
  body?: string;
  faqs?: { q: string; a: string }[];
  /** Folder that serves /images/... (the Astro `public` directory). */
  publicDir?: string;
}

/** Image used when a post has no cover; its real size is read from the file. */
export const DEFAULT_POST_IMAGE = '/images/ui/hero-bg.jpg';

/** Service pages a post is about, by the post's category. */
const CATEGORY_SERVICE: Record<string, { name: string; path: string }> = {
  'bathroom remodeling': { name: 'Bathroom Remodeling', path: '/remodeling/bathroom-remodeling' },
  'kitchen remodeling': { name: 'Kitchen Remodeling', path: '/remodeling/kitchen-remodeling' },
  decks: { name: 'Deck Building', path: '/remodeling/decks' },
  fences: { name: 'Fence Repair', path: '/repairs/fence-repair' },
  'water damage': { name: 'Drywall Repair', path: '/repairs/drywall' },
  'home maintenance': { name: 'Carpentry Services', path: '/repairs/carpentry' },
  'handyman tips': { name: 'Quick Fix Services', path: '/repairs/quick-fix' },
  'diy vs pro': { name: 'Quick Fix Services', path: '/repairs/quick-fix' },
};

/** Service pages a post is also about, by an exact tag. */
const TAG_SERVICE: Record<string, { name: string; path: string }> = {
  carpentry: { name: 'Carpentry Services', path: '/repairs/carpentry' },
  'deck repair': { name: 'Deck Repair', path: '/repairs/deck-repair' },
  'drywall repair': { name: 'Drywall Repair', path: '/repairs/drywall' },
  'fence repair': { name: 'Fence Repair', path: '/repairs/fence-repair' },
  painting: { name: 'Painting Services', path: '/repairs/painting' },
  'kitchen remodeling': { name: 'Kitchen Remodeling', path: '/remodeling/kitchen-remodeling' },
  'bathroom remodeling': { name: 'Bathroom Remodeling', path: '/remodeling/bathroom-remodeling' },
  'flooring installation': { name: 'Flooring Installation', path: '/remodeling/flooring-installation' },
  'screened porches': { name: 'Screened Porches', path: '/remodeling/screened-porches' },
};

/** Tags that describe the article's format or place, not its subject. */
const NON_TOPIC_TAGS = new Set(['charlotte', 'cost guide', 'guide', 'nc', 'north carolina']);

const PROPER_NOUNS = new Map<string, string>([
  ['charlotte', 'Charlotte'],
  ...SERVICE_AREAS.map(({ name }) => [name.toLowerCase(), name] as [string, string]),
]);

const sentenceCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const tidyTag = (tag: string) => PROPER_NOUNS.get(tag.trim().toLowerCase()) ?? tag.trim();

/** Midnight at the start of the post's day in Eastern time, e.g. 2026-11-17T00:00:00-05:00. */
export function easternMidnight(date: Date): string {
  const ymd = date.toISOString().slice(0, 10);
  const part = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', timeZoneName: 'longOffset' })
    .formatToParts(new Date(`${ymd}T12:00:00Z`))
    .find((p) => p.type === 'timeZoneName')?.value;
  const offset = part && /GMT[+-]\d/.test(part) ? part.replace('GMT', '') : '-05:00';
  return `${ymd}T00:00:00${offset.length === 3 ? `${offset}:00` : offset}`;
}

/** Words the reader sees: the markdown body with its syntax removed, plus the FAQs. */
export function countWords(body = '', faqs: { q: string; a: string }[] = []): number {
  const text = body
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`>#|~-]{1,}/g, ' ');
  const faqText = faqs.map((f) => `${f.q} ${f.a}`).join(' ');
  return `${text} ${faqText}`.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

export function postSchema(post: PostSchemaInput) {
  const ids = pageIds(`/blog/${post.slug}`);
  const primaryImageId = `${ids.url}#primaryimage`;
  const imagePath = post.coverImage ?? DEFAULT_POST_IMAGE;
  const imageUrl = `${SITE_URL}${imagePath}`;
  const size = readImageSize(join(post.publicDir ?? join(process.cwd(), 'public'), imagePath));
  const published = easternMidnight(post.date);

  const category = post.category.trim();
  const tags = (post.tags ?? []).map((t) => t.trim()).filter(Boolean);

  // about: the topics the article covers (its tags minus format words), then the
  // service pages it leads to (category first, then any tag that names a service).
  const topicTags = tags.filter((t) => {
    const k = t.toLowerCase();
    return !NON_TOPIC_TAGS.has(k) && k !== category.toLowerCase() && !PROPER_NOUNS.has(k) && !TAG_SERVICE[k];
  });
  const services = new Map<string, { name: string; path: string }>();
  const fromCategory = CATEGORY_SERVICE[category.toLowerCase()];
  if (fromCategory) services.set(fromCategory.path, fromCategory);
  for (const t of tags) {
    const s = TAG_SERVICE[t.toLowerCase()];
    if (s) services.set(s.path, s);
  }
  const about = [
    ...topicTags.map((t) => ({ '@type': 'Thing', name: sentenceCase(t) })),
    ...[...services.values()].map((s) => ({
      '@type': 'Service',
      name: s.name,
      url: absoluteUrl(s.path),
      provider: businessRef,
    })),
  ];

  // spatialCoverage: Charlotte, plus any service-area town the post is tagged with.
  const tagged = SERVICE_AREAS.filter(({ name }) => tags.some((t) => t.toLowerCase() === name.toLowerCase()));
  const spatialCoverage = [
    { '@type': 'City', name: 'Charlotte', containedInPlace: { '@type': 'State', name: 'North Carolina' } },
    ...tagged.map(({ name, state }) => ({
      '@type': 'City',
      name,
      containedInPlace: { '@type': 'State', name: state === 'SC' ? 'South Carolina' : 'North Carolina' },
    })),
  ];

  const primaryImage = {
    '@type': 'ImageObject',
    '@id': primaryImageId,
    url: imageUrl,
    contentUrl: imageUrl,
    ...(size ? { width: size.width, height: size.height } : {}),
  };

  const article = {
    '@type': 'BlogPosting',
    '@id': `${ids.url}#article`,
    headline: post.title,
    ...(post.seo.title && post.seo.title !== post.title ? { alternativeHeadline: post.seo.title } : {}),
    description: post.seo.description,
    url: ids.url,
    mainEntityOfPage: { '@id': ids.webpage },
    isPartOf: { '@id': BLOG_ID },
    image: { '@id': primaryImageId },
    datePublished: published,
    dateModified: published,
    author: ownerRef,
    publisher: businessRef,
    inLanguage: 'en-US',
    articleSection: category,
    keywords: tags.map(tidyTag),
    wordCount: countWords(post.body, post.faqs),
    about,
    spatialCoverage,
  };

  return {
    /** Extra nodes for the page's @graph. */
    nodes: [primaryImage, article],
    /** Extra properties for the page's WebPage node. */
    pageExtra: {
      primaryImageOfPage: { '@id': primaryImageId },
      datePublished: published,
      dateModified: published,
    },
  };
}
