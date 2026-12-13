from pathlib import Path
import html, re, subprocess
from article_fences import read_article
root=Path(__file__).resolve().parents[1]
article_dir=root/'articles/okkama-caps'
p=article_dir/'article.md'
s=read_article(p)
title, subtitle = s.splitlines()[0][2:], s.splitlines()[2].strip('*')
desc="How a bank account can expose meaningful values without exposing its internal model, and how Okkama makes that boundary explicit."
def scaffold(title,desc,body,is_index):
 canon='https://okkama-lang.github.io/articles/'+('' if is_index else 'okkama-caps/')
 nav='<a href="/start/">Try Okkama</a><a href="/manifesto/">Manifesto</a><a href="/playground/">Playground</a><a href="/tutorial/">Tutorial</a><a href="/docs/">Docs</a><a href="/articles/"'+(' aria-current="page"' if is_index else ' aria-current="true"')+'>Articles</a><a href="/man/">Standard library</a><a class="nav-github" href="https://github.com/Okkama-lang/okkama">GitHub</a>'
 return f'''<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="description" content="{html.escape(desc,quote=True)}">
<title>{html.escape(title)} · Okkama</title>
<link rel="canonical" href="{canon}"><link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/docs/reader.css"><link rel="stylesheet" href="/articles/articles.css">
<script defer src="/app.js"></script>
</head><body class="docs-body">
<a class="skip-link" href="#content">Skip to content</a>
<header class="header"><div class="shell header-inner">
<a class="brand" href="/" aria-label="Okkama, home"><span class="brand-mark" aria-hidden="true">0&lt;</span><span>okkama<span class="brand-dot">.</span></span></a>
<button class="menu-toggle" type="button" aria-expanded="false" aria-controls="navigation" aria-label="Open menu"><span></span><span></span></button>
<nav class="nav" id="navigation" aria-label="Main navigation">{nav}</nav></div></header>
{body}
<footer class="footer"><div class="shell footer-inner"><a class="brand" href="/" aria-label="Okkama, home"><span class="brand-mark" aria-hidden="true">0&lt;</span><span>okkama<span class="brand-dot">.</span></span></a><p>Objects. Roles. Explicit transitions.</p><div><a href="/docs/">Docs</a><a href="/articles/">Articles</a><a href="https://github.com/Okkama-lang/okkama">GitHub</a></div></div></footer>
</body></html>
'''
body_md='\n'.join(s.splitlines()[4:]).lstrip()
render=subprocess.run(['pandoc','--from=markdown','--to=html5','--no-highlight','--wrap=none'],input=body_md,text=True,capture_output=True,check=True).stdout
def highlight(m):
 lang,code=m.group(1),html.unescape(m.group(2))
 lex=re.compile(r'("(?:[^"\\\\]|\\\\.)*"|//[^\n]*|\b(?:object|has|let|cap|module|test|is|public|final|class|private|record|return|interface|if|void|long|boolean|int|bool|string)\b|\b\d+\b)')
 parts=lex.split(code); out=[]
 for i,t in enumerate(parts):
  t1=html.escape(t,quote=False)
  if i%2:
   typ=('string' if t.startswith('"') else 'comment' if t.startswith('//') else 'number' if t.isdigit() else 'keyword')
   out.append(f'<span class="article-token-{typ}">{t1}</span>')
  else:out.append(t1)
 return f'<pre class="{lang}"><code>'+''.join(out)+'</code></pre>'
render=re.sub(r'<pre class="(java|okkama)"><code>(.*?)</code></pre>',highlight,render,flags=re.S)
render=re.sub(r'<table>.*?</table>',lambda m:'<div class="article-table" role="region" aria-label="Comparison table" tabindex="0">'+m[0]+'</div>',render,flags=re.S)
toc=''.join('<li><a href="#'+a+'">'+b+'</a></li>' for a,b in re.findall(r'<h2 id="([^"]+)">(.+?)</h2>',render))
article_body=f'''<main class="docs-reader article-reader" id="content">
<aside><nav class="docs-side" aria-label="On this page"><strong>On this page</strong><ol>{toc}</ol></nav></aside>
<article><header class="docs-bookhead"><p class="docs-kicker"><a href="/articles/">ARTICLES</a> / LANGUAGE DESIGN</p>
<h1>{html.escape(title)}</h1><p class="docs-lead">{html.escape(subtitle)}</p>
<div class="docs-meta article-downloads"><a href="account-before.ok" download>Before refactor (.ok)</a><a href="account-after.ok" download>After refactor (.ok)</a></div>
</header><div class="docs-prose">
{render}
</div></article></main>'''
(article_dir/'index.html').write_text(scaffold(title,desc,article_body,False))
index_body=f'''<main class="docs-home" id="content"><p class="docs-kicker">OKKAMA / ARTICLES</p>
<h1>Articles<span class="docs-dot">.</span></h1>
<p class="docs-lead">Technical essays on language design and building software that is easier to change.</p>
<div class="docs-cards"><a class="docs-card" href="/articles/okkama-caps/"><small>LANGUAGE DESIGN · ENGLISH</small>
<strong>{html.escape(title)}</strong><p>{desc}</p><span>Read article →</span></a></div>
</main>'''
listing = root/'articles/index.html'
if not listing.exists():
    listing.write_text(scaffold('Articles',desc,index_body,True))
