/* Meta Conversions API (server copy of the Pixel's Purchase event).
   Secrets come from the Pages project settings, never from this repo:
     META_CAPI_TOKEN        access token from Events Manager > dataset "Cucimato Website" > Settings > Conversions API
     META_TEST_EVENT_CODE   optional, only while testing (Events Manager > Test events), e.g. TEST12345; remove after
   The event_id is the HitPay payment request id, the same eventID payment.html gives the browser Pixel,
   so Meta counts a booking once even when both copies arrive. Email and name are SHA-256 hashed before sending. */

const PIXEL_ID = "1604557894770082";   // same as meta-pixel.js
const GRAPH = "https://graph.facebook.com/v21.0";

async function sha256(s) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}
const norm = (s) => String(s || "").trim().toLowerCase();

function cookie(request, name) {
  const m = (request.headers.get("cookie") || "").match(new RegExp("(?:^|;\\s*)" + name + "=([^;]+)"));
  return m ? decodeURIComponent(m[1]) : "";
}

// Builds the user_data block. Only what Meta needs to match the visit to an ad.
export async function metaUserData(request, { email, name } = {}) {
  const u = {
    client_user_agent: request.headers.get("user-agent") || undefined,
    client_ip_address: request.headers.get("cf-connecting-ip") || undefined,
    fbp: cookie(request, "_fbp") || undefined,
    fbc: cookie(request, "_fbc") || undefined,
  };
  const em = norm(email);
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { u.em = [await sha256(em)]; u.external_id = [await sha256(em)]; }
  const parts = norm(name).split(/\s+/).filter(Boolean);
  if (parts.length) u.fn = [await sha256(parts[0])];
  if (parts.length > 1) u.ln = [await sha256(parts[parts.length - 1])];
  return u;
}

// Sends one Purchase. Never throws: a failure here must not break the payment page.
export async function metaPurchase(env, { eventId, value, currency, contentName, sourceUrl, userData }) {
  const token = String(env.META_CAPI_TOKEN || "").trim();
  if (!token || !eventId) return { skipped: true };
  const body = {
    data: [{
      event_name: "Purchase",
      event_time: Math.floor(Date.now() / 1000),
      event_id: String(eventId),
      action_source: "website",
      event_source_url: sourceUrl,
      user_data: userData,
      custom_data: { value: Number(value) || 0, currency: currency || "MYR", content_name: contentName || "", content_type: "product" },
    }],
  };
  const test = String(env.META_TEST_EVENT_CODE || "").trim();
  if (test) body.test_event_code = test;
  try {
    const res = await fetch(`${GRAPH}/${PIXEL_ID}/events?access_token=${encodeURIComponent(token)}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) console.log("meta capi failed", res.status, JSON.stringify(d.error || d).slice(0, 300));
    return { ok: res.ok, received: d.events_received };
  } catch (e) {
    console.log("meta capi error", String(e).slice(0, 200));
    return { ok: false };
  }
}
