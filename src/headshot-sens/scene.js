// The 3D range. Only draws: aim, hits and timing all live in main.js.
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export const VFOV = 70.53, FLOOR = -1.65;
const WALL = 30, TOP = 3.4, TAU = Math.PI * 2;
const AMBER = 0xffc83d, INDIGO = 0x7c89f9;
const at = (a, d, y) => new T.Vector3(Math.sin(a) * d, y, -Math.cos(a) * d);
const rnd = (a, b) => a + Math.random() * (b - a);
const canvasTex = (w, h, draw) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t;
};
const speckle = (g, w, h, n, a) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '255,255,255' : '0,0,0'},${Math.random() * a})`; g.fillRect(Math.random() * w, Math.random() * h, rnd(1, 4), rnd(1, 4)); } };
const glowTex = canvasTex(128, 128, (g) => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, '#fff'); r.addColorStop(.25, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });
const glow = (color, size, opacity = 1) => { const s = new T.Sprite(new T.SpriteMaterial({ map: glowTex, color, opacity, blending: T.AdditiveBlending, depthWrite: false, fog: false })); s.scale.setScalar(size); return s; };

function buildArena(scene) {
  scene.add(new T.Mesh(new T.SphereGeometry(400, 32, 24), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 p;void main(){float h=max(p.y,0.);float s=.5-.5*p.z;
      vec3 c=mix(vec3(.17,.13,.40),vec3(.010,.012,.045),smoothstep(0.,.62,h));
      c+=vec3(.95,.34,.16)*exp(-h*7.5)*mix(.25,.85,s);
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }`,
  })));
  const sp = []; for (let i = 0; i < 900; i++) { const v = new T.Vector3().randomDirection(); v.y = Math.abs(v.y) * .9 + .22; sp.push(...v.normalize().multiplyScalar(380)); }
  scene.add(new T.Points(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(sp, 3)), new T.PointsMaterial({ color: 0xcfd4ff, size: 1.5, sizeAttenuation: false, transparent: true, opacity: .65, fog: false })));

  // floor: distance rings every 5 m, spokes every 15 degrees
  const floor = canvasTex(2048, 2048, (g, w) => {
    const m = w / (WALL * 2), c = w / 2;
    g.fillStyle = '#34374a'; g.fillRect(0, 0, w, w); speckle(g, w, w, 26000, .07);
    g.translate(c, c);
    for (let i = 0; i < 24; i++) { g.save(); g.rotate(i / 24 * TAU); g.fillStyle = 'rgba(0,0,0,.32)'; g.fillRect(-1.5, -c, 3, c - 2.4 * m); g.restore(); }
    for (let r = 5; r < WALL; r += 5) { g.strokeStyle = r % 10 ? 'rgba(170,178,230,.16)' : 'rgba(150,162,255,.6)'; g.lineWidth = r % 10 ? 2 : 5; g.beginPath(); g.arc(0, 0, r * m, 0, TAU); g.stroke(); }
    g.fillStyle = 'rgba(200,206,255,.7)'; g.font = `600 ${1.1 * m}px "Barlow Condensed"`; g.textAlign = 'center';
    for (const r of [10, 20]) for (let i = 0; i < 4; i++) { g.save(); g.rotate(i * Math.PI / 2 + Math.PI / 12); g.fillText(`${r} m`, 0, -(r + .5) * m); g.restore(); }
  });
  const f = new T.Mesh(new T.CircleGeometry(WALL, 96), new T.MeshStandardMaterial({ map: floor, roughness: .52, metalness: .25 }));
  f.rotation.x = -Math.PI / 2; f.position.y = FLOOR; f.receiveShadow = true; scene.add(f);
  const pad = new T.Mesh(new T.RingGeometry(2.2, 2.32, 64), new T.MeshBasicMaterial({ color: INDIGO })); pad.rotation.x = -Math.PI / 2; pad.position.y = FLOOR + .01; scene.add(pad);

  // wall: bearings every 15 degrees, so a full turn is easy to check by eye
  const H = TOP - FLOOR, wall = canvasTex(8192, 256, (g, w, h) => {
    g.fillStyle = '#262938'; g.fillRect(0, 0, w, h); speckle(g, w, h, 16000, .06);
    const s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, 'rgba(124,137,249,.38)'); s.addColorStop(.3, 'rgba(124,137,249,.05)'); s.addColorStop(1, 'rgba(0,0,0,.45)'); g.fillStyle = s; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 72; i++) { const x = i / 72 * w; g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(x - 1.5, 0, 3, h); g.fillStyle = 'rgba(255,255,255,.05)'; g.fillRect(x + 1.5, 0, 2, h); }
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, h * .42, w, 2);
    g.font = '600 62px "Barlow Condensed"'; g.textAlign = 'center'; g.fillStyle = 'rgba(205,211,255,.42)';
    for (let i = 0; i < 24; i++) { const x = (i + .0) / 24 * w, t = `${i * 15}`.padStart(3, '0'); for (const o of i ? [0] : [0, w]) g.fillText(t, x + o, 84); }
  });
  wall.wrapS = T.RepeatWrapping; wall.repeat.x = -1; wall.offset.x = .5;
  const w = new T.Mesh(new T.CylinderGeometry(WALL, WALL, H, 144, 1, true), new T.MeshStandardMaterial({ map: wall, side: T.BackSide, roughness: .8, emissive: 0xffffff, emissiveMap: wall, emissiveIntensity: .22 }));
  w.position.y = FLOOR + H / 2; scene.add(w);
  const ring = (y, t, color) => { const m = new T.Mesh(new T.TorusGeometry(WALL - .1, t, 6, 180), new T.MeshBasicMaterial({ color })); m.rotation.x = Math.PI / 2; m.position.y = y; scene.add(m); };
  ring(TOP, .07, 0xa9b3ff); ring(FLOOR + .06, .04, 0x4a55b8);
  const haze = canvasTex(4, 128, (g) => { const l = g.createLinearGradient(0, 0, 0, 128); l.addColorStop(0, '#000'); l.addColorStop(1, '#5e6ad2'); g.fillStyle = l; g.fillRect(0, 0, 4, 128); });
  const hz = new T.Mesh(new T.CylinderGeometry(WALL + .1, WALL + .1, 3, 96, 1, true), new T.MeshBasicMaterial({ map: haze, side: T.BackSide, transparent: true, opacity: .5, blending: T.AdditiveBlending, depthWrite: false })); hz.position.y = TOP + 1.5; scene.add(hz);

  // floodlight towers
  const steel = new T.MeshStandardMaterial({ color: 0x1a1c28, roughness: .6, metalness: .6 });
  for (let i = 0; i < 8; i++) {
    const a = (i + .5) / 8 * TAU, p = at(a, WALL + 1.2, 0), mast = new T.Mesh(new T.CylinderGeometry(.14, .22, 14, 8), steel); mast.position.set(p.x, 4.5, p.z); scene.add(mast);
    const bar = new T.Group(); bar.position.set(p.x, 11.4, p.z); bar.lookAt(0, 0, 0);
    bar.add(new T.Mesh(new T.BoxGeometry(3.2, 1.1, .3), steel));
    for (let k = -1; k <= 1; k++) { const l = new T.Mesh(new T.CircleGeometry(.38, 20), new T.MeshBasicMaterial({ color: 0xfff0d8 })); l.position.set(k * 1.02, 0, .17); bar.add(l); }
    const gl = glow(0xffd9a8, 9, .55); gl.position.z = .5; bar.add(gl); scene.add(bar);
  }
  // city beyond the wall
  const win = canvasTex(64, 256, (g) => { g.fillStyle = '#080914'; g.fillRect(0, 0, 64, 256); for (let y = 6; y < 250; y += 9) for (let x = 5; x < 60; x += 9) if (Math.random() < .34) { g.fillStyle = Math.random() < .75 ? '#ffc98a' : '#a9b3ff'; g.globalAlpha = rnd(.25, .95); g.fillRect(x, y, 4, 5); g.globalAlpha = 1; } });
  const N = 170, city = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), new T.MeshBasicMaterial({ map: win, color: 0xb0b0c8 }), N), o = new T.Object3D();
  for (let i = 0; i < N; i++) { const h = rnd(10, 26) + (Math.random() < .16 ? rnd(12, 26) : 0); o.position.copy(at(Math.random() * TAU, rnd(70, 140), FLOOR + h / 2)); o.scale.set(rnd(6, 12), h, rnd(6, 12)); o.lookAt(0, o.position.y, 0); o.updateMatrix(); city.setMatrixAt(i, o.matrix); }
  scene.add(city);
}

const G = {}, M = {};
function botKit(HEAD) {
  M.shell = new T.MeshStandardMaterial({ color: 0xd3d7e4, roughness: .42, metalness: .15 });
  M.joint = new T.MeshStandardMaterial({ color: 0x2a2d3d, roughness: .6, metalness: .4 });
  M.head = new T.MeshStandardMaterial({ color: AMBER, emissive: AMBER, emissiveIntensity: .55, roughness: .4 });
  M.visor = new T.MeshStandardMaterial({ color: 0x14151f, roughness: .15, metalness: .7 });
  G.head = new T.SphereGeometry(HEAD, 32, 24);
  G.visor = new T.SphereGeometry(HEAD * 1.012, 28, 8, Math.PI / 2 - 1, 2, Math.PI / 2 - .3, .42);
  G.plinth = new T.CylinderGeometry(.55, .62, 1, 40);
}
function makeBot() {
  const b = new T.Group(), parts = [];
  const add = (geo, mat, x, y, z, rz = 0) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.z = rz; m.castShadow = true; m.userData = { p: m.position.clone(), r: m.rotation.clone(), v: new T.Vector3(), w: new T.Vector3() }; b.add(m); parts.push(m); return m; };
  const box = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 3, r), cap = (r, l) => new T.CapsuleGeometry(r, l, 6, 14);
  const head = add(G.head, M.head, 0, 0, 0); head.add(new T.Mesh(G.visor, M.visor));
  add(new T.CylinderGeometry(.045, .055, .12, 12), M.joint, 0, -.165, 0);
  add(box(.46, .3, .24, .09), M.shell, 0, -.36, 0); add(box(.34, .2, .2, .07), M.shell, 0, -.58, 0); add(box(.32, .14, .2, .06), M.joint, 0, -.74, 0);
  add(box(.13, .05, .02, .008), M.head, 0, -.34, .122);
  for (const s of [-1, 1]) {
    add(new T.SphereGeometry(.082, 16, 12), M.joint, s * .275, -.29, 0);
    add(cap(.052, .2), M.shell, s * .315, -.45, 0, s * .12); add(cap(.044, .2), M.shell, s * .345, -.73, .03, s * .05);
    add(cap(.074, .25), M.shell, s * .105, -.97, 0, s * .03); add(cap(.056, .26), M.shell, s * .12, -1.35, 0); add(box(.12, .07, .23, .03), M.joint, s * .12, -1.585, .04);
  }
  const plinth = new T.Mesh(G.plinth, M.joint); plinth.castShadow = plinth.receiveShadow = true; b.add(plinth);
  const lip = new T.Mesh(new T.TorusGeometry(.56, .012, 6, 48), new T.MeshBasicMaterial({ color: INDIGO })); lip.rotation.x = Math.PI / 2; lip.position.y = -1.62; b.add(lip);
  b.userData = { parts, plinth }; b.visible = false; return b;
}
function place(b, s) {
  b.position.copy(at(s.a, s.d, s.h)); b.lookAt(0, s.h, 0); b.visible = true;
  const top = -1.62, h = Math.max(.02, s.h + top - FLOOR); b.userData.plinth.scale.y = h; b.userData.plinth.position.y = top - h / 2;
  for (const m of b.userData.parts) { m.position.copy(m.userData.p); m.rotation.copy(m.userData.r); m.scale.setScalar(1); }
}

function makeGun() {
  const g = new T.Group(), dark = new T.MeshStandardMaterial({ color: 0x3a3e52, roughness: .38, metalness: .55 }), light = new T.MeshStandardMaterial({ color: 0xc9cddc, roughness: .4, metalness: .25 }), lit = new T.MeshBasicMaterial({ color: INDIGO });
  const add = (geo, mat, x, y, z, rx = 0) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; g.add(m); };
  const box = (w, h, d, r = .008) => new RoundedBoxGeometry(w, h, d, 2, r);
  add(box(.052, .075, .3), dark, 0, 0, 0); add(box(.058, .05, .25), light, 0, .018, -.25); add(box(.05, .035, .22), dark, 0, -.018, -.24);
  add(new T.CylinderGeometry(.011, .011, .2, 14), dark, 0, .012, -.45, Math.PI / 2); add(new T.CylinderGeometry(.018, .018, .07, 14), dark, 0, .012, -.54, Math.PI / 2);
  add(box(.04, .15, .065), light, 0, -.1, -.06, .22); add(box(.04, .12, .05), dark, 0, -.09, .11, -.35);
  add(box(.045, .085, .16), light, 0, -.02, .22); add(box(.02, .018, .3, .004), dark, 0, .05, -.1); add(box(.034, .03, .05), dark, 0, .07, -.02);
  add(box(.0605, .006, .2, .002), lit, 0, .012, -.25);
  const muzzle = new T.Object3D(); muzzle.position.set(0, .012, -.58); g.add(muzzle); g.userData.muzzle = muzzle; return g;
}

export function createScene(canvas, HEAD) {
  const r = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.15; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene(); scene.fog = new T.Fog(0x15173a, 25, 190);
  const cam = new T.PerspectiveCamera(VFOV, 1, .04, 500); cam.rotation.order = 'YXZ'; scene.add(cam);
  scene.add(new T.HemisphereLight(0x9aa4ff, 0x3b2a30, 1.5));
  const key = new T.DirectionalLight(0xffe2bd, 2.6); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -.0008; Object.assign(key.shadow.camera, { near: 1, far: 60 }); scene.add(key, key.target);
  const aimLight = (p, s) => { key.target.position.copy(p); key.position.set(p.x + 7, p.y + 15, p.z + 9); const c = key.shadow.camera; if (c.right !== s) { c.left = c.bottom = -s; c.right = c.top = s; c.updateProjectionMatrix(); } };
  buildArena(scene); botKit(HEAD);

  const live = makeBot(), dead = makeBot(), line = [0, 1, 2, 3].map(makeBot); scene.add(live, dead, ...line);
  dead.userData.plinth.visible = false; dead.children.at(-1).visible = false; let deadT = 9;

  const gun = makeGun(), hold = new T.Vector3(.23, -.225, -.46); gun.position.copy(hold); cam.add(gun);
  const flash = glow(0xffd08a, .34); flash.visible = false; gun.userData.muzzle.add(flash);
  const flare = new T.PointLight(0xffc070, 0, 9); gun.userData.muzzle.add(flare);
  let kick = 0, swayX = 0, swayY = 0, flashT = 0, py = 0, pp = 0;

  const tracer = new T.Mesh(new T.CylinderGeometry(.006, .006, 1, 5).rotateX(Math.PI / 2), new T.MeshBasicMaterial({ color: 0xffe3b0, transparent: true, blending: T.AdditiveBlending, depthWrite: false })); tracer.visible = false; scene.add(tracer);
  const P = 160, bits = new T.InstancedMesh(new T.TetrahedronGeometry(.028), new T.MeshBasicMaterial(), P), pt = Array.from({ length: P }, () => ({ p: new T.Vector3(), v: new T.Vector3(), t: 0, l: 1 })), o = new T.Object3D(); let pi = 0;
  bits.frustumCulled = false; for (let i = 0; i < P; i++) bits.setColorAt(i, new T.Color(AMBER)); scene.add(bits);
  const burst = (p, n, color, speed) => { const c = new T.Color(color); for (let i = 0; i < n; i++) { const q = pt[pi]; q.p.copy(p); q.v.randomDirection().multiplyScalar(rnd(.3, 1) * speed); q.v.y += speed * .3; q.t = q.l = rnd(.25, .6); bits.setColorAt(pi, c); pi = (pi + 1) % P; } bits.instanceColor.needsUpdate = true; };
  const pop = glow(AMBER, 1); pop.visible = false; scene.add(pop); let popT = 0;
  const marks = Array.from({ length: 24 }, () => { const m = new T.Mesh(new T.CircleGeometry(.045, 12), new T.MeshBasicMaterial({ color: 0x05060a, polygonOffset: true, polygonOffsetFactor: -4 })); m.visible = false; scene.add(m); return m; }); let mi = 0;

  let W = 1, H = 1, slow = 0, frames = 0, low = false, drop = false;
  const resize = () => { W = canvas.clientWidth || 1; H = canvas.clientHeight || 1; r.setPixelRatio(low ? 1 : Math.min(devicePixelRatio || 1, 1.75)); r.setSize(W, H, false); cam.aspect = W / H; cam.updateProjectionMatrix(); };
  const dir = new T.Vector3(), mz = new T.Vector3(), end = new T.Vector3();

  // build every shader now, so the first shot doesn't stutter
  r.compile(scene, cam);

  return {
    resize,
    lineup(list) { line.forEach((b, i) => { b.visible = !!list?.[i]; if (list?.[i]) place(b, list[i]); }); if (list) { live.visible = dead.visible = false; aimLight(at(.45, 9, 0), 11); marks.forEach(m => m.visible = false); } },
    bot(s) { if (s) { place(live, s); aimLight(live.position, 3.2); } else live.visible = false; },
    kill(s) {
      place(dead, s); deadT = 0; cam.getWorldDirection(dir);
      for (const m of dead.userData.parts) { m.userData.v.set(rnd(-1.4, 1.4), rnd(.2, 2.6), rnd(-3.2, -.6)); m.userData.w.set(rnd(-9, 9), rnd(-9, 9), rnd(-9, 9)); }
      dead.userData.parts[0].visible = false; burst(dead.position, 46, AMBER, 4.2); pop.position.copy(dead.position); popT = .16;
    },
    // dist: how far the shot travels when it lands on a dummy, otherwise it runs to the wall or floor
    shoot(dist, body) {
      cam.updateMatrixWorld(); cam.getWorldDirection(dir); let wall = null;
      if (dist == null) { const h = Math.hypot(dir.x, dir.z), tw = (WALL - .15) / Math.max(h, 1e-4), tf = dir.y < 0 ? FLOOR / dir.y : 1e9; dist = Math.min(tw, tf, 200); wall = dist === tf ? 'floor' : dir.y * dist < TOP ? 'wall' : null; }
      end.copy(dir).multiplyScalar(dist);
      if (wall) { const m = marks[mi++ % marks.length]; m.position.copy(end); if (wall === 'floor') { m.position.y = FLOOR + .012; m.rotation.set(-Math.PI / 2, 0, 0); } else m.lookAt(0, end.y, 0); m.visible = true; burst(end, 9, 0xffd9a8, 2.4); }
      if (body) burst(end, 9, 0xd3d7e4, 1.8);
      gun.userData.muzzle.getWorldPosition(mz); tracer.position.copy(mz).add(end).multiplyScalar(.5); tracer.lookAt(end); tracer.scale.z = mz.distanceTo(end); tracer.visible = true;
      kick = 1; flashT = .05; flash.material.rotation = Math.random() * 6; flash.scale.setScalar(rnd(.26, .4));
    },
    render(dt, yaw, pitch, playing, active, now) {
      dt = Math.min(dt, .05);
      if (playing) { cam.rotation.set(pitch, -yaw, 0); cam.position.set(0, 0, 0); }
      else { cam.rotation.set(-.03 + Math.sin(now / 5200) * .008, .04 + Math.sin(now / 7000) * .035, 0); cam.position.set(Math.sin(now / 7000) * .25, .05, 0); }
      gun.visible = active; const e = Math.exp(-dt * 14);
      swayX = (swayX + Math.max(-.04, Math.min(.04, (yaw - py) * .12))) * e; swayY = (swayY + Math.max(-.04, Math.min(.04, (pitch - pp) * .12))) * e; py = yaw; pp = pitch;
      // the kick only moves the gun, never the aim
      kick *= Math.exp(-dt * 16); gun.position.set(hold.x - swayX, hold.y - swayY + kick * .006, hold.z + kick * .055); gun.rotation.set(kick * .075 - swayY, .03 + swayX * 1.5, swayX * 2);
      flashT -= dt; flash.visible = flashT > 0; flare.intensity = flashT > 0 ? 7 : 0; if (flashT <= 0) tracer.visible = false; else tracer.material.opacity = flashT / .05;
      popT -= dt; pop.visible = popT > 0; if (popT > 0) { pop.scale.setScalar(.5 + (1 - popT / .16) * 1.6); pop.material.opacity = popT / .16; }
      if (deadT < .6) { deadT += dt; const k = Math.max(0, 1 - deadT / .55); for (const m of dead.userData.parts) { const u = m.userData; u.v.y -= 9 * dt; m.position.addScaledVector(u.v, dt); m.rotation.x += u.w.x * dt; m.rotation.y += u.w.y * dt; m.rotation.z += u.w.z * dt; m.scale.setScalar(k); } } else dead.visible = false;
      pt.forEach((q, i) => { if (q.t > 0) { q.t -= dt; q.v.y -= 9 * dt; q.p.addScaledVector(q.v, dt); if (q.p.y < FLOOR) { q.p.y = FLOOR; q.v.y *= -.4; } } o.position.copy(q.p); o.rotation.set(q.t * 14, q.t * 9, 0); o.scale.setScalar(Math.max(0, q.t / q.l)); o.updateMatrix(); bits.setMatrixAt(i, o.matrix); }); bits.instanceMatrix.needsUpdate = true;
      r.render(scene, cam);
      // weak graphics: trade looks for frame rate, once, and never in the middle of a round
      if (!low && document.visibilityState === 'visible') { frames++; if (dt > .021) slow++; if (frames === 150) { if (slow > 75) drop = true; frames = slow = 0; } }
      if (drop && !low && !active) { low = true; key.castShadow = false; resize(); r.compile(scene, cam); }
    },
  };
}
