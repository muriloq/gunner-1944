"""Draw period bomber instrument faces and model their bezels and glass."""
from functools import lru_cache
from math import cos, radians, sin, tau

from PIL import Image, ImageDraw, ImageFont

from convert_liberator import Airframe


SIZE = 256
COLUMNS = 8
INK = (224, 227, 206)
DIM = (160, 177, 161)
BLACK = (19, 25, 24)
GREEN = (112, 162, 109)
RED = (192, 74, 59)
AMBER = (211, 176, 104)
PANEL_Z = -7.750

# Coordinates fit the donor panel at full size. The pilot's instruments are
# left of the C-1 controls, and the copilot reads paired engine instruments.
LAYOUT = (
    ('director', -.66, .742, .043), ('heading', -.535, .778, .053),
    ('horizon', -.415, .796, .057), ('radio', -.285, .801, .043),
    ('climb', -.663, .620, .047), ('airspeed', -.544, .638, .052),
    ('turn', -.414, .648, .053), ('altitude', -.284, .655, .052),
    ('flaps', .075, .665, .042), ('temperature', .163, .657, .035),
    ('manifold12', .061, .796, .046), ('manifold34', .174, .796, .046),
    ('rpm12', .288, .790, .046), ('rpm34', .401, .783, .046),
    ('fuel12', .514, .770, .046), ('fuel34', .627, .747, .046),
    ('pressure12', .276, .648, .044), ('pressure34', .386, .644, .044),
    ('oil12', .496, .635, .044), ('oil34', .606, .620, .044),
)


@lru_cache(maxsize=None)
def typeface(size):
    return ImageFont.truetype('DejaVuSansCondensed-Bold.ttf', size)


def polar(radius, angle):
    angle = radians(angle)
    return (SIZE / 2 + radius * sin(angle), SIZE / 2 - radius * cos(angle))


def line(draw, points, color=INK, width=4):
    draw.line(points, fill=color, width=width)


def label(draw, pos, text, size=17, color=INK):
    draw.text(pos, text, font=typeface(size), fill=color, anchor='mm')


def needle(draw, angle, length=80, color=INK):
    draw.polygon([polar(23, angle + 180), polar(15, angle - 34), polar(length, angle),
                  polar(15, angle + 34)], fill=color)
    draw.ellipse((121, 121, 135, 135), fill=(69, 77, 72), outline=DIM)


def scale(draw, values, begin, end, subdivisions=4):
    divisions = (len(values) - 1) * subdivisions
    for tick in range(divisions + 1):
        angle = begin + (end - begin) * tick / divisions
        major = tick % subdivisions == 0
        line(draw, (polar(104, angle), polar(88 if major else 96, angle)), INK, 4 if major else 2)
        if major:
            label(draw, polar(72, angle), str(values[tick // subdivisions]), 23)


def engine_face(draw, kind):
    settings = {
        'manifold': ('MAN. PRESS.', 'IN. Hg', (10, 20, 30, 40, 50, 60), 31),
        'rpm': ('TACHOMETER', 'RPM × 100', (0, 10, 20, 30, 40), 19),
        'fuel': ('FUEL PRESS.', 'LB / SQ IN', (0, 5, 10, 15, 20), 15),
        'pressure': ('OIL PRESS.', 'LB / SQ IN', (0, 25, 50, 75, 100, 125), 75),
        'oil': ('OIL TEMP.', '°C', (0, 25, 50, 75, 100, 125), 66),
        'cylinder': ('CYL. HEAD TEMP.', '°C', (0, 50, 100, 150, 200, 250, 300), 165),
        'carb': ('CARB. AIR TEMP.', '°C', (-50, 0, 50, 100), 14),
    }
    title, units, numbers, value = settings[kind[:-2]]
    scale(draw, numbers, -132, 132)
    draw.arc((14, 14, 242, 242), 224, 295, fill=GREEN, width=4)
    draw.arc((14, 14, 242, 242), 31, 42, fill=RED, width=4)
    angle = -132 + 264 * (value - numbers[0]) / (numbers[-1] - numbers[0])
    needle(draw, angle + 5, 83, AMBER)
    needle(draw, angle, 91)
    label(draw, (128, 183), title, 16)
    label(draw, (128, 203), units, 14, DIM)
    label(draw, (128, 225), f'{kind[-2]} ◇ {kind[-1]}', 13)


def instrument(kind):
    tile = Image.new('RGB', (SIZE, SIZE), BLACK)
    draw = ImageDraw.Draw(tile)
    if kind[-2:] in ('12', '34'):
        engine_face(draw, kind)
    elif kind == 'horizon':
        draw.ellipse((16, 16, 240, 240), fill=(56, 68, 64), outline=DIM, width=2)
        draw.chord((16, 16, 240, 240), 0, 180, fill=(26, 31, 29))
        line(draw, ((17, 128), (239, 128)), INK, 4)
        for angle in (-60, -30, -20, -10, 0, 10, 20, 30, 60):
            line(draw, (polar(106, angle), polar(94, angle)), INK, 3)
        line(draw, ((51, 138), (103, 138), (112, 151), (144, 151), (153, 138), (205, 138)), AMBER, 8)
        label(draw, (128, 191), 'GYRO HORIZON', 15)
    elif kind in ('heading', 'radio'):
        scale(draw, ('N', '3', '6', 'E', '12', '15', 'S', '21', '24', 'W', '30', '33', ''), 0, 360, 3)
        needle(draw, 40 if kind == 'radio' else 0)
        label(draw, (128, 166), 'RADIO' if kind == 'radio' else 'DIRECTIONAL', 15)
        label(draw, (128, 184), 'COMPASS' if kind == 'radio' else 'GYRO', 15)
    elif kind in ('turn', 'director', 'localizer'):
        title = {'turn':'TURN & BANK', 'director':'PILOT DIRECTOR', 'localizer':'LOCALIZER'}[kind]
        label(draw, (128, 57), title, 16)
        for angle in (-38, 0, 38):
            line(draw, (polar(69, angle), polar(58, angle)))
        needle(draw, 0, 52)
        draw.arc((66, 114, 190, 194), 27, 153, fill=DIM, width=17)
        draw.ellipse((120, 177, 136, 193), fill=(32, 37, 34), outline=INK, width=3)
        label(draw, (128, 215), 'L             R', 17)
    elif kind == 'altitude':
        scale(draw, tuple(range(10)) + ('',), 0, 360, 5)
        label(draw, (128, 72), 'ALT.', 20)
        draw.rectangle((153, 112, 199, 138), fill=(46, 55, 50), outline=DIM)
        label(draw, (176, 125), '29.92', 12)
        needle(draw, 8 / 100 * 360, 36, DIM)
        needle(draw, 8 / 10 * 360, 59)
        needle(draw, 0, 91)
        label(draw, (128, 170), 'FEET', 17)
    else:
        settings = {
            'airspeed': ('AIR SPEED', 'M.P.H.', (0, 50, 100, 150, 200, 250, 300, 350), -142, 147, 155),
            'climb': ('RATE OF CLIMB', '1000 FT / MIN', (-4, -3, -2, -1, 0, 1, 2, 3, 4), 132, 410, 0),
            'flaps': ('FLAPS', 'DEGREES', (0, 10, 20, 30, 40), -132, 132, 0),
            'temperature': ('FREE AIR', '°C', (-50, -25, 0, 25, 50), -132, 132, -1),
            'hydraulic': ('HYD. PRESS.', 'LB / SQ IN', (0, 500, 1000, 1500), -132, 132, 850),
            'suction': ('SUCTION', 'IN. Hg', (0, 2, 4, 6, 8, 10), -132, 132, 4.5),
            'voltage': ('VOLTMETER', 'A.C. VOLTS', (0, 30, 60, 90, 120, 150), -132, 132, 115),
            'oxygen': ('OXYGEN', 'LB / SQ IN', (0, 100, 200, 300, 400, 500), -132, 132, 400),
            'quantity': ('FUEL QUANTITY', 'U.S. GAL.', (0, 100, 200, 300, 400, 500), -132, 132, 350),
        }
        title, units, numbers, begin, end, value = settings[kind]
        scale(draw, numbers, begin, end)
        needle(draw, begin + (end - begin) * (value - numbers[0]) / (numbers[-1] - numbers[0]))
        label(draw, (128, 169), title, 16)
        label(draw, (128, 189), units, 15, DIM)
    return tile


def legends(placards):
    tile = Image.new('RGB', (SIZE, SIZE), BLACK)
    draw = ImageDraw.Draw(tile)
    for i,(_,_,_,text) in enumerate(placards):
        label(draw, (128, 28+i*58), text, 18)
    return tile


def instrument_panel(directory, prefix, layout, panel_z, placards, depth=1):
    """Build a panel's gauges and placards with one shared face atlas."""
    rows = (len(layout) + COLUMNS) // COLUMNS
    atlas = Image.new('RGB', (COLUMNS * SIZE, rows * SIZE), BLACK)
    texture = directory / f'{prefix.lower()}-instruments.png'
    for index, (kind, _, _, _) in enumerate(layout):
        atlas.paste(instrument(kind), (index % COLUMNS * SIZE, index // COLUMNS * SIZE))
    atlas.paste(legends(placards), (len(layout) % COLUMNS * SIZE, len(layout) // COLUMNS * SIZE))
    atlas.save(texture, optimize=True)
    air = Airframe({'instrument_face': texture})

    def uv(index, u, v):
        return ((index % COLUMNS + u) / COLUMNS, (index // COLUMNS + v) / rows)

    for index, (_, x, y, radius) in enumerate(layout):
        mount=(x, y, panel_z)
        name=f'{prefix}_instrument_bezels'
        air.tube(name, 'instrument_case', mount, (x,y,panel_z+.015*depth), radius, radius, 40)
        air.tube(name, 'instrument_ring', (x,y,panel_z+.014*depth), (x,y,panel_z+.021*depth), radius, radius*.92, 40)
        for step in range(40):
            edge=[(cos(tau*j/40), sin(tau*j/40)) for j in (step, step+1)]
            ring=[(x+radius*.85*a, y+radius*.85*b, panel_z+.022*depth) for a,b in edge]
            air.add(f'{prefix}_instrument_faces', 'instrument_face', ((x,y,panel_z+.022*depth),*ring),
                    [uv(index,.5,.5),*(uv(index,.5+.48*a,.5-.48*b) for a,b in edge)])
            lens = [(a,b,z+.002) for a,b,z in ring]
            air.add(f'{prefix}_instrument_glass', 'instrument_glass', ((x,y,panel_z+.031*depth),*lens))
        for a,b in ((-.70,-.70),(.70,-.70),(-.70,.70),(.70,.70)):
            sx,sy=x+radius*a,y+radius*b
            air.tube(f'{prefix}_panel_fasteners', 'gunmetal', (sx,sy,panel_z+.016*depth),
                     (sx,sy,panel_z+.022*depth), .004*depth, sides=10)

    for i,(x,y,width,_) in enumerate(placards):
        air.box(f'{prefix}_panel_placards','instrument_case',(x,y,panel_z+.009),(width,.029,.013))
        center=(28+i*58)/SIZE
        ends=(-width/2,width/2)
        air.add(f'{prefix}_panel_placards','instrument_face',
                tuple((x+a,y+b,panel_z+.016) for a,b in ((ends[0],-.011),(ends[1],-.011),(ends[1],.011),(ends[0],.011))),
                [uv(len(layout),a,center+b) for a,b in ((.02,.072),(.98,.072),(.98,-.072),(.02,-.072))])
    return air


def liberator_instruments(directory):
    air=instrument_panel(directory,'Liberator',LAYOUT,PANEL_Z,(
        (-.149,.754,.15,'C-1 AUTOMATIC PILOT'),(-.111,.530,.12,'LANDING GEAR'),
        (-.474,.710,.15,'FLIGHT INSTRUMENTS'),(.45,.706,.16,'ENGINE INSTRUMENTS'),
    ))
    for x in (-.198,-.149,-.100):
        air.tube('Liberator_autopilot_controls','gunmetal',(x,.709,PANEL_Z),(x,.709,PANEL_Z+.029),.013,.010,18)
    for x in (-.160,-.111,-.062):
        air.tube('Liberator_gear_lamps','indicator_green',(x,.506,PANEL_Z),(x,.506,PANEL_Z+.013),.009,sides=16)
    for x in (.073,.137,.201,.265,.329,.393,.457,.521,.585):
        air.tube('Liberator_switch_bank','gunmetal',(x,.534,PANEL_Z),(x,.534,PANEL_Z+.014),.009,sides=12)
        air.tube('Liberator_switch_bank','instrument_ring',(x,.534,PANEL_Z+.013),(x,.545,PANEL_Z+.035),.003,sides=10)
    return air.model.groups
