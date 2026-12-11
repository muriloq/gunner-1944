"""Build the standalone, player-facing History pages."""
import base64
from html import escape, unescape
import re
from urllib.parse import unquote, urlsplit

from .vendor.markdown2 import markdown

IMAGE_TYPES = {'.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp'}


def history_page(root):
    training = root / 'docs/wartime-gunnery.md'
    bombing = root / 'docs/wartime-bomb-runs.md'
    gallery = root / 'docs/turret-references.html'
    sections = {training: 'training', bombing: 'bombing', gallery: 'gallery'}

    def reference_url(document, href):
        url = urlsplit(unescape(href))
        if url.scheme in ('http', 'https'):
            return href
        if url.scheme or url.netloc:
            return None
        if not url.path:
            return href
        path = (document.parent / unquote(url.path)).resolve()
        section = sections.get(path)
        return f'#{section}' if section else None

    def render(document):
        source = document.read_text(encoding='utf-8')
        html = markdown(source, extras={
            'tables': None, 'header-ids': sections[document], 'toc': None,
        })
        toc = html.toc_html

        def embed_image(match):
            path = (document.parent / unquote(unescape(match[1]))).resolve()
            mime = IMAGE_TYPES.get(path.suffix.lower())
            if not mime or not path.is_relative_to(root) or not path.is_file():
                raise ValueError(f'Cannot embed History image {match[1]} from {document.name}')
            data = base64.b64encode(path.read_bytes()).decode('ascii')
            return f'src="data:{mime};base64,{data}" loading="lazy"'

        def format_link(match):
            url = reference_url(document, match[1])
            if url:
                return f'<a href="{url}">{match[2]}</a>'
            return f'<span title="{escape(unescape(match[1]), quote=True)}">{match[2]}</span>'

        html = re.sub(r'(?<=<img )src="([^"]+)"', embed_image, html)
        html = re.sub(r'<a href="([^"]+)">(.*?)</a>', format_link, html)
        html = html.replace('<table>', '<div class="table-scroll"><table>').replace('</table>', '</table></div>')
        if document == training and toc:
            first_heading, opening, rest = html.partition('</h1>')
            html = first_heading + opening + f'<details class="contents"><summary>Contents</summary>{toc}</details>' + rest
        return f'<article id="{sections[document]}">{html}</article>'

    gallery_source = gallery.read_text(encoding='utf-8')
    gallery_body = gallery_source[gallery_source.index('<h1>'):gallery_source.rindex('</html>')]
    stylesheet = (root / 'src/history.css').read_text(encoding='utf-8')
    return f"""<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>B-17 Gunner 1944 · History</title>
<style>{stylesheet}</style>
<header class="masthead">
  <div>
    <span class="game-title">B-17 Gunner 1944</span>
    <nav aria-label="History">
      <a href="#training">Wartime gunnery</a>
      <a href="#gallery">Turret gallery</a>
      <a href="#bombing">Bomb runs</a>
    </nav>
  </div>
</header>
<main>
{render(training)}
<article id="gallery">{gallery_body}</article>
{render(bombing)}
</main>
<script>
// Standalone files use blob:null URLs, where Chromium blocks ordinary fragment links.
document.addEventListener('click', event => {{
  const link = event.target.closest('a[href^="#"]');
  if (!link) return;
  const hash = link.getAttribute('href');
  const section = document.getElementById(hash.slice(1));
  if (!section) return;
  event.preventDefault();
  if (location.hash !== hash) history.pushState(null, '', location.href.split('#')[0] + hash);
  section.scrollIntoView();
  section.tabIndex = -1;
  section.focus({{preventScroll: true}});
}});
</script>
</html>
"""
