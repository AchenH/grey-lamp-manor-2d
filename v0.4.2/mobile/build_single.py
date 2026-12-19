# -*- coding: utf-8 -*-
"""Build a self-contained mobile play page (temporary adapter).

Why: on some mobile networks several separate <script src> requests to GitHub Pages
stall, which blocks DOMContentLoaded and leaves the boot screen frozen.
This bundles index.html + all CSS + all JS + mobile-plugin.js into play.html,
so the page needs only ONE html request to boot (assets are still loaded lazily).

Output: 游戏搭建区/mobile/play.html
"""
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)  # 游戏搭建区

INDEX = os.path.join(ROOT, "index.html")
PLUGIN = os.path.join(HERE, "mobile-plugin.js")
OUT = os.path.join(HERE, "play.html")

SKIP_BOOT_SCRIPT = (
    '<script data-glm="skip-boot">(function(){try{'
    "var u=new URL(location.href);"
    "if(u.searchParams.get('skipBoot')!=='1'){"
    "u.searchParams.set('skipBoot','1');"
    "history.replaceState(null,'',u.pathname+u.search+u.hash);}"
    '}catch(e){}})();</script>'
)


def main():
    html = open(INDEX, "r", encoding="utf-8").read()

    base = '<base href="../">\n' + SKIP_BOOT_SCRIPT
    if "<head>" not in html:
        print("ERROR: no <head> in index.html", file=sys.stderr)
        return 1
    html = html.replace("<head>", "<head>\n" + base, 1)

    def repl_css(m):
        href = m.group(1)
        path = os.path.join(ROOT, href)
        css = open(path, "r", encoding="utf-8").read()
        return '<style data-src="' + href + '">\n' + css + "\n</style>"

    html, n_css = re.subn(r'<link rel="stylesheet" href="([^"]+)">', repl_css, html)

    def repl_js(m):
        src = m.group(1)
        path = os.path.join(ROOT, src)
        js = open(path, "r", encoding="utf-8").read()
        js = js.replace("</script", "<\\/script")
        return '<script data-src="' + src + '">\n' + js + "\n</script>"

    html, n_js = re.subn(r'<script src="([^"]+)"></script>', repl_js, html)

    plugin = open(PLUGIN, "r", encoding="utf-8").read().replace("</script", "<\\/script")
    if "</body>" not in html:
        print("ERROR: no </body> in index.html", file=sys.stderr)
        return 1
    html = html.replace(
        "</body>",
        '<script id="glm-plugin-inline">\n' + plugin + "\n</script>\n</body>",
        1,
    )

    with open(OUT, "w", encoding="utf-8", newline="\n") as f:
        f.write(html)
    print("inlined css:", n_css, "js:", n_js, "->", OUT, os.path.getsize(OUT), "bytes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
