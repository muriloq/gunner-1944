#!/usr/bin/env python3
"""Fit the FlightGear bomber flight decks to the game's v7 airframes."""
import argparse
from math import cos, pi, sin, sqrt
from pathlib import Path
from tempfile import TemporaryDirectory
import zipfile

from convert_mustang import Model, instances, mounted, read_ac, triangles
from convert_liberator import Airframe, crew_fittings, remove_slivers, surface_maps
from fortress_instruments import fortress_instruments
from liberator_instruments import liberator_instruments
from build import axis_planes, keep_volume, unit


BOMBERS = {
    'b17g': dict(
        aircraft='B-17', offset=(0,.19,.08), width=.90,
        span=(-8.88,-6.23), glass='intverriere',
        walls=('interieur','interieur2','inttour','structure','planchet'),
        eye=(0,.94,-6.54), orbit=(0,-.18,.84), replacement_panel=True, replace_plate=True,
        aft=(-6.27,-5.68,1.08,1.15,-.15),
        extras=('Panel/Instruments/yokes/all-yokes.xml',),
        propeller=('b17.ac',(-8.420,-.585,3.021)),
    ),
    'b24j': dict(
        aircraft='B-24-Liberator', offset=(0,.56,-.58), width=.94,
        span=(-7.32,-5.46), wall_start=-8.54, wall_ceiling=.78,
        walls=('interieur','inttour','planchet.001'),
        eye=(0,.65,-5.67), orbit=(0,-.29,.88), replacement_panel=True,
        aft=(-6.07,-5.12,1.11,1.43,-.18),
        extras=(),
        propeller=('b24.ac',(-5.783,.095,3.432)),
    ),
}


def aft_compartment(tiles, dimensions):
    """Connect the flight-deck liner to its aft frame and recessed crew passage."""
    start, end, radius, crown, floor = dimensions
    air = Airframe(tiles)
    name = 'Flight_deck_aft'
    # The end frame abuts the airframe skin. The forward edge lies behind the
    # glazing so the original windshield and side windows stay unobstructed.
    sides = []
    for z, width, height in ((start,radius*.96,crown), (end,radius,crown)):
        sides.append([(width*cos(pi*i/40),floor+(height-floor)*sin(pi*i/40),z)
                      for i in range(41)])
    for j in range(40):
        a,b=sides[0][j:j+2]
        c,d=sides[1][j:j+2]
        air.add(name,'cockpit_paint',(a,c,d,b))
    air.box(name,'rubber',(0,floor-.024,(start+end)/2),(2*radius,.048,end-start))

    jamb, header = .265, .76
    def half_width(y):
        progress=(y-floor)/(crown-floor)
        return radius*sqrt(max(0,1-progress**2))

    # Cut the aisle out of the bulkhead rather than laying a door over it.
    levels=[floor,header]+[header+(crown-header)*i/12 for i in range(1,13)]
    for lo,hi in zip(levels,levels[1:]):
        lower,upper=half_width(lo),half_width(hi)
        intervals=((-lower,-jamb,-upper,-jamb),(jamb,lower,jamb,upper)) if hi<=header else (
            (-lower,lower,-upper,upper),)
        for a,b,c,d in intervals:
            points=((a,lo,end),(b,lo,end),(d,hi,end),(c,hi,end))
            if c==d:
                points=points[:3]
            air.add(name,'cockpit_paint',points)
    for x in (-jamb,jamb):
        air.box(name,'gunmetal',(x,(floor+header)/2,end-.013),(.038,header-floor+.039,.052))
        air.box(name,'dark',(x,(floor+header)/2,end+.24),(.021,header-floor,.48))
    air.box(name,'gunmetal',(0,header,end-.013),(2*jamb+.038,.038,.052))
    air.box(name,'dark',(0,header,end+.24),(2*jamb,.026,.48))
    air.box(name,'rubber',(0,floor-.015,end+.24),(2*jamb,.032,.48))
    air.box(name,'cockpit_paint',(0,(floor+header)/2,end+.48),(2*jamb+.025,header-floor+.03,.035))
    for x in (-.44,.44):
        air.box(name,'gunmetal',(x,.39,end-.027),(.15,.24,.055))
        air.box(name,'dark',(x,.43,end-.059),(.10,.091,.014))
    return air.model.groups


def convert(root, spec):
    model = Model(None)
    interior = root/'Models/Interior'
    low, high = spec['span']
    sx, sy, sz = spec['offset']
    flight_deck = axis_planes([(2,low,1),(2,high,-1)])
    wall_limits = [(2,spec.get('wall_start',low),1),(2,high,-1)]
    if 'wall_ceiling' in spec:
        # The B-24 exterior supplies the upper shell, mullions and glass.
        wall_limits.append((1,spec['wall_ceiling']-sy,-1))
    walls = axis_planes(wall_limits)

    def fitted(x,y,z):
        return (x*spec['width']+sx,y+sy,z+sz)

    def load(path, placement=(0,0,0), angles=(0,0,0), shell=False):
        if path.name=='nozeseat.ac':
            return
        model.sources.add(path)
        if (spec.get('replacement_panel') and path.is_relative_to(interior/'Panel'/'Instruments')
                and 'yokes' not in path.parts):
            return
        for name, texture, points, surfaces, crease in read_ac(path):
            glass = shell and name==spec.get('glass')
            if shell and not glass and name not in spec['walls']:
                continue
            group = 'Flight_deck_glass' if glass else 'Flight_deck_shell' if shell else 'Cockpit'
            bare_panel=spec.get('replacement_panel') and path.name=='panel.ac' and name=='panel'
            if bare_panel and spec.get('replace_plate'):
                continue
            if not glass and not bare_panel and texture and texture.is_file():
                model.sources.add(texture)
            else:
                texture = None
            points = [mounted(p,placement,angles) for p in points]
            # FlightGear and the v7 airframes both use meters. Convert from
            # length/up/port to the project's right/up/aft coordinates.
            points = [(-z,y,x) for x,y,z in points]
            for color, vertices in triangles(points,surfaces,crease):
                if glass:
                    color = (.56,.73,.77,.12)
                    material = 'glass'
                elif color[3]<.5:
                    # Instrument lens covers are clear in the original material.
                    color = (.58,.66,.70,.065)
                    material = 'lens'
                elif bare_panel:
                    color = (.14,.17,.155,1)
                    material = 'flight_deck'
                else:
                    color = tuple(round(v,3) for v in color[:3])+(1,)
                    material = 'flight_deck'
                batch = keep_volume([vertices],flight_deck if glass else walls) if shell else [vertices]
                model.groups[group,material,color,texture].extend(
                    fitted(*v[:3])+unit((v[3]/spec['width'],v[4],v[5]))+v[6:]
                    for triangle in batch for v in triangle
                )
    for file in ('Panel/all-panels.xml','Seats/all-seats.xml',*spec['extras']):
        for path,offset,angles in instances(root,interior/file,model.sources,aircraft=spec['aircraft']):
            load(path,offset,angles)
    load(interior/'interior.ac',shell=True)
    filename, (px,py,pz) = spec['propeller']
    source = root/'Models'/filename
    model.sources.add(source)
    for name,texture,points,surfaces,crease in read_ac(source):
        if name=='heliceGI':
            model.sources.add(texture)
            points = [(pz-z,y-py,x-px) for x,y,z in points]
            prop = model.groups['Bomber_propeller','propeller',(1,1,1,1),texture]
            prop.extend(v for _,face in triangles(points,surfaces,crease) for v in face)
    model.groups = {key:vertices for key,vertices in model.groups.items() if vertices}
    eye = fitted(*spec['eye'])
    return model, {'cockpit':{'eye':eye,'orbit':spec['orbit']}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('bomber',choices=BOMBERS)
    parser.add_argument('flightgear',type=Path)
    parser.add_argument('output',type=Path)
    parser.add_argument('--sources',type=Path)
    args = parser.parse_args()
    root = args.flightgear.resolve()
    model, extras = convert(root,BOMBERS[args.bomber])
    with TemporaryDirectory() as directory:
        finishes=('cockpit_paint','paint','fabric','rubber','gunmetal')
        if args.bomber=='b17g':
            finishes+=('instrument_panel',)
        tiles,normals = surface_maps(Path(directory),finishes)
        for key,vertices in aft_compartment(tiles,BOMBERS[args.bomber]['aft']).items():
            model.groups.setdefault(key,[]).extend(vertices)
        if args.bomber=='b24j':
            for key,vertices in crew_fittings(tiles).items():
                model.groups.setdefault(key,[]).extend(vertices)
            model.groups.update(liberator_instruments(Path(directory)))
        else:
            for key,vertices in fortress_instruments(Path(directory),tiles).items():
                model.groups.setdefault(key,[]).extend(vertices)
        remove_slivers(model)
        args.output.write_bytes(model.glb(extras,normal_maps=normals))
    if args.sources:
        files = {path.resolve().relative_to(root) for path in model.sources}
        with zipfile.ZipFile(args.sources,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as archive:
            for path in sorted(files|{Path('COPYING'),Path('Read-Me.txt')}):
                archive.write(root/path,path)


if __name__=='__main__':
    main()
