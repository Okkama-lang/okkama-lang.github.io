# Okkama website

The source for [okkama-lang.github.io](https://okkama-lang.github.io/). GitHub Pages publishes the static files from the root of `develop`. No JavaScript build is needed. The standard-library reference at `/man/` is published separately.

## Preview

```sh
python3 -m http.server 8000
```

Open `http://localhost:8000/`. The site-wide stylesheet, Quickstart, Tutorial, and Docs work from the root of this preview. `/man/` is only available at the deployed origin.

## Update the language book

The English and Russian books are generated from a named release of the language repository. Edit the upstream Markdown, not the generated HTML. With Python 3, Git, and Pandoc installed:

```sh
git clone --depth 1 --branch v0.12.1 https://github.com/Okkama-lang/okkama.git ../okkama-book-source
python3 scripts/build-book.py ../okkama-book-source --tag v0.12.1
```

When moving to a new release, update the Quickstart links and version labels, rebuild the book, and verify each downloadable example against the new tagged release. The prepared examples are under `examples/quickstart/`. The working example must print all three states; the two intentionally rejected examples must exit non-zero and report the documented diagnostic.

## Articles

Articles are served as static HTML from `/articles/`. To edit the caps article,
modify `articles/okkama-caps/article.md` (not the generated `index.html`), then
regenerate the article with Python 3 and Pandoc (the existing listing is preserved):

```sh
python3 scripts/build-articles.py
```

The two downloadable Okkama examples are standalone. Check that they print
the same summary and both pass their contract test:

```sh
for example in articles/okkama-caps/account-{before,after}.ok; do
  okkama check "$example" &&
  okkama run "$example" &&
  okkama -t "$example" || exit 1
done
```

The successors essays use the same tools. Edit their `article.md` sources, then
run `python3 scripts/build-successor-articles.py` to update both pages and
their entries in the article listing.
