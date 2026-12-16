"""
Package the HTML5 export (docs/) for a claude.ai artifact link.

The page must start the game once the document body exists (the host may run scripts earlier),
so the export's inline start-up is wrapped. Usage: python3 tools/publish/make_link_build.py <out dir>
Writes <out dir>/build/ (publish every file in it) with build/index.html as the page.
"""
import os
import re
import shutil
import sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
out = os.path.abspath(sys.argv[1])
build = os.path.join(out, "build")
shutil.rmtree(build, ignore_errors=True)
shutil.copytree(os.path.join(ROOT, "docs"), build)
src = open(os.path.join(build, "index.html")).read()
scripts = re.findall(r'<script src="[^"]+" crossorigin="anonymous"></script>', src)
inline = src[src.index("<body>") + 6:src.index("</body>")]
a = inline.index("(function() {")
b = inline.index("})();", a) + len("})();")
inline = (inline[:a] + "function ascendStart() {\n" + inline[a:b] +
          "\n}\nif (document.body) ascendStart();\nelse document.addEventListener('DOMContentLoaded', ascendStart);" + inline[b:])
page = """<!DOCTYPE html>
<html><head><meta charset="utf-8">
<title>Ascend play-test</title>
<meta name="claude:search" content="A play-test build of Ascend, a portrait mobile game made in GDevelop: place jump pads, ramps, bumpers, boosters, fans and cannons in a tower, launch a ball and watch the contraption fling it upward. Earn money from height and chain reactions to buy pieces, upgrades and floors. Placeholder art.">
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
<style>
  html, body { height: 100%; }
  body { margin: 0; padding: 0; background: #0e1226; overflow: hidden; color-scheme: dark; }
  #canvasArea { margin-left: auto; margin-right: auto; overflow: hidden; }
</style>
""" + "\n".join(scripts) + "\n</head><body>\n" + inline + "\n</body></html>\n"
open(os.path.join(build, "index.html"), "w").write(page)
for f in ("manifest.webmanifest", ".nojekyll"):
    p = os.path.join(build, f)
    if os.path.exists(p):
        os.remove(p)
print("link build:", build, "files:", sum(len(f) for _, _, f in os.walk(build)))
