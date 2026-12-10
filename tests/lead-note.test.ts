import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { submitLead, websiteLeadNote, type LeadEnv } from '../src/lib/lead-intake';

const env: LeadEnv = { apiKey: 'test-key', locationId: 'loc-test', origin: 'https://www.ifixxnc.com' };
const AT = Date.UTC(2026, 11, 1, 14, 5);

const base = {
  firstName: 'Ana',
  phone: '9803916833',
  service: 'drywall-repair',
  page_path: '/repairs/drywall',
  utm_source: 'google',
  utm_medium: 'organic',
  utm_campaign: 'gbp',
  gclid: 'Cj0KTest_click-1',
};

const touches = {
  first: { at: AT - 86_400_000, landing_page: '/blog/deck-care', referrer: 'https://www.google.com/search?q=private' },
  last: { at: AT + 3_600_000, landing_page: '/', utm_source: 'google', utm_medium: 'organic', utm_campaign: 'gbp' },
  ad_click: { at: AT, landing_page: '/deck-repair-south-charlotte', utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'deck', gclid: 'Cj0KTest_click-1' },
};

describe('websiteLeadNote', () => {
  it('is null without a valid lead id', () => {
    expect(websiteLeadNote(base)).toBeNull();
    expect(websiteLeadNote({ ...base, lead_id: 'not-ours' })).toBeNull();
    expect(websiteLeadNote({ ...base, lead_id: 'web-<script>' })).toBeNull();
  });

  it('records the lead id, first visit, last tagged visit and the ad click', () => {
    const note = websiteLeadNote({ ...base, lead_id: 'web-0a1b2c3d4e5f', touches });
    expect(note).toBe([
      'Website lead id: web-0a1b2c3d4e5f',
      'First visit: 2026-11-30 14:05 UTC · /blog/deck-care · no tags · from www.google.com',
      'Last tagged visit: 2026-12-01 15:05 UTC · / · google / organic · campaign gbp',
      'Google Ads click: 2026-12-01 14:05 UTC · /deck-repair-south-charlotte · google / cpc · campaign deck · gclid Cj0KTest_click-1',
    ].join('\n'));
  });

  it('keeps only the referrer host, never its query', () => {
    const note = websiteLeadNote({ ...base, lead_id: 'web-0a1b2c3d4e5f', touches })!;
    expect(note).not.toContain('private');
  });

  it('drops values that are not what the browser should send', () => {
    const note = websiteLeadNote({
      ...base,
      lead_id: 'web-0a1b2c3d4e5f',
      touches: {
        first: { at: 'yesterday', landing_page: 'https://evil.example/x', referrer: 'javascript:alert(1)' },
        last: { at: AT, landing_page: '/', utm_source: 'google\nInjected: line', utm_campaign: 'x'.repeat(500) },
        ad_click: { at: AT, landing_page: '/a', gclid: 'bad id with spaces' },
      },
    })!;
    const lines = note.split('\n');
    expect(lines[1]).toBe('First visit: no tags · no referrer');
    expect(lines[2]).toBe(`Last tagged visit: 2026-12-01 14:05 UTC · / · google Injected: line / ? · campaign ${'x'.repeat(120)}`);
    expect(lines).toHaveLength(3); // the ad click without a valid id is left out
  });

  it('works with no visit history at all', () => {
    expect(websiteLeadNote({ ...base, lead_id: 'web-0a1b2c3d4e5f' })).toBe('Website lead id: web-0a1b2c3d4e5f');
  });
});

describe('submitLead with a lead id', () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date('2026-12-09T15:00:00.000Z') }));
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function crm(noteStatus: number) {
    return vi.fn(async (url: any, init: RequestInit = {}) => {
      const u = String(url);
      if (u.endsWith('/contacts/upsert')) return new Response(JSON.stringify({ contact: { id: 'c1' } }), { status: 200 });
      if (u.includes('/opportunities/search?')) return new Response(JSON.stringify({ opportunities: [] }), { status: 200 });
      if (u.endsWith('/opportunities/') && init.method === 'POST')
        return new Response(JSON.stringify({ opportunity: { id: 'o1' } }), { status: 200 });
      if (u.endsWith('/contacts/c1/notes') && init.method === 'POST') return new Response('{}', { status: noteStatus });
      throw new Error(`unexpected ${init.method} ${u}`);
    });
  }

  async function settle<T>(p: Promise<T>) {
    let done = false;
    p.finally(() => (done = true)).catch(() => {});
    for (let i = 0; i < 200 && !done; i++) await vi.advanceTimersByTimeAsync(250);
    return p;
  }

  it('adds one note with the lead id to the contact', async () => {
    const fetchMock = crm(200);
    vi.stubGlobal('fetch', fetchMock);
    const result = await settle(submitLead({ ...base, lead_id: 'web-0a1b2c3d4e5f', touches }, env));
    expect(result.contactId).toBe('c1');
    const notes = fetchMock.mock.calls.filter(([u]) => String(u).endsWith('/contacts/c1/notes'));
    expect(notes).toHaveLength(1);
    const body = JSON.parse(String((notes[0][1] as RequestInit).body));
    expect(body.body.split('\n')[0]).toBe('Website lead id: web-0a1b2c3d4e5f');
  });

  it('a note the CRM refuses never fails the lead', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', crm(500));
    const result = await settle(submitLead({ ...base, lead_id: 'web-0a1b2c3d4e5f' }, env));
    expect(result.contactId).toBe('c1');
    expect(result.routing.action).toBe('created-outdoor');
  });

  it('sends no note when the browser sent no lead id', async () => {
    const fetchMock = crm(200);
    vi.stubGlobal('fetch', fetchMock);
    await settle(submitLead(base, env));
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/notes'))).toBe(false);
  });
});
