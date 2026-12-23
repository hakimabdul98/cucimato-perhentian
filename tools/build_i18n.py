"""Builds the translated pages: /ms/, /ar/, /fr/, /it/ (English stays at the site root).

  uv run --with beautifulsoup4 python -I tools/build_i18n.py          # build all languages
  uv run --with beautifulsoup4 python -I tools/build_i18n.py --keys   # write i18n/_keys.json (every text to translate)

How it works
- The English pages (index.html and the two guides) are the only source. Never edit /ms/... by hand.
- i18n/translations.json maps English text to the translation: { "Book a ferry": { "ms": "...", "ar": "...", "fr": "...", "it": "..." }, ... }.
  A key is either the plain text of a text node / attribute (alt, aria-label, placeholder, title, meta content),
  or the inner HTML of an element when it has inline tags, e.g. "Please be at the jetty <b>20 minutes</b> early."
- Text in script.js is translated in the browser by tx("English") from /i18n/<lang>.js (written here).
- Missing translations are listed at the end and simply stay in English on the page.
- Run it after every change to the English pages, script.js texts or a translation, then commit the output.
"""
import json, re, sys, hashlib
from pathlib import Path
from bs4 import BeautifulSoup, NavigableString, Comment, Tag

ROOT = Path(__file__).resolve().parent.parent
SITE = "https://cucimatoperhentianisland.my"
LANGS = {
    "ms": {"name": "Bahasa Melayu", "dir": "ltr"},
    "ar": {"name": "العربية", "dir": "rtl", "font": "https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap"},
    "fr": {"name": "Français", "dir": "ltr"},
    "it": {"name": "Italiano", "dir": "ltr"},
}
ALL = ["en"] + list(LANGS)
# English page -> its path on the site
PAGES = {"index.html": "/", "ferry-kuala-besut-perhentian.html": "/ferry-kuala-besut-perhentian", "kuala-besut-jetty.html": "/kuala-besut-jetty"}
PAGE_PATHS = set(PAGES.values())
SKIP_TAGS = {"script", "style", "svg", "noscript"}
ATTRS = ["alt", "aria-label", "placeholder", "title"]
META_CONTENT = {"description", "og:title", "og:description"}

# Texts that come from data in script.js (place names, trips, captions...). Listed so --keys and the
# missing-report know about them. Keep in step with the data objects in script.js.
JS_DATA = [
    "Kuala Besut Jetty", "Perhentian Island", "Rawa Island", "Redang Island", "Airport",
    "Ferry + Perhentian Island Snorkeling Trip", "Ferry + Rawa Island Snorkeling Trip", "Ferry + Redang Island Snorkeling Trip",
    "Perhentian Island Snorkeling Trip", "Rawa Island Snorkeling Trip", "Redang Island Snorkeling Trip",
    "5 Points Snorkeling Activity (Turtle, Fish, Corals & Refreshing Water)",
    "4 Points Snorkeling Activity (Rawa Island, Serenggeh Island, Bird Temple & Romantic Beach)",
    "7 Points Snorkeling Activity (Turtle, Fish, Redang Island, Lang Tengah Island)",
    "Minimum stay 2D1N", "Resorts or hotels around Perhentian Island (book your own stay)", "Return ferry transfer",
    "Snorkeling Guide", "Snorkeling Equipment Provided", "Free gift",
    "Snorkeling Perhentian Island trip", "Equipment provided", "Free breakfast buffet", "Free lunch",
    "Comfy accommodation at sunset view spot", "Beachfront accommodation", "Premium accommodation", "Seaview accommodation", "Resort",
    "Sunset Spot", "Fireshow", "Windmills", "Snorkeling", "Beachfront", "Seaview", "Premium Stay", "Honeymoon", "Beach", "Cultures",
    "Perhentian Island from above", "Aerial view of a Perhentian Island bay with boats heading to the jetty",
    "Snorkeling day out", "Friends in life jackets standing in clear shallow water",
    "Swimming with turtles", "Green sea turtle resting on the sandy seabed",
    "Floating together", "Group floating hand in hand in a circle in turquoise water",
    "Clownfish in the coral", "Clownfish hiding in a sea anemone on the coral reef",
    "Sunset with the crew", "Group sitting on the beach watching the sunset",
    "Island views", "Guest in a straw hat at a viewpoint above the turquoise sea",
    "Crystal clear water", "Snorkelers floating in clear water next to a boat",
    "Blacktip reef shark", "Blacktip reef shark swimming over coral with snorkelers above",
    "Lata Air Berani, Perhentian Island", "Group photo at Lata Air Berani, Perhentian Island",
    "Ready to cross", "Guests gathered at the jetty before the boat ride",
    "2 months ago", "5 months ago", "4 months ago",
    "Rawa Island Snorkeling Trip", "Redang & Lang Tengah Snorkeling Trip", "Windmills Hiking & Sunset View",
    "Windmills Sight-seeing & Romantic Beach", "Discovery Scuba Diving", "Fishing Trip", "Action Camera Rental", "day",
    "Kota Bharu Airport (KBR)", "Kuala Terengganu Airport (TGG)", "KBR Airport", "TGG Airport",
    "Car (1–4 pax)", "8-seater van", "12-seater van", "15-seater van", "Private", "Shared", "Private Trip", "Shared Trip",
    "7am and 4pm", "1–4 pax", "5–8 pax", "9–12 pax", "13–15 pax",
    "Perhentian", "Rawa", "Redang",
    # server messages (functions/api) shown in the booking sheet
    "5% off", "RM10 off",
    # plural / list helpers used by paxText() and joinOr()
    "{n} Adult", "{n} Adults", "{n} Child", "{n} Children", "{n} adult", "{n} adults", "{n} child", "{n} children", ", ", " or ",
    # booking sheet texts picked through T() (tx, or English for WhatsApp) and the done-screen steps
    "Airport Transfer (One-way)", "Airport Transfer (Return)", "{service} transfer{vehicle}: {pick} → {drop}.",
    "{service} transfer{vehicle}: {pick} → {drop} and back.", "Rooms are confirmed with the resort before any payment.",
    "Return ferry from Kuala Besut Jetty, with snorkeling trip.", "Ferry Ticket (One-way)", "One-way ferry: {route}.",
    "Return ferry: Kuala Besut Jetty ⇄ Perhentian Island.", "One-way, {service}", "Pick-up Time",
    "Request saved", "Press Send in WhatsApp", "Your details are already filled in", "Just now", "We check the room and reply on WhatsApp", "Usually within 24 hours", "Invoice and 50% deposit",
    "Sent by email and WhatsApp", "Booking confirmed", "Receipt after the deposit", "Invoice on its way",
    "Within 24 hours, by email and WhatsApp", "Pay the 50% deposit", "Bank transfer, details in the invoice",
    # missing-step labels in the booking panels
    "Select date", "Select return date", "Select depart time", "Select return time", "Enter passengers", "Time", "Enter number",
    "Choose airport", "Select time", "Choose transfer type", "Shared: min. 2 passengers",
]

norm = lambda s: re.sub(r"\s+", " ", s).strip()
# Never translated: symbols, numbers, prices, times ("8:00 AM", "8 AM – 5 PM"), handles, emails, phone numbers
SKIP_TEXT = re.compile(r"[\W\d_]*|RM\d+|@\w+|[\w.]+@[\w.]+|\+?[\d\s]+|[\d:,\s–-]*(?:AM|PM)(?:[\d:,\s–-]*(?:AM|PM))*")
# Brand and place names that stay the same in every language
SAME = {"Cucimato Perhentian Island", "CuciMato Pulau Perhentian", "Cucimato Pulau Perhentian", "WhatsApp", "Perhentian", "Rawa", "Redang",
        "Kuala Terengganu", "Jalan Pasar Lama, Kampung Kuala Besut", "Cucimato ©", "©<span id=\"year\"></span>",
        "Instagram @cucimatopulauperhentian", "Facebook CuciMato Pulau Perhentian", "TikTok @cucimatopulauperhentiann", "Threads @cucimatopulauperhentian"}


def inner(tag):
    return norm(tag.decode_contents(formatter=None))


def has_inline_tags(tag):
    return any(isinstance(c, Tag) for c in tag.children)


def page_url(path, lang):
    return path if lang == "en" else f"/{lang}{path}" if path != "/" else f"/{lang}/"


def map_href(href, lang):
    """Internal page links follow the language; assets become absolute paths."""
    if not href or href.startswith(("#", "http", "mailto:", "tel:", "data:", "javascript:")):
        if href and href.startswith(SITE):
            rest = href[len(SITE):] or "/"
            base, frag = (rest.split("#", 1) + [""])[:2]
            if base in PAGE_PATHS:
                return SITE + page_url(base, lang) + (("#" + frag) if frag else "")
        return href
    base, frag = (href.split("#", 1) + [""])[:2]
    if base in ("terms.html", "/terms", "terms"):
        return "/terms" + (("#" + frag) if frag else "")
    if base in PAGE_PATHS or base == "":
        return page_url(base or "/", lang) + (("#" + frag) if frag else "")
    if not base.startswith("/"):
        base = "/" + base
    return base + (("#" + frag) if frag else "")


def fix_srcset(v):
    return ", ".join(p.strip() if p.strip().startswith("/") else "/" + p.strip() for p in v.split(","))


def translate_tree(node, D, missing):
    """Top-down: whole element first (when it has inline tags), else its text nodes."""
    for c in list(node.children):
        if isinstance(c, Comment):
            continue
        if isinstance(c, NavigableString):
            key = norm(str(c))
            if not key or SKIP_TEXT.fullmatch(key) or key in SAME:
                continue
            if key in D:
                lead = " " if str(c)[:1].isspace() else ""
                trail = " " if str(c)[-1:].isspace() else ""
                c.replace_with(NavigableString(lead + D[key] + trail))
            else:
                missing.add(key)
            continue
        if not isinstance(c, Tag) or c.name in SKIP_TAGS or "lang" in (c.get("class") or []):
            continue
        translate_attrs(c, D, missing)
        # Sentences with inline tags (<b>, <a>, <span>) are translated whole, so each language keeps its own word order
        if has_inline_tags(c) and c.name in BLOCKS:
            key = inner(c)
            if key in D:
                c.clear()
                frag = BeautifulSoup(D[key], "html.parser")
                for n in list(frag.contents):
                    c.append(n)
            else:
                missing.add(key)
            for t in c.find_all(True):
                translate_attrs(t, D, missing)
            continue
        translate_tree(c, D, missing)


BLOCKS = {"p", "li", "h1", "h2", "h3", "summary", "td", "th"}


def translate_attrs(tag, D, missing):
    for a in ATTRS:
        v = tag.get(a)
        if v and norm(v) and not re.fullmatch(r"[\W\d_]*", norm(v)):
            if norm(v) in D:
                tag[a] = D[norm(v)]
            elif norm(v) not in SAME:
                missing.add(norm(v))


# Latin runs inside Arabic text ("8:00 AM – 5:00 PM", "Jalan Pasar Lama, Kampung Kuala Besut") keep their own
# left-to-right order when wrapped; single words and numbers are fine on their own.
LATIN_RUN = re.compile(r"[A-Za-z0-9+][A-Za-z0-9+:.,'()/%\- –]*[A-Za-z0-9)%]")


# Phone numbers, emails and @handles always read left to right with Latin digits,
# even when they stand alone in a right-to-left (Arabic) block, e.g. "+60 19 209 4669".
CONTACT_RUN = re.compile(r"\+?\d[\d \-]{5,}\d|[\w.+-]+@[\w-]+(?:\.[\w-]+)+|@[A-Za-z0-9_.]+")


def isolate_contacts(soup):
    for node in list(soup.body.find_all(string=True)):
        if isinstance(node, Comment) or node.parent.name in SKIP_TAGS or node.parent.name == "span" and node.parent.get("dir") == "ltr":
            continue
        text = str(node)
        if not CONTACT_RUN.search(text):
            continue
        if node.parent.name == "a" and text.strip() == "".join(node.parent.strings).strip() and CONTACT_RUN.fullmatch(text.strip()):
            node.parent["dir"] = "ltr"   # the whole link is the number/email: mark the link itself
            continue
        pieces, last = [], 0
        for mt in CONTACT_RUN.finditer(text):
            pieces.append(NavigableString(text[last:mt.start()]))
            sp = soup.new_tag("span", attrs={"dir": "ltr"}); sp.string = mt.group(0)
            pieces.append(sp); last = mt.end()
        pieces.append(NavigableString(text[last:]))
        for pc in pieces:
            node.insert_before(pc)
        node.extract()


def isolate_latin(soup):
    for node in list(soup.body.find_all(string=True)):
        if isinstance(node, Comment) or node.parent.name in SKIP_TAGS or node.parent.name == "span" and node.parent.get("dir") == "ltr":
            continue
        text = str(node)
        if not re.search(r"[\u0600-\u06FF]", text):
            continue
        pieces, last = [], 0
        for mt in LATIN_RUN.finditer(text):
            run = mt.group(0)
            if " " not in run.strip() and not re.search(r"AM|PM", run):
                continue
            pieces.append(NavigableString(text[last:mt.start()]))
            sp = soup.new_tag("span", attrs={"dir": "ltr"}); sp.string = run
            pieces.append(sp); last = mt.end()
        if not pieces:
            continue
        pieces.append(NavigableString(text[last:]))
        for pc in pieces:
            node.insert_before(pc)
        node.extract()


def translate_json(o, D, lang, missing):
    if isinstance(o, dict):
        return {k: (translate_json(v, D, lang, missing) if k not in ("@id", "logo", "image", "@type", "@context", "priceCurrency", "price", "telephone", "email") else v) for k, v in o.items()}
    if isinstance(o, list):
        return [translate_json(v, D, lang, missing) for v in o]
    if isinstance(o, str):
        if o.startswith(SITE):
            return map_href(o, lang)
        if o in D:
            return D[o]
        if " " in o and len(o) > 12 and o not in SAME:
            missing.add(o)
        return o
    return o


def hreflang_block(path):
    links = [f'<link rel="alternate" hreflang="{l}" href="{SITE}{page_url(path, l)}">' for l in ALL]
    links.append(f'<link rel="alternate" hreflang="x-default" href="{SITE}{path}">')
    return "<!-- hreflang -->\n  " + "\n  ".join(links) + "\n  <!-- /hreflang -->"


def set_hreflang_in_source(src_name, path):
    p = ROOT / src_name
    s = p.read_text(encoding="utf-8")
    s2 = re.sub(r"<!-- hreflang -->.*?<!-- /hreflang -->", hreflang_block(path), s, flags=re.S)
    if s2 != s:
        p.write_text(s2, encoding="utf-8")


def build_page(src_name, path, lang, D, missing, js_ver):
    soup = BeautifulSoup((ROOT / src_name).read_text(encoding="utf-8"), "html.parser")
    html = soup.html
    html["lang"] = lang
    if LANGS[lang]["dir"] == "rtl":
        html["dir"] = "rtl"
    head = soup.head
    # title + meta texts
    if soup.title and norm(soup.title.string or "") in D:
        soup.title.string = D[norm(soup.title.string)]
    elif soup.title:
        missing.add(norm(soup.title.string or ""))
    for m in head.find_all("meta"):
        key = m.get("name") or m.get("property")
        if key in META_CONTENT:
            v = norm(m.get("content", ""))
            if v in D:
                m["content"] = D[v]
            else:
                missing.add(v)
        if m.get("property") == "og:url":
            m["content"] = SITE + page_url(path, lang)
    canon = head.find("link", rel="canonical")
    if canon:
        canon["href"] = SITE + page_url(path, lang)
    og_locale = soup.new_tag("meta", attrs={"property": "og:locale", "content": {"ms": "ms_MY", "ar": "ar_AR", "fr": "fr_FR", "it": "it_IT"}[lang]})
    head.append(og_locale)
    if LANGS[lang].get("font"):
        head.append(soup.new_tag("link", attrs={"href": LANGS[lang]["font"], "rel": "stylesheet"}))
    # structured data
    for sc in soup.find_all("script", type="application/ld+json"):
        data = json.loads(sc.string)
        data = translate_json(data, D, lang, missing)
        if isinstance(data, dict) and data.get("@type") == "TravelAgency":
            data["url"] = SITE + page_url("/", lang)
        sc.string = "\n  " + json.dumps(data, ensure_ascii=False, indent=2).replace("\n", "\n  ") + "\n  "
    # body texts and attributes
    translate_tree(soup.body, D, missing)
    if LANGS[lang]["dir"] == "rtl":
        isolate_contacts(soup)
        isolate_latin(soup)
    # links and asset paths
    for t in soup.find_all(True):
        for a in ("href", "src"):
            if t.get(a) and not (t.name == "link" and t.get("rel") and "alternate" in t.get("rel")) and not t.has_attr("data-lang"):
                if t.name == "link" and t.get("rel") == ["canonical"]:
                    continue
                t[a] = map_href(t[a], lang)
        if t.get("srcset"):
            t["srcset"] = fix_srcset(t["srcset"])
        if t.get("style") and "url(" in t["style"]:
            t["style"] = re.sub(r"url\((?!/|http)", "url(/", t["style"])
    # language menu: links to this page in every language, current one marked
    for a in soup.select(".lang__menu a[data-lang]"):
        l = a["data-lang"]
        a["href"] = page_url(path, l)
        if l == lang:
            a["aria-current"] = "true"
        elif a.has_attr("aria-current"):
            del a["aria-current"]
    for cur in soup.select(".lang__cur"):
        cur.string = lang.upper()
    for sm in soup.select(".lang summary"):
        sm["aria-label"] = D.get("Language", "Language")
    # translations for script.js load first
    main_js = soup.find("script", src=re.compile(r"script\.js"))
    if main_js:
        main_js.insert_before(soup.new_tag("script", attrs={"src": f"/i18n/{lang}.js?v={js_ver}"}))
    out = ROOT / lang / src_name
    out.parent.mkdir(exist_ok=True)
    text = str(soup)
    text = text.replace("<!DOCTYPE html>", "<!doctype html>", 1)
    if not text.lower().startswith("<!doctype"):
        text = "<!doctype html>\n" + text
    text = text.replace("<html", "<!-- Generated by tools/build_i18n.py from /" + src_name + " and i18n/translations.json. Do not edit by hand. -->\n<html", 1)
    out.write_text(text, encoding="utf-8")


# Strings inside tx(...) that are not texts (arguments of .replace(), mode names)
IGNORE_JS = {"Ferry + ", " Snorkeling Trip", "ferry", "hotel", "ret", "{snorkel}"}


def js_keys():
    """Literal strings passed to tx() in script.js."""
    s = (ROOT / "script.js").read_text(encoding="utf-8")
    keys = set()
    for m in re.finditer(r"\btx\(", s):
        i, depth, j = m.end(), 1, m.end()
        while j < len(s) and depth:
            ch = s[j]
            if ch in "\"'`":
                q = ch; j += 1
                while j < len(s) and s[j] != q:
                    j += 2 if s[j] == "\\" else 1
            elif ch == "(":
                depth += 1
            elif ch == ")":
                depth -= 1
            j += 1
        arg = s[i:j - 1]
        first = arg.split(", {")[0]
        for lit in re.findall(r'"((?:[^"\\]|\\.)*)"', first):
            if lit.strip():
                keys.add(lit.replace('\\"', '"'))
    return keys


def collect_html_keys():
    """Everything the page build would look up (for --keys)."""
    keys = set()
    for src, path in PAGES.items():
        missing = set()
        # translate with an empty dictionary: every text lands in `missing`
        soup = BeautifulSoup((ROOT / src).read_text(encoding="utf-8"), "html.parser")
        if soup.title:
            missing.add(norm(soup.title.string or ""))
        for m in soup.head.find_all("meta"):
            if (m.get("name") or m.get("property")) in META_CONTENT:
                missing.add(norm(m.get("content", "")))
        for sc in soup.find_all("script", type="application/ld+json"):
            translate_json(json.loads(sc.string), {}, "ms", missing)
        translate_tree(soup.body, {}, missing)
        keys |= missing
    return keys


def main():
    if "--keys" in sys.argv:
        keys = sorted(collect_html_keys() | ((js_keys() | set(JS_DATA)) - IGNORE_JS) | {"Language"})
        (ROOT / "i18n").mkdir(exist_ok=True)
        (ROOT / "i18n" / "_keys.json").write_text(json.dumps(keys, ensure_ascii=False, indent=1), encoding="utf-8")
        print(len(keys), "keys -> i18n/_keys.json")
        return
    for src, path in PAGES.items():
        set_hreflang_in_source(src, path)
    wanted = (js_keys() | set(JS_DATA)) - IGNORE_JS
    master = json.loads((ROOT / "i18n" / "translations.json").read_text(encoding="utf-8"))
    for lang in LANGS:
        D = {en: tr[lang] for en, tr in master.items() if tr.get(lang)}
        payload = json.dumps(D, ensure_ascii=False, separators=(",", ":"))
        ver = hashlib.sha1(payload.encode()).hexdigest()[:8]
        (ROOT / "i18n" / f"{lang}.js").write_text(f"/* Generated by tools/build_i18n.py from i18n/translations.json */\nwindow.CM_I18N={payload};\n", encoding="utf-8")
        missing = set()
        for src, path in PAGES.items():
            build_page(src, path, lang, D, missing, ver)
        # payment.html translates itself (it reads the language from /<lang>/payment): a plain copy
        (ROOT / lang / "payment.html").write_bytes((ROOT / "payment.html").read_bytes())
        missing |= {k for k in wanted if k not in D and k not in SAME}
        missing.discard("")
        print(f"{lang}: {len(D)} translations, {len(missing)} missing")
        for k in sorted(missing):
            print("   -", k[:110])


if __name__ == "__main__":
    main()
