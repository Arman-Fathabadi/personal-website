import { BoxGeometry, MathUtils, Mesh, MeshBasicNodeMaterial, Scene, SpotLight, SRGBColorSpace, Vector4 } from 'three/webgpu';
import { uniform, vec3, vec4 } from 'three/tsl';
import { random } from '../random';
import { buildNightSky, buildRain, buildSpray } from '../air';
import { buildCar, buildParked, HERO, poseCar, type CarParts } from '../cars';
import { buildStreet } from '../city';
import { photographFronts } from '../fronts';
import { gleam, haze, live, LOOP, ROAD_HALF, streetLight } from '../light';
import { buildRoad } from '../road';
import { during, type MakeShot } from '../shot';
import { SKINS } from '../skins';

const { clamp, damp, lerp } = MathUtils;
/** Metres per second the police keep to. */
const CRUISE = 34;
const night = { gleam, fill: streetLight, haze };

/** FatalChase: a police chase down a wet city street at night. */
export const makeStreet: MakeShot = async (kit) => {
  const { level, renderer } = kit;
  const [skins, asphalt, tone, street, rooms, beads, puff, coupe, police, sedan] = await Promise.all([
    kit.skins(level.relief ? 'walls' : 'walls-small', SKINS.length), kit.picture('asphalt'), kit.picture('asphalt-tone'), kit.picture('street'),
    kit.picture('rooms', SRGBColorSpace), kit.picture('beads'), kit.picture('puff'), kit.model('coupe'), kit.model('police'), kit.model('sedan'),
    document.fonts.ready,
  ]);
  const scene = new Scene();
  const sky = buildNightSky(street);
  const city = buildStreet({ street, rooms, skins });
  await kit.rest();
  const feet = Array.from({ length: 1 + level.cops }, () => uniform(new Vector4(0, 1e4, 0.93, 2.15)));
  const road = buildRoad({ asphalt, tone, street, skins }, feet, level.mirror, level.taps);
  scene.add(sky, city.group, road.mesh);

  // Parked cars stand on the street and move with it.
  const rnd = random(23);
  const parked = buildParked(sedan, 1.42, [0.81, 0.81], 0.345);
  const coats = ['#0c0d10', '#6d7278', '#16233c', '#45110f', '#b9babb'].map(parked.make);
  city.group.children.forEach((piece) => {
    // Only on the far kerb: on the near one they would keep passing between the camera and the words.
    for (let z = 3 + rnd() * 4; z < 46; z += 5.6 + rnd() * (rnd() < 0.3 ? 9 : 1.6)) {
      const car = new Mesh(parked.shape, coats[Math.floor(rnd() * coats.length)]);
      car.position.set(-(ROAD_HALF - 1.12 + rnd() * 0.12), 0, z);
      car.rotation.y = Math.PI + (rnd() - 0.5) * 0.04;
      piece.add(car);
    }
  });

  const hero = buildCar(coupe, HERO, night, beads);
  scene.add(hero.group);

  // At the end the car drives off, and its tail light leaves a line behind that the next scene picks up.
  const streak = uniform(0);
  const glow = new MeshBasicNodeMaterial();
  glow.colorNode = vec4(vec3(5.2, 0.42, 0.2).mul(streak), 1);
  const trail = new Mesh(new BoxGeometry(0.09, 0.15, 1).translate(0, 0.86, 0.5), glow);
  trail.frustumCulled = false;
  scene.add(trail);

  type Cop = { car: CarParts; x: number; v: number; gap: number; lane: number };
  const cops: Cop[] = [[8.8, -2.6], [13, 2.5], [20.5, -0.3]].slice(0, level.cops).map(([gap, lane]) => {
    const car = buildCar(police, { paint: '#0a0b0e', panel: '#c9ccd2', metal: 0, base: 1.42, track: [0.81, 0.81], wheel: 0.345 }, night, beads);
    scene.add(car.group);
    return { car, x: lane, v: 0, gap, lane };
  });

  // The lead police car lights up the hero from behind and throws its shadow down the road.
  const chaseLight = new SpotLight('#dbe6ff', 210, 60, 0.42, 0.65, 1.7);
  chaseLight.castShadow = true;
  chaseLight.shadow.mapSize.setScalar(level.shadow / 2);
  chaseLight.shadow.camera.near = 1.5;
  chaseLight.shadow.camera.far = 45;
  chaseLight.shadow.bias = -0.0008;
  chaseLight.shadow.normalBias = 0.02;
  chaseLight.shadow.radius = 3;
  const ownLight = new SpotLight('#fff1dc', 170, 40, 0.5, 0.8, 1.8);
  scene.add(chaseLight, chaseLight.target, ownLight, ownLight.target);

  const rain = buildRain(level.rain);
  rain.mesh.layers.set(1);
  // Sliding tyres throw up more water, and steam with it.
  const heroSpray = uniform(1);
  const sprays = [hero, ...cops.map((c) => c.car)].map((_, i) => {
    const mesh = buildSpray(puff, level.spray, feet[i], i ? live.spray : heroSpray, 40 + i);
    mesh.layers.set(1);
    return mesh;
  });
  scene.add(rain.mesh, ...sprays);

  // Pictures of the house fronts, for everything that reflects them.
  const shown = scene.children.filter((o) => o !== city.group);
  for (const o of shown) o.visible = false;
  for (const b of live.beams) b.value.w = 0;
  city.place(0, 0);
  await kit.rest();
  await photographFronts(renderer, scene, level.fronts, kit.rest);
  for (const o of shown) o.visible = true;

  return {
    scene,
    still: feet.map((f) => f.value),
    film: {
      exposure: 1.3, balance: [0.93, 0.985, 1.1], color: 1.28, contrast: 0.7, shadows: [0.92, 0.985, 1.1], lights: [1.035, 1, 0.955],
      bloom: 0.34, corners: 0.5, sharp: 22, bokeh: 0.9, shafts: 0, night: true,
    },
    place({ t, dt, time, travelled, speed, drive, camera, facing }) {
      const shift = ((travelled % LOOP) + LOOP) % LOOP;
      live.shift.value = shift;
      // Keep most of the street on the side the camera looks at.
      city.place(shift, lerp(-72, -236, (facing + 1) / 2));
      sky.position.copy(camera.position);
      const left = Math.max(0, (t - 1.33) / 0.2);
      const ahead = -left * left * 130;
      hero.group.visible = ahead > -240;
      poseCar(hero, drive, drive.x, ahead, travelled - ahead, speed);
      feet[0].value.set(drive.x, ahead, 0.93, 2.12);
      trail.visible = t > 1.36;
      streak.value = MathUtils.smoothstep(t, 1.36, 1.5);
      trail.position.set(drive.x * (1 - left), 0, ahead + 2.1);
      trail.scale.z = Math.min(60 - ahead, 4 + left * 400);

      // The police come out of the dark as the chase begins and give up when it ends.
      const back = (1 - during(t, 0.55, 0.95, 1.08, 1.5)) * 60;
      const on = during(t, 0.5, 0.75, 1.25, 1.52);
      cops.forEach((c, i) => {
        const swing = Math.sin(time * (0.7 + i * 0.23) + i * 2) * 0.45;
        const want = clamp(drive.x * 0.7 + c.lane + swing, -3.6, 3.6);
        const old = c.x;
        c.x = dt ? damp(c.x, want, 1.5 - i * 0.25, dt) : c.x;
        const side = dt ? (c.x - old) / dt : 0;
        const push = dt ? clamp((side - c.v) / dt, -9, 9) : 0;
        c.v = side;
        const z = c.gap + back + Math.sin(time * 0.9 + i * 1.7) * 0.7;
        const lean = c.car.body.rotation.z;
        poseCar(c.car, {
          x: c.x, yaw: clamp(-side * 0.05, -0.2, 0.2), steer: clamp(-push * 0.02 - side * 0.03, -0.3, 0.3),
          roll: dt ? damp(lean, push * 0.005 + side * 0.004, 6, dt) : lean, pitch: Math.sin(time * 4.7 + i) * 0.003, heave: Math.sin(time * 7.7 + z) * 0.006, slip: 0,
        }, c.x, z, travelled, speed);
        feet[i + 1].value.set(c.x, z, 0.95, 2.3);
        const beat = (time * 2.4 + i * 0.37) % 1;
        const flash = (b: number) => (b >= 0 && b < 0.5 ? (b % 0.17 < 0.11 ? 1 : 0.12) : 0.03) * on;
        c.car.red.value = flash(beat);
        c.car.blue.value = flash(beat - 0.5);
        live.beams[i].value.set(c.x, 0.67, z - 2.2, 70);
        if (i === 0) {
          live.red.value.set(c.x - 0.31, 1.6, z + 0.06);
          live.redPower.value = c.car.red.value * 34;
          chaseLight.position.set(c.x, 0.72, z - 2.4);
          chaseLight.target.position.set(c.x * 0.6 + drive.x * 0.4, 0.1, z - 22);
        }
        if (i === 1) {
          live.blue.value.set(c.x + 0.31, 1.6, z + 0.06);
          live.bluePower.value = c.car.blue.value * 46;
        }
      });
      live.beams[3].value.set(drive.x, 0.62, ahead - 2.1, 40);
      hero.brake.value = 0.5;
      ownLight.position.set(drive.x, 0.66, ahead - 2.75);
      ownLight.target.position.set(drive.x - Math.sin(drive.yaw) * 14, 0, ahead - 16);
      live.spray.value = Math.min(speed / CRUISE, 1.3);
      heroSpray.value = damp(heroSpray.value, live.spray.value + drive.slip * 1.8, 7, dt);
      rain.speed.value = Math.min(speed / CRUISE, 1.4);
    },
    dispose() {
      city.dispose();
      road.mirror.dispose();
    },
  };
};
