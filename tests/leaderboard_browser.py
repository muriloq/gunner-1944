"""Exercise the game over form against a temporary HTTP server and SQLite database."""
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from threading import Thread
from urllib.request import Request, urlopen

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from server import GameServer


def main():
    with TemporaryDirectory() as work, sync_playwright() as playwright:
        database = Path(work) / 'scores.sqlite3'
        browser = playwright.chromium.launch(args=[
            '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        ])
        with GameServer(('127.0.0.1', 0), database) as server:
            root = f'http://127.0.0.1:{server.server_port}'
            thread = Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                test_browser(browser, root)
                endpoint = root + '/api/scores'
                scores = []
                for number in range(12):
                    scores = submit(endpoint, f'Pilot {number}', 500 + number, number + 1)
                assert len(scores) == 10
                assert [entry['score'] for entry in scores] == list(range(511, 501, -1))
                assert submit(endpoint, 'pilot 11', 511, 33)[0] == {'name': 'pilot 11', 'score': 511, 'wave': 33}
            finally:
                server.shutdown()
                thread.join()
        with GameServer(('127.0.0.1', 0), database) as server:
            with server.connect() as db:
                assert db.execute('SELECT score, wave FROM scores WHERE name_key = ?', ('pilot 11',)).fetchone()[:] == (511, 33)
        browser.close()
    print('Hosted keyboard and touch entry, stage music, score ordering and SQLite persistence passed.')


def submit(url, name, score, wave):
    request = Request(url, json.dumps({'name': name, 'score': score, 'wave': wave}).encode(),
                      {'Content-Type': 'application/json'})
    with urlopen(request, timeout=5) as response:
        return json.load(response)['scores']


def test_browser(browser, root):
    context = browser.new_context(has_touch=True, viewport={'width': 760, 'height': 720})
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.add_init_script('window.requestAnimationFrame = () => 0')
    page.goto(root + '/?verify&seed=777')
    page.wait_for_function("positionFiring.openingReady", polling=100)
    page.keyboard.press('h')
    page.wait_for_function("positionFiring.sound.musicTrack==='usaf-blue' && positionFiring.sound.music.duration>30", polling=100)
    page.click('#btn-history')
    history = page.get_by_role('dialog', name='History')
    for link in history.get_by_role('link').all():
        assert link.get_attribute('target') == '_blank'
        assert link.get_attribute('href').startswith('blob:')
    with context.expect_page() as popup:
        history.get_by_role('link', name='Turret photo gallery (English)').click()
    gallery = popup.value
    gallery.get_by_role('heading', name='B-17 Gunner 1944 turret references').wait_for()
    gallery.close()
    page.keyboard.press('Escape')
    page.click('[data-score-board]:visible')
    page.get_by_text('Community scores are self-reported.').wait_for()
    page.get_by_text('No scores yet.').wait_for()
    page.keyboard.press('Escape')
    page.evaluate("""() => {
      const g=positionFiring;
      g.start(false);
      if (g.sound.musicTrack!=='raf-march') throw Error('First stage track');
      g.mission.stageReport={ready:true,stage:2,after:100};
      g.stageMode='play';
      g.state='stage';
      g.continueStage();
      if (g.sound.musicTrack!=='liberty-bell') throw Error('Second stage track');
      g.mission.wave=11;
      g.mission.killPoints=275;
      g.finish();
    }""")
    page.locator('#player-name').press_sequentially('Alpha H')
    assert page.evaluate("positionFiring.state==='over'")
    page.locator('#player-name').press('Enter')
    page.get_by_text('Result saved.', exact=False).wait_for()
    page.evaluate("""() => {
      const g=positionFiring;
      g.start(false);
      g.mission.wave=12;
      g.mission.killPoints=325;
      g.finish();
    }""")
    page.locator('#player-name').fill('')
    page.locator('#score-keyboard-toggle').tap()
    for character in 'BRAVO':
        page.locator('#score-keyboard').get_by_role('button', name=character, exact=True).tap()
    assert page.locator('#player-name').input_value() == 'BRAVO', page.locator('#player-name').input_value()
    page.locator('#score-submit').tap()
    page.get_by_text('Result saved.', exact=False).wait_for()
    page.locator('#gameover-screen [data-score-board]').tap()
    page.locator('#score-rows').get_by_text('BRAVO').wait_for()
    assert page.locator('#score-rows tr').first.inner_text().split() == ['1', 'BRAVO', '325', '12']
    assert not errors, errors
    context.close()


if __name__ == '__main__':
    main()
