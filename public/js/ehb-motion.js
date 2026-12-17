(function (global) {
  'use strict';

  function initMotionCanvas(canvasId, options) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return null;
    const opts = options || {};
    const ctx = canvas.getContext('2d');
    canvas.width = 1920;
    canvas.height = 1080;

    const blades = [
      { x: -120, y: 140, w: 540, h: 22, vx: 0.55, vy: -0.22, color: 'rgba(139, 31, 255, 0.24)' },
      { x: 1240, y: 60, w: 680, h: 32, vx: -0.48, vy: 0.18, color: 'rgba(168, 75, 255, 0.16)' },
      { x: 420, y: 760, w: 720, h: 24, vx: 0.62, vy: -0.25, color: 'rgba(139, 31, 255, 0.20)' },
      { x: 1460, y: 820, w: 460, h: 12, vx: -0.35, vy: 0.14, color: 'rgba(255, 255, 255, 0.08)' },
      { x: 110, y: 920, w: 380, h: 10, vx: 0.42, vy: -0.17, color: 'rgba(255, 255, 255, 0.07)' }
    ];

    const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let rafId = null;

    function drawFrame(t) {
      ctx.clearRect(0, 0, 1920, 1080);

      // Rich obsidian-violet broadcast canvas
      const grad = ctx.createRadialGradient(1320, 480, 120, 960, 540, 1380);
      grad.addColorStop(0, '#2B1154');
      grad.addColorStop(0.45, '#130B1F');
      grad.addColorStop(1, '#09060E');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1920, 1080);

      // Kinetic scrolling background marquee watermark
      ctx.save();
      ctx.font = '900 185px "Archivo Black", Impact, sans-serif';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
      ctx.strokeStyle = 'rgba(168, 75, 255, 0.06)';
      ctx.lineWidth = 2;
      const scrollX = reducedMotion ? 0 : (t * 0.035) % 1120;
      const word = 'EHB.KR /// KICK LIVE /// ';
      ctx.fillText(word + word, -scrollX, 270);
      ctx.strokeText(word + word, -1120 + scrollX, 620);
      ctx.fillText(word + word, -scrollX * 0.8, 960);
      ctx.restore();

      // Dynamic diagonal halftone dot sweeps
      const step = 26;
      const drift = reducedMotion ? 0 : (t * 0.018) % step;
      ctx.fillStyle = 'rgba(168, 75, 255, 0.16)';
      for (let x = -step; x < 640; x += step) {
        for (let y = 0; y < 520; y += step) {
          const factor = Math.max(0, 1 - (x / 640 + y / 520) * 0.65);
          if (factor > 0.14) {
            ctx.beginPath();
            ctx.arc(x + drift, y + drift * 0.3, 4.2 * factor, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // Drifting diagonal speed blades
      for (const b of blades) {
        if (!reducedMotion) {
          b.x += b.vx;
          b.y += b.vy;
          if (b.x > 2200) b.x = -760;
          if (b.x < -820) b.x = 2120;
          if (b.y > 1250) b.y = -180;
          if (b.y < -220) b.y = 1180;
        }
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(-0.42);
        ctx.fillStyle = b.color;
        ctx.fillRect(0, 0, b.w, b.h);
        ctx.restore();
      }

      // Crisp edge vignette framing
      const vig = ctx.createRadialGradient(960, 540, 620, 960, 540, 1280);
      vig.addColorStop(0, 'rgba(9, 6, 14, 0)');
      vig.addColorStop(1, 'rgba(7, 4, 11, 0.62)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, 1920, 1080);

      // Transparent OBS camera & chat cutouts
      if (typeof opts.getHoles === 'function') {
        const holes = opts.getHoles() || [];
        for (const h of holes) {
          ctx.clearRect(h.x, h.y, h.w, h.h);
        }
      }
    }

    if (reducedMotion) {
      drawFrame(0);
    } else {
      function tick(ts) {
        drawFrame(ts);
        rafId = requestAnimationFrame(tick);
      }
      rafId = requestAnimationFrame(tick);
    }

    return { stop: () => { if (rafId) cancelAnimationFrame(rafId); } };
  }

  global.EHBMotion = { initMotionCanvas };
})(window);
