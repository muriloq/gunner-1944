"""Check the static distribution and WebGL recovery with local Chromium."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import sys
from threading import Thread

from playwright.sync_api import sync_playwright


def main(directory):
    handler = partial(SimpleHTTPRequestHandler, directory=directory)
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as playwright:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            browser = playwright.chromium.launch(args=[
                '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
            ])
            page = browser.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=3, has_touch=True)
            errors = []
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.goto(f'http://127.0.0.1:{server.server_port}/?verify')
            assert page.locator('script[defer][src^="./web-assets/"]').count() == 5
            page.get_by_role('heading', name='B-17G Gunner', exact=True).wait_for()
            page.locator('#btn-opening').tap()
            page.wait_for_function("positionFiring.state === 'hangar' && positionFiring.canvas.width > 300")
            assert page.evaluate("!positionFiring.leaderboard.hosted && positionFiring.canvas.width === 780")

            with page.context.expect_page() as credits_tab:
                page.get_by_role('link', name='Credits', exact=True).click()
            credits = credits_tab.value
            credits.get_by_role('heading', name='Photographs, illustrations and nose art').wait_for()
            credits.close()
            page.bring_to_front()

            page.evaluate("""() => {
              const game=positionFiring, renderer=game.renderer;
              game.start(false);
              const extension=renderer.gl.getExtension('WEBGL_lose_context');
              window.previousRenderer=renderer;
              window.activeMission=game.mission;
              window.restoreGraphics=()=>extension.restoreContext();
              extension.loseContext();
            }""")
            page.get_by_text('Graphics paused. Restoring the display…').wait_for()
            page.evaluate('window.restoreGraphics()')
            page.wait_for_function("""() => {
              const game=positionFiring;
              return game.openingReady && game.renderer!==window.previousRenderer;
            }""")
            assert page.evaluate("positionFiring.state==='play' && positionFiring.mission===window.activeMission && positionFiring.renderer.gl.getError()===0")
            test_local_scores(page)
            assert not errors, errors
            test_held_mouse(browser, f'http://127.0.0.1:{server.server_port}/?verify')
            browser.close()
        finally:
            server.shutdown()
            thread.join()
    print('Static boot, credits, WebGL recovery, local scores and held mouse fire passed.')


def test_local_scores(page):
    page.evaluate("""() => {
      const game=positionFiring;
      game.start(false);
      game.mission.wave=7;
      game.mission.killPoints=275;
      game.finish();
    }""")
    assert 'SCORE 275' in page.locator('#go-stats').inner_text()
    assert page.locator('#player-name').is_enabled()
    page.locator('#score-keyboard-toggle').tap()
    for character in 'ACE':
        page.locator('#score-keyboard').get_by_role('button', name=character, exact=True).tap()
    page.locator('#score-submit').tap()
    page.get_by_text('Result saved.', exact=False).wait_for()

    page.reload()
    page.locator('#btn-opening').tap()
    page.locator('#title-screen [data-score-board]').tap()
    page.get_by_text('Leaderboard for this browser.', exact=True).wait_for()
    row=page.locator('#score-rows tr').get_by_text('ACE', exact=True)
    row.wait_for()
    assert page.locator('#score-rows tr').first.inner_text().split() == ['1', 'ACE', '275', '7']


def test_held_mouse(browser, url):
    page=browser.new_page(viewport={'width': 1280, 'height': 800})
    page.add_init_script('window.requestAnimationFrame = () => 0')
    page.goto(url)
    page.wait_for_function('positionFiring.openingReady', polling=100)
    page.locator('#btn-opening').click()
    page.evaluate("""() => {
      const g=positionFiring;
      g.start(false);
      g.render=()=>{};
      const m=g.mission;
      m.updateFlight=()=>{};
      m.groups=[];
      m.jamRandom=()=>1;
      m.crewInput=side=>side===m.side?{id:'target',range:110,angles:[0,0],eligible:true}:false;
      g.last=null;
      let now=0;
      g.frame(now);
      window.advanceCombat=steps=>{
        for (let i=0;i<steps;i++) g.frame(now+=100);
        return m.guns[m.side].belt;
      };
    }""")
    page.mouse.move(300, 760)
    page.mouse.down()
    assert page.evaluate("""() => {
      const g=positionFiring;
      return g.mouseFire && g.canvas.hasPointerCapture(g.mousePointer) && !document.pointerLockElement;
    }""")
    assert page.evaluate('window.advanceCombat(34)') >= 7
    assert page.evaluate('positionFiring.mission.rhythm.bursting')
    before_release=page.evaluate('window.advanceCombat(9)')
    page.mouse.up()
    assert not page.evaluate('positionFiring.mouseFire')
    assert page.evaluate('window.advanceCombat(4)') == before_release
    assert not page.evaluate('positionFiring.mission.rhythm.bursting')
    page.close()


if __name__ == '__main__':
    main(Path(sys.argv[1]).resolve())
