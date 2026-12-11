"""Serve the web game and its local SQLite leaderboard."""
import argparse
from contextlib import closing
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
import json
from pathlib import Path
import re
import shutil
import sqlite3
import unicodedata
from urllib.parse import urlsplit


ROOT = Path(__file__).resolve().parent
RANKING = 'ORDER BY score DESC, wave DESC, achieved ASC, name_key ASC LIMIT 10'
PUBLIC_FILES = {
    '/': ('index.html', 'text/html; charset=utf-8'),
    '/index.html': ('index.html', 'text/html; charset=utf-8'),
    '/README.md': ('README.md', 'text/plain; charset=utf-8'),
    '/docs/turret-references.html': ('docs/turret-references.html', 'text/html; charset=utf-8'),
    '/docs/bombing.md': ('docs/bombing.md', 'text/plain; charset=utf-8'),
    '/assets/music/player.html': ('assets/music/player.html', 'text/html; charset=utf-8'),
    '/assets/music/raf-march.mid': ('assets/music/raf-march.mid', 'audio/midi'),
}
WEB_BUNDLE = re.compile(r'/web-assets/(?:models|voice|music|history|game)-[0-9a-f]{16}\.js')


def read_result(payload):
    if not isinstance(payload, dict):
        raise ValueError('Invalid result')
    name, score, wave = (payload.get(key) for key in ('name', 'score', 'wave'))
    if not isinstance(name, str):
        raise ValueError('Invalid name')
    name = ' '.join(unicodedata.normalize('NFC', name).split())
    if not 1 <= len(name) <= 24 or any(unicodedata.category(char).startswith('C') for char in name):
        raise ValueError('Invalid name')
    if type(score) is not int or not -(2**53 - 1) <= score <= 2**53 - 1:
        raise ValueError('Invalid score')
    if type(wave) is not int or not 1 <= wave <= 2**53 - 1:
        raise ValueError('Invalid wave')
    return name, score, wave


def ranking(db):
    return [dict(row) for row in db.execute(f'SELECT name, score, wave FROM scores {RANKING}')]


class GameServer(ThreadingHTTPServer):
    def __init__(self, address, database):
        self.database = database
        database.parent.mkdir(parents=True, exist_ok=True)
        with closing(self.connect()) as db:
            db.execute('''CREATE TABLE IF NOT EXISTS scores (
                name_key TEXT PRIMARY KEY, name TEXT NOT NULL, score INTEGER NOT NULL,
                wave INTEGER NOT NULL, achieved TEXT NOT NULL
            )''')
            db.execute('''CREATE INDEX IF NOT EXISTS score_order
                ON scores (score DESC, wave DESC, achieved ASC, name_key ASC)''')
        super().__init__(address, GameRequest)

    def connect(self):
        db = sqlite3.connect(self.database)
        db.row_factory = sqlite3.Row
        return db


class GameRequest(BaseHTTPRequestHandler):
    def send_json(self, status, data):
        body = json.dumps(data, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(body)

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == '/api/scores':
            try:
                with closing(self.server.connect()) as db:
                    scores = ranking(db)
            except sqlite3.Error:
                self.send_json(HTTPStatus.SERVICE_UNAVAILABLE, {'error': 'Score database unavailable'})
                return
            self.send_json(HTTPStatus.OK, {'scores': scores})
            return
        asset = PUBLIC_FILES.get(path)
        if asset is None and WEB_BUNDLE.fullmatch(path):
            asset = (path[1:], 'text/javascript; charset=utf-8')
        if asset is None:
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        filename, content_type = asset
        try:
            if filename == 'index.html':
                data = (ROOT / filename).read_bytes()
                page = BytesIO(data.replace(b'<head>', b'<head>\n<script>const LOCAL_LEADERBOARD = true;</script>', 1))
            else:
                page = (ROOT / filename).open('rb')
        except FileNotFoundError:
            self.send_error(HTTPStatus.NOT_FOUND, 'Run python3 build.py first')
            return
        with page:
            page.seek(0, 2)
            self.send_response(HTTPStatus.OK)
            self.send_header('Content-Type', content_type)
            self.send_header('Content-Length', str(page.tell()))
            self.send_header('Cache-Control', 'no-store')
            self.end_headers()
            if self.command != 'HEAD':
                page.seek(0)
                shutil.copyfileobj(page, self.wfile)

    do_HEAD = do_GET

    def do_POST(self):
        if urlsplit(self.path).path != '/api/scores':
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if self.headers.get_content_type() != 'application/json' or not 0 < length <= 1024:
                raise ValueError('Expected a JSON score under 1 KB')
            name, score, wave = read_result(json.loads(self.rfile.read(length)))
        except (ValueError, RecursionError):
            self.send_json(HTTPStatus.BAD_REQUEST, {'error': 'Invalid player name, score or wave'})
            return
        try:
            with closing(self.server.connect()) as db, db:
                db.execute('''INSERT INTO scores (name_key, name, score, wave, achieved)
                    VALUES (?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
                    ON CONFLICT(name_key) DO UPDATE SET name=excluded.name, score=excluded.score,
                        wave=excluded.wave, achieved=excluded.achieved
                    WHERE excluded.score > scores.score
                        OR (excluded.score = scores.score AND excluded.wave > scores.wave)
                ''', (name.casefold(), name, score, wave))
                scores = ranking(db)
        except sqlite3.Error:
            self.send_json(HTTPStatus.SERVICE_UNAVAILABLE, {'error': 'Score database unavailable'})
            return
        self.send_json(HTTPStatus.OK, {'scores': scores})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--host', default='127.0.0.1')
    parser.add_argument('--port', type=int, default=8000)
    parser.add_argument('--database', type=Path, default=ROOT / 'var' / 'scores.sqlite3')
    args = parser.parse_args()
    with GameServer((args.host, args.port), args.database) as server:
        print(f'B-17 Gunner 1944 listening on http://{args.host}:{server.server_port}', flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    main()
