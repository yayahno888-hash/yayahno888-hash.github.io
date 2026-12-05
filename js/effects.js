// Animationen ohne 3D: Wörter in Überschriften, Zähler, kippende Projektkarte,
// Linie im Werdegang. Alles respektiert "Bewegung reduzieren".
(() => {
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const FINE = matchMedia('(pointer: fine)').matches;

  /* 1. Überschriften in Wörter teilen (die Klasse "in" setzt der Scroll-Observer der Seite) */
  document.querySelectorAll('h2.split').forEach((h) => {
    const words = h.textContent.trim().split(/\s+/);
    h.setAttribute('aria-label', h.textContent.trim());
    h.innerHTML = words
      .map((w, i) => `<span class="w" aria-hidden="true"><span style="--i:${i}">${w}</span></span>`)
      .join(' ');
  });

  /* 2. Zahlen zählen hoch, sobald sie sichtbar werden */
  const counters = document.querySelectorAll('.proof b');
  const countUp = (el) => {
    const end = parseInt(el.textContent, 10);
    if (Number.isNaN(end)) return;
    const from = end > 1000 ? end - 30 : 0; // 2027 zählt von 1997 hoch, nicht von 0
    const start = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - start) / 1400);
      el.textContent = Math.round(from + (end - from) * (1 - (1 - k) ** 3));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  const countObserver = new IntersectionObserver((entries) => entries.forEach((e) => {
    if (!e.isIntersecting) return;
    countUp(e.target);
    countObserver.unobserve(e.target);
  }), { threshold: 0.6 });
  counters.forEach((c) => countObserver.observe(c));

  /* 3. Projektkarte kippt in 3D zur Maus, ein Lichtfleck folgt dem Zeiger */
  const card = document.querySelector('.case');
  if (card && FINE) { // kleine Bewegung, nur wenn der Nutzer selbst die Maus bewegt
    let targetX = 0, targetY = 0, x = 0, y = 0, running = false;
    const animate = () => {
      x += (targetX - x) * 0.12;
      y += (targetY - y) * 0.12;
      card.style.transform = `rotateX(${y}deg) rotateY(${x}deg) translateZ(0)`;
      if (Math.abs(targetX - x) + Math.abs(targetY - y) > 0.01) requestAnimationFrame(animate);
      else running = false;
    };
    const kick = () => { if (!running) { running = true; requestAnimationFrame(animate); } };
    card.addEventListener('pointermove', (e) => {
      const r = card.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width;
      const py = (e.clientY - r.top) / r.height;
      targetX = (px - 0.5) * 9;   // bis ±4,5° links/rechts
      targetY = -(py - 0.5) * 7;  // bis ±3,5° oben/unten
      card.style.setProperty('--gx', `${px * 100}%`);
      card.style.setProperty('--gy', `${py * 100}%`);
      kick();
    });
    card.addEventListener('pointerleave', () => { targetX = targetY = 0; kick(); });
  }

  /* 4. Weiches Scrollen (Lenis) und alles, was vom Scrollen abhängt, in EINEM Durchlauf pro Bild.
        Vorher liefen drei Scroll-Handler bei jedem Pixel; jetzt höchstens einmal pro Bild. */
  const bar = document.getElementById('progress');
  const header = document.getElementById('top');
  const navLinks = [...document.querySelectorAll('.nav a')];
  const sections = navLinks.map((a) => document.querySelector(a.getAttribute('href')));
  // Kontakt steht nicht im Menü, sondern ist der helle Knopf rechts: dort wird er markiert
  const contactBtn = document.querySelector('.actions .mail');
  sections.push(document.getElementById('contact'));
  const path = document.querySelector('.path');
  const pathItems = path ? [...path.children] : [];

  // Positionen nur bei Größenänderung messen, nicht bei jedem Scrollen
  let layout = null;
  const measure = () => {
    layout = {
      max: document.documentElement.scrollHeight - innerHeight,
      sectionTops: sections.map((sec) => (sec ? sec.getBoundingClientRect().top + scrollY : Infinity)),
      pathTop: path ? path.getBoundingClientRect().top + scrollY : 0,
      pathHeight: path ? path.offsetHeight : 1,
      itemTops: pathItems.map((li) => li.offsetTop + 30),
    };
  };

  let ticking = false;
  const update = () => {
    ticking = false;
    if (!layout) measure();
    const y = scrollY;
    header.classList.toggle('sc', y > 30);
    if (bar) bar.style.setProperty('--s', (layout.max > 0 ? y / layout.max : 0).toFixed(4));
    let current = -1;
    layout.sectionTops.forEach((top, i) => { if (top - y < innerHeight * 0.4) current = i; });
    if (y >= layout.max - 4) current = sections.length - 1; // ganz unten: Kontakt, auch wenn der Abschnitt kurz ist
    navLinks.forEach((a, i) => a.classList.toggle('on', i === current));
    if (contactBtn) contactBtn.classList.toggle('on', current === sections.length - 1);
    if (path) {
      const p = REDUCED ? 1 : Math.min(1, Math.max(0, (innerHeight * 0.75 - (layout.pathTop - y)) / layout.pathHeight));
      path.style.setProperty('--p', p.toFixed(3));
      pathItems.forEach((li, i) => li.classList.toggle('on', layout.itemTops[i] <= p * layout.pathHeight));
    }
  };
  const requestUpdate = () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } };
  addEventListener('scroll', requestUpdate, { passive: true });
  addEventListener('resize', () => { measure(); requestUpdate(); });
  new ResizeObserver(() => { measure(); requestUpdate(); }).observe(document.body);
  update();

  // Lenis glättet Mausrad und Touchpad (wie bei Monit).
  // Bei "Bewegung reduzieren" auch weich, aber kürzer (weniger Nachlaufen).
  let lenis = null;
  if (window.Lenis) {
    lenis = new Lenis({ lerp: REDUCED ? 0.18 : 0.1, wheelMultiplier: 1 });
    document.documentElement.classList.add('lenis');
    const raf = (time) => { lenis.raf(time); requestAnimationFrame(raf); };
    requestAnimationFrame(raf);
  }
  // Links wie #work: weich mit Lenis scrollen, Kopfzeile (72 px) nicht verdecken lassen
  document.querySelectorAll('a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => {
    const target = document.querySelector(a.getAttribute('href'));
    if (!target) return;
    e.preventDefault();
    if (lenis) lenis.scrollTo(target, { offset: -72, duration: REDUCED ? 0.7 : 1.2 });
    else target.scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth' });
  }));

  /* 5. Magnetische Knöpfe: ziehen sich leicht zur Maus */
  if (FINE && !REDUCED) {
    document.querySelectorAll('.mail, .contact a.b').forEach((el) => {
      el.classList.add('btn-mag');
      el.addEventListener('pointermove', (e) => {
        const r = el.getBoundingClientRect();
        const x = (e.clientX - r.left - r.width / 2) * 0.3;
        const y = (e.clientY - r.top - r.height / 2) * 0.4;
        el.style.transform = `translate(${x}px, ${y}px)`;
      });
      el.addEventListener('pointerleave', () => { el.style.transform = ''; });
    });
  }

  /* 6. Menü auf dem Handy: auf- und zuklappen, nach Klick auf einen Link oder mit Escape schließen */
  const menuButton = document.querySelector('.menu-btn');
  if (menuButton) {
    const setOpen = (open) => {
      header.classList.toggle('open', open);
      menuButton.setAttribute('aria-expanded', String(open));
      menuButton.textContent = open ? 'Schließen' : 'Menü';
    };
    menuButton.addEventListener('click', () => setOpen(!header.classList.contains('open')));
    document.querySelectorAll('.nav a').forEach((a) => a.addEventListener('click', () => setOpen(false)));
    addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
  }

  /* 7. Easter Egg im Footer: ASCII-Stern dreht sich ständig (36 Bilder aus Blender, img/ascii-star.json).
        Klick: kurzer Wirbel, dazu tippt sich eine Terminal-Zeile. Läuft nur, wenn er sichtbar ist. */
  const egg = document.querySelector('.egg');
  if (egg) {
    const pre = egg.querySelector('pre');
    const cmd = egg.querySelector('.cmd');
    let frames = null;
    let frame = 0;
    let speed = 1;      // Bilder pro Schritt (beim Wirbel mehr)
    let shown = false;
    let lastStep = 0;
    const STEP = REDUCED ? 180 : 95; // ms pro Bild: "Bewegung reduzieren" dreht langsamer, nicht aus
    // Schleife läuft immer (der Browser pausiert sie in versteckten Tabs selbst);
    // ist der Stern nicht im Bild, wird nur nichts gezeichnet
    const loop = (now) => {
      requestAnimationFrame(loop);
      if (!shown || now - lastStep < STEP) return;
      lastStep = now;
      frame = (frame + Math.round(speed)) % frames.length;
      pre.textContent = frames[frame].join('\n');
      speed += (1 - speed) * 0.06; // Wirbel läuft weich aus
    };
    fetch('img/ascii-star.json').then((r) => r.json()).then((data) => {
      frames = data;
      pre.textContent = frames[0].join('\n');
      requestAnimationFrame(loop);
      /* Gruß in der Browser-Konsole, für alle, die mit F12 reinschauen */
      console.log('%c' + frames[0].join('\n'), 'color:#b4c6de;font-family:monospace;line-height:1.05');
      console.log('%cHallo! Du schaust in den Code – das gefällt mir.\nGebaut von Kyrylo Yakhno, mit three.js, Blender und KI als Coding-Partner.\nTipp: Klick unten im Footer auf den kleinen Stern.\nKontakt: kyryloyakhno@gmail.com', 'color:#b4c6de;font-size:13px;line-height:1.5');
    }).catch(() => egg.remove());
    new IntersectionObserver(([e]) => { shown = e.isIntersecting; }).observe(egg);

    const LINES = [
      'echo "Danke fürs Vorbeischauen."',
      'sudo hire kyrylo --ausbildung 2027',
      'git commit -m "Ausbildungsplatz gefunden"',
    ];
    let clicks = 0;
    let typing = null;
    egg.addEventListener('click', () => {
      speed = 6;
      egg.classList.add('on');
      const text = LINES[clicks++ % LINES.length];
      clearInterval(typing);
      let n = 0;
      cmd.innerHTML = '<b>kyrylo@rostock</b>:~$ ';
      const prompt = cmd.innerHTML;
      typing = setInterval(() => {
        n++;
        cmd.innerHTML = prompt + text.slice(0, n).replace(/</g, '&lt;');
        if (n >= text.length) {
          clearInterval(typing);
          typing = setTimeout(() => { cmd.textContent = ''; egg.classList.remove('on'); }, 3200);
        }
      }, 38);
    });
  }

})();
