"""The B-17G flight instrument panel, fitted to the game airframe."""
from liberator_instruments import instrument_panel


PANEL_Z = -7.922

# The AAF panel plate puts the flight instruments above the pilot's wheel.
# Engine gauges flank the pedestal on the copilot's side, in engine pairs.
LAYOUT = (
    ('radio', -.561,.937,.038), ('heading', -.455,.983,.040), ('director', -.368,.999,.035),
    ('voltage', -.535,.825,.029), ('hydraulic', -.460,.825,.032), ('suction', -.373,.825,.030),
    ('oxygen', -.471,.751,.033), ('oxygen', -.375,.751,.033),
    ('localizer', -.272,1.027,.032), ('heading', -.183,1.028,.037), ('horizon', -.081,1.028,.044),
    ('altitude', -.278,.924,.036), ('airspeed', -.195,.922,.039), ('turn', -.105,.921,.037),
    ('climb', -.023,.921,.035),
    ('manifold12', .052,1.020,.035), ('manifold34', .133,1.014,.035),
    ('rpm12', .052,.928,.035), ('rpm34', .133,.925,.035), ('flaps', .132,.846,.034),
    ('fuel12', .218,.984,.034), ('fuel34', .296,.972,.034),
    ('pressure12', .218,.906,.034), ('pressure34', .296,.897,.034),
    ('oil12', .218,.824,.034), ('oil34', .296,.818,.034),
    ('temperature', .383,.948,.029), ('quantity', .382,.842,.039),
    ('cylinder12', .154,.736,.034), ('cylinder34', .228,.736,.034),
    ('carb12', .307,.736,.034), ('carb34', .382,.736,.034),
)


def fortress_instruments(directory, tiles):
    air=instrument_panel(directory,'Fortress',LAYOUT,PANEL_Z,(
        (-.612,.872,.115,'FLYING FORTRESS'),(-.638,.746,.136,'OXYGEN • CHECK FLOW'),
        (.526,.892,.112,'ENGINE STARTERS'),(.608,.758,.152,'FIRE EXTINGUISHER'),
    ),depth=.72)
    air.tiles['instrument_panel']=tiles['instrument_panel']
    sections=(
        ((-.755,.679),(-.322,.679),(-.322,1.078),(-.521,1.043),(-.659,.976),(-.755,.868)),
        ((-.317,.838),(.092,.838),(.092,1.075),(-.090,1.102),(-.317,1.080)),
        ((.097,.673),(.437,.673),(.437,.980),(.262,1.034),(.097,1.074)),
        ((.442,.670),(.764,.670),(.764,.771),(.550,.979),(.442,.999)),
    )
    for outline in sections:
        front=tuple((x,y,PANEL_Z+.001) for x,y in outline)
        back=tuple((x,y,PANEL_Z-.029) for x,y in outline)
        center_x=sum(p[0] for p in outline)/len(outline)
        center_y=sum(p[1] for p in outline)/len(outline)
        air.add('Fortress_panel_plate','instrument_panel',front)
        air.add('Fortress_panel_plate','instrument_case',tuple(reversed(back)))
        for i,(a,b) in enumerate(zip(front,back)):
            j=(i+1)%len(front)
            air.add('Fortress_panel_plate','instrument_case',(a,b,back[j],front[j]))
            x,y,_=a
            x+=.04*(center_x-x)
            y+=.08*(center_y-y)
            air.tube('Fortress_panel_fasteners','gunmetal',(x,y,PANEL_Z),(x,y,PANEL_Z+.006),.004,sides=10)
    for x in (-.285,-.249,-.213,-.177):
        air.tube('Fortress_feathering_switches','gunmetal',(x,.861,PANEL_Z),(x,.861,PANEL_Z+.011),.012,sides=16)
        air.tube('Fortress_feathering_switches','instrument_ring',(x,.861,PANEL_Z+.010),(x,.861,PANEL_Z+.017),.008,sides=16)
    for x in (-.102,-.068,-.034,0):
        air.tube('Fortress_warning_lamps','gunmetal',(x,.859,PANEL_Z),(x,.859,PANEL_Z+.009),.009,sides=12)
        air.tube('Fortress_warning_lamps','indicator_red',(x,.859,PANEL_Z+.008),(x,.859,PANEL_Z+.013),.006,sides=12)
    for x in (.474,.514,.554,.594):
        air.tube('Fortress_starter_switches','gunmetal',(x,.853,PANEL_Z),(x,.853,PANEL_Z+.012),.010,sides=12)
        air.tube('Fortress_starter_switches','instrument_ring',(x,.853,PANEL_Z+.011),(x,.863,PANEL_Z+.026),.003,sides=10)
    for x in (.56,.656):
        air.tube('Fortress_fire_selectors','instrument_ring',(x,.720,PANEL_Z),(x,.720,PANEL_Z+.022),.018,sides=20)
        air.box('Fortress_fire_selectors','gunmetal',(x,.720,PANEL_Z+.026),(.035,.008,.008))
    return air.model.groups
