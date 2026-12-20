"""Small loopback-only preview. Serve only public app resources and fixed field forecasts."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit
from pathlib import Path
from threading import Lock
import json
import mimetypes
import time

from engine import aws

ROOT=Path(__file__).resolve().parent
ASSETS={'index.html','style.css','mark.svg','manrope-latin-wght-normal.woff2',
        'archive.js','forecast.js','app.js','terrain.js','winter.js','winter.css','Manrope-LICENSE.txt','valley.png','lake.png'}
lock=Lock()
cache={}


def forecast():
    today=aws.ist_today()
    with lock:
        if cache.get('date')==today and time.monotonic()<cache['expires']:
            return cache['result']
        fields=json.loads((ROOT.parent/'backtest/cache/fields_used.json').read_text(encoding='utf8'))
        result=aws.handler({'fields':fields,'date':today,'brief':True})
        if result['errors'] or len(result['results'])!=2:
            raise RuntimeError("Incomplete forecast")
        cache.update(date=today,result=result,expires=time.monotonic()+900)
        return result


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        name=urlsplit(self.path).path.lstrip('/') or 'index.html'
        if name=='api/tonight':
            try:
                body=json.dumps(forecast(),allow_nan=False).encode()
            except Exception:
                return self.send_error(503,'Forecast unavailable')
            mime='application/json'
        elif name in ASSETS:
            body=(ROOT/name).read_bytes()
            mime=mimetypes.guess_type(name)[0] or 'application/octet-stream'
        else:
            return self.send_error(404)
        self.send_response(200)
        self.send_header('Content-Type',mime)
        self.send_header('Content-Length',str(len(body)))
        self.send_header('Cache-Control','no-cache')
        self.end_headers()
        self.wfile.write(body)


if __name__=='__main__':
    print('Paala at http://127.0.0.1:4173/',flush=True)
    ThreadingHTTPServer(('127.0.0.1',4173),Handler).serve_forever()
