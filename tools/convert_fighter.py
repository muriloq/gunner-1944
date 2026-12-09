#!/usr/bin/env python3
"""Bake the FlightGear Fw 190, Bf 109, and Spitfire art into static game GLBs."""
import argparse
import math
from pathlib import Path
import re
import struct
import zipfile

from convert_mustang import Model, instances, mounted, read_ac, triangles
from build import remove_volume, split


FIGHTERS = {
    'fw190': dict(
        aircraft='fw190', exterior='fw190a8.ac', datum=3.15, target=(0, .39, .40), span=10.51,
        orbit=(2.94,.78,.95),
        canopy=('canopy', 'canopyglass'), opening={'Sliding_canopy':{'translation':[0, -.02, .57]}},
        fuselage=('fuselage',), blade='Prop', hub='prophub', shaft=(.48,0,0),
        omit=('Circle', 'Circle.004_0', 'Circle.004_1', 'Circle.004_2', 'Circle.008_0', 'Circle.008_1',
              'Circle.010_0', 'Circle.010_1', 'Stick', 'interiour_0', 'interiour_1', 'seat',
              'stopwheel.L', 'stopwheel.R'),
        cockpit_ac=True,
    ),
    'bf109': dict(
        aircraft='bf109', exterior='bf109g14.ac', datum=-1.4, target=(0, .39, .45), span=9.92,
        canopy=('canopy_G10', 'canopyglass_G10'), hub='prophub',
        opening={'Sliding_canopy':{'pivot':[.29,.46,0], 'roll':-1.44}},
        fuselage=('fuselage_G', 'engine'), prop=('vdm.ac', (-4.2, .04185, 0)), shaft=(-4.2,.04185,0),
        omit=('tropfilter2',), skip_controls=('mw50.xml', 'wgr-drop.xml'),
    ),
    'spitfire': dict(
        aircraft='spitfireIX', exterior='spitfire9.ac', datum=3.8, target=(0, .29, .55), span=11.23,
        canopy=('canopyframe', 'canopyglass'), hub='prophub.merlin',
        opening={'Sliding_canopy':{'translation':[0,0,.51]},
                 'Cockpit_door':{'pivot':[-.395,.12,0], 'roll':2.32}},
        fuselage=('fuselage', 'merlin', 'rearfuselage9'),
        prop=('Propeller/propeller.ac', (.83,.0522,0)), shaft=(.83,.0522,0),
        omit=('exttip.L', 'exttip.R', 'lftip.L', 'lftip.R', 'wheel14.2.L'),
    ),
}


def stl_facets(path):
    source = path.read_bytes()
    count, = struct.unpack_from('<I',source,80)
    if len(source) != 84+50*count:
        raise ValueError(f'Expected a binary STL: {path}')
    return [[record[i:i+3] for i in (3,6,9)] for record in struct.iter_unpack('<12fH',source[84:])]


def add_propeller_faces(model, facets, name, color):
    points = []
    faces = []
    for facet in facets:
        refs = [(len(points)+i,0,0) for i in range(len(facet))]
        points.extend(facet)
        faces.append((0x10,color,refs))
    vertices = model.groups[name,'Propeller',color,None]
    vertices.extend(v for _, triangle in triangles(points,faces,55) for v in triangle)


def add_bf109_propeller(model, path, datum):
    """Fit the three STL blades to the FlightGear spinner and shaft."""
    center_x, center_y = 106.86, -.18
    # The propeller is a separate component on the right of the print layout.
    blades = [[(x-center_x,y-center_y,z) for x,y,z in facet]
              for facet in stl_facets(path) if all(p[0]>99 for p in facet)]
    # Expose the blades at the spinner radius and leave the printable hub out.
    planes = [lambda p, a=a: 2.8-math.cos(a)*p[0]-math.sin(a)*p[1]
              for a in (i*math.tau/24 for i in range(24))]
    blades = remove_volume(blades,planes)
    if not blades:
        raise ValueError('The STL has no propeller in the expected part of the print layout')
    faces = [[(x*.096,y*.096+.04185,-4.19-datum-(z-1.4)*.096) for x,y,z in reversed(facet)]
             for facet in blades]
    add_propeller_faces(model,faces,'Exterior_propeller_blade0',(.16,.18,.15,1))


def add_spitfire_propeller(model, paths, datum):
    """Join the five printable segments and mount four blades on the source hub."""
    blade = []
    center = (0,0)
    length = 0
    for index,path in enumerate(paths):
        facets = stl_facets(path)
        height = max(v[2] for facet in facets for v in facet)
        if index==0:
            # The first segment is printed with the root up. Flip its span.
            facets = [[(x,y,height-z) for x,y,z in reversed(facet)] for facet in facets]

        def section(z):
            points = [v for facet in facets for v in facet if abs(v[2]-z)<.1]
            return tuple((min(p[i] for p in points)+max(p[i] for p in points))/2 for i in (0,1))

        root, end = section(0), section(height)
        offset = tuple(center[i]-root[i] for i in (0,1))
        for facet in facets:
            # The mating faces close the individual prints. The in-game blade
            # keeps only the outside of the assembled mesh.
            if not any(all(abs(v[2]-z)<.1 for v in facet) for z in (0,height)):
                blade.append([(x+offset[0],y+offset[1],z+length) for x,y,z in facet])
        center = tuple(end[i]+offset[i] for i in (0,1))
        length += height

    colored = [[],[]]
    for facet in blade:
        tip, body = split(facet,2,length*.93,1)
        if len(body)>=3:
            colored[0].append(body)
        if len(tip)>=3:
            colored[1].append(tip)
    for arm in range(4):
        a = arm*math.pi/2
        for color, facets in zip(((.12,.13,.12,1),(.74,.58,.11,1)),colored):
            faces = []
            for facet in facets:
                points = []
                for x,y,z in reversed(facet):
                    chord, radius = x*.0035,.14+z*1.27/length
                    points.append((chord*math.cos(a)-radius*math.sin(a),
                                   .0522+chord*math.sin(a)+radius*math.cos(a),.83-datum+y*.0035))
                faces.append(points)
            add_propeller_faces(model,faces,f'Exterior_propeller_blade{arm}',color)


def convert(key, root, stl):
    spec = FIGHTERS[key]
    model = Model(None)

    def load(path, role, offset=(0,0,0), angles=(0,0,0)):
        model.sources.add(path)
        for name, texture, points, surfaces, crease in read_ac(path):
            group = role
            material = role
            glass = 'glass' in name.lower() and texture is None
            if role == 'Exterior':
                if name in spec['omit']:
                    continue
                if name in spec['canopy']:
                    group = 'Sliding_canopy'
                elif name == 'cockpitdoor':
                    group = 'Cockpit_door'
                elif name in spec['fuselage']:
                    group = 'Exterior_fuselage'
                elif name == spec['hub']:
                    group = 'Exterior_propeller_hub'
                elif name == spec.get('blade'):
                    group = 'Exterior_propeller_blade0'
                if texture and texture.name.lower() in ('fw190-1.png', 'spit9-1.png', 'bf109g.png'):
                    material = 'painted_airframe'
            elif role == 'Propeller':
                blade = re.fullmatch(r'prop(\d)', name, re.IGNORECASE)
                if not blade:
                    continue
                group = 'Exterior_propeller_blade'+str(int(blade[1])-1)
            elif key=='spitfire' and name=='cockpitdoor.001':
                group = 'Cockpit_door'

            if texture and texture.is_file():
                model.sources.add(texture)
            else:
                texture = None
            points = [mounted(p, offset, angles) for p in points]
            points = [(-z, y, x-spec['datum']) for x, y, z in points]
            for color, vertices in triangles(points, surfaces, crease):
                if glass:
                    color, material = (.53,.70,.73,.19), 'glass'
                elif material == 'painted_airframe':
                    color = (1,1,1,1)
                else:
                    color = tuple(round(v, 3) for v in color[:3]) + (1,)
                model.groups[group,material,color,texture].extend(vertices)

    directory = root/'Models'
    load(directory/spec['exterior'], 'Exterior')
    if spec.get('cockpit_ac'):
        load(directory/'cockpit.ac', 'Cockpit')
    for path, offset, angles in instances(root, directory/'cockpit.xml', model.sources, aircraft=spec['aircraft']):
        if any(part in path.name.lower() for part in spec.get('skip_controls', ())):
            continue
        load(path,'Cockpit',offset,angles)
    if key=='bf109' and stl:
        add_bf109_propeller(model, stl[0], spec['datum'])
    elif key=='spitfire' and stl:
        add_spitfire_propeller(model, stl, spec['datum'])
    elif prop := spec.get('prop'):
        load(directory/prop[0], 'Propeller', prop[1])

    # Match the wingspan from the game data while keeping the source proportions.
    width = 2*max(abs(v[0]) for (name, _, _, _), vs in model.groups.items() if name=='Exterior' for v in vs)
    scale = spec['span']/width
    for batch in model.groups.values():
        batch[:] = [tuple(scale*c for c in v[:3])+v[3:] for v in batch]
    target = [v*scale for v in spec['target']]
    x, y, z = spec['shaft']
    propeller_center = [-z*scale, y*scale, (x-spec['datum'])*scale]
    cockpit = {'center':target, 'open':spec['opening']}
    if 'orbit' in spec:
        cockpit['orbit'] = spec['orbit']
    return model, dict(camera={'center':[0,.2,0], 'range':spec['span']*1.38},
                       cockpit=cockpit, propellerCenter=propeller_center)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('fighter', choices=FIGHTERS)
    parser.add_argument('flightgear', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--sources', type=Path)
    parser.add_argument('--stl', type=Path, nargs='+', help='printable Bf 109 assembly or five Spitfire blade segments')
    args = parser.parse_args()
    stl_count = {'bf109':1,'spitfire':5}
    if args.stl and len(args.stl)!=stl_count.get(args.fighter):
        parser.error('supply one Bf 109 assembly STL or five ordered Spitfire blade STLs')
    model, extras = convert(args.fighter,args.flightgear,args.stl)
    args.output.write_bytes(model.glb(extras))
    if args.sources:
        root = args.flightgear.resolve()
        files = {p.resolve().relative_to(root) for p in model.sources}
        with zipfile.ZipFile(args.sources,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as archive:
            for path in sorted(files|{Path('README')}):
                archive.write(root/path,path)
            archive.write(Path(__file__).resolve().parents[1]/'assets/mustang/GPL-2.txt','COPYING')


if __name__ == '__main__':
    main()
