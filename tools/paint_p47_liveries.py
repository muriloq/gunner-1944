#!/usr/bin/env python3
"""Bake the generated paint and historical markings onto Syd Adams's P-47D UVs."""
import argparse
from math import cos, pi, sin
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

from convert_additional_fighters import p47_livery_side
from convert_mustang import read_ac, triangles

LIVERIES = {
    'hairless-joe': ('Hairless Joe', 'LM', 'S', '226641'),
    'anamosa-ii': ('Anamosa II', 'UN', 'B', '226466'),
    'eileen': ('Eileen', 'WZ', 'S', '228878'),
}
SKINS = {'paint1.png': (1024, 1024), 'cowl.png': (1024, 512)}
WHITE = (224, 224, 210)
NAVY = (35, 44, 64)
RED = (151, 41, 36)


def lettering(text, color, outline=None, italic=False):
    typeface = 'DejaVuSans-BoldOblique.ttf' if italic else 'DejaVuSansCondensed-Bold.ttf'
    font = ImageFont.truetype(typeface, 96)
    left, top, right, bottom = font.getbbox(text)
    image = Image.new('RGBA', (right-left+10, bottom-top+10))
    ImageDraw.Draw(image).text((5-left,5-top), text, font=font, fill=color,
                               stroke_width=3 if outline else 0, stroke_fill=outline)
    return np.asarray(image)


def insignia():
    image = Image.new('RGBA',(520,218))
    d = ImageDraw.Draw(image)
    d.rectangle((7,73,513,145),fill=NAVY)
    d.rectangle((16,82,504,136),fill=WHITE)
    d.ellipse((152,1,368,217),fill=NAVY)
    d.polygon([(260 + (99 if i%2==0 else 39)*cos(pi*(i/5-.5)),
                109 + (99 if i%2==0 else 39)*sin(pi*(i/5-.5))) for i in range(10)],fill=WHITE)
    return np.asarray(image)


def wasp():
    image = Image.new('RGBA',(260,170))
    d = ImageDraw.Draw(image)
    d.polygon([(36,132),(66,103),(108,99),(145,118),(166,92),(190,79),(210,85),
               (211,100),(191,115),(169,125),(144,142),(105,147),(71,139)],fill='#d6a843',
              outline='#252624',width=6)
    for x,y in [(92,104),(120,109),(147,111)]:
        d.line((x,y,x-9,y+36),fill='#292927',width=10)
    d.polygon([(128,103),(92,37),(103,17),(147,33),(169,91),(147,110)],fill='#b6c9d0',
              outline='#282a25',width=5)
    d.polygon([(160,108),(165,37),(188,19),(201,38),(178,100)],fill='#cbd3cb',
              outline='#282a25',width=5)
    d.line([(201,84),(211,57),(226,50)],fill='#262826',width=6)
    d.ellipse((193,91,207,102),fill='#262826')
    return np.asarray(image)


def apply_decal(colors, u, v, image, bounds, condition=True):
    left, top, right, bottom = bounds
    visible = condition & (u>=left) & (u<right) & (v>=top) & (v<bottom)
    w,h = image.shape[1],image.shape[0]
    s = ((u[visible]-left)*w/(right-left)).astype(int).clip(0,w-1)
    t = ((v[visible]-top)*h/(bottom-top)).astype(int).clip(0,h-1)
    sample=image[t,s]
    blend=sample[:,3:]/255
    colors[visible]=colors[visible]*(1-blend)+sample[:,:3]*blend


def rasterize_mesh(path, slot, side=1):
    # Rasterize to the donor's texture coordinates and record the source face
    # and AC3D position at every covered texel. This keeps marks registered
    # across UV islands and preserves the crease and panel positions.
    width,height=SKINS[slot]
    xyz=np.zeros((height,width,3),np.float32)
    normals=np.zeros((height,width,3),np.float32)
    part=np.full((height,width),-1,np.int16)
    names=[]
    for name,texture,points,faces,crease in read_ac(path):
        if texture is None or texture.name!=slot:
            continue
        index=len(names)
        names.append(name)
        for _,vertices in triangles(points,faces,crease):
            vertices=np.asarray(vertices)
            face_side=p47_livery_side(name,vertices[:,5])
            if face_side and face_side!=side:
                continue
            a,b,c=uv=vertices[:,6:]*[width,height]
            left,top=np.maximum(0,np.floor(uv.min(axis=0))).astype(int)
            right,bottom=np.minimum([width,height],np.ceil(uv.max(axis=0))).astype(int)
            if right<=left or bottom<=top:
                continue
            ba,ca=b-a,c-a
            determinant=ba[0]*ca[1]-ba[1]*ca[0]
            if abs(determinant)<1e-7:
                continue
            u,v=np.meshgrid(np.arange(left,right)+.5-a[0],np.arange(top,bottom)+.5-a[1])
            beta=(u*ca[1]-v*ca[0])/determinant
            gamma=(ba[0]*v-ba[1]*u)/determinant
            mask=(beta>=0)&(gamma>=0)&(beta+gamma<=1)
            weights=np.stack((1-beta[mask]-gamma[mask],beta[mask],gamma[mask]),axis=-1)
            region=np.s_[top:bottom,left:right]
            xyz[region][mask]=weights@vertices[:,:3]
            normals[region][mask]=weights@vertices[:,3:6]
            part[region][mask]=index
    return xyz,normals,part,names


def paint(key, generated, badge, base, slot, raster, aircraft_side=1):
    xyz,normals,parts,names=raster
    name,code,letter,serial=LIVERIES[key]
    x,y,z=np.moveaxis(xyz,-1,0)
    ny=normals[:,:,1]
    base=base.convert('RGB').resize(SKINS[slot])
    source=np.asarray(base,dtype=np.float32)
    colors=source.copy()
    guided=np.asarray(generated.convert('RGB').resize((512,512)),dtype=np.float32)
    # Be restrained with the generated microtexture and keep the donor's
    # shading and panel lines as the source of surface relief.
    su=np.clip(((x+5.2)/12*511).astype(int),0,511)
    sv=np.clip(((z+.75*y+7.1)/14.2*511).astype(int),0,511)
    paint_field=guided[sv,su]
    cowl=slot=='cowl.png'
    group=lambda name:parts==names.index(name) if name in names else np.zeros(parts.shape,dtype=bool)
    fuselage=group('Fuselage')
    wing=group('Wings')|group('Laileron')|group('Raileron')|group('Lflap_1')|group('Rflap_1')
    tail=group('Vstab')|group('rudder')|group('Hstab')|group('elevator')
    shell=fuselage|wing|tail|group('Canopy.frame.001')
    treated=(parts>=0) if cowl else shell
    gray=base.convert('L')
    detail=np.clip(np.asarray(gray,dtype=np.float32)-np.asarray(gray.filter(ImageFilter.GaussianBlur(3))),-18,18)
    if cowl:
        detail*=.3
    metal=np.clip((143 if key=='eileen' else 172)+detail,0,255)
    colors[treated]=np.stack((metal,metal+2,metal+3),axis=-1)[treated]
    if cowl:
        top=(parts>=0)&(y>-.32)
    else:
        top=(fuselage&(y>-.22+.09*np.sin(x*1.9)))|(wing&(ny>.15))|(tail&(ny>-.40))
        if key!='anamosa-ii':
            top|=group('Canopy.frame.001')
    colors[top]=paint_field[top]*1.10+detail[top,None]*.65
    if key=='eileen':
        if cowl:
            angle=(np.arctan2(y+.065,z)+pi)/(2*pi)
            checker=(np.floor(angle*16)+np.floor((x+4.15)/.235))%2==0
            for mask,color in [(checker,WHITE),(~checker,(35,35,33))]:
                region=(parts>=0)&mask&(x< -2.86)&(x> -4.13)
                colors[region]=color
        else:
            colors[group('rudder')]=(53,54,50)
    elif cowl:
        nose=(parts>=0)&(x< -3.48)
        colors[nose]=np.asarray(RED)+detail[nose,None]*.43
    elif key=='hairless-joe':
        rudder=group('rudder')
        colors[rudder]=np.asarray((209,166,44))+detail[rudder,None]*.60

    if cowl and badge is not None:
        bounds=(-3.86,-.37,-3.17,.23) if key=='hairless-joe' else (-3.79,-.38,-3.15,.25)
        apply_decal(colors,x,-y,badge,bounds,z>.34)
    elif not cowl:
        if key in ('eileen','anamosa-ii'):
            start=1.95 if key=='anamosa-ii' else 2.64
            stripes=(fuselage&(x>start)&(x<start+2.27)&(y<.09))|(wing&(ny<-.2)&(abs(z)>1.61)&(abs(z)<3.90))
            band=np.where(wing,(abs(z)-1.61)/.457,(x-start)/.454)
            colors[stripes & (np.floor(band)%2==0)]=WHITE
            colors[stripes & (np.floor(band)%2==1)]=(42,43,41)
        stars=insignia()
        side=fuselage&(abs(z)>.39)
        across=np.where(z>0,x,-x)
        center=np.where(z>0,1.72,-1.72)
        apply_decal(colors,across-center,-y,stars,(-.69,-.23,.69,.34),side)
        wing_mark=wing&(((z>0)&(ny>.3))|(((z<0)|(key=='eileen'))&(ny<-.3)))
        apply_decal(colors,abs(z),x,stars,(2.88,-1.41,5.10,-.29),wing_mark)
        digits=lettering(serial, (223,188,87) if key!='eileen' else (52,52,48), (47,47,39))
        tail_bounds=(4.48,-1.24,5.43,-1.01) if aircraft_side>0 else (-5.43,-1.24,-4.48,-1.01)
        apply_decal(colors,aircraft_side*x,-y,digits,tail_bounds,group('Vstab'))
        code_mark=lettering(code,WHITE,(47,47,42))
        letter_mark=lettering(letter,WHITE,(47,47,42))
        apply_decal(colors,across-center,-y,code_mark,(-1.85,-.28,-.71,.30),side)
        apply_decal(colors,across-center,-y,letter_mark,(.78,-.28,1.39,.30),side)
        title=lettering(name,WHITE,(61,48,40),True)
        apply_decal(colors,x,-y,title,(-2.77,-.29,-1.44,.03),side&(z>0))
        if key=='eileen':
            apply_decal(colors,x,-y,wasp(),(-2.63,.02,-1.75,.54),side&(z>0))

    # Give the UV shells a few extra pixels for WebGL bilinear filtering.
    mask=parts>=0
    for _ in range(3):
        padded=np.pad(mask,1)
        expanded=mask.copy()
        for di,dj in ((1,0),(-1,0),(0,1),(0,-1)):
            new=padded[1+di:1+di+mask.shape[0],1+dj:1+dj+mask.shape[1]]&~expanded
            i,j=np.nonzero(new)
            colors[i,j]=colors[i+di,j+dj]
            expanded|=new
        mask=expanded
    return Image.fromarray(np.uint8(colors.clip(0,255)))


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source',type=Path,help='directory containing the unpacked P47 FlightGear source')
    parser.add_argument('liveries',type=Path,help='directory containing the generated paint swatches')
    args=parser.parse_args()
    maps = [('paint1.png',1,'paint1'),('paint1.png',-1,'paint1-starboard'),('cowl.png',1,'cowl')]
    for slot,side,suffix in maps:
        base=Image.open(args.source/'Models'/slot)
        raster=rasterize_mesh(args.source/'Models'/'p47d-30.ac',slot,side)
        for key in LIVERIES:
            material=Image.open(args.liveries/f'{key}-generated.jpg')
            badge_path=args.liveries/f'{key}-badge.png'
            badge=np.asarray(Image.open(badge_path).convert('RGBA')) if badge_path.exists() else None
            result=paint(key,material,badge,base,slot,raster,side)
            result.save(args.liveries/f'{key}-{suffix}.jpg',quality=91,subsampling=0,optimize=True)


if __name__=='__main__':
    main()
