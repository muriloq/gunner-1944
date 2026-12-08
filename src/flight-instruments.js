const SEA_LEVEL_SOUND_SPEED = 340.294;
const SEA_LEVEL_PRESSURE = 101325;
const FEET_PER_MINUTE = 60/.3048;
const MPS_PER_MPH = .44704;
const ASI_RESPONSE = .25;
const VSI_RESPONSE = 2.2;

// Standard atmosphere throughout the bomber's operating altitude range.
function instrumentAir(altitude) {
  const temperatureRatio=1-2.25577e-5*clamp(altitude,0,11000);
  return {
    temperatureRatio,
    pressure:SEA_LEVEL_PRESSURE*temperatureRatio**5.25588,
    density:1.225*temperatureRatio**4.25588
  };
}

function pitotAirspeed(trueSpeed,air) {
  const machSquared=(trueSpeed/SEA_LEVEL_SOUND_SPEED)**2/air.temperatureRatio;
  const impactPressureRatio=(air.pressure/SEA_LEVEL_PRESSURE)*Math.expm1(3.5*Math.log1p(.2*machSquared));
  const indicatedMachSquared=5*Math.expm1(Math.log1p(impactPressureRatio)/3.5);
  return SEA_LEVEL_SOUND_SPEED*Math.sqrt(indicatedMachSquared)/MPS_PER_MPH;
}

class FlightInstruments {
  constructor(plane) {
    const air=instrumentAir(plane.pos[1]);
    this.indicatedMph=pitotAirspeed(plane.speed,air);
    this.casePressure=air.pressure;
    this.verticalFpm=0;
    this.pitch=plane.pitch;
    this.roll=plane.roll;
  }

  update(plane,dt) {
    const air=instrumentAir(plane.pos[1]);
    this.indicatedMph=lerp(this.indicatedMph,pitotAirspeed(plane.speed,air),-Math.expm1(-dt/ASI_RESPONSE));
    // The leak in the case lets its pressure catch up with the static line.
    const pressureDifference=this.casePressure-air.pressure;
    this.verticalFpm=pressureDifference/(VSI_RESPONSE*air.density*G)*FEET_PER_MINUTE;
    this.casePressure=lerp(this.casePressure,air.pressure,-Math.expm1(-dt/VSI_RESPONSE));
    this.pitch=plane.pitch;
    this.roll=plane.roll;
  }
}
