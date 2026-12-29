#!/usr/bin/env python3
"""Puts the whole app into one HTML file, for a preview in a browser: python tools/onefile.py OUT.html
There it has only the practice stick and files. The serial port needs the desktop program."""
import base64, pathlib, re, sys
ui = pathlib.Path(__file__).resolve().parent.parent / "ui"
s = (ui / "index.html").read_text()
css = re.sub(r"url\((fonts/[\w-]+\.woff2)\)", lambda m: "url(data:font/woff2;base64," + base64.b64encode((ui / m[1]).read_bytes()).decode() + ")", (ui / "style.css").read_text())
s = re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>\n', "", s)
s = s.replace('<link rel="stylesheet" href="style.css">', "<style>\n" + css + "</style>")
s = re.sub(r'<script src="([\w.]+)"></script>', lambda m: "<script>\n" + (ui / m[1]).read_text().replace("</script", "<\\/script") + "</script>", s)
s = s.replace("</title>", """</title>
<script>window.OFP_PREVIEW = 1;</script>""", 1)
pathlib.Path(sys.argv[1]).write_text(s)
