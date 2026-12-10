import fs from 'fs'; import vm from 'vm';
// node scripts/test-ads-contact-tags.mjs src/scripts/ads-contact-tags.js
const code = fs.readFileSync(process.argv[2], 'utf8');
const text = (v) => ({ nodeType: 3, nodeValue: v });
const el = (children = []) => ({ nodeType: 1, childNodes: children });
function link(href, children) {
  const attrs = { href };
  return { nodeType: 1, childNodes: children, getAttribute: (k) => attrs[k], setAttribute: (k, v) => { attrs[k] = v; } };
}
const noLabels = (s) => s.replace(/WEBSITE_CALL_LABEL = '[^']*'/, "WEBSITE_CALL_LABEL = ''").replace(/TEXT_CLICK_LABEL = '[^']*'/, "TEXT_CLICK_LABEL = ''");
function load(patch = (s) => s) {
  const calls = [];
  const listeners = [];
  const w = { gtag: (...a) => calls.push(a) };
  const doc = { readyState: 'complete', addEventListener: (type, fn) => listeners.push([type, fn]) };
  vm.runInNewContext(patch(code), { window: w, document: doc });
  return { w, calls, listeners };
}
let fail = 0;
const t = (n, ok) => { if (!ok) fail++; console.log(ok ? 'PASS' : 'FAIL', n); };

const off = load(noLabels);
t('labels emptied: no website call config and no click listener', off.calls.length === 0 && off.listeners.length === 0);

const header = link('tel:+19803916833', [text('Call (980) 391-6833')]);
const footer = link('tel:9803916833', [el([text('(980) 391-6833')])]);
const other = link('tel:+17045550100', [text('(704) 555-0100')]);
const sms = link('sms:+19803916833', [text('Text (980) 391-6833')]);
const all = [header, footer, other, sms];
const root = { querySelectorAll: (sel) => all.filter((l) => sel === 'a[href^="tel:"]' && l.getAttribute('href').startsWith('tel:')) };
const n = off.w.ifixxAdsContact.swapNumbers(root, '(704) 555-0199', '+1-704-555-0199');
t('two tel: links to the main number change', n === 2);
t('href gets the forwarding number', header.getAttribute('href') === 'tel:+17045550199' && footer.getAttribute('href') === 'tel:+17045550199');
t('visible number inside the link is replaced, nested too', header.childNodes[0].nodeValue === 'Call (704) 555-0199' && footer.childNodes[0].childNodes[0].nodeValue === '(704) 555-0199');
t('a tel: link to another number is untouched', other.getAttribute('href') === 'tel:+17045550100' && other.childNodes[0].nodeValue === '(704) 555-0100');
t('sms: links are never selected', sms.getAttribute('href') === 'sms:+19803916833' && sms.childNodes[0].nodeValue === 'Text (980) 391-6833');
t('nothing changes without a number from Google', off.w.ifixxAdsContact.swapNumbers(root, '', '') === 0);

const on = load();
const cfg = on.calls.find((c) => c[0] === 'config');
t('website call config uses the action label, the main number and a callback', cfg && cfg[1] === 'AW-17542077404/_QpACPDDtMkdENy326xB' && cfg[2].phone_conversion_number === '(980) 391-6833' && typeof cfg[2].phone_conversion_callback === 'function');
const click = on.listeners.find(([type]) => type === 'click');
t('one click listener for text taps', !!click);
const smsTarget = { closest: (sel) => (sel === 'a[href^="sms:"]' ? sms : null) };
click[1]({ target: smsTarget });
const conv = on.calls.filter((c) => c[0] === 'event' && c[1] === 'conversion');
t('a tap on an sms: link sends the text click conversion', conv.length === 1 && conv[0][2].send_to === 'AW-17542077404/KKhJCNbutMkdENy326xB');
click[1]({ target: { closest: () => null } });
t('a click anywhere else sends nothing', on.calls.filter((c) => c[0] === 'event').length === 1);
process.exit(fail ? 1 : 0);
