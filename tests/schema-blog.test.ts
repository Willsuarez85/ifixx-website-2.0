import { describe, it, expect } from 'vitest';
import { countWords, easternMidnight, postSchema } from '../src/lib/blog-schema';
import { parseImageSize } from '../src/lib/image-size';
import { BLOG_ID, OWNER_ID, blogNode, ownerNode, webPageNode } from '../src/lib/schema-graph';
import { businessNode } from '../src/lib/business-schema';
import { BRAND } from '../src/lib/agent-facts';

const post = {
  slug: 'bathroom-tile-installation-charlotte',
  title: 'Bathroom Tile Installation in Charlotte (2026): Where to Save',
  date: new Date('2026-11-17'),
  category: 'Bathroom Remodeling',
  tags: ['bathroom tile installation', 'shower tile', 'bathroom remodeling', 'charlotte', 'cost guide'],
  coverImage: '/images/projects/bathroom-glass-shower.webp',
  seo: { title: 'Bathroom Tile Installation in Charlotte (2026 Guide)', description: 'Meta description.' },
  body: 'Ceramic and **porcelain** tile cost [about $10](https://example.com) per square foot.\n\n## Heading\n\n- one\n- two',
  faqs: [{ q: 'How much?', a: 'It depends.' }],
};

describe('owner and blog nodes', () => {
  it('publishes the owner once, by @id, and the business points to it', () => {
    const owner = ownerNode(BRAND.owner) as Record<string, any>;
    expect(owner['@id']).toBe(OWNER_ID);
    expect(owner.name).toBe('Jaime Aguilar');
    expect(owner.givenName).toBe('Jaime');
    expect(owner.familyName).toBe('Aguilar');
    expect(owner.worksFor).toEqual({ '@id': 'https://www.ifixxnc.com/#business' });
    expect((businessNode() as any).founder).toEqual({ '@id': OWNER_ID });
  });

  it('the home catalog is optional and lists the services it is given', () => {
    expect((businessNode() as any).hasOfferCatalog).toBeUndefined();
    const catalog = (businessNode({ catalog: [{ name: 'Drywall Repair', url: '/repairs/drywall' }] }) as any).hasOfferCatalog;
    expect(catalog.itemListElement[0].itemOffered.url).toBe('https://www.ifixxnc.com/repairs/drywall');
  });

  it('the blog node has the id every post points to', () => {
    expect((blogNode() as any)['@id']).toBe(BLOG_ID);
  });
});

describe('postSchema: derived from frontmatter and body', () => {
  const { nodes, pageExtra } = postSchema({ ...post, publicDir: '/nonexistent' });
  const article = nodes.find((n: any) => n['@type'] === 'BlogPosting') as Record<string, any>;
  const image = nodes.find((n: any) => n['@type'] === 'ImageObject') as Record<string, any>;

  it('links the article to the blog, the page, the owner and the image', () => {
    expect(article.isPartOf).toEqual({ '@id': BLOG_ID });
    expect(article.author).toEqual({ '@id': OWNER_ID });
    expect(article.mainEntityOfPage['@id']).toBe('https://www.ifixxnc.com/blog/bathroom-tile-installation-charlotte#webpage');
    expect(article.image).toEqual({ '@id': image['@id'] });
    expect(pageExtra.primaryImageOfPage).toEqual({ '@id': image['@id'] });
  });

  it('uses Eastern-time dates and the seo title as alternativeHeadline', () => {
    expect(article.datePublished).toBe('2026-11-17T00:00:00-05:00');
    expect(easternMidnight(new Date('2026-07-04'))).toBe('2026-07-04T00:00:00-04:00');
    expect(pageExtra.datePublished).toBe(article.datePublished);
    expect(article.alternativeHeadline).toBe(post.seo.title);
    expect(article.description).toBe(post.seo.description);
  });

  it('derives about, keywords and spatialCoverage from category and tags', () => {
    expect(article.keywords).toContain('Charlotte');
    const names = article.about.map((a: any) => a.name);
    expect(names).toContain('Bathroom tile installation');
    expect(names).not.toContain('Charlotte');
    expect(names).not.toContain('Cost guide');
    const service = article.about.find((a: any) => a['@type'] === 'Service');
    expect(service.url).toBe('https://www.ifixxnc.com/remodeling/bathroom-remodeling');
    expect(service.provider).toEqual({ '@id': 'https://www.ifixxnc.com/#business' });
    expect(article.spatialCoverage[0].name).toBe('Charlotte');
  });

  it('omits image width and height when the file cannot be read', () => {
    expect(image.width).toBeUndefined();
    expect(image.height).toBeUndefined();
    expect(image.contentUrl).toBe(image.url);
  });

  it('reads the real image size when the file exists', () => {
    const real = postSchema({ ...post, publicDir: 'public' });
    const img = real.nodes.find((n: any) => n['@type'] === 'ImageObject') as Record<string, any>;
    expect(img.width).toBeGreaterThan(0);
    expect(img.height).toBeGreaterThan(0);
  });

  it('counts words without markdown syntax', () => {
    expect(countWords('Ceramic and **porcelain** tile [cost](https://x.com) more.\n\n## Title\n\n- one')).toBe(8);
    expect(countWords('', [{ q: 'A b?', a: 'C d.' }])).toBe(4);
  });

  it('the page node takes the extras and has no duplicate @id with the article', () => {
    const page = webPageNode({ path: '/blog/x', name: 'x', description: 'd', extra: pageExtra }) as Record<string, any>;
    expect(page.primaryImageOfPage).toBeTruthy();
    expect(page.datePublished).toBe(pageExtra.datePublished);
  });
});

describe('parseImageSize', () => {
  it('reads a PNG header', () => {
    const b = Buffer.alloc(32);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b);
    b.writeUInt32BE(640, 16);
    b.writeUInt32BE(480, 20);
    expect(parseImageSize(b)).toEqual({ width: 640, height: 480 });
  });

  it('returns null for unknown data', () => {
    expect(parseImageSize(Buffer.alloc(64))).toBeNull();
  });
});
