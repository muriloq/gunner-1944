#!/usr/bin/env python3
"""Build the detailed B-24J exterior from the supplied v7 airframe."""
import argparse
from collections import Counter, defaultdict
import json
from math import cos, hypot, sin, tau
from pathlib import Path
import random
import struct
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from PIL import Image

from convert_mustang import Model, add
from build import cross, glb_triangles, mix, sub, unit


COLORS = {
    'metal': (.73,.76,.76,1), 'paint': (.36,.38,.26,1), 'gunmetal': (.26,.29,.30,1),
    'dark': (.19,.20,.20,1), 'glass': (.49,.69,.76,.24), 'window': (.11,.17,.18,1),
    'rubber': (.22,.23,.22,1), 'exhaust': (.39,.31,.28,1),
    'cockpit_paint': (.38,.40,.28,1), 'fabric': (.65,.58,.39,1),
    'red': (.62,.18,.14,1), 'white': (.75,.70,.53,1),
    'insignia_blue': (.13,.19,.28,1), 'insignia_white': (.81,.82,.76,1),
    'instrument_case': (.12,.15,.14,1), 'instrument_ring': (.26,.29,.25,1),
    'instrument_face': (1,1,1,1), 'instrument_glass': (.52,.60,.57,.055),
    'indicator_green': (.16,.26,.15,1),
    'indicator_red': (.34,.115,.08,1), 'instrument_panel': (.125,.145,.13,1),
}


def surface_maps(directory, names):
    """Create periodic albedo and tangent-space normals from the same height fields."""
    size = 128
    maps = {}
    normals = {}
    for i,name in enumerate(names):
        rng = random.Random(2417+i)
        amplitudes = [rng.random() for _ in range(4)]
        height, rgb = [], []
        for y in range(size):
            for x in range(size):
                u, v = (x+.5)/size, (y+.5)/size
                wear = .5+.22*sin(tau*(3*u+2*v+amplitudes[0]))+.21*cos(tau*(v*5+amplitudes[1]))
                grain = .5+.5*sin(tau*(v*39+2*u+amplitudes[2]))
                detail = .07*wear+.015*grain
                if name=='metal':
                    a,b = min(u,1-u),min(v,1-v)
                    joint = max(0,1-min(a,b)/.013)
                    rivet = max(0,1-min(hypot(a-.031,(v*12%1-.5)/12),
                                          hypot(b-.031,(u*12%1-.5)/12))/.015)**2
                    detail+=.24*rivet-.24*joint
                    tone=.76+.10*wear+.045*grain+.18*rivet-.18*joint
                elif name=='fabric':
                    detail+=.13*sin(tau*21*u)*sin(tau*21*v)
                    tone=.69+.55*detail
                else:
                    detail+=.032*(rng.random()-.5)+.026*cos(tau*(7*u+7*v))
                    tone=.78+.65*detail
                height.append(detail)
                rgb.append((byte(tone),byte(tone*1.008),byte(tone*.992)))
        def at(x,y):
            return height[(y%size)*size+x%size]
        pixels=[]
        for y in range(size):
            for x in range(size):
                n=unit(((at(x-1,y)-at(x+1,y))*1.45,(at(x,y-1)-at(x,y+1))*1.45,1))
                pixels.append(tuple(byte(.5+.5*a) for a in n))
        base=directory/f'{name}-base.png'
        normal=directory/f'{name}-normal.png'
        for values,file in ((rgb,base),(pixels,normal)):
            image=Image.new('RGB',(size,size))
            image.putdata(values)
            image.save(file)
        maps[name]=base
        normals[base]=normal
    return maps,normals


def byte(value):
    return round(255*max(0,min(1,value)))


class Airframe:
    def __init__(self, tiles):
        self.model=Model(None)
        self.tiles=tiles

    def add(self, name, finish, points, uv=None, normals=None):
        material='painted_airframe' if finish in ('metal','paint') else finish
        texture=self.tiles.get(finish)
        if normals is None:
            vector=cross(sub(points[1],points[0]),sub(points[2],points[0]))
            if hypot(*vector)<1e-9:
                return
            n=unit(vector)
            normals=(n,)*len(points)
        if uv is None:
            axis=max(range(3),key=lambda i:abs(normals[0][i]))
            a,b=((2,1),(0,2),(0,1))[axis]
            uv=[(v[a]*1.1,v[b]*1.1) for v in points]
        batch=self.model.groups[name,material,COLORS[finish],texture]
        for j in range(1,len(points)-1):
            for k in (0,j,j+1):
                batch.append(points[k]+normals[k]+uv[k])

    def loft(self,name,rows,finish_at):
        """Join rings without a position seam and close both ends."""
        sides=len(rows[0])
        for i in range(len(rows)-1):
            for j in range(sides):
                k=(j+1)%sides
                p=(rows[i][j],rows[i+1][j],rows[i+1][k],rows[i][k])
                z0,z1=rows[i][0][2],rows[i+1][0][2]
                uv=((8*j/sides,z0*.83),(8*j/sides,z1*.83),(8*(j+1)/sides,z1*.83),(8*(j+1)/sides,z0*.83))
                ns=[]
                for row,col in ((i,j),(i+1,j),(i+1,k),(i,k)):
                    along=sub(rows[min(row+1,len(rows)-1)][col],rows[max(row-1,0)][col])
                    across=sub(rows[row][(col+1)%sides],rows[row][(col-1)%sides])
                    ns.append(unit(cross(along,across)))
                self.add(name,finish_at(i,j),p,uv,ns)
        for row in (rows[0],tuple(reversed(rows[-1]))):
            center=tuple(sum(p[i] for p in row)/sides for i in range(3))
            for j in range(sides):
                self.add(name,'metal',(center,row[j],row[(j+1)%sides]))

    def tube(self,name,finish,a,b,r1,r2=None,sides=20):
        axis=unit(sub(b,a))
        right=unit(cross((0,1,0) if abs(axis[1])<.95 else (1,0,0),axis))
        up=cross(axis,right)
        def ring(p,radius):
            return [add(p,tuple(radius*(x*cos(tau*i/sides)+y*sin(tau*i/sides)) for x,y in zip(right,up)))
                    for i in range(sides)]
        starts,ends=ring(a,r1),ring(b,r1 if r2 is None else r2)
        for i in range(sides):
            j=(i+1)%sides
            ni,nj=unit(sub(starts[i],a)),unit(sub(starts[j],a))
            self.add(name,finish,(starts[i],starts[j],ends[j],ends[i]),
                     ((i/sides,0),(j/sides,0),(j/sides,1),(i/sides,1)),(ni,nj,nj,ni))
            self.add(name,finish,(a,starts[j],starts[i]))
            self.add(name,finish,(b,ends[i],ends[j]))

    def box(self,name,finish,center,dimensions):
        x,y,z=center
        a,b,c=(v/2 for v in dimensions)
        points=[(x+a*s,y+b*t,z+c*u) for s,t,u in
                ((-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),(-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1))]
        for face in ((0,3,2,1),(4,5,6,7),(0,4,7,3),(1,2,6,5),(0,1,5,4),(3,7,6,2)):
            self.add(name,finish,tuple(points[i] for i in face))


def airframe_profile(base):
    profiles=defaultdict(list)
    for tri in glb_triangles(base,'Exterior_fuselage'):
        for x,y,z,*_ in tri:
            profiles[z].append((x,y))
    return [(z,max(abs(x) for x,_ in ring),min(y for _,y in ring),max(y for _,y in ring))
            for z,ring in sorted(profiles.items())]


def profile_at(profiles,z):
    j=next((i for i,p in enumerate(profiles[1:]) if z<=p[0]),len(profiles)-2)
    a,b=profiles[j:j+2]
    before=profiles[max(0,j-1)]
    after=profiles[min(len(profiles)-1,j+2)]
    length=b[0]-a[0]
    t=max(0,min(1,(z-a[0])/length))
    def coordinate(i):
        m0=(b[i]-before[i])/(b[0]-before[0])
        m1=(after[i]-a[i])/(after[0]-a[0])
        value=(2*t**3-3*t*t+1)*a[i]+(-2*t**3+3*t*t)*b[i]
        value+=length*((t**3-2*t*t+t)*m0+(t**3-t*t)*m1)
        return min(max(a[i],b[i]),max(min(a[i],b[i]),value))
    return tuple(coordinate(i) for i in (1,2,3))


def coast(z, markers):
    for (a,h),(b,k) in zip(markers,markers[1:]):
        if a<=z<=b:
            t=(z-a)/(b-a)
            return (1-t)*h+t*k
    return 0


def body(air,profiles):
    sides=96
    cabin=[(-8.50,0),(-7.94,.13),(-7.48,.31),(-6.57,.27),(-6.13,.13),(-5.96,0)]
    waist=(3.94,4.02,5.20,5.28)
    start,stop=profiles[0][0],profiles[-1][0]
    stations=[*(p[0] for p in profiles),*(z for z,_ in cabin),*waist,
              -7.86,-7.50,-7.43,-6.61,-6.54,-6.22,
              *(start+(stop-start)*i/84 for i in range(85))]
    cuts=sorted({round(z,5) for z in stations})

    def skin(z,j):
        angle=tau*j/sides
        x,low,high=profile_at(profiles,z)
        y=(high+low)/2+(high-low)/2*cos(angle)
        y+=coast(z,cabin)*max(0,cos(angle))**3
        # Set the waist aperture's back panel inward and keep the sheet continuous.
        if waist[1]<=z<=waist[2] and (20<=j<=27 or 69<=j<=76):
            x-=.10
        return (x*sin(angle),y,z)

    def material(i,j):
        z=(cuts[i]+cuts[i+1])/2
        mirror=min(j,sides-1-j)
        if ((-7.86<z<-7.50 or -7.43<z<-6.61 or -6.54<z<-6.22) and
                (1<=mirror<=6 or 8<=mirror<=13)):
            return 'glass'
        if waist[1]<z<waist[2] and (20<=j<27 or 69<=j<76):
            return 'window'
        if -9.15<z<-7.86 and mirror<5:
            return 'paint'
        return 'metal'
    air.loft('Exterior_fuselage',[[skin(z,j) for j in range(sides)] for z in cuts],material)
    return skin


def mounts(air):
    # Station-specific profile, with opaque aprons around the glazing and visible barrels.
    stations = [
        ('nose',-9.61,.655,.62,[(-.30,.82),(-.18,1),(.52,1),(.70,.86),(.77,.54)],.35,.38,-1,.0),
        ('dorsal',-3.95,.53,.60,[(1.24,.73),(1.39,1),(1.69,1),(1.87,.81),(1.97,.40)],.22,1.68,-1,.0),
        ('ball',.33,.53,.53,[(-1.93,.55),(-1.84,.76),(-1.61,1),(-1.34,.94),(-1.13,.67)],.19,-1.71,-1,-.34),
        ('tail',9.72,.39,.55,[(-.06,.59),(.09,.94),(.70,1),(.92,.78),(.99,.42)],.255,.50,1,.0),
    ]
    for station,z,rx,rz,bands,spacing,y,direction,slope in stations:
        name='Liberator_'+station
        sides=64
        # Turret profile lofts run along Y. Build in Z first to share the ring and cap routine.
        block=Airframe(air.tiles)
        rings=[[(rx*r*sin(tau*j/sides),rz*r*cos(tau*j/sides),h) for j in range(sides)]
                 for h,r in bands]
        def material(i,j):
            post=min(j%16,15-j%16)<1
            gun_panel=(19<=j<=44 if direction<0 else (j<12 or j>=52))
            return 'glass' if i in (1,2) and not (post or gun_panel and i==1) else 'metal'
        block.loft(name+'_turret',rings,material)
        for key,vertices in block.model.groups.items():
            moved=[(v[0],v[2],z+v[1],v[3],v[5],v[4],*v[6:]) for v in vertices]
            air.model.groups[key].extend(v for i in range(0,len(moved),3)
                                         for v in (moved[i],moved[i+2],moved[i+1]))
        start=z+direction*rz*.82
        for x in (-spacing,spacing):
            air.tube(name+'_mount','gunmetal',(x,y,start-.09*direction),(x,y,start+.06*direction),.071,.063)
            air.tube(name+'_guns','gunmetal',(x,y,start),(x,y+slope,start+.96*direction),.038,.025,24)
            air.tube(name+'_jacket','gunmetal',(x,y,start),(x,y+slope*.43,start+.413*direction),.042,.036,24)
            air.tube(name+'_muzzles','dark',(x,y+slope,start+.9605*direction),
                     (x,y+slope,start+.965*direction),.017,.017,16)


def fittings(air,skin):
    for side,j in ((1,24),(-1,72)):
        x,y,z=skin(4.46,j)
        for y_offset in (-.23,.22):
            a=skin(4.00,j); b=skin(5.22,j)
            air.tube('Liberator_waist_frame','metal',(a[0]+side*.09,a[1]+y_offset,a[2]),
                     (b[0]+side*.09,b[1]+y_offset,b[2]),.025,.025,12)
        start=(x+.07*side,y+.02,z)
        air.tube('Liberator_waist_guns','gunmetal',start,(x+.84*side,y+.01,z+.20),.035,.023,24)
        air.tube('Liberator_waist_mount','gunmetal',(x+.09*side,y-.20,z),start,.048,.048,16)
    for x in (-7.75,-3.8,3.8,7.75):
        front=-5.37 if abs(x)<4 else -4.87
        for a in range(24):
            angle=tau*a/24
            y=.35+.73*cos(angle)
            u=x+.73*sin(angle)
            air.tube('Liberator_cowl_fasteners','metal',(u,y,front+.72),(u,y,front+.75),.026,.026,10)
        air.tube('Liberator_exhausts','exhaust',(x-.23,-.15,front+1.9),(x-.28,-.27,front+2.32),.11,.085)
        air.tube('Liberator_exhaust_tips','dark',(x-.28,-.27,front+2.324),(x-.281,-.27,front+2.335),.063,.062)
    air.tube('Liberator_radio_mast','metal',(0,1.46,-2.52),(0,2.05,-2.17),.040,.016)
    for side in (-1,1):
        air.tube('Liberator_aerial','dark',(0,2.04,-2.18),(4.86*side,3.05,7.65),.008,.008,10)


def insignia(air,surface):
    """Lay the star-and-bar graphics over the curved metal instead of a flat quad."""
    name='Liberator_insignia'
    circle=[(.49*cos(tau*i/36),.49*sin(tau*i/36)) for i in range(36)]
    star=[((.405 if i%2==0 else .162)*sin(tau*i/10),
           (.405 if i%2==0 else .162)*cos(tau*i/10)) for i in range(10)]
    layers=[
        ('insignia_blue',[(0,0),*circle,circle[0]],.014),
        ('insignia_blue',[(-.83,-.172),(.83,-.172),(.83,.172),(-.83,.172)],.016),
        ('insignia_white',[(0,0),*star,star[0]],.021),
        ('insignia_white',[(-.78,-.104),(-.46,-.104),(-.46,.104),(-.78,.104)],.022),
        ('insignia_white',[(.46,-.104),(.78,-.104),(.78,.104),(.46,.104)],.022),
    ]
    def tile(a,b,c,material,lift,level):
        if level==0:
            points=tuple(surface(x,y,lift) for x,y in (a,b,c))
            air.add(name,material,points)
            return
        ab,bc,ca=mix(a,b,.5),mix(b,c,.5),mix(c,a,.5)
        for triangle in ((a,ab,ca),(ab,b,bc),(ca,bc,c),(ab,bc,ca)):
            tile(*triangle,material,lift,level-1)
    for material,points,lift in layers:
        for i in range(1,len(points)-1):
            tile(points[0],points[i],points[i+1],material,lift,2)


def wing_height(triangles,x,z,top):
    heights=[]
    for a,b,c in triangles:
        u,v=sub(b,a),sub(c,a)
        det=u[0]*v[2]-u[2]*v[0]
        if abs(det)<1e-9:
            continue
        dx,dz=x-a[0],z-a[2]
        s,t=(dx*v[2]-dz*v[0])/det,(dz*u[0]-dx*u[2])/det
        if min(s,t)>=-1e-6 and s+t<=1.000001:
            heights.append(a[1]+s*u[1]+t*v[1])
    if not heights:
        raise ValueError('Wing marking extends outside the skin')
    return max(heights) if top else min(heights)


def markings(air,skin,base):
    for side,index in ((1,24),(-1,72)):
        def fuselage(u,v,lift):
            x,y,z=skin(2.82+1.10*side*u,index-side*v*13)
            return x+side*lift,y,z
        insignia(air,fuselage)
    for side,top in ((-1,True),(1,False)):
        tris=[tuple(v[:3] for v in t) for t in glb_triangles(base,f'Exterior_wing_{-side}')]
        def wing(u,v,lift):
            x,z=side*11.3+u*1.32,-1.72+v*1.32
            return x,wing_height(tris,x,z,top)+(lift if top else -lift),z
        insignia(air,wing)


def remove_slivers(model):
    """Remove zero-area faces from static, imported cockpit meshes."""
    for key,vertices in model.groups.items():
        clean=[]
        for i in range(0,len(vertices),3):
            a,b,c=(tuple(round(x,6) for x in v[:3]) for v in vertices[i:i+3])
            if hypot(*cross(sub(b,a),sub(c,a)))>1e-8:
                clean.extend(vertices[i:i+3])
        model.groups[key]=clean
    model.groups={key:v for key,v in model.groups.items() if v}


def verify_exterior(model):
    """Audit welded edge incidence and surface winding across material seams."""
    parts=defaultdict(list)
    for (name,_,_,_),vertices in model.groups.items():
        parts[name].extend(vertices)
    for name,vertices in parts.items():
        if name=='Liberator_insignia':
            continue  # Intentionally open marking projected onto the solid skin.
        edges, directions = Counter(),Counter()
        triangles=set()
        for i in range(0,len(vertices),3):
            a,b,c=face=[tuple(round(x,5) for x in v[:3]) for v in vertices[i:i+3]]
            key=tuple(sorted(face))
            if key in triangles or hypot(*cross(sub(b,a),sub(c,a)))<1e-9:
                raise ValueError(f'Duplicate or zero-area triangle in {name}')
            triangles.add(key)
            for start,end in zip(face,face[1:]+face[:1]):
                edges[tuple(sorted((start,end)))]+=1
                directions[start,end]+=1
        if any(n!=2 or directions[a,b]!=directions[b,a] for (a,b),n in edges.items()):
            raise ValueError(f'Open or inconsistently oriented edge in {name}')
    return len(parts)-1


def build_exterior(base,maps):
    size,=struct.unpack_from('<I',base,12)
    doc=json.loads(base[20:20+size])
    air=Airframe(maps)
    skin=body(air,airframe_profile(base))
    mounts(air)
    fittings(air,skin)
    markings(air,skin,base)
    for node in doc['nodes']:
        name=node['name']
        if 'mesh' not in node or name in ('Exterior_fuselage','Exterior_cockpit') or name.endswith('_turret'):
            continue
        finish='dark' if '_blade' in name or name.endswith('_face') else 'metal'
        for triangle in glb_triangles(base,name):
            points=tuple(v[:3] for v in triangle)
            normals=tuple(v[3:6] for v in triangle)
            projection=max(range(3),key=lambda k:abs(sum(n[k] for n in normals)))
            a,b=((2,1),(0,2),(0,1))[projection]
            uv=[(v[a]*.94,v[b]*1.12) for v in points]
            air.add(name,finish,points,uv,normals)
    return air.model,doc['extras']


def crew_fittings(tiles):
    """Dress the v7-fitted flight deck with controls, trim panels, and furnishings."""
    air=Airframe(tiles)
    name='Cockpit'
    # Four levers per quadrant, differentiated by grip color and spacing.
    air.box(name,'cockpit_paint',(0,.668,-7.52),(.33,.052,.54))
    for row,finish in ((-7.68,'dark'),(-7.53,'white'),(-7.39,'red')):
        for x in (-.108,-.036,.036,.108):
            air.box(name,'dark',(x,.696,row),(.045,.008,.105))
            top=(x,.776,row+.042)
            air.tube(name,'gunmetal',(x,.701,row),top,.008,.008,12)
            air.tube(name,finish,(x-.016,top[1],top[2]),(x+.016,top[1],top[2]),.018,.018,14)
    for seat in (-.37,.37):
        for offset in (-.13,.13):
            x=seat+offset
            air.box(name,'rubber',(x,.09,-7.53),(.106,.05,.184))
            air.tube(name,'gunmetal',(x,.07,-7.60),(x,.28,-7.70),.012,.012,12)
        for side in (-1,1):
            air.box(name,'fabric',(seat+side*.105,.354,-6.99),(.043,.014,.22))
            air.box(name,'gunmetal',(seat+side*.079,.367,-7.09),(.054,.014,.045))
    for side in (-1,1):
        x=.85*side
        air.box(name,'cockpit_paint',(x,.52,-7.23),(.12,.094,.43))
        for z in (-7.36,-7.28,-7.20,-7.12):
            air.tube(name,'gunmetal',(x,.57,z),(x,.61,z),.009,.006,12)
    air.box(name,'paint',(0,1.37,-7.10),(.27,.066,.37))
    for x in (-.075,0,.075):
        air.tube(name,'gunmetal',(x,1.337,-7.14),(x,1.309,-7.13),.010,.008,14)
    for x in (-.47,.47):
        air.box(name,'rubber',(x,-.161,-7.11),(.37,.025,.63))
    return air.model.groups


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('pack',type=Path)
    parser.add_argument('output',type=Path)
    args=parser.parse_args()
    with ZipFile(args.pack) as package:
        base=package.read('models/B24J_Exterior.glb')
    with TemporaryDirectory() as directory:
        maps,normals=surface_maps(Path(directory),('metal','paint','gunmetal','rubber','exhaust'))
        model,extras=build_exterior(base,maps)
        print(f'B-24J exterior audit passed for {verify_exterior(model)} solid parts')
        args.output.write_bytes(model.glb(extras,normal_maps=normals))


if __name__=='__main__':
    main()
