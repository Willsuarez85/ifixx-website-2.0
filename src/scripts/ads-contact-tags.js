/**
 * iFIXX Google Ads tags for contact clicks that need a label from the Ads account.
 *
 *   1. Website call. Visitors who arrive from a Google Ads click see a Google forwarding
 *      number in place of the main number on tel: links. A call of 60 seconds or more to
 *      that number is counted by Google as a call from the website and tied to the ad
 *      click. Everyone else keeps seeing the main number. Only tel: links change: plain
 *      text mentions of the number and sms: links keep the main number, because a
 *      forwarding number does not take text messages.
 *   2. Text click. Every tap on an sms: link sends a secondary Ads conversion (measured,
 *      not used for bidding). The GA4 `sms_click` event lives in the layouts.
 *
 * Each block stays off if its label is emptied, which is how either one is switched off.
 *
 * Inlined in the <head> by src/components/common/AdsContactTags.astro (BaseLayout and
 * LandingLayout), after the gtag() stub is defined.
 */
(function () {
  var ADS_ID = 'AW-17542077404';
  var WEBSITE_CALL_LABEL = '_QpACPDDtMkdENy326xB'; // website call conversion action
  var TEXT_CLICK_LABEL = 'KKhJCNbutMkdENy326xB'; // text click conversion action (secondary)
  var MAIN_NUMBER_DISPLAY = '(980) 391-6833';
  var MAIN_NUMBER_DIGITS = '9803916833';

  function digitsOf(href) {
    var digits = String(href || '').replace(/^tel:/i, '').replace(/\D/g, '');
    if (digits.length === 11 && digits.charAt(0) === '1') digits = digits.slice(1);
    return digits;
  }

  function replaceText(node, from, to) {
    if (!node) return;
    if (node.nodeType === 3) {
      if (node.nodeValue && node.nodeValue.indexOf(from) !== -1) {
        node.nodeValue = node.nodeValue.split(from).join(to);
      }
      return;
    }
    var children = node.childNodes || [];
    for (var i = 0; i < children.length; i++) replaceText(children[i], from, to);
  }

  /**
   * Puts the forwarding number on every tel: link that points at the main number.
   * Returns how many links changed.
   */
  function swapNumbers(root, formattedNumber, mobileNumber) {
    if (!formattedNumber || !mobileNumber) return 0;
    var links = root.querySelectorAll('a[href^="tel:"]');
    var changed = 0;
    for (var i = 0; i < links.length; i++) {
      var link = links[i];
      if (digitsOf(link.getAttribute('href')) !== MAIN_NUMBER_DIGITS) continue;
      link.setAttribute('href', 'tel:' + String(mobileNumber).replace(/[^\d+]/g, ''));
      replaceText(link, MAIN_NUMBER_DISPLAY, formattedNumber);
      changed++;
    }
    return changed;
  }

  function whenReady(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn);
    else fn();
  }

  if (WEBSITE_CALL_LABEL && typeof window.gtag === 'function') {
    window.gtag('config', ADS_ID + '/' + WEBSITE_CALL_LABEL, {
      phone_conversion_number: MAIN_NUMBER_DISPLAY,
      // Google calls this only for visitors who came from an ad click.
      phone_conversion_callback: function (formattedNumber, mobileNumber) {
        whenReady(function () {
          swapNumbers(document, formattedNumber, mobileNumber);
        });
      }
    });
  }

  if (TEXT_CLICK_LABEL) {
    document.addEventListener('click', function (event) {
      var target = event.target;
      var link = target && target.closest ? target.closest('a[href^="sms:"]') : null;
      if (!link || typeof window.gtag !== 'function') return;
      window.gtag('event', 'conversion', { send_to: ADS_ID + '/' + TEXT_CLICK_LABEL });
    });
  }

  window.ifixxAdsContact = { swapNumbers: swapNumbers };
})();
