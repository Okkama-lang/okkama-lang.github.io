"""Render the two successors essays without resetting the other article cards."""
from pathlib import Path
import html
import re
import subprocess
from article_fences import read_article

root = Path(__file__).resolve().parents[1]
articles = root / "articles"
index = articles / "index.html"
template = (articles / "caps-semantics" / "index.html").read_text()
begin = "<!-- BEGIN SUCCESSOR ARTICLES -->"
end = "<!-- END SUCCESSOR ARTICLES -->"
specs = [
    ("successors-object-model", "Language design",
     "What changes when an object builds its next state instead of changing in place?",
     [("pair.ok", "Swap two fields"), ("account-versions.ok", "Account versions and roles"),
      ("discarded-successor-invalid.ok", "Intentionally rejected: discarded result")]),
    ("successors-payment-transitions", "Practical guide",
     "A payment model with partial captures, explicit revisions, and tests that show what successors do and do not guarantee.",
     [("payment-tests.ok", "Payment contract tests"), ("payment-transitions.ok", "Payment and audit example"),
      ("unused-successor-invalid.ok", "Intentionally rejected: unused binding")]),
]
token = re.compile(
    r'"(?:[^"\\\n]|\\.)*"|//[^\n]*|\b(?:object|role|enum|Error|'
    r'has|let|cap|module|test|is|does|import|take|private|public|'
    r'confirm|throw|try|catch|panic|if|else|for|reduce|return|'
    r'int|bool|string|true|false|final|class|void|long|boolean)\b|\b\d+\b'
)

def highlight(match):
    klass, code = match.groups()
    code = html.unescape(code)
    out, start = [], 0
    for t in token.finditer(code):
        value = t[0]
        kind = ("string" if value.startswith('"') else "comment" if value.startswith("//")
                else "number" if value.isdigit() else "keyword")
        out.extend((html.escape(code[start:t.start()], quote=False),
                    f'<span class="article-token-{kind}">{html.escape(value, quote=False)}</span>'))
        start = t.end()
    out.append(html.escape(code[start:], quote=False))
    return f'<pre class="{klass}"><code>{"".join(out)}</code></pre>'

def render(slug, category, desc, downloads):
    folder = articles / slug
    raw = read_article(folder / "article.md")
    first, body = raw.split("\n", 1)
    assert first.startswith("# ")
    title = first[2:]
    safe = html.escape
    output = subprocess.run(
        ["pandoc", "--from=markdown-raw_html", "--to=html5", "--no-highlight", "--wrap=none"],
        input=body, text=True, capture_output=True, check=True,
    ).stdout
    output = re.sub(r'<pre class="((?:java|okkama|kotlin|csharp|sql)(?: [\w-]+)*)"><code>(.*?)</code></pre>',
                    highlight, output, flags=re.S)
    output = re.sub(r'<table>.*?</table>', lambda m:
                    '<div class="article-table" role="region" aria-label="Article table" tabindex="0">'
                    + m[0] + '</div>', output, flags=re.S)
    toc = "".join(f'<li><a href="#{anchor}">{text}</a></li>'
                  for anchor, text in re.findall(r'<h2 id="([^"]+)">(.+?)</h2>', output))
    links = " ".join(f'<a href="{safe(path, quote=True)}" download>{safe(label)} (.ok)</a>'
                     for path, label in downloads)
    for path, _ in downloads:
        assert (folder / path).is_file(), path
    main = f'''<main class="docs-reader article-reader" id="content">
<aside><nav class="docs-side" aria-label="On this page"><strong>On this page</strong><ol>{toc}</ol></nav></aside>
<article><header class="docs-bookhead"><p class="docs-kicker"><a href="/articles/">ARTICLES</a> / {safe(category.upper())}</p>
<h1>{safe(title)}</h1><p class="docs-lead">{safe(desc)}</p>
<div class="docs-meta article-downloads" aria-label="Download example programs">{links}</div>
</header><div class="docs-prose">
<p>Okkama examples were checked with the released Okkama 0.7.2 toolchain. Downloadable programs include the surrounding declarations and entry points. Files marked intentionally rejected should fail under <code>okkama check</code>.</p>
{output}
</div></article></main>'''
    page = re.sub(r'<title>[^<]*</title>', lambda _: f'<title>{safe(title)} · Okkama</title>', template, count=1)
    page = re.sub(r'<meta name="description" content="[^"]*">', lambda _:
                  f'<meta name="description" content="{safe(desc, quote=True)}">', page, count=1)
    page = page.replace('/articles/caps-semantics/', f'/articles/{slug}/', 1)
    page, replaced = re.subn(r'<main\b.*?</main>', lambda _: main, page, count=1, flags=re.S)
    assert replaced == 1
    (folder / "index.html").write_text(page)
    return f'''<a class="docs-card" href="/articles/{slug}/"><small>{safe(category.upper())} · ENGLISH</small>
<strong>{safe(title)}</strong><p>{safe(desc)}</p><span>Read article →</span></a>'''

cards = "\n".join(render(*spec) for spec in specs)
page = index.read_text()
block = f"{begin}\n{cards}\n{end}"
if begin in page:
    page, count = re.subn(re.escape(begin) + ".*?" + re.escape(end), lambda _: block, page, flags=re.S)
    assert count == 1
else:
    anchor = '<div class="docs-cards">'
    assert page.count(anchor) == 1
    page = page.replace(anchor, f"{anchor}\n{block}", 1)
index.write_text(page)
