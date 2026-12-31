/**
 * 2026 at a Glance — Cinematic "video-like" animation
 * - Auto-playing scene timeline (intro -> overview -> closing)
 * - Play/pause, next/prev, replay, scene dots
 * - Animated meters + counters on overview scene
 * - Ambient particle canvas (black/blue/aqua)
 * - Respects prefers-reduced-motion
 */
(() => {
  'use strict';

  const scenes = Array.from(document.querySelectorAll('.scene'));
  const dots = Array.from(document.querySelectorAll('.scene-dot'));
  const btnPlay = document.getElementById('btnPlay');
  const btnNext = document.getElementById('btnNext');
  const btnPrev = document.getElementById('btnPrev');
  const btnReplay = document.getElementById('btnReplay');
  const timelineFill = document.getElementById('timelineFill');
  const timecodeEl = document.getElementById('timecode');
  const particlesCanvas = document.getElementById('particles');
  const celebrationCanvas = document.getElementById('celebration');
  const typeTarget = document.getElementById('typeTarget');
  const stage = document.getElementById('stage');

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Scene durations (ms). Overview is longer so the cards/meters can breathe.
  const DURATIONS = [4800, 6200, 5200, 6200];
  const TOTAL = DURATIONS.reduce((a, b) => a + b, 0);

  let current = 0;
  let playing = !reduceMotion; // autoplay unless reduced motion
  let sceneElapsed = 0;
  let totalElapsed = 0;
  let lastTs = null;
  let rafId = null;

  // ---------------------------
  // Helpers
  // ---------------------------
  function clamp(n, min, max) {
    return Math.max(min, Math.min(max, n));
  }

  function formatTime(ms) {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const m = String(Math.floor(totalSec / 60)).padStart(2, '0');
    const s = String(totalSec % 60).padStart(2, '0');
    return `${m}:${s}`;
  }

  function updateTimecode() {
    if (timecodeEl) timecodeEl.textContent = `${formatTime(totalElapsed)} / ${formatTime(TOTAL)}`;
  }

  function updateTimeline() {
    const p = (totalElapsed / TOTAL) * 100;
    if (timelineFill) timelineFill.style.width = `${clamp(p, 0, 100)}%`;
  }

  function setPlayUI(isPlaying) {
    if (!btnPlay) return;
    btnPlay.classList.toggle('is-paused', !isPlaying);
    btnPlay.setAttribute('aria-label', isPlaying ? 'অ্যানিমেশন থামান' : 'অ্যানিমেশন চালান');
    btnPlay.setAttribute('title', isPlaying ? 'থামান' : 'চালান');
  }

  function markDots(index) {
    dots.forEach((dot, i) => {
      const active = i === index;
      dot.classList.toggle('is-active', active);
      if (active) dot.setAttribute('aria-current', 'true');
      else dot.removeAttribute('aria-current');
    });
  }

  function resetMetersAndCounts() {
    document.querySelectorAll('.meter__fill').forEach((el) => {
      el.style.width = '0%';
      el.dataset.animated = 'false';
    });
    document.querySelectorAll('.count').forEach((el) => {
      el.textContent = '0';
      el.dataset.animated = 'false';
    });
  }

  // Terminal typing effect for intro scene
  let typingTimer = null;
  const TYPE_TEXT = 'neofetch --year 2026';

  function resetTyping() {
    if (typingTimer) {
      clearTimeout(typingTimer);
      clearInterval(typingTimer);
      typingTimer = null;
    }
    if (typeTarget) typeTarget.textContent = '';
  }

  function startTyping() {
    if (!typeTarget) return;
    resetTyping();
    if (reduceMotion) {
      typeTarget.textContent = TYPE_TEXT;
      return;
    }
    let i = 0;
    // small delay to feel like command starts after prompt appears
    typingTimer = setTimeout(() => {
      typingTimer = setInterval(() => {
        i += 1;
        typeTarget.textContent = TYPE_TEXT.slice(0, i);
        if (i >= TYPE_TEXT.length) {
          clearInterval(typingTimer);
          typingTimer = null;
        }
      }, 32);
    }, 380);
  }

  function animateCount(el, target, duration) {
    const start = performance.now();
    function tick(now) {
      const t = clamp((now - start) / duration, 0, 1);
      const eased = 1 - Math.pow(1 - t, 3); // easeOutCubic
      el.textContent = String(Math.round(target * eased));
      if (t < 1) requestAnimationFrame(tick);
      else el.textContent = String(target);
    }
    requestAnimationFrame(tick);
  }

  function animateOverview() {
    const overview = document.querySelector('.scene--cards');
    if (!overview) return;

    const fills = overview.querySelectorAll('.meter__fill');
    fills.forEach((fill, i) => {
      if (fill.dataset.animated === 'true') return;
      fill.dataset.animated = 'true';
      const target = parseFloat(fill.dataset.target || '0');
      setTimeout(() => {
        fill.style.width = target + '%';
      }, 120 + i * 55);
    });

    const counts = overview.querySelectorAll('.count');
    counts.forEach((countEl, i) => {
      if (countEl.dataset.animated === 'true') return;
      countEl.dataset.animated = 'true';
      const target = parseInt(countEl.dataset.count || '0', 10);
      setTimeout(() => {
        animateCount(countEl, target, 800);
      }, 120 + i * 55);
    });
  }

  function triggerStageSpin(targetIndex) {
    // Final "শুভ সংবাদ" scene blooms softly instead of spinning,
    // so the ending feels beautiful and gentle rather than flashy.
    if (!stage || reduceMotion || targetIndex === scenes.length - 1) return;
    stage.classList.remove('is-spinning');
    // force reflow so the animation can replay on quick scene changes
    void stage.offsetWidth;
    stage.classList.add('is-spinning');
  }

  if (stage) {
    stage.addEventListener('animationend', (e) => {
      if (e.animationName === 'stageSpin') {
        stage.classList.remove('is-spinning');
      }
    });
  }

  function showScene(index, opts = {}) {
    const nextIndex = clamp(index, 0, scenes.length - 1);
    const prevIndex = current;
    if (nextIndex === prevIndex && !opts.force) return;

    const prev = scenes[prevIndex];
    const next = scenes[nextIndex];
    triggerStageSpin(nextIndex);

    // exit previous
    if (prev && prev !== next) {
      prev.classList.remove('is-active');
      prev.classList.add('is-exiting');
      // clean up exiting class after transition
      window.setTimeout(() => prev.classList.remove('is-exiting'), 950);
    }

    // activate next
    next.classList.add('is-active');

    // soft celebration particles only on the final news scene
    if (nextIndex === scenes.length - 1) celebration.start();
    else celebration.stop();

    // when leaving overview backwards/forward, reset meters so replay feels like a video
    if (nextIndex === 1) {
      // reset first so the animation is visible each time we enter
      resetMetersAndCounts();
      // allow layout/reflow then animate
      requestAnimationFrame(() => {
        animateOverview();
      });
    } else if (prevIndex === 1) {
      // leaving overview: keep values? better reset so re-entry replays
      resetMetersAndCounts();
    }

    // Terminal typing replay when entering intro
    if (nextIndex === 0) {
      startTyping();
    } else if (prevIndex === 0) {
      resetTyping();
    }

    current = nextIndex;
    sceneElapsed = 0;
    totalElapsed = DURATIONS.slice(0, current).reduce((a, b) => a + b, 0);
    markDots(current);
    updateTimecode();
    updateTimeline();
  }

  function goToScene(index) {
    showScene(index, { force: true });
    // keep playing state as-is
    lastTs = null;
  }

  function nextScene() {
    const next = (current + 1) % scenes.length;
    if (next === 0) {
      // loop to start: reset and replay
      resetMetersAndCounts();
    }
    goToScene(next);
  }

  function prevScene() {
    const prev = (current - 1 + scenes.length) % scenes.length;
    goToScene(prev);
  }

  function restart() {
    resetMetersAndCounts();
    resetTyping();
    scenes.forEach((s) => s.classList.remove('is-active', 'is-exiting'));
    current = 0;
    sceneElapsed = 0;
    totalElapsed = 0;
    scenes[0].classList.add('is-active');
    celebration.stop();
    markDots(0);
    updateTimecode();
    updateTimeline();
    startTyping();
    triggerStageSpin();
    lastTs = null;
  }

  // ---------------------------
  // Playback loop
  // ---------------------------
  function tick(ts) {
    if (!playing) {
      lastTs = null;
      rafId = requestAnimationFrame(tick);
      return;
    }

    if (lastTs == null) lastTs = ts;
    const delta = ts - lastTs;
    lastTs = ts;

    sceneElapsed += delta;
    totalElapsed = DURATIONS.slice(0, current).reduce((a, b) => a + b, 0) + Math.min(sceneElapsed, DURATIONS[current]);

    updateTimeline();
    updateTimecode();

    if (sceneElapsed >= DURATIONS[current]) {
      // advance
      const next = (current + 1) % scenes.length;
      if (next === 0) {
        // loop replay
        restart();
        // keep playing
      } else {
        showScene(next, { force: true });
      }
    }

    rafId = requestAnimationFrame(tick);
  }

  function start() {
    cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(tick);
  }

  // ---------------------------
  // Controls
  // ---------------------------
  function togglePlay() {
    playing = !playing;
    setPlayUI(playing);
    lastTs = null;
  }

  if (btnPlay) btnPlay.addEventListener('click', togglePlay);
  if (btnNext) btnNext.addEventListener('click', () => { nextScene(); lastTs = null; });
  if (btnPrev) btnPrev.addEventListener('click', () => { prevScene(); lastTs = null; });
  if (btnReplay) btnReplay.addEventListener('click', () => { restart(); if (!playing) { setPlayUI(false); } lastTs = null; });

  dots.forEach((dot) => {
    dot.addEventListener('click', () => {
      const idx = parseInt(dot.dataset.goto || '0', 10);
      goToScene(idx);
    });
  });

  // Keyboard support
  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable)) return;
    if (e.code === 'Space') {
      e.preventDefault();
      togglePlay();
    } else if (e.key === 'ArrowRight') {
      nextScene(); lastTs = null;
    } else if (e.key === 'ArrowLeft') {
      prevScene(); lastTs = null;
    } else if (e.key.toLowerCase() === 'r') {
      restart(); lastTs = null;
    }
  });

  // ---------------------------
  // Particle background (aqua/blue on black)
  // ---------------------------
  function initParticles() {
    if (!particlesCanvas) return;
    const ctx = particlesCanvas.getContext('2d');
    if (!ctx) return;

    let w = 0, h = 0, dpr = 1;
    let particles = [];
    let running = !reduceMotion;

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      particlesCanvas.width = Math.floor(w * dpr);
      particlesCanvas.height = Math.floor(h * dpr);
      particlesCanvas.style.width = w + 'px';
      particlesCanvas.style.height = h + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function createParticles() {
      const count = Math.round(clamp((w * h) / 18000, 28, 90));
      particles = Array.from({ length: count }, () => {
        const aqua = Math.random() > 0.45;
        return {
          x: Math.random() * w,
          y: Math.random() * h,
          r: Math.random() * 2.2 + 0.4,
          vx: (Math.random() - 0.5) * 0.25,
          vy: (Math.random() - 0.5) * 0.25,
          a: Math.random() * 0.45 + 0.12,
          color: aqua ? '34, 211, 238' : '96, 165, 250'
        };
      });
    }

    function draw() {
      ctx.clearRect(0, 0, w, h);

      // soft vignette glow
      const g = ctx.createRadialGradient(w * 0.5, h * 0.35, 0, w * 0.5, h * 0.35, Math.max(w, h) * 0.55);
      g.addColorStop(0, 'rgba(20, 60, 90, 0.10)');
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      // particles
      for (const p of particles) {
        ctx.beginPath();
        ctx.fillStyle = `rgba(${p.color}, ${p.a})`;
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // connecting lines (sparse)
      for (let i = 0; i < particles.length; i++) {
        const p1 = particles[i];
        for (let j = i + 1; j < particles.length; j++) {
          const p2 = particles[j];
          const dx = p1.x - p2.x;
          const dy = p1.y - p2.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < 110) {
            const alpha = (1 - dist / 110) * 0.10;
            ctx.strokeStyle = `rgba(103, 232, 249, ${alpha})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(p1.x, p1.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.stroke();
          }
        }
      }
    }

    function update() {
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < -10) p.x = w + 10;
        if (p.x > w + 10) p.x = -10;
        if (p.y < -10) p.y = h + 10;
        if (p.y > h + 10) p.y = -10;
      }
    }

    function loop() {
      if (!running) {
        draw();
        return;
      }
      update();
      draw();
      requestAnimationFrame(loop);
    }

    resize();
    createParticles();
    draw();

    window.addEventListener('resize', () => {
      resize();
      createParticles();
      draw();
    });

    // Pause particle motion when tab hidden
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        running = false;
      } else {
        if (!reduceMotion) {
          running = true;
          requestAnimationFrame(loop);
        }
      }
    });

    // Reduced motion: static render only
    if (!reduceMotion) {
      requestAnimationFrame(loop);
    } else {
      draw();
    }

    // also expose nothing; stage animation is handled in CSS
  }

  // ---------------------------
  // Celebration canvas (soft petals + golden/aqua sparkles)
  // Only runs on the final "শুভ সংবাদ" scene
  // ---------------------------
  const celebration = (() => {
    if (!celebrationCanvas) return { start() {}, stop() {} };
    const ctx = celebrationCanvas.getContext('2d');
    if (!ctx) return { start() {}, stop() {} };

    let w = 0, h = 0, dpr = 1;
    let items = [];
    let raf = null;
    let running = false;

    const COLORS = [
      '255, 232, 198', // warm cream
      '255, 214, 165', // soft gold
      '186, 230, 253', // soft aqua
      '255, 201, 184', // soft peach
      '165, 243, 252'  // light cyan
    ];

    function resize() {
      const rect = celebrationCanvas.getBoundingClientRect();
      w = Math.max(rect.width, window.innerWidth);
      h = Math.max(rect.height, window.innerHeight);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      celebrationCanvas.width = Math.floor(w * dpr);
      celebrationCanvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function makeItem(initial) {
      const isPetal = Math.random() > 0.42;
      return {
        x: Math.random() * w,
        y: initial ? Math.random() * h : h + 30 + Math.random() * 60,
        vx: (Math.random() - 0.5) * 0.35,
        vy: -(0.25 + Math.random() * 0.6),
        size: isPetal ? (3 + Math.random() * 4.5) : (1.2 + Math.random() * 2.2),
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.015,
        sway: Math.random() * Math.PI * 2,
        vsway: 0.008 + Math.random() * 0.012,
        alpha: 0.25 + Math.random() * 0.5,
        twinkle: 0.01 + Math.random() * 0.02,
        isPetal,
        color: COLORS[Math.floor(Math.random() * COLORS.length)]
      };
    }

    function seed() {
      resize();
      const count = Math.round(clamp((w * h) / 16000, 40, 110));
      items = Array.from({ length: count }, () => makeItem(true));
    }

    function draw() {
      ctx.clearRect(0, 0, w, h);

      for (const p of items) {
        p.sway += p.vsway;
        p.x += p.vx + Math.sin(p.sway) * 0.35;
        p.y += p.vy;
        p.rot += p.vrot;
        p.alpha += p.twinkle;
        if (p.alpha > 0.75 || p.alpha < 0.15) p.twinkle *= -1;

        if (p.y < -30) {
          Object.assign(p, makeItem(false));
        }
        if (p.x < -30) p.x = w + 20;
        if (p.x > w + 30) p.x = -20;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = `rgba(${p.color}, ${p.alpha})`;
        ctx.shadowColor = `rgba(${p.color}, 0.45)`;
        ctx.shadowBlur = p.isPetal ? 8 : 12;

        if (p.isPetal) {
          // soft petal shape
          ctx.beginPath();
          ctx.ellipse(0, 0, p.size, p.size * 0.55, 0, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // tiny 4-point sparkle
          const s = p.size * 1.7;
          ctx.beginPath();
          ctx.moveTo(0, -s);
          ctx.quadraticCurveTo(0, 0, s, 0);
          ctx.quadraticCurveTo(0, 0, 0, s);
          ctx.quadraticCurveTo(0, 0, -s, 0);
          ctx.quadraticCurveTo(0, 0, 0, -s);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    function loop() {
      if (!running) return;
      draw();
      raf = requestAnimationFrame(loop);
    }

    window.addEventListener('resize', () => {
      if (running) { seed(); draw(); }
    });

    return {
      start() {
        if (running || reduceMotion) {
          if (reduceMotion) { seed(); draw(); }
          return;
        }
        running = true;
        seed();
        loop();
      },
      stop() {
        running = false;
        if (raf) cancelAnimationFrame(raf);
        raf = null;
        ctx.clearRect(0, 0, w, h);
      }
    };
  })();

  // ---------------------------
  // Init
  // ---------------------------
  function init() {
    // ensure only first scene is active
    scenes.forEach((s, i) => {
      s.classList.toggle('is-active', i === 0);
      s.classList.remove('is-exiting');
    });
    resetMetersAndCounts();
    resetTyping();
    markDots(0);
    updateTimecode();
    updateTimeline();
    setPlayUI(playing);
    initParticles();
    celebration.stop();
    startTyping();
    triggerStageSpin();

    // If reduced motion, show everything in a calmer way: keep first scene, no autoplay.
    if (reduceMotion) {
      playing = false;
      setPlayUI(false);
      if (typeTarget) typeTarget.textContent = TYPE_TEXT;
    }

    start();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
