"""Inline images into a preview page: {{img:name.jpg}} -> data URI from assets/.

WeChat uploads embedded images itself when the article is pasted, so no image host is needed.
Usage: python3 build.py article   (reads article.src.html, writes article.html)
"""
import base64
import mimetypes
import pathlib
import re
import sys

root = pathlib.Path(__file__).parent
name = sys.argv[1]
src = (root / f"{name}.src.html").read_text()


def inline(m):
    path = root / "assets" / m.group(1)
    mime = mimetypes.guess_type(path.name)[0]
    return f"data:{mime};base64," + base64.b64encode(path.read_bytes()).decode()


(root / f"{name}.html").write_text(re.sub(r"\{\{img:([^}]+)\}\}", inline, src))
print(f"wrote {name}.html")
