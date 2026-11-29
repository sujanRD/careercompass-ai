/**
 * CareerCompass AI — Lightweight Pure SVG Data Visualizations
 * Zero external charting dependencies; crisp at any DPI.
 */
(function (global) {
  'use strict';

  function renderReadinessRing(container, percentage, label = 'Readiness') {
    if (!container) return;
    const pct = Math.max(0, Math.min(100, Math.round(percentage || 0)));
    const size = 148;
    const stroke = 12;
    const radius = (size - stroke) / 2;
    const circumference = 2 * Math.PI * radius;
    const offset = circumference - (pct / 100) * circumference;
    const color = pct >= 75 ? '#10b981' : pct >= 45 ? '#6366f1' : '#f59e0b';

    container.innerHTML = `
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" class="ring-svg" role="img" aria-label="${pct}% ${label}">
        <circle
          cx="${size / 2}" cy="${size / 2}" r="${radius}"
          fill="none" stroke="var(--border-subtle)" stroke-width="${stroke}"
        />
        <circle
          cx="${size / 2}" cy="${size / 2}" r="${radius}"
          fill="none" stroke="${color}" stroke-width="${stroke}"
          stroke-linecap="round"
          stroke-dasharray="${circumference}"
          stroke-dashoffset="${offset}"
          transform="rotate(-90 ${size / 2} ${size / 2})"
          style="transition: stroke-dashoffset 0.6s ease;"
        />
        <text x="50%" y="48%" text-anchor="middle" dominant-baseline="middle"
              fill="var(--text-primary)" font-size="28" font-weight="800">${pct}%</text>
        <text x="50%" y="66%" text-anchor="middle" dominant-baseline="middle"
              fill="var(--text-muted)" font-size="11" font-weight="600">${label}</text>
      </svg>
    `;
  }

  function renderSkillRadar(container, domains, userScores, targetScores) {
    if (!container || !domains || !domains.length) return;
    const size = 340;
    const cx = size / 2;
    const cy = size / 2;
    const maxR = 110;
    const levels = 4;
    const n = domains.length;

    const pointAt = (index, valuePct) => {
      const angle = (Math.PI * 2 * index) / n - Math.PI / 2;
      const r = (Math.max(0, Math.min(100, valuePct)) / 100) * maxR;
      return {
        x: cx + r * Math.cos(angle),
        y: cy + r * Math.sin(angle),
      };
    };

    const gridPolygons = [];
    for (let l = 1; l <= levels; l++) {
      const pct = (l / levels) * 100;
      const pts = domains.map((_, i) => {
        const p = pointAt(i, pct);
        return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
      }).join(' ');
      gridPolygons.push(`<polygon points="${pts}" fill="none" stroke="var(--border-subtle)" stroke-width="1" />`);
    }

    const axes = domains.map((d, i) => {
      const outer = pointAt(i, 100);
      const labelPt = pointAt(i, 123);
      const anchor = labelPt.x < cx - 12 ? 'end' : labelPt.x > cx + 12 ? 'start' : 'middle';
      return `
        <line x1="${cx}" y1="${cy}" x2="${outer.x.toFixed(1)}" y2="${outer.y.toFixed(1)}" stroke="var(--border-subtle)" stroke-width="1" />
        <text x="${labelPt.x.toFixed(1)}" y="${labelPt.y.toFixed(1)}" text-anchor="${anchor}" dominant-baseline="middle"
              fill="var(--text-secondary)" font-size="10.5" font-weight="600">${d.label}</text>
      `;
    }).join('');

    const targetPts = domains.map((d, i) => {
      const p = pointAt(i, targetScores[d.id] || 40);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    }).join(' ');

    const userPts = domains.map((d, i) => {
      const p = pointAt(i, userScores[d.id] || 15);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    }).join(' ');

    const userDots = domains.map((d, i) => {
      const p = pointAt(i, userScores[d.id] || 15);
      return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.8" fill="#6366f1" stroke="#fff" stroke-width="1.5" />`;
    }).join('');

    container.innerHTML = `
      <svg viewBox="0 0 ${size} ${size}" class="radar-svg" role="img" aria-label="Skill profile vs target role radar chart">
        ${gridPolygons.join('')}
        ${axes}
        <polygon points="${targetPts}" fill="rgba(16, 185, 129, 0.12)" stroke="#10b981" stroke-width="1.8" stroke-dasharray="4 3" />
        <polygon points="${userPts}" fill="rgba(99, 102, 241, 0.22)" stroke="#6366f1" stroke-width="2.2" />
        ${userDots}
      </svg>
      <div class="radar-legend">
        <span><i class="dot dot-user"></i> Your Current Skills</span>
        <span><i class="dot dot-target"></i> Target Role Benchmark</span>
      </div>
    `;
  }

  global.CareerCharts = {
    renderReadinessRing,
    renderSkillRadar,
  };
})(window);
