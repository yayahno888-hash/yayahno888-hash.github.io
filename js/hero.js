// Erster Bildschirm: ein Strahlen-Stern als 3D-Logo.
//  - Das Modell ist in Blender gebaut (tools/blender/logo.py → img/logo.glb), jeder Strahl ein eigenes Teil
//  - Intro: erst die Mitte, dann wachsen die Strahlen nacheinander heraus, danach erscheint der Name
//  - Der Stern dreht sich langsam, neigt sich weich zur Maus, ein Licht folgt dem Zeiger
//  - Maus über dem Stern: er dreht schneller und leuchtet; Klick gibt ihm einen Schwung
//  - Beim Scrollen kippt er weg und wird kleiner, ohne harten Schnitt
// Ohne WebGL bleibt nur der Name auf dunklem Grund stehen.
(() => {
  // three.js als ES-Modul; die Adressen stehen in der Import-Map in index.html,
  // damit GLTFLoader dieselbe three.js-Instanz nutzt
  const canvas = document.getElementById('gl');
  const hero = document.getElementById('hero');
  const nameEl = hero && hero.querySelector('.name');
  const footEl = hero && hero.querySelector('.foot');
  // "Bewegung reduzieren": nicht alles abschalten, sondern ruhiger machen
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const CALM = REDUCED ? 0.4 : 1;
  const PHONE = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900;
  const GLOW = 0xff7a45;   // warmer Schein hinter dem Chrom-Stern
  const STARS = PHONE ? 220 : 520;
  const LOGO_SIZE = 2.0;   // Durchmesser des Modells in Blender-Einheiten (Strahlen bis Länge 1)

  /** Name und Text erscheinen lassen (auch ohne 3D) */
  const revealText = () => document.body.classList.add('intro-done');

  function supportsWebGL() {
    try {
      const c = document.createElement('canvas');
      return Boolean(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
    } catch {
      return false;
    }
  }

  // weiche Kurven, damit nichts ruckt oder abrupt endet
  const clamp01 = (x) => Math.min(1, Math.max(0, x));
  const easeOutCubic = (x) => 1 - (1 - x) ** 3;
  const easeOutBack = (x) => { const c = 1.4; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2; };
  const smooth = (a, b, x) => { const u = clamp01((x - a) / (b - a)); return u * u * (3 - 2 * u); };

  /** Umgebung für den Chrom-Look: harte Kontraste in der Spiegelung – helle Lichtflächen direkt
      neben fast Schwarz. Ein weicher Verlauf würde eher wie satinierte Bronze aussehen. */
  function chromeEnvironment(THREE, renderer) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    [[0, '#d9dde6'], [0.3, '#6c7280'], [0.4, '#ffffff'], [0.46, '#ffffff'], [0.47, '#020203'], [0.56, '#020203'],
      [0.6, '#3a3d45'], [0.78, '#9aa0ab'], [1, '#e9ecf2']].forEach(([o, col]) => g.addColorStop(o, col));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 256);
    // senkrechte Softboxen rundum (x = 384 liegt hinter der Kamera, das sehen die Vorderseiten)
    ctx.fillStyle = '#ffffff';
    [[20, 18], [96, 10], [170, 30], [262, 12], [330, 22], [372, 8], [404, 26], [470, 12]].forEach(([x, w]) => ctx.fillRect(x, 26, w, 112));
    ctx.fillStyle = '#000000';
    [[60, 22], [214, 26], [356, 10], [440, 18]].forEach(([x, w]) => ctx.fillRect(x, 150, w, 90));
    const tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = pmrem.fromEquirectangular(tex).texture;
    tex.dispose();
    pmrem.dispose();
    return env;
  }

  /** Weicher Lichtschein hinter dem Stern (radialer Verlauf auf Canvas) */
  function glowTexture(THREE) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,.35)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  function build(THREE, gltf) {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    // 1.5 reicht für scharfe Kanten; 2 kostet fast doppelt so viel Rechenzeit
    let pixelRatio = Math.min(devicePixelRatio, 1.5);
    renderer.setPixelRatio(pixelRatio);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
    camera.position.set(0, 0, 9);

    // Spiegelungen für den Chrom-Look
    scene.environment = chromeEnvironment(THREE, renderer);

    // Licht: weiches Grundlicht, Hauptlicht oben links, fliederfarbenes Gegenlicht, Licht an der Maus
    scene.add(new THREE.HemisphereLight(0xfff3ea, 0x1a1622, 0.6));
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(-3, 4, 5);
    const rim = new THREE.DirectionalLight(0xb9a4ff, 2.2);
    rim.position.set(4, -2, -3);
    const cursorLight = new THREE.PointLight(0xffe2d2, 0, 12, 1.6);
    cursorLight.position.set(0, 0, 3);
    scene.add(key, rim, cursorLight);

    // Logo: ein Halter für Position/Größe, darin ein Drehteil für Neigung und Rotation
    const holder = new THREE.Group();
    const spinner = new THREE.Group();
    holder.add(spinner);
    scene.add(holder);
    // Oranger Chrom: volles Metall, fast glatt; Metall färbt seine Spiegelung, darum wird alles orange
    const material = new THREE.MeshStandardMaterial({
      color: 0xff7436, metalness: 1, roughness: 0.04, envMapIntensity: 2.1,
    });
    const rays = [];
    let hub = null;
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      o.material = material;
      // ein massiver Körper ('star'): er wächst als Ganzes; alte Modelle mit Einzelstrahlen gehen weiter
      if (o.name.startsWith('hub') || o.name.startsWith('star')) hub = o;
      else rays.push({ mesh: o });
    });
    spinner.add(gltf.scene);
    // Reihenfolge fürs Intro: im Uhrzeigersinn von oben, mit kleiner Verschiebung
    rays.forEach((r, i) => {
      const dir = new THREE.Vector3(0, 1, 0).applyQuaternion(r.mesh.quaternion);
      const angle = Math.atan2(dir.x, dir.y); // 0 = oben
      r.delay = ((angle + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2) * 0.9 + (i % 3) * 0.04;
      r.mesh.scale.set(0.001, 0.001, 0.001);
    });
    if (hub) hub.scale.setScalar(0.001);

    // Lichtschein hinter dem Stern
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(THREE), color: GLOW, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    glow.position.z = -0.6;
    glow.scale.setScalar(LOGO_SIZE * 2.4);
    holder.add(glow);

    // Feine Sterne im Hintergrund für Tiefe
    const starPos = new Float32Array(STARS * 3);
    for (let i = 0; i < STARS; i++) {
      starPos[i * 3] = (Math.random() - 0.5) * 40;
      starPos[i * 3 + 1] = (Math.random() - 0.5) * 24;
      starPos[i * 3 + 2] = -6 - Math.random() * 14;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({
      size: 0.05, color: 0xa9a3c4, transparent: true, opacity: 0, sizeAttenuation: true, depthWrite: false,
    }));
    scene.add(stars);

    // Platz für den Stern: zwischen Name und Textzeile unten, so groß wie es dort passt
    let baseScale = 1;
    const base = new THREE.Vector3();
    let viewH = 1; // sichtbare Höhe in Welt-Einheiten auf Höhe des Logos
    function resize() {
      const w = hero.clientWidth;
      const h = hero.clientHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      viewH = 2 * camera.position.z * Math.tan((camera.fov * Math.PI) / 360);
      const perPx = viewH / h;
      const r = hero.getBoundingClientRect();
      const top = nameEl ? nameEl.getBoundingClientRect().bottom - r.top : h * 0.35;
      const bottom = footEl ? footEl.getBoundingClientRect().top - r.top : h * 0.9;
      const gap = Math.max(160, bottom - top);
      const px = Math.min(gap * 0.9, w * 0.78, 500);
      baseScale = (px * perPx) / LOGO_SIZE;
      base.set(0, (0.5 - (top + gap / 2) / h) * viewH, 0);
    }
    new ResizeObserver(resize).observe(hero);
    resize();

    // Maus: auf dem ganzen Fenster verfolgen (nicht nur im Hero), damit nichts abrupt abbricht
    const pointer = { x: 0, y: 0, tx: 0, ty: 0, inside: 0, tInside: 0 };
    addEventListener('pointermove', (e) => {
      const r = hero.getBoundingClientRect();
      pointer.tx = ((e.clientX - r.left) / r.width) * 2 - 1;
      pointer.ty = -((e.clientY - r.top) / r.height) * 2 + 1;
      pointer.tInside = e.pointerType === 'mouse' && e.clientY < r.bottom ? 1 : 0;
    }, { passive: true });
    document.addEventListener('pointerleave', () => { pointer.tInside = 0; pointer.tx = 0; pointer.ty = 0; });

    // Ist die Maus über dem Stern? (einfacher Kreis-Test in Bildschirm-Koordinaten genügt)
    const ndc = new THREE.Vector3();
    let hover = 0;
    let spinBoost = 0;
    const overLogo = () => {
      if (!pointer.tInside) return false;
      ndc.copy(holder.position).project(camera);
      const dx = (pointer.tx - ndc.x) * camera.aspect;
      const dy = pointer.ty - ndc.y;
      const radius = (holder.scale.x * LOGO_SIZE * 0.5) / (viewH * 0.5);
      return Math.hypot(dx, dy) < radius * 0.9;
    };
    hero.addEventListener('click', (e) => {
      if (e.target.closest('a,button')) return;
      if (overLogo()) spinBoost = Math.min(spinBoost + 9, 18);
    });

    let visible = true;
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(hero);

    let start = 0;
    let last = 0;
    let spin = REDUCED ? 0 : -1.1; // Startdrehung fürs Intro
    let textShown = false;
    let wasHover = false;
    let slowFrames = 0;

    function frame(now) {
      requestAnimationFrame(frame);
      if (!visible || document.hidden) { last = 0; return; }
      if (!start) start = now;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;
      const age = (now - start) / 1000;
      const t = now / 1000;
      // Langsames Gerät? Nach dem Intro einmal auf Schärfe 1 runtergehen, damit es flüssig bleibt
      if (age > 3 && pixelRatio > 1) {
        slowFrames = dt > 0.022 ? slowFrames + 1 : Math.max(0, slowFrames - 1);
        if (slowFrames > 45) { pixelRatio = 1; renderer.setPixelRatio(1); resize(); }
      }

      // Intro: Mitte (0–0.5 s), Strahlen nacheinander (0.2–1.9 s), dann Name
      const introLen = REDUCED ? 0.6 : 1;
      if (hub) hub.scale.setScalar(Math.max(0.001, easeOutBack(clamp01(age / ((rays.length ? 0.55 : 1.0) * introLen)))));
      rays.forEach((r) => {
        const k = clamp01((age - 0.2 * introLen - r.delay * introLen) / (0.75 * introLen));
        const len = Math.max(0.001, easeOutBack(k));
        const thick = Math.max(0.001, easeOutCubic(clamp01(k * 2.2)));
        r.mesh.scale.set(thick, len, thick);
      });
      if (!textShown && age > 1.1 * introLen) { textShown = true; revealText(); }
      const introDone = smooth(0.3, 2.2 * introLen, age);

      // Maus weich nachziehen (kein Springen, auch nicht beim Verlassen des Fensters)
      const follow = 1 - Math.exp(-dt * 5);
      pointer.x += (pointer.tx - pointer.x) * follow;
      pointer.y += (pointer.ty - pointer.y) * follow;
      pointer.inside += (pointer.tInside - pointer.inside) * follow;
      const isHover = overLogo();
      hover += ((isHover ? 1 : 0) - hover) * (1 - Math.exp(-dt * 6));
      if (isHover !== wasHover) { hero.classList.toggle('logo-hover', isHover); wasHover = isHover; }

      // Drehung: Intro-Schwung läuft weich aus, danach langsames Drehen, schneller bei Hover/Klick
      spinBoost *= Math.exp(-dt * 1.6);
      const speed = (0.12 + hover * 0.5 + spinBoost) * CALM;
      spin += speed * dt + (REDUCED ? 0 : 1.1 * (1 - introDone) * dt * 1.4);
      // bei "Bewegung reduzieren" nur halb so stark, aber nicht aus
      const tiltX = -pointer.y * 0.38 * pointer.inside * (REDUCED ? 0.5 : 1);
      const tiltY = pointer.x * 0.5 * pointer.inside * (REDUCED ? 0.5 : 1);
      spinner.rotation.z = -spin;
      spinner.rotation.x += (tiltX + Math.sin(t * 0.6) * 0.2 * CALM - spinner.rotation.x) * follow; // ständiges Schwanken zeigt die Tiefe
      spinner.rotation.y += (tiltY + Math.cos(t * 0.5) * 0.26 * CALM - spinner.rotation.y) * follow;

      // Scrollen: Stern kippt nach hinten, wird kleiner und bleibt etwas zurück (Parallaxe) – alles weich, kein Schnitt
      const r = hero.getBoundingClientRect();
      const scroll = clamp01(-r.top / r.height);
      const s = smooth(0, 1, scroll) * (REDUCED ? 0.5 : 1);
      holder.position.set(base.x, base.y + Math.sin(t * 0.9) * 0.05 * CALM - s * viewH * 0.12, base.z - s * 2);
      holder.rotation.x = -s * 0.9;
      holder.scale.setScalar(baseScale * (1 + hover * 0.05) * (1 - s * 0.25));
      canvas.style.opacity = (1 - smooth(0.2, 0.9, scroll)).toFixed(3);

      // Licht an der Maus und Lichtschein
      cursorLight.position.set(pointer.x * viewH * camera.aspect * 0.5, pointer.y * viewH * 0.5, 3);
      cursorLight.intensity = (6 + hover * 10) * pointer.inside * introDone;
      glow.material.opacity = (0.2 + hover * 0.12 + Math.sin(t * 1.3) * 0.03) * introDone;
      stars.material.opacity = 0.55 * introDone;
      stars.position.x = -pointer.x * 0.3;
      stars.position.y = -pointer.y * 0.2;

      renderer.render(scene, camera);
    }
    requestAnimationFrame(frame);
  }

  async function start() {
    if (!canvas || !supportsWebGL()) { revealText(); return; }
    setTimeout(revealText, 3500); // Sicherheitsnetz: Text erscheint auf jeden Fall
    try {
      const [THREE, { GLTFLoader }] = await Promise.all([
        import('three'),
        import('three/addons/loaders/GLTFLoader.js'),
      ]);
      // global ablegen, damit auch js/scenes3d.js es nutzen kann
      window.THREE = THREE;
      window.dispatchEvent(new Event('three:ready'));
      const gltf = await new GLTFLoader().loadAsync('img/logo.glb');
      document.body.classList.add('gl-on');
      build(THREE, gltf);
    } catch (error) {
      document.body.classList.remove('gl-on');
      revealText();
      console.warn('Hero-Effekt deaktiviert:', error);
    }
  }

  /** 3D-Name: Tiefenschichten hinter die Schrift legen und den Namen weich zur Maus neigen.
      Läuft auch ohne WebGL; der Text bleibt echter Text (für Screenreader nur einmal vorhanden). */
  function name3D() {
    const box = nameEl && nameEl.querySelector('.n3d');
    const face = box && box.querySelector('.face');
    if (!face) return;
    // weniger Schichten, dafür etwas tiefer gestaffelt: gleiche Dicke, weniger Arbeit für den Browser
    const LAYERS = PHONE ? 5 : 8;
    box.style.setProperty('--step', `${(0.154 / LAYERS).toFixed(4)}em`);
    for (let i = LAYERS; i >= 1; i--) {
      const layer = face.cloneNode(true);
      layer.className = 'depth';
      layer.setAttribute('aria-hidden', 'true');
      // Text nur über CSS (::before), damit der Name im Seitentext nicht 15-mal vorkommt
      layer.querySelectorAll('span').forEach((sp) => { sp.dataset.t = sp.textContent; sp.textContent = ''; });
      // vorne heller Stahl, nach hinten fast Schwarz: wirkt wie eine Kante mit Licht
      const k = i / LAYERS;
      const l = Math.round(58 - k * 46);
      layer.style.setProperty('--i', i);
      layer.style.setProperty('--c', `hsl(216 ${Math.round(30 - k * 14)}% ${l}%)`); // Stahlblau, passt zum Chrom
      box.insertBefore(layer, face);
    }
    if (!matchMedia('(pointer: fine)').matches) return; // Handy: feste leichte Neigung
    const AMP = REDUCED ? 0.5 : 1; // "Bewegung reduzieren": ruhiger, nicht aus
    let tx = 0, ty = 0, x = 0, y = 0, running = false;
    const step = () => {
      x += (tx - x) * 0.08;
      y += (ty - y) * 0.08;
      box.style.setProperty('--ry', `${(x * 16 * AMP).toFixed(2)}deg`);
      box.style.setProperty('--rx', `${(6 - y * 10 * AMP).toFixed(2)}deg`);
      if (Math.abs(tx - x) + Math.abs(ty - y) > 0.001) requestAnimationFrame(step);
      else running = false;
    };
    const kick = () => { if (!running) { running = true; requestAnimationFrame(step); } };
    addEventListener('pointermove', (e) => {
      const r = hero.getBoundingClientRect();
      const inside = e.clientY < r.bottom;
      tx = inside ? (e.clientX / innerWidth) * 2 - 1 : 0;
      ty = inside ? -(((e.clientY - r.top) / r.height) * 2 - 1) : 0;
      kick();
    }, { passive: true });
    document.addEventListener('pointerleave', () => { tx = 0; ty = 0; kick(); });
  }

  name3D();
  start();
})();
