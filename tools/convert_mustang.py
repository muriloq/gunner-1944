#!/usr/bin/env python3
"""Bake the Mustang art sources into the offline renderer's glTF subset."""
import argparse
from collections import defaultdict
from io import BytesIO
import json
import math
from pathlib import Path
import shlex
import struct
import sys
import xml.etree.ElementTree as ET

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from build import cross, split, sub, unit


def add(a, b):
    return tuple(x + y for x, y in zip(a, b))


def rotate(point, rotation):
    return tuple(sum(x*y for x, y in zip(point, row)) for row in rotation)


def read_ac(path):
    stream = BytesIO(path.read_bytes())
    lines = (line.decode('latin1').rstrip('\r\n') for line in stream)
    next(lines)
    palette = []
    objects = []

    def object_at(parent, world=False):
        name, texture, location = '', None, (0, 0, 0)
        rotation = ((1, 0, 0), (0, 1, 0), (0, 0, 1))
        repeat, offset = (1, 1), (0, 0)
        points, surfaces = [], []
        crease = 45
        for line in lines:
            field, _, value = line.partition(' ')
            if field == 'name':
                name = value.strip('"')
            elif field == 'data':
                stream.read(int(value))
            elif field == 'texture':
                texture = path.parent / value.strip('"')
            elif field == 'loc':
                location = tuple(map(float, value.split()))
            elif field == 'rot':
                values = list(map(float, value.split()))
                rotation = [values[i:i+3] for i in (0, 3, 6)]
            elif field == 'texrep':
                repeat = tuple(map(float, value.split()))
            elif field == 'texoff':
                offset = tuple(map(float, value.split()))
            elif field == 'crease':
                crease = float(value)
            elif field == 'numvert':
                points = [tuple(map(float, next(lines).split())) for _ in range(int(value))]
            elif field == 'numsurf':
                for _ in range(int(value)):
                    flags = int(next(lines).split()[1], 16)
                    material = int(next(lines).split()[1])
                    refs = []
                    for _ in range(int(next(lines).split()[1])):
                        index, u, v = next(lines).split()
                        refs.append((int(index), float(u)*repeat[0]+offset[0], 1-float(v)*repeat[1]-offset[1]))
                    if flags & 0xf == 0 and len(refs) >= 3:
                        surfaces.append((flags, palette[material], refs))
            elif field == 'kids':
                def transform(point):
                    return parent(add(rotate(point, rotation), location))

                if surfaces:
                    objects.append((name, texture, [transform(p) for p in points], surfaces, crease))
                # The source airframe has inconsistent child counts, but all
                # its parent transforms are identities. Read its parts flat.
                for _ in range(0 if path.name == 'P-51D-25NA.ac' else int(value)):
                    child = next((line for line in lines if line.strip()), None)
                    if child is None and world:
                        return
                    if child is None or not child.startswith('OBJECT '):
                        raise ValueError(f'Unexpected AC3D child in {path}: {child!r}')
                    object_at(transform)
                return

    for line in lines:
        if line.startswith('MATERIAL '):
            fields = shlex.split(line)
            i = fields.index('rgb')
            palette.append(tuple(map(float, fields[i+1:i+4])) + (1-float(fields[-1]),))
        elif line.startswith('OBJECT '):
            object_at(lambda point: point, line == 'OBJECT world')
    return objects


def instances(root, path, sources, offset=(0, 0, 0), angles=(0, 0, 0), aircraft='p51d'):
    """Resolve the static aircraft models and their authored mounting offsets."""
    if path.suffix == '.ac':
        yield path, offset, angles
        return
    sources.add(path)
    document = ET.parse(path).getroot()
    prefix = f'Aircraft/{aircraft}/'
    for model in (document, *document.findall('model')):
        target = model.findtext('path')
        if not target or (target.startswith('Aircraft/') and not target.startswith(prefix)):
            continue
        child = root / target.removeprefix(prefix) if target.startswith(prefix) else path.parent / target
        child_offset = tuple(float(model.findtext('offsets/'+axis+'-m', '0')) for axis in 'xzy')
        child_angles = tuple(float(model.findtext('offsets/'+axis+'-deg', '0')) for axis in ('roll', 'heading', 'pitch'))
        yield from instances(root, child, sources, add(offset, child_offset), add(angles, child_angles), aircraft)


def mounted(point, offset, angles):
    x, y, z = point
    for angle, axes in zip(angles, ((1, 2), (2, 0), (0, 1))):
        sin, cos = math.sin(math.radians(angle)), math.cos(math.radians(angle))
        p = [x, y, z]
        a, b = axes
        p[a], p[b] = p[a]*cos-p[b]*sin, p[a]*sin+p[b]*cos
        x, y, z = p
    return add((x, y, z), offset)


def game_point(p):
    # The donor measures longitudinal position aft of the nose. Center the
    # model at its flight datum and put starboard on game +X.
    x, y, z = p
    return (-z, y, x-3.58)


def triangles(points, surfaces, crease):
    faces = []
    normals = defaultdict(list)
    for flags, color, refs in surfaces:
        for j in range(1, len(refs)-1):
            corners = (refs[0], refs[j], refs[j+1])
            a, b, c = (points[i] for i, _, _ in corners)
            area = cross(sub(b, a), sub(c, a))
            if math.hypot(*area) < 1e-10:
                continue
            normal = unit(area)
            faces.append((flags, color, corners, normal))
            if flags & 0x10:
                for i, _, _ in corners:
                    normals[points[i]].append(normal)
    threshold = math.cos(math.radians(crease))
    smooth = {}
    for flags, color, corners, normal in faces:
        vertices = []
        for i, u, v in corners:
            position = points[i]
            n = normal
            if flags & 0x10:
                key = position, normal
                if key not in smooth:
                    nearby = [v for v in normals[position] if sum(x*y for x, y in zip(v, normal)) >= threshold]
                    smooth[key] = unit(tuple(map(sum, zip(*nearby))))
                n = smooth[key]
            vertices.append(position+n+(u, v))
        yield color, vertices


def stl_tip(path):
    data = path.read_bytes()
    count, = struct.unpack_from('<I', data, 80)
    if len(data) != 84+50*count:
        raise ValueError('Expected a binary Mustang wingtip STL')
    polygons = []
    for record in struct.iter_unpack('<12fH', data[84:]):
        outer, _ = split([record[i:i+3] for i in (3, 6, 9)], 2, 0, 1)
        if len(outer) >= 3:
            polygons.append(outer)
    return polygons


def splice_wingtip(polygons, wing, side):
    """Fit the STL cap to the donor wing's outermost cross-section."""
    seam = 5.55
    edges = []
    trimmed = []
    for color, tri in wing:
        inner, outer = split(tri, 0, side*seam, -side)
        trimmed.extend((color, [inner[0], inner[i], inner[i+1]]) for i in range(1, len(inner)-1))
        cut = [v for v in inner if abs(v[0]-side*seam) < 1e-7]
        if outer and len(cut) == 2:
            edges.append(cut)

    z_min = min(v[2] for edge in edges for v in edge)
    z_max = max(v[2] for edge in edges for v in edge)
    y_min = min(v[1] for edge in edges for v in edge)
    y_max = max(v[1] for edge in edges for v in edge)
    root = [p for polygon in polygons for p in polygon if abs(p[2]) < 1e-7]
    chord_min, chord_max = min(p[1] for p in root), max(p[1] for p in root)
    thick_min, thick_max = min(p[0] for p in root), max(p[0] for p in root)
    span = max(p[2] for polygon in polygons for p in polygon)
    points, indices, surfaces, texture_coords = [], {}, [], {}
    for polygon in polygons:
        refs = []
        for thickness, chord, length in polygon:
            s = length/span
            t = (chord_max-chord)/(chord_max-chord_min)
            z = z_min+(z_max-z_min)*t
            y = y_min+(y_max-y_min)*(thickness-thick_min)/(thick_max-thick_min)
            section = []
            for a, b in edges:
                if min(a[2], b[2])-1e-8 <= z <= max(a[2], b[2])+1e-8 and abs(b[2]-a[2]) > 1e-8:
                    delta = (z-a[2])/(b[2]-a[2])
                    section.append(tuple(a[k]+(b[k]-a[k])*delta for k in (1, 6, 7)))
            if section:
                lo, hi = min(section), max(section)
                # Match the upper or lower donor edge at the joint and relax
                # toward the STL profile across the removable tip.
                end = hi if y > (lo[0]+hi[0])/2 else lo
                y += (end[0]-y) * max(0, 1-s*3)
                uv = end[1:]
            else:
                uv = min((v for edge in edges for v in edge), key=lambda v: abs(v[2]-z))[6:8]
            point = (side*(seam+.103*s), y, z+.19*s)
            index = indices.setdefault(point, len(points))
            if index == len(points):
                points.append(point)
                texture_coords[index] = uv
            refs.append((index, *texture_coords[index]))
        if side > 0:
            refs.reverse()
        surfaces.append((0x10, wing[0][0], refs))
    return trimmed, list(triangles(points, surfaces, 70))


def texture_image(path):
    data = path.read_bytes()
    if data[:2] == b'\x01\xda' and data[4:6] == b'\x00\x03' and data[10:12] == b'\x00\x01':
        # Some legacy SGI gauges label their single channel as three-dimensional.
        data = data[:5]+b'\x02'+data[6:]
    with Image.open(BytesIO(data)) as source:
        image = source.convert('RGB')
        image.thumbnail((1024, 1024), Image.Resampling.LANCZOS)
        payload = BytesIO()
        if max(image.size) > 384:
            image.save(payload, format='JPEG', quality=92, subsampling=0, optimize=True)
            return payload.getvalue(), 'image/jpeg'
        image.save(payload, format='PNG', optimize=True)
    return payload.getvalue(), 'image/png'


class Model:
    def __init__(self, tip):
        self.groups = defaultdict(list)
        self.sources = set()
        self.tip = tip

    def load(self, path, role, offset=(0, 0, 0), angles=(0, 0, 0)):
        self.sources.add(path)
        for name, texture, points, surfaces, crease in read_ac(path):
            if role == 'Exterior' and (name.lower().startswith(
                ('hydraulicline', 'geardoorhydralic', 'lowerstrut', 'upperstrut', 'mainwheel',
                 'maingear', 'lowerscissors', 'upperscissors', 'landinggearpivit',
                 'forwardgeardoor', 'reargeardoor')
            ) or (name.startswith('tailWheel') and 'Door' not in name)):
                continue
            points = [game_point(mounted(p, offset, angles)) for p in points]
            material, group = role, role
            if role == 'Exterior':
                if name in ('fuselage', 'cowl', 'dogHouse', 'dorsal'):
                    group, material = 'Exterior_fuselage', 'airframe'
                elif texture and texture.name in ('fus-texture.png', 'wing-texture.png'):
                    material = 'airframe'
            elif role == 'Propeller':
                if name.startswith('propBlade'):
                    group = 'Exterior_propeller_blade'+str(int(name[-1])-1)
                elif name == 'spinner':
                    group, material, texture = 'Exterior_propeller_hub', 'airframe', None
                else:
                    continue
            elif role == 'Enclosure':
                if texture and texture.name == 'glass.png':
                    material = 'glass'
                    texture = None
                if name in OPEN_CANOPY:
                    group = 'Sliding_canopy'
                if name in ('canopyLowerSkin', 'exteriorWindshieldBow', 'windshieldFrame'):
                    material = 'airframe'
            if texture and texture.is_file():
                self.sources.add(texture)
            else:
                texture = None
            parts = list(triangles(points, surfaces, crease))
            if role == 'Exterior' and name in ('wingLeft', 'wingRight'):
                parts, cap = splice_wingtip(self.tip, parts, 1 if name == 'wingRight' else -1)
                self.groups['Exterior_STL_wingtips', 'airframe', (.72, .73, .76, 1), texture].extend(
                    vertex for _, vertices in cap for vertex in vertices)
            for color, vertices in parts:
                if material == 'glass':
                    color = (.43, .66, .72, .22)
                elif material == 'airframe':
                    color = (.72, .73, .76, 1)
                else:
                    color = tuple(round(v, 3) for v in color[:3]) + (1,)
                self.groups[group, material, color, texture].extend(vertices)

    def glb(self, extras=None, normal_maps=None, *, named_images=False):
        names = ('bufferViews', 'accessors', 'meshes', 'materials', 'nodes', 'images', 'textures')
        doc = {name: [] for name in names}
        default = {'camera':{'center':[0, .18, 0], 'range':15.8}}
        doc.update(asset={'version':'2.0', 'generator':'B-17 Gunner 1944 Mustang converter' if extras is None
                          else 'B-17 Gunner 1944 fighter converter'},
                   scene=0, extras=default if extras is None else extras)
        data = bytearray()
        texture_ids = {}
        normal_maps = normal_maps or {}

        def append(key, entry):
            doc[key].append(entry)
            return len(doc[key])-1

        def view(payload):
            data.extend(b'\x00' * (-len(data)%4))
            index = append('bufferViews', dict(buffer=0, byteOffset=len(data), byteLength=len(payload)))
            data.extend(payload)
            return index

        def accessor(key, kind, values, width):
            entry = dict(bufferView=view(struct.pack(f'<{len(values)}{key}', *values)),
                         componentType={'f':5126, 'H':5123}[key], count=len(values)//width, type=kind)
            if kind == 'VEC3':
                entry.update(min=[min(values[i::width]) for i in range(width)],
                             max=[max(values[i::width]) for i in range(width)])
            return append('accessors', entry)

        def image_texture(texture, repeat=False):
            key = texture, repeat
            if key not in texture_ids:
                payload, mime = texture_image(texture)
                image = dict(bufferView=view(payload), mimeType=mime)
                if named_images:
                    image['name'] = texture.name
                image_id = append('images', image)
                entry = dict(source=image_id)
                if repeat:
                    if 'samplers' not in doc:
                        doc['samplers'] = [dict(wrapS=10497,wrapT=10497,minFilter=9987,magFilter=9729)]
                    entry['sampler'] = 0
                texture_ids[key] = append('textures',entry)
            return texture_ids[key]

        for (name, material, color, texture), vertices in self.groups.items():
            pbr = {'baseColorFactor':color}
            normal = normal_maps.get(texture)
            if texture:
                pbr['baseColorTexture'] = {'index':image_texture(texture,bool(normal))}
            appearance = dict(name=material, pbrMetallicRoughness=pbr, doubleSided=True,
                              alphaMode='BLEND' if color[3]<1 else 'OPAQUE')
            if normal:
                appearance['normalTexture'] = dict(index=image_texture(normal,True),scale=.7)
            paint = append('materials',appearance)
            primitives = []
            # Keep 16-bit indices for WebGL 1. Split only oversized material groups.
            for start in range(0, len(vertices), 65535):
                batch = vertices[start:start+65535]
                unique = dict.fromkeys(tuple(round(x, 6) for x in vertex) for vertex in batch)
                unique = {v: i for i, v in enumerate(unique)}
                indices = [unique[tuple(round(x, 6) for x in vertex)] for vertex in batch]
                attributes = {}
                for attr, width, offset in (('POSITION',3,0), ('NORMAL',3,3), ('TEXCOORD_0',2,6)):
                    values = [value for vertex in unique for value in vertex[offset:offset+width]]
                    attributes[attr] = accessor('f', f'VEC{width}', values, width)
                primitives.append(dict(attributes=attributes, material=paint,
                                       indices=accessor('H', 'SCALAR', indices, 1)))
            mesh = append('meshes', dict(primitives=primitives))
            node = dict(name=name, mesh=mesh)
            append('nodes', node)
        data.extend(b'\x00' * (-len(data)%4))
        doc['scenes'] = [{'nodes':list(range(len(doc['nodes'])))}]
        doc['buffers'] = [{'byteLength':len(data)}]
        metadata = json.dumps(doc,separators=(',', ':')).encode()
        metadata += b' ' * (-len(metadata)%4)
        return (struct.pack('<4sIII4s', b'glTF', 2, 28+len(metadata)+len(data), len(metadata), b'JSON')
                + metadata + struct.pack('<I4s', len(data), b'BIN\x00') + data)


OPEN_CANOPY = {
    'canopy','canopyLowerSkin','brace','exteriorWindshieldBow','frontDoublerRight','frontDoublerLeft',
    'rearSelf','rearStructure','truckBracketLeft','truckBracketRight','upperCoverLeft','upperCoverRight',
    'windshieldBow','truckBodyLeft','truckBodyRight','canopyReleaseDogLeft','canopyReleaseDogRight',
    'canopyReleaseBarRight','canopyReleaseBarLeft','truckPlacardRight','truckPlacardLeft',
}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('flightgear', type=Path)
    parser.add_argument('wingtip', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--sources', type=Path, help='save the list of used FlightGear files')
    args = parser.parse_args()
    root = args.flightgear
    model = Model(stl_tip(args.wingtip))
    for path, role in [('P-51D-25NA.ac','Exterior'), ('prop.ac','Propeller'),
                       ('Cockpit/canopy.ac','Enclosure'), ('Cockpit/P-51D-cockpit.ac','Cockpit'),
                       ('Cockpit/CockpitDevices.xml','Cockpit'), ('Instruments/Instruments.xml','Cockpit')]:
        for mesh, offset, angles in instances(root, root/'Models'/path, model.sources):
            model.load(mesh, role, offset, angles)
    args.output.write_bytes(model.glb())
    if args.sources:
        args.sources.write_text('\n'.join(sorted(str(p.relative_to(root)) for p in model.sources))+'\n')


if __name__ == '__main__':
    main()
