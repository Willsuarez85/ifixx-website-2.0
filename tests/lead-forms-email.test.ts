// Every lead form on the site asks for an email and marks it required in the browser.
// The /api/lead endpoint stays lenient on purpose: a submission that arrives without
// an email (a cached copy of an older page, a browser that skips HTML validation)
// is still a lead and must reach the CRM.
//
// The form markup is checked from the .astro sources on disk, since the components
// cannot be rendered under vitest.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { POST } from '../src/pages/api/lead';
import { buildUpsertBody, type LeadInput } from '../src/lib/lead-intake';

const ROOT = process.cwd();
const SRC = join(ROOT, 'src');

// The forms that post to /api/lead. A new form with an email input that is missing
// from this list fails the 'no other lead form' test below, so it cannot ship unchecked.
const LEAD_FORMS = [
  'src/components/forms/LandingEstimateForm.astro',
  'src/components/forms/LandingForm.astro',
  'src/components/forms/PropertyManagerForm.astro',
  'src/components/forms/QuickEstimateCompact.astro',
  'src/components/forms/ServiceForm.astro',
  'src/pages/contact.astro',
];

function astroFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return astroFiles(full);
    return name.endsWith('.astro') ? [full] : [];
  });
}

/** Every <input> tag in the file whose type is "email", as raw markup. */
function emailInputs(source: string): string[] {
  return (source.match(/<input\b[^>]*>/g) || []).filter((tag) => /\btype="email"/.test(tag));
}

const read = (file: string) => readFileSync(join(ROOT, file), 'utf8');

describe('lead forms: email is required', () => {
  it('no other lead form has an email input', () => {
    const withEmail = astroFiles(SRC)
      .filter((file) => emailInputs(readFileSync(file, 'utf8')).length > 0)
      .map((file) => relative(ROOT, file).split('\\').join('/'))
      .sort();
    expect(withEmail).toEqual([...LEAD_FORMS].sort());
  });

  for (const file of LEAD_FORMS) {
    describe(file, () => {
      const source = read(file);
      const inputs = emailInputs(source);

      it('has exactly one email input, named "email"', () => {
        expect(inputs).toHaveLength(1);
        expect(inputs[0]).toMatch(/\bname="email"/);
      });

      it('marks the email input as required', () => {
        expect(inputs[0]).toMatch(/\srequired(\s|\/|>)/);
      });

      it('sets autocomplete="email"', () => {
        expect(inputs[0]).toMatch(/\bautocomplete="email"/);
      });

      it('does not present the email as optional', () => {
        expect(inputs[0]).not.toMatch(/optional/i);
        expect(source).not.toMatch(/email[^<\n]{0,20}\(optional\)/i);
      });

      it('shows the required marker on the email field', () => {
        const placeholder = inputs[0].match(/\bplaceholder="([^"]*)"/)?.[1] ?? '';
        const label = source.match(/<label\b[^>]*for=(?:"email"|\{`\$\{formId\}-email`\})[^>]*>([\s\S]*?)<\/label>/)?.[1] ?? '';
        expect(placeholder.includes('*') || label.includes('*')).toBe(true);
      });

      it('does not switch off browser validation', () => {
        expect(source).not.toMatch(/\bnovalidate\b/i);
      });
    });
  }
});

describe('POST /api/lead: email stays optional on the server', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  const post = async (body: Record<string, unknown>) => {
    vi.useFakeTimers({ now: new Date('2026-10-20T15:00:00.000Z') });
    vi.stubEnv('GHL_API_KEY', 'test-key');
    vi.stubEnv('GHL_LOCATION_ID', 'loc-test');
    for (const level of ['log', 'warn', 'error', 'info'] as const) {
      vi.spyOn(console, level).mockImplementation(() => {});
    }
    const upserts: Record<string, unknown>[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: unknown, init: RequestInit = {}) => {
        const url = String(input);
        if (url.endsWith('/contacts/upsert')) {
          upserts.push(JSON.parse(String(init.body)));
          return new Response(JSON.stringify({ contact: { id: 'contact-1' } }), { status: 200 });
        }
        if (url.includes('/opportunities/search?')) {
          return new Response(JSON.stringify({ opportunities: [] }), { status: 200 });
        }
        return new Response('{}', { status: 200 });
      })
    );
    const request = new Request('https://www.ifixxnc.com/api/lead', { method: 'POST', body: JSON.stringify(body) });
    const pending = Promise.resolve(POST({ request } as any));
    let done = false;
    pending.then(
      () => (done = true),
      () => (done = true)
    );
    for (let i = 0; i < 200 && !done; i++) await vi.advanceTimersByTimeAsync(250);
    const res = await pending;
    return { status: res.status, json: JSON.parse(await res.text()), upserts };
  };

  it('accepts a submission with no email field', async () => {
    const { status, json, upserts } = await post({ firstName: 'Ana', phone: '9805550111', service: 'drywall' });
    expect(status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.contactId).toBe('contact-1');
    expect(upserts[0]).not.toHaveProperty('email');
  });

  it('accepts a submission with an empty email', async () => {
    const { status, json, upserts } = await post({ firstName: 'Ana', phone: '9805550111', email: '', service: 'drywall' });
    expect(status).toBe(200);
    expect(json.success).toBe(true);
    expect(upserts[0]).not.toHaveProperty('email');
  });

  it('still requires a name and a phone', async () => {
    const { status, json, upserts } = await post({ firstName: 'Ana', email: 'ana@example.com' });
    expect(status).toBe(400);
    expect(json.success).toBe(false);
    expect(upserts).toHaveLength(0);
  });

  it('passes the email to the CRM when one is sent', () => {
    const env = { apiKey: 'test-key', locationId: 'loc-test', origin: 'https://www.ifixxnc.com' };
    const body = buildUpsertBody({ firstName: 'Ana', phone: '9805550111', email: 'ana@example.com' } as LeadInput, env);
    expect(body.email).toBe('ana@example.com');
  });
});
