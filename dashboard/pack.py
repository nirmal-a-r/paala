"""Make an offline demo file from the same sources as the hosted app."""
from base64 import b64encode
from pathlib import Path
import re
import sys

HERE = Path(__file__).resolve().parent


def text(name):
    return (HERE/name).read_text(encoding="utf-8")


def uri(name, mime):
    return "data:" + mime + ";base64," + b64encode((HERE/name).read_bytes()).decode("ascii")


def pack():
    html = text("index.html")
    scripts = re.findall(r'<script defer src="([^"]+)"></script>', html)
    styles = re.findall(r'<link rel="stylesheet" href="([^"]+)">', html)
    html = re.sub(r'<link rel="(?:preload|stylesheet)" [^>]+>|<script defer [^>]+></script>', '', html)
    brand = uri('mark.svg', 'image/svg+xml')
    html = html.replace('"mark.svg"', '"'+brand+'"')
    css = '\n'.join(text(name) for name in styles)
    css = css.replace('url(valley.png)', 'var(--landscape)').replace('url(lake.png)', 'var(--lake)')
    css = css.replace('manrope-latin-wght-normal.woff2', uri('manrope-latin-wght-normal.woff2','font/woff2'))
    assets = ':root{--landscape:url('+uri('valley.png','image/png')+');--lake:url('+uri('lake.png','image/png')+')}'
    html = html.replace('</head>', '<style>'+assets+'\n'+css+'</style>\n</head>')
    chunks = []
    for name in scripts:
        script = text(name)
        if '</script' in script.lower():
            raise ValueError('Unsafe closing tag in '+name)
        chunks.append('<script>\n'+script+'\n</script>')
    license_text = text('Manrope-LICENSE.txt')
    return html.replace('</body>', '\n'.join(chunks)+'\n<!--\n'+license_text+'\n-->\n</body>')


if __name__ == "__main__":
    dest = Path(sys.argv[1]) if len(sys.argv)>1 else Path("Paala.html")
    if dest.resolve() == HERE/"index.html":
        raise SystemExit("Choose a path outside the source entry point.")
    dest.write_bytes(pack().encode('utf-8'))
    print(dest.resolve())
