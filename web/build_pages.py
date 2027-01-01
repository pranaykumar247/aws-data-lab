"""Make every page of the website from web/page.html, web/guides/ and the words below.

Run it from the main folder after you change any of those files:  uv run web/build_pages.py
"""
import ast
import json
import re
from pathlib import Path

VERSION = 14                          # raise this when a js or css file changes, so browsers fetch the new one
DAY = "2027-01-01"                    # the day the words last changed, for the sitemap and the guides
SITE = "https://pipeline.stackneev.com"
BRAND = "StackNeev"

# view: address, title in Google and in the browser tab, description in Google, short name
VIEWS = {
    "pipeline": ("/", "Data Pipeline Lab: Learn AWS Data Engineering | StackNeev",
        "Send a file through S3, EventBridge, Lambda, Step Functions, Glue and Athena, and see each step. Free, in your browser, with no AWS account.", "Pipeline"),
    "fix": ("/fix/", "Fix a Broken AWS Data Pipeline: Practice Problems | StackNeev",
        "Practise on three real AWS pipeline failures: Lambda not triggered, duplicate rows from Glue, and Athena HIVE_BAD_DATA. Edit the code in your browser.", "Fix it"),
    "workflows": ("/workflows/", "AWS Step Functions Examples You Can Run | StackNeev",
        "Run seven Step Functions patterns in your browser: sequence, Choice, Retry, Catch, Parallel, Map and approval. Make each one fail and read its JSON.", "Workflows"),
    "glue": ("/glue/", "AWS Glue Examples: 7 Common Jobs with Code | StackNeev",
        "See seven AWS Glue jobs with data before and after: remove duplicates, join, CSV to Parquet, partitions, bookmarks, crawlers and data quality.", "Glue"),
    "athena": ("/athena/", "Athena SQL Practice Questions in Your Browser | StackNeev",
        "Practise SQL for Amazon Athena with six questions that check your answer, and see how Parquet and partitions lower the cost of a query.", "Athena"),
    "missions": ("/missions/", "AWS Data Engineering Practice: 4 Missions | StackNeev",
        "Change the real Python and SQL behind a small AWS data pipeline. Four missions on S3, Lambda, Glue and Athena check your work in the browser.", "Missions"),
    "guide": ("/guide/", "S3, Lambda, Glue and Athena Explained Simply | StackNeev",
        "What S3, EventBridge, Lambda, Step Functions, Glue, SNS and Athena each do in a data pipeline, in simple words with one example.", "AWS guide"),
}

# file in web/guides: address, title, description, the exercise that goes with it
GUIDES = {
    "lambda-not-triggered": ("Lambda Not Triggered by an S3 Upload: How to Fix It | StackNeev",
        "A file reached S3 but Lambda never ran. Check the bucket setting, the EventBridge rule pattern, the prefix and the Lambda permission, step by step."),
    "glue-duplicate-rows": ("AWS Glue Job Creates Duplicate Rows: How to Fix It | StackNeev",
        "Your Glue job runs again and the row count grows. See why reruns, append mode and job bookmarks cause duplicates, with code that is safe to repeat."),
    "hive-bad-data": ("Athena HIVE_BAD_DATA Error: Causes and Fixes | StackNeev",
        "Athena stops with HIVE_BAD_DATA: Error parsing field value. Find the bad value, clean it in Glue, or read it with TRY_CAST. Examples included."),
}

ORGANIZATION = {"@type": "Organization", "@id": "https://stackneev.com/#organization", "name": BRAND, "url": "https://stackneev.com/",
    "logo": SITE + "/favicon-192.png", "sameAs": ["https://www.instagram.com/stackneev/", "https://github.com/stackneev"]}
PYODIDE = "https://cdn.jsdelivr.net/npm/pyodide@314.0.8/"
SCRIPTS = ["pipeline", "sql", "missions", "broken", "workflows", "glue", "athena", "app"]


def safe(text):
    return text.replace("&", "&amp;").replace('"', "&quot;").replace("<", "&lt;")


def path_to(address, *names):
    """The small path that Google can show above a result, such as Fix it > Lambda not triggered."""
    steps = [("Data Pipeline Lab", "/"), *names]
    return {"@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": i, "name": name, "item": SITE + place} for i, (name, place) in enumerate(steps, 1)]}


def head(address, title, description, facts, kind="website", lab=True, index=True):
    page = SITE + address
    lines = [
        '<meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width, initial-scale=1">',
        f"<title>{safe(title)}</title>",
        f'<meta name="description" content="{safe(description)}">',
        f'<meta name="robots" content="{"index, follow, max-image-preview:large" if index else "noindex"}">',
        f'<meta name="author" content="{BRAND}">',
        '<meta name="theme-color" content="#1b3bd9">',
        '<link rel="icon" href="/favicon.ico" sizes="48x48">',
        '<link rel="icon" href="/favicon-192.png" type="image/png" sizes="192x192">',
        '<link rel="apple-touch-icon" href="/apple-touch-icon.png">',
    ]
    if index:
        lines += [
            f'<link rel="canonical" href="{page}">',
            f'<meta property="og:type" content="{kind}">',
            f'<meta property="og:site_name" content="{BRAND} Lab">',
            f'<meta property="og:title" content="{safe(title.removesuffix(" | " + BRAND))}">',
            f'<meta property="og:description" content="{safe(description)}">',
            f'<meta property="og:url" content="{page}">',
            f'<meta property="og:image" content="{SITE}/web/preview.png">',
            '<meta property="og:image:width" content="1200">',
            '<meta property="og:image:height" content="630">',
            f'<meta property="og:image:alt" content="Data Pipeline Lab by {BRAND}">',
            '<meta name="twitter:card" content="summary_large_image">',
            '<script type="application/ld+json">' + json.dumps({"@context": "https://schema.org", "@graph": facts}).replace("<", "\\u003c") + "</script>",
        ]
    lines.append('<link rel="preload" href="/web/vendor/sora.woff2" as="font" type="font/woff2" crossorigin>')
    if lab:
        lines += [
            '<link rel="preload" href="/web/workflow.json" as="fetch" crossorigin>',
            f'<link rel="modulepreload" href="{PYODIDE}pyodide.mjs" fetchpriority="low">',
            f'<link rel="modulepreload" href="{PYODIDE}pyodide.asm.mjs" fetchpriority="low">',
            f'<link rel="preload" href="{PYODIDE}python_stdlib.zip" as="fetch" crossorigin fetchpriority="low">',
        ]
    lines += [f'<link rel="stylesheet" href="/web/style.css?v={VERSION}">', f'<script src="/web/theme.js?v={VERSION}"></script>']
    if lab:
        lines += [f'<script src="/web/{name}.js?v={VERSION}" defer></script>' for name in SCRIPTS]
    return "\n".join(lines)


def write(address, head_lines, body):
    note = "<!-- Made by web/build_pages.py. Change web/page.html or web/guides/ instead of this file. -->"
    file = Path(address.strip("/") or ".") / "index.html" if not address.endswith(".html") else Path(address.strip("/"))
    file.parent.mkdir(parents=True, exist_ok=True)
    file.write_text(f'<!doctype html>\n{note}\n<html lang="en">\n<head>\n{head_lines}\n</head>\n<body>\n{body}</body>\n</html>\n', encoding="utf-8", newline="\n")


def service_cards():
    """The guide's cards come from the same list as the laptop page, in web/pipeline.js."""
    code = Path("web/pipeline.js").read_text(encoding="utf-8")
    services = ast.literal_eval(re.search(r"const SERVICES = (\[.*?\n\]);", code, re.S)[1])
    repo = re.search(r'const REPO = "(.*?)"', code)[1]
    return "".join(f'''
    <article id="about-{name.replace(" ", "-")}"><h2>{name}</h2><p class="short">{short}</p>
      <h3>What it is for</h3><p>{purpose}</p>
      <h3>What it does here</h3><p>{here}</p>
      <p class="code">See it in <a href="{repo}{file}">{file}</a></p></article>''' for name, short, purpose, here, file in services)


def main():
    page = Path("web/page.html").read_text(encoding="utf-8").replace("<!-- SERVICES -->", service_cards())
    top, rest = page.split("<main", 1)
    bottom = page[page.rindex("</main>") + len("</main>\n"):]
    mains = dict(re.findall(r'(?s)<main id="(\w+)" data-view>(.*?)</main>', page))
    assert list(mains) == list(VIEWS) or set(mains) == set(VIEWS), "page.html and VIEWS have different views"

    def marked(address):
        return top.replace(f'<a href="{address}">', f'<a href="{address}" aria-current="page">')

    def view(name):
        address, title, *_ = VIEWS[name]
        return f'<main id="{name}" data-view data-path="{address}" data-title="{safe(title)}">{mains[name]}</main>\n'

    plain = re.sub(r"This page is a simulation\..*?No AWS service is involved\.", "The examples use the names from the lab, so change them to your own.", bottom)
    assert plain != bottom, "the last line of page.html changed"

    addresses = []
    for name, (address, title, description, short) in VIEWS.items():
        facts = [ORGANIZATION, {"@type": ["WebApplication", "LearningResource"], "name": title.removesuffix(" | " + BRAND), "url": SITE + address,
            "description": description, "applicationCategory": "EducationalApplication", "operatingSystem": "Any", "browserRequirements": "Requires JavaScript",
            "learningResourceType": "Interactive lab", "educationalLevel": "Beginner", "inLanguage": "en", "isAccessibleForFree": True,
            "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"}, "publisher": {"@id": ORGANIZATION["@id"]}}]
        if name == "pipeline":
            facts.append({"@type": "WebSite", "name": f"{BRAND} Lab", "alternateName": [f"Data Pipeline Lab by {BRAND}", "Data Pipeline Lab", "pipeline.stackneev.com"], "url": SITE + "/", "publisher": {"@id": ORGANIZATION["@id"]}})
        else:
            facts.append(path_to(address, (short, address)))
        others = "".join(view(other) for other in VIEWS if other != name)
        write(address, head(address, title, description, facts), marked(address) + view(name) + f"<template data-views>\n{others}</template>\n" + bottom)
        addresses.append(address)

    for name, (title, description) in GUIDES.items():
        address = f"/fix/{name}/"
        text = Path(f"web/guides/{name}.html").read_text(encoding="utf-8")
        heading = re.search(r"<h1>(.*?)</h1>", text)[1]
        facts = [ORGANIZATION, {"@type": "TechArticle", "headline": heading, "description": description, "url": SITE + address, "mainEntityOfPage": SITE + address,
            "image": SITE + "/web/preview.png", "datePublished": "2027-01-01", "dateModified": DAY, "inLanguage": "en",
            "author": {"@id": ORGANIZATION["@id"]}, "publisher": {"@id": ORGANIZATION["@id"]}}, path_to(address, ("Fix it", "/fix/"), (heading, address))]
        path = f'<p class="path"><a href="/fix/">Fix it</a> / {heading}</p>\n'
        write(address, head(address, title, description, facts, kind="article", lab=False), marked("/fix/") + f'<main class="guide">\n{path}{text}</main>\n' + plain)
        addresses.append(address)

    lost = '<main class="guide">\n<h1>This page does not exist</h1>\n<p>The address may have a typing mistake. <a href="/">Open the Data Pipeline Lab</a> or <a href="/fix/">fix a broken pipeline</a>.</p>\n</main>\n'
    write("/404.html", head("/404.html", f"Page not found | {BRAND}", "This page does not exist.", [], lab=False, index=False), top + lost + plain)
    entries = "".join(f"  <url><loc>{SITE}{address}</loc><lastmod>{DAY}</lastmod></url>\n" for address in addresses)
    Path("sitemap.xml").write_text(f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{entries}</urlset>\n', encoding="utf-8", newline="\n")
    Path("robots.txt").write_text(f"User-agent: *\nAllow: /\n\nSitemap: {SITE}/sitemap.xml\n", encoding="utf-8", newline="\n")
    print(f"Made {len(addresses)} pages, 404.html, sitemap.xml and robots.txt")


main()
