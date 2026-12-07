#!/usr/bin/env python3
"""Build the offline game from the supplied v7 archive and the sources in src."""
import base64
from collections import defaultdict
import json
import math
from pathlib import Path
import struct
import zipfile

ROOT = Path(__file__).resolve().parent
WAIST_ORIGIN = 3.8  # Native model Z at the waist datum, in meters
WINDOWS = [(1, .05, 1.25), (-1, -1.15, .05)]
BOTTOM, TOP = -.20, .66
LINER = .977
MODELS = {
    'FW190': 'FW190_A8_Exterior', 'BF109': 'BF109_G6_Exterior',
    'P51D': 'P51D_Exterior', 'SPITFIRE': 'Spitfire_MkIX_Exterior',
    'B17G': 'B17G_Exterior', 'B24J': 'B24J_Exterior',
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


def split(poly, axis, boundary, sign):
    inside, outside = [], []
    for a, b in zip(poly, poly[1:] + poly[:1]):
        ai, bi = (sign*(p[axis]-boundary) >= -1e-9 for p in (a, b))
        (inside if ai else outside).append(a)
        if ai != bi:
            p = mix(a, b, (boundary-a[axis])/(b[axis]-a[axis]))
            inside.append(p)
            outside.append(p)
    return inside, outside


def cut(tris, planes):
    result = []
    for poly in tris:
        for axis, value, sign in planes:
            poly, outside = split(poly, axis, value, sign)
            result.extend([outside[0], outside[j], outside[j+1]] for j in range(1, len(outside)-1))
            if len(poly) < 3:
                break
    return result


def mesh(tris):
    flat = [v for t in tris if math.hypot(*cross(sub(t[1][:3], t[0][:3]), sub(t[2][:3], t[0][:3]))) > 1e-9
            for p in t for v in p]
    return base64.b64encode(struct.pack(f'<{len(flat)}f', *flat)).decode()


def tail_fin(glb):
    size = struct.unpack_from('<I', glb, 12)[0]
    doc = json.loads(glb[20:20+size])
    node = next(node for node in doc['nodes'] if node['name'] == 'Exterior_fin')
    attributes = doc['meshes'][node['mesh']]['primitives'][0]['attributes']

    def vectors(index):
        accessor = doc['accessors'][index]
        view = doc['bufferViews'][accessor['bufferView']]
        start = size+28+view.get('byteOffset', 0)+accessor.get('byteOffset', 0)
        end = start+accessor['count']*12
        return list(struct.iter_unpack('<3f', glb[start:end]))

    vertices = [p+n for p, n in zip(vectors(attributes['POSITION']), vectors(attributes['NORMAL']))]
    triangles = [vertices[i:i+3] for i in range(0, len(vertices), 3)]
    return mesh(cut(triangles, [(2, 9.83, 1), (1, .91, -1)]))


def geometry(obj, exterior):
    raw = fuselage(obj)
    opaque = [split(tri, 2, -10.1, 1)[0] for tri in raw]
    opaque = [[p[0], p[i], p[i+1]] for p in opaque for i in range(1, len(p)-1)]
    # Preserve the cheek, cockpit, radio and ball turret recesses from v7.
    recesses = [
        (1, -.165, .405, -8.975, -8.325), (-1, -.165, .405, -9.475, -8.825),
        *((s, y0, y1, z0, z1) for s in (-1, 1) for y0, y1, z0, z1 in
          [(.53, 3.53, -8.75, -6.4), (.85, 2.35, .45, 1.15), (-2, -.7, 1.55, 2.65)]),
    ]
    apertures = [(s, BOTTOM, TOP, WAIST_ORIGIN-z1, WAIST_ORIGIN-z0) for s, z0, z1 in WINDOWS]

    def remove_openings(surface, openings):
        for side, y0, y1, z0, z1 in openings:
            surface = cut(surface, [(0, 0, side), (1, y0, 1), (1, y1, -1), (2, z0, 1), (2, z1, -1)])
        return surface

    tail_opening = [(2, 9.84, 1), (0, -.365, 1), (0, .365, -1), (1, .43, 1), (1, .885, -1)]
    shell = cut(remove_openings(opaque, recesses + apertures), tail_opening)
    liner_raw = [[(p[0]*LINER, p[1]*LINER, *p[2:]) for p in t] for t in opaque]
    liner = cut(remove_openings(liner_raw, recesses + apertures), tail_opening)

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
    return dict(shell=mesh(shell), liner=mesh(liner), frames=mesh(trim), tailFin=tail_fin(exterior),
                stations=stations, waistOrigin=WAIST_ORIGIN)


def main():
    source = ROOT / 'src'
    with zipfile.ZipFile(ROOT / 'Pacote_Completo_B17G_v7_Regenerado.zip') as package:
        models = {key: base64.b64encode(package.read(f'modelos/{stem}.glb')).decode()
                  for key, stem in MODELS.items()}
        cabin = geometry(package.read('originais/B17G.obj'), package.read('modelos/B17G_Exterior.glb'))
    scripts = ['math.js', 'aircraft.js', 'audio.js', 'renderer.js', 'cabin.js', 'mission.js', 'instruments.js', 'game.js']
    declarations = f'const V7_MODELS = {json.dumps(models)};\nconst V7_CABIN = {json.dumps(cabin)};'
    radio = json.loads((source / 'radio-voices.json').read_text())
    for kind in ('overheat', 'jam'):
        radio[kind] = base64.b64encode((source / f'{kind}-voice.pcm').read_bytes()).decode()
    declarations += f'\nconst RADIO_VOICES = {json.dumps(radio)};'
    contents = '\n\n'.join((source / name).read_text() for name in scripts)
    (ROOT / 'index.html').write_text((source / 'page.html').read_text() +
                                    f'<script>\n"use strict";\n{declarations}\n{contents}\n</script>\n</body>\n</html>\n')


if __name__ == '__main__':
    main()
