#!/usr/bin/env python3
"""Bake the Thunderbolt, Lightning, Komet, and original Hornisse meshes into GLBs."""
import argparse
from math import cos, sin, sqrt, tau
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile

from convert_liberator import Airframe, surface_maps
from convert_mustang import Model, instances, mounted, read_ac, triangles

DONORS = {
    'p47d': dict(root='P47', body='p47d-30.ac', scene='P47D-30.xml', span=12.43,
                 center=(0,.63,-.12), canopy=('Canopy','Canopy.frame.001'), shift=(0,0,1),
                 skin=('paint1.png','cowl.png'), shells=('Fuselage','Cowl'),
                 credit='p47d-30-set.xml'),
    'p38j': dict(root='Lockheed-P38', body='p38.ac', scene='Interior/interior.xml', span=15.85,
                 center=(0,.58,-2.17), canopy=('canope','vitrecanope'), hinge=(0,1.044,-1.85),
                 skin=('texture.png',), shells=('fuselage',), credit='Read-Me.txt'),
    'me163': dict(root='me163', body='me163.ac', span=9.33, center=(0,.39,-1.4),
                  canopy=('Circle.004','Circle.011'), hinge=(0,.65,-.9),
                  skin=('me163-1.png',), shells=('Circle.002',), credit='me163-set.xml'),
}

P47_SIDE_PANELS = ('Fuselage','Vstab')


def p47_livery_side(name, lateral_normals):
    """Identify the two faces of the P-47 panels that share lettering UVs."""
    if name not in P47_SIDE_PANELS:
        return 0
    return -1 if sum(lateral_normals)<0 else 1


def details(frame, seat_z, panel_z, twin=False, floor=-.10):
    """Model the seat, pedals, controls, and instrument bezels in the open well."""
    frame.box('Cockpit','cockpit_paint',(0,floor-.05,seat_z),(.79,.1,1.18))
    frame.box('Cockpit','fabric',(0,floor+.15,seat_z),(.44,.13,.43))
    frame.box('Cockpit','cockpit_paint',(0,floor+.38,seat_z+.21),(.44,.58,.09))
    frame.box('Cockpit','dark',(0,floor+.49,panel_z),(.76,.22,.055))
    for i in range(11):
        x=(i%6-2.5)*.117
        y=floor+.46+(i//6)*.084
        frame.tube('Cockpit','gunmetal',(x,y,panel_z+.027),(x,y,panel_z+.041),.032,sides=16)
        frame.tube('Cockpit','dark',(x,y,panel_z+.041),(x,y,panel_z+.048),.026,sides=16)
        frame.box('Cockpit','white',(x,y+.007,panel_z+.05),(.005,.024,.004))
    for x in (-.15,.15):
        frame.box('Cockpit','gunmetal',(x,floor+.11,panel_z+.10),(.105,.14,.028))
    frame.tube('Cockpit','gunmetal',(0,floor+.05,seat_z-.32),(0,floor+.38,seat_z-.40),.024)
    frame.tube('Cockpit','rubber',(0,floor+.36,seat_z-.40),(0,floor+.46,seat_z-.42),.037)
    if twin:
        frame.box('Cockpit','fabric',(0,floor+.16,seat_z+1.03),(.42,.13,.39))
        frame.box('Cockpit','cockpit_paint',(0,floor+.37,seat_z+.81),(.44,.52,.085))
        frame.box('Cockpit','gunmetal',(-.29,floor+.29,seat_z+.78),(.13,.34,.27))


def convert_donor(key, root):
    spec=DONORS[key]
    folder=root/'Models'
    exterior=folder/spec['body']
    geometry=read_ac(exterior)
    scale=spec['span']/(2*max(abs(p[2]) for _,_,points,_,_ in geometry for p in points))
    model=Model(None)
    cockpit_nodes=('Cockpit','Cube.004','LHpedal','RHpedal','Panel','Circle.003')

    def add(path,role,offset=(0,0,0),angles=(0,0,0)):
        model.sources.add(path)
        for name,tex,points,surfaces,crease in read_ac(path):
            group=role
            material=role
            glass=False
            if role=='Exterior':
                if name.startswith(('HDR','propblur','propdisc','axe','roue','Lstrut','Rstrut','Lshock','Rshock',
                                    'Ltire','Rtire','LLdamper','RLdamper','LUdamper','RUdamper','LGdoorO','RGdoorO')):
                    continue
                if name in ('trous','Ctire','propdisk','Spinner_0','Circle.008','Circle.009'):
                    continue
                if name in spec['canopy'] or name in ('glass','vitres','vitrefenD','vitrefenG'):
                    glass=name in ('Canopy','glass','Circle.004') or name.startswith('vitre')
                    if name in spec['canopy']:
                        group='Sliding_canopy'
                elif name in cockpit_nodes:
                    group='Cockpit'
                elif name in spec['shells']:
                    group='Exterior_fuselage'
                elif name=='Spinner_1':
                    group='Exterior_propeller_hub'
                elif name.startswith('blade'):
                    group='Exterior_propeller_blade'+str(int(name[-1])-1)
                elif name in ('bolD','bolG','heliceD','heliceG'):
                    group='Exterior_engine_'+name[-1]+('_hub' if name.startswith('bol') else '_blade0')
                if tex and tex.name in spec['skin'] and group!='Cockpit':
                    material='painted_airframe'
            elif ('vitre' in name.lower() or name.startswith('HDR') or name=='glass'):
                continue
            if glass or not tex or not tex.is_file():
                tex=None
            else:
                model.sources.add(tex)
            coords=[mounted(p,offset,angles) for p in points]
            coords=[(-z*scale,y*scale,x*scale) for x,y,z in coords]
            for color,vertices in triangles(coords,surfaces,crease):
                if glass:
                    color,material=(.54,.71,.76,.22),'glass'
                elif material=='painted_airframe':
                    color=(1,1,1,1)
                else:
                    color=tuple(round(v,3) for v in color[:3])+(1,)
                surface_material = material
                if key=='p47d' and material=='painted_airframe' and p47_livery_side(name,(-v[3] for v in vertices))<0:
                    surface_material = 'painted_airframe_starboard'
                model.groups[group,surface_material,color,tex].extend(vertices)

    add(exterior,'Exterior')
    if 'scene' in spec:
        for path,offset,angles in instances(root,folder/spec['scene'],model.sources,aircraft=spec['root']):
            if path!=exterior and path.is_file() and not any(word in path.name for word in ('gun','pilot','empty','revi')):
                add(path,'Cockpit',offset,angles)
    if key=='me163':
        frame=Airframe({})
        details(frame,-1.37,-1.89,floor=-.08)
        model.groups.update(frame.model.groups)
    opening={'translation':spec['shift']} if 'shift' in spec else {
        'pivot':[v*scale for v in spec['hinge']], 'axis':[1,0,0], 'roll':1.55}
    cockpit={'center':[v*scale for v in spec['center']], 'open':{'Sliding_canopy':opening},
             'orbit':(2.50,.91,.84)}
    extras={'camera':{'center':[0,.18,0], 'range':spec['span']*1.25},'cockpit':cockpit}
    if key=='p38j':
        extras['rotorSpin']={'Exterior_engine_D':-1,'Exterior_engine_G':1}
    return model,extras


def hornisse(directory):
    maps,normals=surface_maps(directory,['metal','fabric'])
    maps['paint']=maps['metal']
    frame=Airframe(maps)

    def rings(stations,x=0):
        return [[(x+a*cos(tau*i/40),y+b*sin(tau*i/40),z) for i in range(40)]
                for z,y,a,b in stations]

    def camouflage(_,j):
        return 'paint' if 0<=j<21 else 'metal'

    frame.loft('Exterior_fuselage',rings([
        (-6.22,.01,.15,.14),(-6.03,.03,.37,.32),(-5.61,.04,.57,.45),(-5.00,.06,.68,.55),
        (-4.25,.07,.74,.63),(-3.45,.06,.77,.69),(-2.55,.02,.78,.71),(-1.61,0,.76,.73),
        (-.63,0,.72,.71),(.56,.02,.65,.66),(1.65,.07,.54,.56),(3.00,.13,.41,.41),
        (4.34,.22,.25,.25),(5.42,.27,.13,.16),(6.15,.28,.05,.075)]),camouflage)

    def airfoil(name,sections,side,vertical=False):
        # Closed elliptical section with a forward-loaded thickness distribution.
        for a,b in zip(sections,sections[1:]):
            def ring(section,j):
                span,front,rear,base,thickness=section
                theta=tau*j/32
                q=(1-cos(theta))/2
                offset=thickness*sin(theta)*(1.35-.66*q)
                chord=front+(rear-front)*q
                return (offset,span,chord) if vertical else (side*span,base+offset,chord)
            for j in range(32):
                frame.add(name,'paint' if j<16 else 'metal',
                          (ring(a,j),ring(b,j),ring(b,j+1),ring(a,j+1)))
    wings=[(.55,-3.05,.96,-.15,.28),(2.55,-2.87,.57,-.05,.23),
           (4.4,-2.18,.39,.06,.17),(7.83,-.67,.52,.25,.095),(8.176,-.37,.30,.27,.016)]
    for side in (-1,1):
        airfoil('Exterior_wings',wings,side)
        airfoil('Exterior_stabilizer',[(.09,3.8,5.86,.29,.10),(1.4,4.28,5.75,.38,.08),
                                      (2.88,4.87,5.66,.51,.022)],side)
        x=side*2.40
        frame.loft('Exterior_nacelles',rings([
            (-4.74,-.06,.30,.32),(-4.51,-.07,.47,.49),(-4.05,-.14,.55,.61),(-3.35,-.18,.58,.67),
            (-2.55,-.29,.57,.73),(-1.56,-.28,.55,.66),(-.74,-.21,.47,.53),(.25,-.15,.34,.42),
            (1.12,-.08,.15,.25),(1.55,-.02,.035,.08)],x),camouflage)
        group='Exterior_engine_'+('L' if side<0 else 'R')
        frame.tube(group+'_hub','gunmetal',(x,-.06,-5.14),(x,-.06,-4.72),.035,.34,32)
        for blade in range(3):
            angle=tau*blade/3
            def point(radius,width,z):
                return (x+radius*cos(angle)-width*sin(angle),-.06+radius*sin(angle)+width*cos(angle),z)
            frame.add(group+'_blade'+str(blade),'dark',(point(.22,-.07,-4.91),point(1.55,-.09,-4.89),
                      point(1.61,.02,-4.88),point(1.12,.19,-4.87),point(.28,.10,-4.87)))
        for s in (-1,1):
            for i in range(6):
                z=-4+i*.135
                frame.tube('Exterior_exhaust','exhaust',(x+s*.51,.15,z),(x+s*.59,.12,z+.10),.042,.033,10)
        frame.tube('Exterior_barbettes','dark',(side*.66,.17,-.79),(side*.79,.17,-.79),.19,.16,24)
        frame.tube('Exterior_barbettes','gunmetal',(side*.79,.17,-.79),(side*.83,.17,-.36),.024,.018,12)
        # Each wing carries a painted cross, flush with the local upper skin.
        for finish,outer,inner in [('white',.62,.18),('dark',.54,.11)]:
            def painted_point(x,z):
                x,z = 5.38+x,-.84+z
                a,b=wings[2:4]
                u=(x-a[0])/(b[0]-a[0])
                front,rear,y,thickness=(a[i]+(b[i]-a[i])*u for i in range(1,5))
                chord=(z-front)/(rear-front)
                upper=2*sqrt(max(0,chord*(1-chord)))*thickness*(1.35-.66*chord)
                return (side*x,y+upper+(.013 if finish=='dark' else .008),z)
            for a,b,c,d in [(-outer,-inner,outer,inner),(-inner,-outer,inner,outer)]:
                frame.add('Exterior_insignia',finish,
                          (painted_point(a,b),painted_point(c,b),painted_point(c,d),painted_point(a,d)))
    airfoil('Exterior_fin',[(.34,3.15,6.16,0,.14),(.95,3.63,6.10,0,.10),
                            (1.70,4.21,5.99,0,.07),(2.22,4.88,5.87,0,.045),
                            (2.32,5.15,5.67,0,.015)],1,True)
    # Faceted crew canopy. The four rails and hoops follow the glazing seams.
    stations=[(-4.13,.63,.62,.08),(-3.65,.66,.95,.37),(-2.79,.68,1.21,.44),
              (-1.98,.68,1.20,.46),(-1.08,.67,1.12,.44),(-.38,.65,.82,.35),(.12,.60,.63,.09)]
    hoops=[[(x,y,z) for x,y in [(-w,b),(-w*.73,t),(w*.73,t),(w,b)]] for z,b,t,w in stations]
    for i,(a,b) in enumerate(zip(hoops,hoops[1:])):
        end=i in (0,len(hoops)-2)
        name='Fixed_canopy' if end else 'Sliding_canopy'
        for j in range(3):
            frame.add(name,'glass',(a[j],b[j],b[j+1],a[j+1]))
            frame.tube(name,'cockpit_paint',a[j],b[j],.022,sides=10)
        frame.tube(name,'cockpit_paint',a[-1],b[-1],.022,sides=10)
        for j in range(3):
            frame.tube(name,'cockpit_paint',a[j],a[j+1],.022,sides=10)
    for x in (-.27,-.11,.11,.27):
        frame.tube('Exterior_nose_guns','gunmetal',(x,.15,-5.96),(x,.15,-6.25),.021,.015,14)
    details(frame,-2.99,-3.74,twin=True,floor=.62)
    cockpit={'center':[0,.84,-2.52],'orbit':[2.4,.82,1.10],
             'open':{'Sliding_canopy':{'pivot':[-.43,.68,-2.55],'roll':1.35}}}
    extras={'camera':{'center':[0,.32,0],'range':19.6},'cockpit':cockpit}
    return frame.model.glb(extras,normals)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('fighter',choices=(*DONORS,'me410'))
    parser.add_argument('output',type=Path)
    parser.add_argument('--source',type=Path)
    parser.add_argument('--archive',type=Path)
    args=parser.parse_args()
    if args.fighter=='me410':
        with TemporaryDirectory() as directory:
            args.output.write_bytes(hornisse(Path(directory)))
        return
    if args.source is None:
        parser.error('the FlightGear aircraft directory is required for this aircraft')
    model,extras=convert_donor(args.fighter,args.source)
    args.output.write_bytes(model.glb(extras,named_images=args.fighter=='p47d'))
    if args.archive:
        license_file=args.source/'COPYING'
        if not license_file.is_file():
            license_file=Path(__file__).resolve().parents[1]/'assets/mustang/GPL-2.txt'
        model.sources.add(args.source/DONORS[args.fighter]['credit'])
        with ZipFile(args.archive,'w',ZIP_DEFLATED,compresslevel=9) as archive:
            for path in sorted(model.sources):
                if path.is_file():
                    archive.write(path,path.relative_to(args.source))
            archive.write(license_file,'COPYING')


if __name__=='__main__':
    main()
