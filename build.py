#!/usr/bin/env python3
"""Build the static web and standalone editions of B-17 Gunner 1944."""
import base64
import argparse
import hashlib
from collections import defaultdict
import json
import math
from pathlib import Path
import struct
import zipfile

from tools.history import history_page
from tools.pack_models import pack_models

ROOT = Path(__file__).resolve().parent
WAIST_ORIGIN = 3.8  # Native model Z at the waist datum, in meters
BALL_NATIVE_Z = 2.10
BALL_OPENING_RADIUS = .66
BALL_OPENING_SIDES = 48
DORSAL_NATIVE_Z = -4.95
DORSAL_OPENING_RADIUS = .665
WINDOWS = [(1, .05, 1.25), (-1, -1.15, .05)]
BOTTOM, TOP = -.20, .66
LINER = .977
MODELS = {
    'B17G': 'B17G_Exterior',
    'CABIN': 'B17G_Interior_Blockout',
}


def sub(a, b):
    return tuple(x - y for x, y in zip(a, b))


def cross(a, b):
    return (a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0])


def unit(v):
    length = math.hypot(*v)
    return tuple(x / length for x in v) if length else (0, 1, 0)


def mix(a, b, t):
    return tuple(x + (y-x)*t for x, y in zip(a, b))


def fuselage(obj):
    points, faces = [], []
    group = ''
    for line in obj.decode().splitlines():
        fields = line.split()
        if not fields:
            continue
        if fields[0] == 'v':
            x, y, z = map(float, fields[1:4])
            points.append((x, z, -y))
        elif fields[0] == 'g':
            group = fields[1]
        elif fields[0] == 'f' and group == 'fuselage':
            ids = [int(field.split('/')[0])-1 for field in fields[1:]]
            faces.extend((ids[0], ids[j], ids[j+1]) for j in range(1, len(ids)-1))
    sums = defaultdict(lambda: [0, 0, 0])
    for face in faces:
        a, b, c = (points[i] for i in face)
        normal = cross(sub(b, a), sub(c, a))
        for i in face:
            for k in range(3):
                sums[points[i]][k] += normal[k]
    normals = {p: unit(n) for p, n in sums.items()}
    return [[points[i] + normals[points[i]] for i in f] for f in faces]


def split_plane(poly, distance):
    inside, outside = [], []
    for a, b in zip(poly, poly[1:] + poly[:1]):
        da, db = distance(a), distance(b)
        ai, bi = da >= 0, db >= 0
        (inside if ai else outside).append(a)
        if ai != bi:
            p = mix(a, b, da/(da-db))
            inside.append(p)
            outside.append(p)
    return inside, outside


def split(poly, axis, boundary, sign):
    return split_plane(poly, lambda p: sign*(p[axis]-boundary))


def remove_volume(tris, distances):
    result = []
    for poly in tris:
        if any(all(distance(p) < 0 for p in poly) for distance in distances):
            result.append(poly)
            continue
        for distance in distances:
            poly, outside = split_plane(poly, distance)
            result.extend([outside[0], outside[j], outside[j+1]] for j in range(1, len(outside)-1))
            if len(poly) < 3:
                break
    return result


def axis_planes(planes):
    return [lambda p, axis=axis, value=value, sign=sign: sign*(p[axis]-value)
            for axis, value, sign in planes]


def cut(tris, planes):
    return remove_volume(tris, axis_planes(planes))


def keep_volume(tris, distances):
    result = []
    for poly in tris:
        for distance in distances:
            poly, _ = split_plane(poly, distance)
            if len(poly) < 3:
                break
        result.extend([poly[0], poly[j], poly[j+1]] for j in range(1, len(poly)-1))
    return result


def turret_opening(center_z, radius, surface):
    planes = [surface]
    apothem = radius * math.cos(math.pi / BALL_OPENING_SIDES)
    for i in range(BALL_OPENING_SIDES):
        angle = (i+.5) * math.tau / BALL_OPENING_SIDES
        x, z = math.cos(angle), math.sin(angle)
        planes.append(lambda p, x=x, z=z: apothem - x*p[0] - z*(p[2]-center_z))
    return planes


def turret_collar(skin, center_z, outer_radius, inner_radius, inner_y, upper):
    def surface_at(x, z):
        heights = []
        for a, b, c in skin:
            e, f = sub(b, a), sub(c, a)
            det = e[0]*f[2] - e[2]*f[0]
            if abs(det) < 1e-10:
                continue
            dx, dz = x-a[0], z-a[2]
            u = (dx*f[2] - dz*f[0]) / det
            v = (e[0]*dz - e[2]*dx) / det
            if u >= -1e-8 and v >= -1e-8 and u+v <= 1+1e-8:
                heights.append(a[1] + u*e[1] + v*f[1])
        return max(heights) if upper else min(heights)

    outer, inner = [], []
    for i in range(BALL_OPENING_SIDES):
        angle = i*math.tau / BALL_OPENING_SIDES
        x, z = math.cos(angle), math.sin(angle)
        r = outer_radius+.012
        ox, oz = x*r, center_z+z*r
        outer.append((ox, surface_at(ox, oz)+(.003 if upper else -.003), oz))
        inner.append((inner_radius*x, inner_y, center_z+inner_radius*z))

    triangles = []
    for i in range(BALL_OPENING_SIDES):
        j = (i+1) % BALL_OPENING_SIDES
        for a, b, c in [(outer[i],outer[j],inner[j]), (outer[i],inner[j],inner[i])]:
            n = unit(cross(sub(b, a), sub(c, a)))
            triangles.append((a+n,b+n,c+n))
    return triangles


def mesh(tris):
    flat = [v for t in tris if math.hypot(*cross(sub(t[1][:3], t[0][:3]), sub(t[2][:3], t[0][:3]))) > 1e-9
            for p in t for v in p]
    return base64.b64encode(struct.pack(f'<{len(flat)}f', *flat)).decode()


def glb_triangles(glb, name):
    size = struct.unpack_from('<I', glb, 12)[0]
    doc = json.loads(glb[20:20+size])
    node = next(node for node in doc['nodes'] if node['name'] == name)
    attributes = doc['meshes'][node['mesh']]['primitives'][0]['attributes']

    def vectors(index):
        accessor = doc['accessors'][index]
        view = doc['bufferViews'][accessor['bufferView']]
        start = size+28+view.get('byteOffset', 0)+accessor.get('byteOffset', 0)
        end = start+accessor['count']*12
        return list(struct.iter_unpack('<3f', glb[start:end]))

    vertices = [p+n for p, n in zip(vectors(attributes['POSITION']), vectors(attributes['NORMAL']))]
    return [vertices[i:i+3] for i in range(0, len(vertices), 3)]


def indexed_skin(glb, name):
    size = struct.unpack_from('<I', glb, 12)[0]
    doc = json.loads(glb[20:20+size])

    def values(index, row):
        accessor = doc['accessors'][index]
        view = doc['bufferViews'][accessor['bufferView']]
        offset = size+28+view.get('byteOffset', 0)+accessor.get('byteOffset', 0)
        stride = struct.calcsize(row)
        return list(struct.iter_unpack(row, glb[offset:offset+stride*accessor['count']]))

    node = next(node for node in doc['nodes'] if node['name']==name)
    for primitive in doc['meshes'][node['mesh']]['primitives']:
        attrs = primitive['attributes']
        points = [p+n for p,n in zip(values(attrs['POSITION'],'<3f'),values(attrs['NORMAL'],'<3f'))]
        indices = [i for i, in values(primitive['indices'],'<H')]
        yield from ([points[i] for i in indices[k:k+3]] for k in range(0,len(indices),3))


def decal_skin(skin, region, side):
    z0,z1,y0,y1 = region
    selection = axis_planes([(0,.018*side,side),(1,y0,1),(1,y1,-1),(2,z0,1),(2,z1,-1)])
    projected = []
    for face in keep_volume(skin,selection):
        for x,y,z,nx,ny,nz in face:
            u = (z-z0)/(z1-z0)
            projected.extend((x+side*.009,y,z,nx,ny,nz,u if side<0 else 1-u,(y1-y)/(y1-y0)))
    return base64.b64encode(struct.pack(f'<{len(projected)}f',*projected)).decode()


def bomber_marking_data(cabin, liberator):
    unpacked = list(struct.iter_unpack('<6f',base64.b64decode(cabin['outerFuselage'])))
    fortress = [unpacked[i:i+3] for i in range(0,len(unpacked),3)]
    b24 = list(indexed_skin(liberator,'Exterior_fuselage'))
    data = {key:[decal_skin(skin,region,side) for side in (-1,1)] for key,skin,region in [
        ('B17G',fortress,(-9.27,-6.68,-.63,.38)), ('B24J',b24,(-9.28,-6.61,-.60,.44))]}
    for key,skins,region in [
        ('B17G',[(1, cabin['tailFin']),(-1,cabin['tailFin'])],(7.33,9.73,1.22,2.72)),
        ('B24J',[(1,'Exterior_twin_fin_-1'),(-1,'Exterior_twin_fin_1')],(7.13,9.24,1.08,2.36)),
    ]:
        for side,source in skins:
            if key=='B17G':
                points = list(struct.iter_unpack('<6f',base64.b64decode(source)))
                faces = [points[i:i+3] for i in range(0,len(points),3)]
            else:
                faces = [f for f in indexed_skin(liberator,source)
                         if all(side*p[3]>.5 for p in f)]
            data[key].append(decal_skin(faces,region,side))
    return data


def waist_framing(lining):
    """Fit the interior frames and stringers to the actual cabin cross-sections."""
    def section(z):
        native_z = WAIST_ORIGIN-z
        edges = []
        for tri in lining:
            points = []
            for a, b in zip(tri, tri[1:] + tri[:1]):
                if a[2] == native_z:
                    points.append(a[:2])
                if min(a[2], b[2]) < native_z < max(a[2], b[2]):
                    points.append(mix(a[:2], b[:2], (native_z-a[2])/(b[2]-a[2])))
            if len(points) >= 2:
                edges.append((points[0], points[1]))
        return edges

    def fit(z, angle, inset, edges):
        x, y = math.cos(angle), math.sin(angle)
        distances = []
        for a, b in edges:
            dx, dy = sub(b, a)
            den = x*dy-y*dx
            if abs(den) < 1e-9:
                continue
            s = (a[0]*y-a[1]*x)/den
            if -1e-8 <= s <= 1+1e-8:
                distances.append((a[0]*dy-a[1]*dx)/den)
        radius = max(distances)-inset
        return [round(x*radius, 6), round(y*radius, 6), round(z, 6)]

    def rings(stations, inset):
        result = []
        for z in stations:
            edges = section(z)
            result.append([fit(z, i*math.tau/64, inset, edges) for i in range(64)])
        return result

    stringers = [[] for _ in range(8)]
    for i in range(93):
        z = -2.37+i*.05
        edges = section(z)
        for path, angle in zip(stringers, [-2.55,-1.96,-1.18,-.59,.63,1.17,1.96,2.51]):
            path.append(fit(z, angle, .020, edges))

    floor = []
    for i in range(97):
        z = -2.48 + i*(2.29+2.48)/96
        y = -.498
        bounds = [mix(a, b, (y-a[1])/(b[1]-a[1]))[0] for a, b in section(z)
                  if min(a[1], b[1]) <= y < max(a[1], b[1])]
        floor.append([round(z, 6), round(min(bounds)+.015, 6), round(max(bounds)-.015, 6)])

    return dict(
        ribs=rings([-2.36,-1.71,-1.17,-.55,.03,.61,1.27,1.84,2.18], .036),
        bulkheads=rings([-2.42,2.23], .008),
        stringers=stringers,
        floor=floor,
    )


def geometry(obj, exterior):
    raw = fuselage(obj)
    opaque = [split(tri, 2, -10.1, 1)[0] for tri in raw]
    opaque = [[p[0], p[i], p[i+1]] for p in opaque for i in range(1, len(p)-1)]
    # Preserve the cheek, cockpit and radio recesses from v7.
    recesses = [
        (1, -.165, .405, -8.975, -8.325), (-1, -.165, .405, -9.475, -8.825),
        *((s, y0, y1, z0, z1) for s in (-1, 1) for y0, y1, z0, z1 in
          [(.53, 3.53, -8.75, -6.4), (.85, 2.35, .45, 1.15)]),
    ]
    apertures = [(s, BOTTOM, TOP, WAIST_ORIGIN-z1, WAIST_ORIGIN-z0) for s, z0, z1 in WINDOWS]

    def remove_openings(surface, openings):
        for side, y0, y1, z0, z1 in openings:
            surface = cut(surface, [(0, 0, side), (1, y0, 1), (1, y1, -1), (2, z0, 1), (2, z1, -1)])
        return surface

    tail_opening = [(2, 9.84, 1), (0, -.365, 1), (0, .365, -1), (1, .43, 1), (1, .885, -1)]
    # The Cheyenne gun mount needs a clear sweep at the end of the fairing.
    tail_gun_opening = [(2, 10.75, 1), (1, .65, -1)]
    ball_opening = turret_opening(BALL_NATIVE_Z, BALL_OPENING_RADIUS, lambda p: -.45-p[1])
    dorsal_opening = turret_opening(DORSAL_NATIVE_Z, DORSAL_OPENING_RADIUS, lambda p: p[1]-.53)

    def turret_recesses(skin):
        for opening in (ball_opening, dorsal_opening, axis_planes(tail_opening), axis_planes(tail_gun_opening)):
            skin = remove_volume(skin, opening)
        return skin

    shell = turret_recesses(remove_openings(opaque, recesses + apertures))
    liner_raw = [[(p[0]*LINER, p[1]*LINER, *p[2:]) for p in t] for t in opaque]
    liner = turret_recesses(remove_openings(liner_raw, recesses + apertures))

    def wall(side, y, z, lining=False):
        best = 0
        for a, b, c in raw:
            if not min(a[2], b[2], c[2])-1e-8 <= z <= max(a[2], b[2], c[2])+1e-8:
                continue
            dy, dz = y / LINER - a[1] if lining else y - a[1], z - a[2]
            e, f = sub(b, a), sub(c, a)
            den = e[1]*f[2]-e[2]*f[1]
            if abs(den) < 1e-12:
                continue
            u, v = (dy*f[2]-dz*f[1])/den, (dz*e[1]-dy*e[2])/den
            if u >= -1e-8 and v >= -1e-8 and u+v <= 1+1e-8:
                best = max(best, side*(a[0]+u*e[0]+v*f[0]))
        if not best:
            raise ValueError(f'No fuselage at {side}, {y}, {z}')
        return side*best*(LINER if lining else 1)

    trim, stations = [], []
    for (side, y0, y1, z0, z1), (_, game_z0, game_z1) in zip(apertures, WINDOWS):
        outer = [(y0-.042, z0-.045), (y1+.042, z0-.045), (y1+.042, z1+.045), (y0-.042, z1+.045)]
        opening = [(y0, z0), (y1, z0), (y1, z1), (y0, z1)]
        for j in range(4):
            k = (j+1) % 4
            strips = []
            for a, b, lining, outset in [(outer[j], outer[k], False, .012),
                                        (opening[j], opening[k], False, .012),
                                        (opening[j], opening[k], True, -.020),
                                        (outer[j], outer[k], True, -.020)]:
                row = []
                for i in range(33):
                    y, z = mix(a, b, i/32)
                    row.append((wall(side, y, z, lining)+side*outset, y, z))
                strips.append(row)
            for m in range(len(strips)-1):
                for a, b, c, d in zip(strips[m], strips[m][1:], strips[m+1], strips[m+1][1:]):
                    n = unit(cross(sub(b, a), sub(c, a)))
                    trim.extend([(a+n,b+n,c+n),(b+n,d+n,c+n)])
        z = (z0+z1)/2
        y = -.024
        stations.append(dict(side=side, base=[wall(side, y, z)-side*.545, y, z],
                             opening=[game_z0, game_z1, y0, y1]))
    # The exterior GLB already has a rectangular gap around its old ball model.
    # Replace that belly section from the continuous skin before fitting the collar.
    belly = axis_planes([(1, -.45, -1), (2, BALL_NATIVE_Z-.80, 1), (2, BALL_NATIVE_Z+.80, -1)])
    outer = remove_volume(glb_triangles(exterior, 'Exterior_fuselage'), belly) + keep_volume(raw, belly)
    roof = axis_planes([(1, .53, 1), (2, DORSAL_NATIVE_Z-.76, 1), (2, DORSAL_NATIVE_Z+.76, -1)])
    outer = turret_recesses(remove_volume(outer, roof) + keep_volume(raw, roof))
    fin = cut(glb_triangles(exterior, 'Exterior_fin'), [(2, 9.83, 1), (1, .927, -1)])
    # The v7 stabilizer roots extend through the rear gunner's compartment.
    # Taper the relief toward the leading edge and keep the outer tailplanes.
    tailplanes = []
    for side in (-1, 1):
        root_relief = [lambda p: p[2] - 10.20,
                       lambda p, side=side: .43 + side*p[0],
                       lambda p, side=side: .25 + .48*(p[2]-10.20) + side*p[0]]
        tailplanes.extend(remove_volume(glb_triangles(exterior, f'Exterior_tailplane_{side}'), root_relief))
    ball = dict(center=[0, -1.05, WAIST_ORIGIN-BALL_NATIVE_Z], radius=BALL_OPENING_RADIUS, sides=BALL_OPENING_SIDES)
    return dict(shell=mesh(shell), liner=mesh(liner), frames=mesh(trim), tailFin=mesh(fin),
                tailplanes=mesh(tailplanes),
                outerFuselage=mesh(outer), ballMount=ball, waistFraming=waist_framing(liner_raw),
                ballCollar=mesh(turret_collar(raw, BALL_NATIVE_Z, BALL_OPENING_RADIUS, .601, -.78, False)),
                dorsalCollar=mesh(turret_collar(raw, DORSAL_NATIVE_Z, DORSAL_OPENING_RADIUS, .648, .984, True)),
                stations=stations, waistOrigin=WAIST_ORIGIN)


def main(web_dir=None, check=False, offline_only=False):
    source = ROOT / 'src'
    with zipfile.ZipFile(ROOT / 'B17G_Asset_Pack_v7.zip') as package:
        models = {key: base64.b64encode(package.read(f'models/{stem}.glb')).decode()
                  for key, stem in MODELS.items()}
        cabin = geometry(package.read('originals/B17G.obj'), package.read('models/B17G_Exterior.glb'))
    models['P51D'] = base64.b64encode((ROOT / 'assets/mustang/p51d.glb').read_bytes()).decode()
    for key in ('FW190', 'BF109', 'SPITFIRE', 'ME262', 'FW190D9', 'ME163', 'ME410', 'P47D', 'P38J'):
        models[key] = base64.b64encode((ROOT / 'assets/fighters' / f'{key.lower()}.glb').read_bytes()).decode()
    for key in ('B17G', 'B24J'):
        path = ROOT / 'assets/bombers' / f'{key.lower()}-cockpit.glb'
        models[f'{key}_COCKPIT'] = base64.b64encode(path.read_bytes()).decode()
    liberator = (ROOT / 'assets/bombers/b24j-exterior.glb').read_bytes()
    models['B24J'] = base64.b64encode(liberator).decode()
    models['BOMB_500'] = base64.b64encode((ROOT / 'assets/bomb-run/bomb-500.glb').read_bytes()).decode()
    models, images = pack_models(models)
    scripts = ['math.js', 'aircraft.js', 'audio.js', 'materials.js', 'renderer.js', 'cabin.js', 'flight-instruments.js', 'mission.js', 'bomber-markings.js',
               'ui.js', 'instruments.js', 'radar.js', 'leaderboard.js', 'game.js']
    art_models = f'const V7_MODELS = {json.dumps(models)};\nconst V7_CABIN = {json.dumps(cabin)};'
    art_models += f'\nconst MODEL_IMAGES = {json.dumps(images)};'
    radio = json.loads((source / 'radio-voices.json').read_text(encoding='utf-8'))
    radio.update(json.loads((source / 'stage-voices.json').read_text(encoding='utf-8')))
    radio.update(json.loads((source / 'multikill-voices.json').read_text(encoding='utf-8')))
    for kind in ('overheat', 'jam'):
        radio[kind] = base64.b64encode((source / f'{kind}-voice.pcm').read_bytes()).decode()
    voice = f'const RADIO_VOICES = {json.dumps(radio)};'
    photos = {key: base64.b64encode((ROOT / 'assets/bomb-run' / name).read_bytes()).decode()
              for key, name in [('B17G', 'b17-release.jpg'), ('B24J', 'b24-release.jpg')]}
    declarations = f'const BOMB_RUN_PHOTOS = {json.dumps(photos)};'
    art = ROOT/'assets/bombers/nose-art'
    markings = json.loads((art/'roster.json').read_text(encoding='utf-8'))
    for name, row in markings.items():
        for kind in ('portrait','decal'):
            path = art/f'{name}-{kind}.png'
            if path.exists():
                row[kind] = base64.b64encode(path.read_bytes()).decode()
    declarations += f'\nconst BOMBER_MARKINGS = {json.dumps(markings)};'
    declarations += f'\nconst BOMBER_DECAL_SKINS = {json.dumps(bomber_marking_data(cabin,liberator))};'
    paint_folder = ROOT/'assets/fighters/p47d-liveries'
    liveries = {}
    for key,name in [('hairless-joe','Hairless Joe'), ('anamosa-ii','Anamosa II'), ('eileen','Eileen')]:
        liveries[key] = {'name':name,'textures':{
            slot+'.png':base64.b64encode((paint_folder/f'{key}-{slot}.jpg').read_bytes()).decode()
            for slot in ('paint1','paint1-starboard','cowl')
        }}
    declarations += f'\nconst P47_LIVERIES = {json.dumps(liveries)};'
    paint_folder = ROOT/'assets/liveries'
    liveries = json.loads((paint_folder/'roster.json').read_text(encoding='utf-8'))
    for key, livery in liveries.items():
        livery['texture'] = base64.b64encode((paint_folder/f'{key.lower()}.jpg').read_bytes()).decode()
    declarations += f'\nconst AIRFRAME_LIVERIES = {json.dumps(liveries)};'
    music = ROOT / 'assets' / 'music'
    soundtrack = {path.stem:base64.b64encode(path.read_bytes()).decode() for path in sorted(music.glob('*.mp3'))}
    music_tracks = f'const SOUNDTRACKS = {json.dumps(soundtrack)};'
    # Keep the gallery's own script tags inside the generated JavaScript string.
    reference_page = json.dumps(history_page(ROOT), ensure_ascii=False).replace('<', r'\u003c')
    declarations += f'\nconst HISTORY_PAGE = {reference_page};'
    contents = '\n\n'.join((source / name).read_text(encoding='utf-8') for name in scripts)
    credits = (ROOT / 'docs/third-party-notices.html').read_text(encoding='utf-8')
    declarations += '\nconst RELEASE_CREDITS = ' + json.dumps(credits).replace('<', r'\u003c') + ';'
    opening_art = base64.b64encode((ROOT / 'assets/opening/sentimental-journey.jpg').read_bytes()).decode()
    page = (source / 'page.html').read_text(encoding='utf-8').replace('__OPENING_ART__', opening_art)
    sections = {'models': art_models, 'voice': voice, 'music': music_tracks, 'history': declarations}
    if web_dir is not None:
        publish_web(web_dir, page, sections, contents)
        return
    if not offline_only:
        publish_web(ROOT, page, sections, contents, check=check)
    if check:
        return
    data = '\n'.join(sections.values())
    output = (page + f'<script>\n"use strict";\n{data}\n{contents}\n</script>\n</body>\n</html>\n').encode()
    offline = ROOT / 'dist' / 'offline' / 'index.html'
    offline.parent.mkdir(parents=True, exist_ok=True)
    offline.write_bytes(output)


def publish_web(destination, page, sections, contents, *, check=False):
    assets = destination / 'web-assets'
    if not check:
        assets.mkdir(parents=True, exist_ok=True)
    files = {
        **sections,
        'game': "const STATIC_HOST = typeof LOCAL_LEADERBOARD === 'undefined';\n" + contents,
    }
    tags = []
    expected = set()

    def publish(path, data):
        if check:
            if not path.is_file() or path.read_bytes() != data:
                raise SystemExit(f'{path.relative_to(destination)} differs from the reproducible web build. Run python3 build.py.')
        else:
            path.write_bytes(data)

    for key, script in files.items():
        data = ('"use strict";\n' + script).encode()
        if len(data) >= 100 * 2**20:
            raise SystemExit(f'{key} bundle exceeds the 100 MiB GitHub file limit ({len(data):,} bytes)')
        digest = hashlib.sha256(data).hexdigest()[:16]
        path = assets / f'{key}-{digest}.js'
        publish(path, data)
        expected.add(path)
        tags.append(f'<script defer src="./web-assets/{path.name}"></script>')
    # Deferred scripts execute in document order after the cover markup is available.
    page = page.replace('</head>', '\n'.join(tags) + '\n</head>', 1)
    publish(destination / 'index.html', (page + '\n</body>\n</html>\n').encode())
    bundles = {path for key in files for path in assets.glob(f'{key}-' + '[0-9a-f]' * 16 + '.js')}
    obsolete = bundles - expected
    if check:
        if obsolete:
            raise SystemExit('Obsolete web bundles found. Run python3 build.py.')
        print('Root web build and asset bundles verified.')
    else:
        for path in obsolete:
            path.unlink()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--web-dir', type=Path, help='write a cacheable static web build to this directory')
    mode.add_argument('--offline', action='store_true', help='write only dist/offline/index.html')
    mode.add_argument('--check', action='store_true', help='verify the tracked static web build')
    options = parser.parse_args()
    main(options.web_dir, options.check, options.offline)
