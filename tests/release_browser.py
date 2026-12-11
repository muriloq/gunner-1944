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
            assert not errors, errors
            browser.close()
        finally:
            server.shutdown()
            thread.join()
    print('Static boot, credits, high-DPI render budget and WebGL recovery passed.')


if __name__ == '__main__':
    main(Path(sys.argv[1]).resolve())
