"""Read public arXiv metadata. Only a verified PER abstract can change the site."""
from html import unescape
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen
import os
import re
import time
import xml.etree.ElementTree as ET

PER = "PER: Learning Active Perception for Bimanual Manipulation via Role and Viewpoint Prediction"
AUTHORS = ["Wenjiang Xu", "Yanan Hao", "Pengfei Yi", "Yingjie Ma", "Wanting Li"]
ETOT = "Embodied Tree of Thoughts: Deliberate Manipulation Planning with Embodied World Model"
ABS = "https://arxiv.org/abs/"
SITE = Path("PER/index.html")
ID = r"\d{4}\.\d{5}"
last_request = 0


def fetch(url):
    # Serialize calls to all arXiv endpoints, including fallbacks.
    global last_request
    time.sleep(max(0, 3.5 - (time.monotonic() - last_request)))
    try:
        req = Request(url, headers={"User-Agent": "HEA1OR-PublicationMonitor/1.0 (+https://hea1or.github.io/PER/)"})
        with urlopen(req, timeout=35) as response:
            return response.read(6000000).decode("utf-8")
    finally:
        last_request = time.monotonic()


def clean(value):
    return " ".join(unescape(value).split()).casefold()


class Citation(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.fields = {}
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        if tag == "meta":
            attrs = dict(attrs)
            self.fields.setdefault(attrs.get("name"), []).append(attrs.get("content", ""))

    def matches(self, title, authors, identifier):
        names = [" ".join(reversed(a.split(", "))) for a in self.fields.get("citation_author", [])]
        paper = self.fields.get("citation_arxiv_id", [""])[0]
        return (re.fullmatch(re.escape(identifier) + r"(?:v\d+)?", paper)
                and clean(self.fields.get("citation_title", [""])[0]) == clean(title)
                and names[:len(authors)] == authors
                and (title != PER or len(names) == len(authors)))


def updated_etot():
    doc = fetch(ABS + "2512.08188")
    if not Citation(doc).matches(ETOT, ["Wenjiang Xu"], "2512.08188"):
        raise ValueError("Unexpected ETOT abstract page")
    history = doc.split('class="submission-history"', 1)[-1].split("</div>", 1)[0]
    versions = re.findall(r"\[v(\d+)\]", history)
    if not versions:
        raise ValueError("Missing ETOT submission history")
    version = max(map(int, versions))
    if version >= 2 and not Citation(doc).matches(ETOT, ["Wenjiang Xu", "Mingkang Zhang"], "2512.08188"):
        raise ValueError("Please check ETOT author order")
    return version


def recent():
    doc = fetch("https://arxiv.org/list/cs.RO/recent?skip=0&show=2000")
    entries = re.split(r"<dt\b[^>]*>", doc)[1:]
    if not entries:
        raise ValueError("No entries in the cs.RO list")
    ids = set()
    for entry in entries:
        hit = re.search(r"/abs/(" + ID + r")", entry)
        heading = re.search(r"""class=['"]list-title[^'"]*['"][^>]*>(.*?)</div>""", entry, re.S)
        if hit and heading:
            text = re.sub(r"<[^>]+>", " ", heading[1])
            if clean(text).removeprefix("title:").strip() == clean(PER):
                ids.add(hit[1])
    return ids


def by_author():
    query = urlencode({"search_query": 'au:"Wenjiang Xu"', "start": 0, "max_results": 25,
                       "sortBy": "submittedDate", "sortOrder": "descending"})
    feed = ET.fromstring(fetch("https://export.arxiv.org/api/query?" + query))
    if not feed.tag.endswith("}feed"):
        raise ValueError("Unexpected Atom response")
    ids = set()
    for item in feed.findall("{*}entry"):
        if clean(item.findtext("{*}title", "")) == clean(PER):
            hit = re.fullmatch(r"https?://arxiv.org/abs/(" + ID + r")(?:v\d+)?", item.findtext("{*}id", ""))
            if hit:
                ids.add(hit[1])
    return ids


def discover():
    try:
        ids = recent()
    except (ValueError, OSError) as exc:
        print("cs.RO unavailable, trying Atom:", exc)
        return by_author()
    # The Atom index is updated daily. Use it for older papers and missed runs.
    if not ids and (time.gmtime().tm_hour in (7, 8) or os.environ.get("GITHUB_EVENT_NAME") != "schedule"):
        try:
            ids = by_author()
        except (OSError, ValueError, ET.ParseError) as exc:
            print("Atom fallback unavailable:", exc)
    return ids


def render(html, identifier):
    if not re.fullmatch(ID, identifier):
        raise ValueError("Expected a public identifier")
    url = ABS + identifier
    if f'href="{url}"' in html:
        return html
    anchor = 'Project video</button><a class="pill" href="https://github.com/HEA1OR/PER"'
    row = '<div class="actions"><button class="pill black film">'
    if html.count(anchor) != 1 or html.count(row) != 1 or ABS in html:
        raise ValueError("Project navigation changed, please review it")
    link = f'<a class="pill" href="{url}" target="_blank" rel="noopener">arXiv</a>'
    html = html.replace(row, row.replace('class="actions"', 'class="actions" style="flex-wrap:wrap"'))
    return html.replace(anchor, anchor.replace("</button>", "</button>" + link))


def report(name, value):
    print(f"{name}={value}")
    if "GITHUB_OUTPUT" in os.environ:
        with open(os.environ["GITHUB_OUTPUT"], "a") as out:
            print(f"{name}={value}", file=out)
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as summary:
            print(f"* {name}: {value or 'awaiting public announcement'}", file=summary)


def main():
    try:
        version = updated_etot()
        report("ETOT", f"{ABS}2512.08188v{version}")
        report("replacement", "yes" if version >= 2 else "waiting")
    except (ValueError, OSError) as exc:
        print("::warning::Could not confirm ETOT status:", exc)
        report("replacement", "unknown")

    html = SITE.read_bytes().decode("utf-8")
    ids = set(re.findall(re.escape(ABS) + "(" + ID + ")", html)) or discover()
    if not ids:
        report("PER", "")
        return
    if len(ids) != 1:
        raise ValueError("Multiple candidates, refusing to guess")
    identifier = ids.pop()
    doc = fetch(ABS + identifier)
    if not Citation(doc).matches(PER, AUTHORS, identifier):
        raise ValueError("PER identifier, title or author mismatch")
    updated = render(html, identifier)
    if updated != html:
        SITE.write_bytes(updated.encode("utf-8"))
    report("PER", ABS + identifier)


if __name__ == "__main__":
    main()
