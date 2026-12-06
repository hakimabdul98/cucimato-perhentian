/* Meta Pixel (Facebook / Instagram ads tracking)

   To switch it on: put the Pixel ID from Meta Events Manager in PIXEL_ID below and push.
   While PIXEL_ID is empty nothing loads and cmTrack() does nothing.

   It only runs on the real domain, so local previews and test copies don't mix into the ad data.
   After changing this file, bump ?v= in the <script src="/meta-pixel.js?v=..."> tags so browsers fetch it again.
   Add ?pixeltest=1 to a page address to try it anywhere (e.g. with Events Manager > Test events).

   Events sent:
     PageView          every page (here)
     Contact           any WhatsApp link clicked (here)
     ViewContent       Book a ferry / Ground packages / Airport / Hotel tab opened (script.js)
     AddToCart         booking form opened for a trip (script.js)
     InitiateCheckout  sent to HitPay, with the amount to pay (script.js)
     Lead              booking sent without online payment: hotel request or invoice by email (script.js)
     Purchase          payment confirmed by HitPay on /payment, with the amount paid (payment.html)
   cmTrack(name, params, eventID): eventID is the HitPay payment id where there is one, so the same
   booking can later be matched with the server copy (Conversions API) and isn't counted twice. */
(function () {
  var PIXEL_ID = "1604557894770082";   // dataset "Cucimato Website" in the CuciMato Pulau Perhentian business portfolio
  var DOMAIN = "cucimatoperhentianisland.my";

  window.cmTrack = function () {};
  var test = /[?&]pixeltest=1\b/.test(location.search);
  if (!PIXEL_ID || (location.hostname !== DOMAIN && location.hostname !== "www." + DOMAIN && !test)) return;

  /* Meta's standard loader */
  !function (f, b, e, v, n, t, s) {
    if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); };
    if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = "2.0"; n.queue = [];
    t = b.createElement(e); t.async = !0; t.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s);
  }(window, document, "script", "https://connect.facebook.net/en_US/fbevents.js");

  // no automatic button-click events (SubscribedButtonClick): only the events listed above
  fbq("set", "autoConfig", false, PIXEL_ID);
  fbq("init", PIXEL_ID);
  fbq("track", "PageView");

  window.cmTrack = function (name, params, eventID) {
    try { fbq("track", name, params || {}, eventID ? { eventID: String(eventID) } : undefined); } catch (e) {}
  };

  // WhatsApp clicks count as Contact (links are added by script.js too, so listen on the whole page)
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest('a[href*="wa.me/"], a[href*="api.whatsapp.com"]');
    if (a) window.cmTrack("Contact", { content_name: "WhatsApp" });
  }, true);
})();
