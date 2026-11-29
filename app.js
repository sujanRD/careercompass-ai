/**
 * CareerCompass AI — Interactive Application Controller & Views
 */
(function () {
  'use strict';

  const STORAGE_KEY = 'careercompass_ai_state_v1';

  const esc = (str) =>
    String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const defaultPreset = window.CareerData.DEMO_PRESETS[0].profile;

  function loadInitialState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.profile) return parsed;
      }
    } catch (_) {
      // ignore corrupted storage
    }

    return {
      activeTab: 'dashboard',
      darkMode: false,
      userApiKey: '',
      profile: { ...defaultPreset },
      targetRoleId: 'ai-ml-engineer',
      completedTaskIds: [],
      projectStatuses: {}, // { [projectId]: { status: 'not_started'|'in_progress'|'completed', repoUrl: '' } }
      studyHoursLogged: 6,
      assessment: {
        active: false,
        mode: 'role',
        questions: [],
        currentIndex: 0,
        answers: {}, // { [qId]: selectedIndex }
        completed: false,
        overallScore: null,
        domainAccuracy: {},
      },
      careerResults: null,
      gapAnalysis: null,
      roadmap: null,
      interview: {
        selectedQuestionIdx: 0,
        draftAnswer: '',
        lastEval: null,
      },
      mentorHistory: [
        {
          role: 'ai',
          text: 'Hi! I am CareerCompass AI. I can inspect your current skills, skill gaps, and roadmap to give tailored advice. Ask me anything or tap a quick prompt above!',
        },
      ],
      activityLog: [
        'Initialized CareerCompass AI profile — switch Demo Presets anytime to test different student journeys.',
      ],
    };
  }

  let state = loadInitialState();
  let isRefreshingAI = false;

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {
      // ignore quota errors
    }
  }

  function showToast(message) {
    const el = document.getElementById('appToast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => el.classList.remove('show'), 2800);
  }

  function logActivity(text) {
    state.activityLog = [text, ...(state.activityLog || [])].slice(0, 8);
  }

  function resolveTargetRoleIdFromGoal(goalText) {
    const goal = String(goalText || '').toLowerCase();
    const match = window.CareerData.CAREERS.find(
      (c) => c.id === goal || c.title.toLowerCase() === goal || c.title.toLowerCase().includes(goal)
    );
    return match ? match.id : null;
  }

  async function refreshAllAIEngines({ silent = false } = {}) {
    if (isRefreshingAI) return;
    isRefreshingAI = true;
    const refreshBtn = document.getElementById('runFullAiRefreshBtn');
    if (refreshBtn) refreshBtn.textContent = '⏳ Analyzing...';

    try {
      const status = await window.CareerAI.checkServerAIStatus(state.userApiKey);
      const pill = document.getElementById('aiStatusBtn');
      const label = document.getElementById('aiStatusLabel');
      if (pill && label) {
        label.textContent = status.label;
        pill.classList.toggle('hybrid', status.mode !== 'live');
      }

      const careerRes = await window.CareerAI.recommendCareers(state.profile, state.userApiKey);
      state.careerResults = careerRes;

      // Sync targetRoleId if user chose an explicit careerGoal in profile
      if (state.profile.careerGoal && state.profile.careerGoal !== 'Not sure') {
        const mapped = resolveTargetRoleIdFromGoal(state.profile.careerGoal);
        if (mapped) state.targetRoleId = mapped;
      } else if (!state.targetRoleId && careerRes.recommendations.length) {
        state.targetRoleId = careerRes.recommendations[0].careerId;
      }

      const [gapRes, roadmapRes] = await Promise.all([
        window.CareerAI.analyzeSkillGap(
          state.profile,
          state.targetRoleId,
          state.assessment.completed ? state.assessment : null,
          state.userApiKey
        ),
        window.CareerAI.generateRoadmap(
          state.profile,
          state.targetRoleId,
          state.completedTaskIds,
          state.userApiKey
        ),
      ]);

      state.gapAnalysis = gapRes;
      state.roadmap = roadmapRes;
      saveState();
      render();
      if (!silent) showToast(`Updated recommendations via ${gapRes.source}`);
    } finally {
      isRefreshingAI = false;
      if (refreshBtn) refreshBtn.textContent = '✨ AI Refresh';
    }
  }

  function applyPreset(presetId) {
    const preset = window.CareerData.DEMO_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    state.profile = JSON.parse(JSON.stringify(preset.profile));
    if (preset.profile.careerGoal && preset.profile.careerGoal !== 'Not sure') {
      state.targetRoleId = resolveTargetRoleIdFromGoal(preset.profile.careerGoal) || 'ai-ml-engineer';
    } else {
      state.targetRoleId = 'ai-ml-engineer';
    }
    state.completedTaskIds = [];
    state.interview.lastEval = null;
    logActivity(`Loaded Demo Preset: ${preset.title}`);
    saveState();
    refreshAllAIEngines({ silent: true });
    showToast(`Loaded "${preset.title}"`);
  }

  function getTargetCareerObj() {
    return (
      window.CareerData.CAREERS.find((c) => c.id === state.targetRoleId) ||
      window.CareerData.CAREERS[0]
    );
  }

  function getTargetBenchmarkScores(career) {
    const scores = {};
    window.CareerData.DOMAINS.forEach((d) => {
      scores[d.id] = 25;
    });
    (career.coreSkills || []).forEach((sk) => {
      const boost = sk.priority === 'P0' ? 28 : sk.priority === 'P1' ? 18 : 10;
      scores[sk.domain] = Math.min(95, (scores[sk.domain] || 25) + boost);
    });
    return scores;
  }

  function getRoadmapStats() {
    const phases = state.roadmap?.phases || [];
    let total = 0;
    let done = 0;
    phases.forEach((p) => {
      (p.tasks || []).forEach((t) => {
        total += 1;
        if (state.completedTaskIds.includes(t.id)) done += 1;
      });
    });
    const pct = total ? Math.round((done / total) * 100) : 0;
    return { total, done, pct };
  }

  function updateHeader() {
    const titles = {
      dashboard: 'Overview Dashboard',
      onboarding: 'Student Profile & Onboarding',
      careers: 'AI Career Path Discovery',
      assessment: 'Interactive Skill Assessment',
      gap: 'AI-Powered Skill Gap Analysis',
      roadmap: 'Personalised Learning Roadmap',
      projects: 'Practical Portfolio Projects',
      interview: 'Interview & Resume Preparation',
    };
    const titleEl = document.getElementById('pageTitle');
    const subEl = document.getElementById('topbarSubtitle');
    if (titleEl) titleEl.textContent = titles[state.activeTab] || 'CareerCompass AI';
    const target = getTargetCareerObj();
    if (subEl) {
      subEl.textContent = `${state.profile.name || 'Student'} · Target: ${target.title} · ${state.profile.weeklyHours} hrs/week`;
    }

    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === state.activeTab);
    });
  }

  function render() {
    document.body.classList.toggle('dark', Boolean(state.darkMode));
    updateHeader();
    const container = document.getElementById('appContent');
    if (!container) return;

    switch (state.activeTab) {
      case 'dashboard':
        renderDashboard(container);
        break;
      case 'onboarding':
        renderOnboarding(container);
        break;
      case 'careers':
        renderCareers(container);
        break;
      case 'assessment':
        renderAssessment(container);
        break;
      case 'gap':
        renderSkillGap(container);
        break;
      case 'roadmap':
        renderRoadmap(container);
        break;
      case 'projects':
        renderProjects(container);
        break;
      case 'interview':
        renderInterview(container);
        break;
      default:
        renderDashboard(container);
    }
  }

  /* ===================== 1. DASHBOARD ===================== */
  function renderDashboard(el) {
    const target = getTargetCareerObj();
    const gap = state.gapAnalysis;
    const roadmapStats = getRoadmapStats();
    const completedProjects = Object.values(state.projectStatuses || {}).filter(
      (p) => p.status === 'completed'
    ).length;

    el.innerHTML = `
      <div class="hero-banner">
        <div>
          <h2>Welcome back, ${esc(state.profile.name || 'Student')}! 👋</h2>
          <p>
            From career confusion to a structured, industry-ready journey. Your target path is
            <strong>${esc(target.title)}</strong> with a <strong>${state.profile.timelineWeeks}-week</strong> roadmap at
            <strong>${state.profile.weeklyHours} hrs/week</strong>.
          </p>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button class="btn btn-secondary btn-sm" data-goto="onboarding">Edit Profile</button>
          <button class="btn btn-primary btn-sm" data-goto="roadmap">Continue Roadmap →</button>
        </div>
      </div>

      <div style="margin-bottom:10px; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px;">
        <span style="font-size:12.5px; font-weight:700; color:var(--text-muted); text-transform:uppercase; letter-spacing:0.04em;">
          ⚡ Quick Demo Scenarios (From Hackathon Problem Statement)
        </span>
      </div>
      <div class="preset-strip">
        ${window.CareerData.DEMO_PRESETS.map(
          (p) => `
          <button class="preset-btn" data-preset="${esc(p.id)}">
            <span class="badge badge-accent">${esc(p.badge)}</span>
            <strong>${esc(p.title)}</strong>
            <small>${esc(p.description)}</small>
          </button>`
        ).join('')}
      </div>

      <div class="grid-4" style="margin-bottom:18px;">
        <div class="kpi-card">
          <div class="kpi-label">Career Readiness</div>
          <div class="kpi-value">${gap ? gap.readinessScore : 35}%</div>
          <div class="kpi-sub">For ${esc(target.title)}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Current Skills</div>
          <div class="kpi-value">${(state.profile.skills || []).length}</div>
          <div class="kpi-sub">${gap ? gap.skillsToDevelop.length : 0} gap skills left</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Roadmap Progress</div>
          <div class="kpi-value">${roadmapStats.done}/${roadmapStats.total}</div>
          <div class="kpi-sub">${roadmapStats.pct}% milestones complete</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Study &amp; Portfolio</div>
          <div class="kpi-value">${state.studyHoursLogged}h</div>
          <div class="kpi-sub">${completedProjects} portfolio project(s) done</div>
        </div>
      </div>

      <div class="grid-2" style="margin-bottom:18px;">
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Readiness &amp; Core Gap Snapshot</h3>
              <p class="card-subtitle">Live comparison against ${esc(target.title)} industry expectations</p>
            </div>
            <span class="badge badge-accent">${esc(gap?.source || 'AI Engine')}</span>
          </div>
          <div style="display:flex; align-items:center; gap:22px; flex-wrap:wrap;">
            <div id="dashReadinessRing"></div>
            <div style="flex:1; min-width:220px;">
              <p style="margin:0 0 8px; font-size:13.5px;"><strong>Strengths:</strong> ${esc(gap?.existingSummary || 'Loading...')}</p>
              <p style="margin:0 0 10px; font-size:13.5px; color:var(--text-secondary);"><strong>Key Gap:</strong> ${esc(gap?.identifiedGap || 'Loading...')}</p>
              <div style="display:flex; gap:8px; flex-wrap:wrap;">
                <button class="btn btn-primary btn-sm" data-goto="gap">Full Gap Analysis</button>
                <button class="btn btn-secondary btn-sm" data-goto="assessment">Take Skill Quiz</button>
              </div>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">8-Domain Skill Radar</h3>
              <p class="card-subtitle">Your verified profile vs target role benchmark</p>
            </div>
          </div>
          <div class="radar-wrap" id="dashSkillRadar"></div>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Top AI Career Matches</h3>
              <p class="card-subtitle">${esc(state.careerResults?.summary || '')}</p>
            </div>
            <button class="btn btn-ghost btn-sm" data-goto="careers">Explore All →</button>
          </div>
          ${(state.careerResults?.recommendations || [])
            .slice(0, 3)
            .map(
              (c) => `
            <div style="display:flex; align-items:center; justify-content:space-between; padding:10px 0; border-bottom:1px solid var(--border-subtle); gap:12px;">
              <div>
                <strong>${esc(c.title)}</strong>
                <div style="font-size:12px; color:var(--text-muted);">${esc(c.suggestedAction)}</div>
              </div>
              <div style="display:flex; align-items:center; gap:8px; flex-shrink:0;">
                <span class="badge badge-success">${c.matchScore}% match</span>
                <button class="btn btn-secondary btn-sm" data-select-role="${esc(c.careerId)}">Target</button>
              </div>
            </div>`
            )
            .join('')}
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Adaptability &amp; Progress Feed</h3>
              <p class="card-subtitle">Real-time updates as you complete tasks and assessments</p>
            </div>
          </div>
          <div style="margin-bottom:12px;">
            <div style="display:flex; justify-content:space-between; font-size:12.5px; margin-bottom:6px;">
              <span>Roadmap Completion</span>
              <strong>${roadmapStats.pct}%</strong>
            </div>
            <div class="progress-track"><div class="progress-fill" style="width:${roadmapStats.pct}%"></div></div>
          </div>
          <ul style="margin:0; padding-left:18px; font-size:13px; color:var(--text-secondary);">
            ${(state.activityLog || []).map((item) => `<li style="margin-bottom:6px;">${esc(item)}</li>`).join('')}
          </ul>
        </div>
      </div>
    `;

    window.CareerCharts.renderReadinessRing(
      document.getElementById('dashReadinessRing'),
      gap ? gap.readinessScore : 35,
      'Role Ready'
    );
    const userDomainScores = window.CareerAI.computeDomainScores(
      state.profile,
      state.assessment.completed ? state.assessment : null
    );
    window.CareerCharts.renderSkillRadar(
      document.getElementById('dashSkillRadar'),
      window.CareerData.DOMAINS,
      userDomainScores,
      getTargetBenchmarkScores(target)
    );

    el.querySelectorAll('[data-preset]').forEach((btn) =>
      btn.addEventListener('click', () => applyPreset(btn.dataset.preset))
    );
    el.querySelectorAll('[data-goto]').forEach((btn) =>
      btn.addEventListener('click', () => navigateTo(btn.dataset.goto))
    );
    el.querySelectorAll('[data-select-role]').forEach((btn) =>
      btn.addEventListener('click', () => selectTargetRole(btn.dataset.selectRole))
    );
  }

  /* ===================== 2. STUDENT ONBOARDING / PROFILE ===================== */
  function renderOnboarding(el) {
    const p = state.profile;
    const allSkills = Array.from(new Set([...window.CareerData.COMMON_SKILLS, ...(p.skills || [])]));

    el.innerHTML = `
      <div class="card" style="margin-bottom:18px;">
        <div class="card-header">
          <div>
            <h3 class="card-title">Student Profile &amp; Career Preferences</h3>
            <p class="card-subtitle">Tell CareerCompass AI about your background so recommendations, gaps, and roadmaps adapt to you.</p>
          </div>
        </div>

        <form id="profileForm">
          <div class="form-grid">
            <div class="field">
              <label for="profName">Full Name</label>
              <input class="input" id="profName" value="${esc(p.name)}" placeholder="e.g., Aarav Sharma" required />
            </div>
            <div class="field">
              <label for="profEdu">Education &amp; Year</label>
              <input class="input" id="profEdu" value="${esc(p.education)}" placeholder="e.g., B.Tech Computer Science, 2nd Year" required />
            </div>
            <div class="field">
              <label for="profExp">Current Experience Level</label>
              <select class="select" id="profExp">
                ${['Beginner', 'Intermediate', 'Advanced']
                  .map((lvl) => `<option value="${lvl}" ${p.experience === lvl ? 'selected' : ''}>${lvl}</option>`)
                  .join('')}
              </select>
            </div>
            <div class="field">
              <label for="profGoal">Career Goal</label>
              <select class="select" id="profGoal">
                <option value="Not sure" ${p.careerGoal === 'Not sure' ? 'selected' : ''}>Not sure — Recommend best paths for me</option>
                ${window.CareerData.CAREERS.map(
                  (c) => `<option value="${esc(c.title)}" ${p.careerGoal === c.title ? 'selected' : ''}>${esc(c.title)}</option>`
                ).join('')}
              </select>
            </div>
            <div class="field">
              <label for="profHours">Available Learning Time (Hours / Week)</label>
              <input class="input" id="profHours" type="number" min="2" max="50" value="${Number(p.weeklyHours) || 10}" />
            </div>
            <div class="field">
              <label for="profWeeks">Target Timeline (Weeks)</label>
              <input class="input" id="profWeeks" type="number" min="4" max="24" value="${Number(p.timelineWeeks) || 12}" />
            </div>
          </div>

          <div class="field">
            <label>Existing Skills (Click to toggle, or add custom skill below)</label>
            <div class="chip-pool" id="skillChipPool">
              ${allSkills
                .map((sk) => {
                  const active = window.CareerAI.skillMatches(p.skills, sk);
                  return `<button type="button" class="chip ${active ? 'selected' : ''}" data-skill="${esc(sk)}">${esc(sk)}</button>`;
                })
                .join('')}
            </div>
            <div style="display:flex; gap:8px; margin-top:10px; max-width:420px;">
              <input class="input" id="customSkillInput" type="text" placeholder="Add another skill (e.g., FastAPI, Redis)" />
              <button type="button" class="btn btn-secondary" id="addCustomSkillBtn">+ Add</button>
            </div>
          </div>

          <div class="field">
            <label>Areas of Interest</label>
            <div class="chip-pool" id="interestChipPool">
              ${window.CareerData.INTEREST_OPTIONS.map((intr) => {
                const active = (p.interests || []).includes(intr);
                return `<button type="button" class="chip ${active ? 'selected' : ''}" data-interest="${esc(intr)}">${esc(intr)}</button>`;
              }).join('')}
            </div>
          </div>

          <div style="display:flex; gap:10px; flex-wrap:wrap; margin-top:14px;">
            <button type="submit" class="btn btn-primary">💾 Save Profile &amp; Generate AI Plan</button>
            <button type="button" class="btn btn-secondary" id="exportProfileBtn">Export Profile JSON</button>
            <button type="button" class="btn btn-ghost" id="resetAppBtn">Reset to Default</button>
          </div>
        </form>
      </div>
    `;

    el.querySelectorAll('#skillChipPool .chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const sk = chip.dataset.skill;
        const exists = state.profile.skills.some((s) => s.toLowerCase() === sk.toLowerCase());
        if (exists) {
          state.profile.skills = state.profile.skills.filter((s) => s.toLowerCase() !== sk.toLowerCase());
        } else {
          state.profile.skills = [...state.profile.skills, sk];
        }
        saveState();
        renderOnboarding(el);
      });
    });

    el.querySelectorAll('#interestChipPool .chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const intr = chip.dataset.interest;
        if (state.profile.interests.includes(intr)) {
          state.profile.interests = state.profile.interests.filter((i) => i !== intr);
        } else {
          state.profile.interests = [...state.profile.interests, intr];
        }
        saveState();
        renderOnboarding(el);
      });
    });

    document.getElementById('addCustomSkillBtn').addEventListener('click', () => {
      const inp = document.getElementById('customSkillInput');
      const val = inp.value.trim();
      if (!val) return;
      if (!state.profile.skills.some((s) => s.toLowerCase() === val.toLowerCase())) {
        state.profile.skills = [...state.profile.skills, val];
        saveState();
        renderOnboarding(el);
      }
    });

    document.getElementById('profileForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      state.profile.name = document.getElementById('profName').value.trim() || 'Student';
      state.profile.education = document.getElementById('profEdu').value.trim();
      state.profile.experience = document.getElementById('profExp').value;
      state.profile.careerGoal = document.getElementById('profGoal').value;
      state.profile.weeklyHours = Number(document.getElementById('profHours').value) || 10;
      state.profile.timelineWeeks = Number(document.getElementById('profWeeks').value) || 12;
      logActivity(`Updated profile (${state.profile.skills.length} skills, ${state.profile.weeklyHours} hrs/wk)`);
      saveState();
      await refreshAllAIEngines();
      navigateTo(state.profile.careerGoal === 'Not sure' ? 'careers' : 'gap');
    });

    document.getElementById('exportProfileBtn').addEventListener('click', () => {
      downloadFile(
        'careercompass-profile.json',
        JSON.stringify(state.profile, null, 2),
        'application/json'
      );
    });

    document.getElementById('resetAppBtn').addEventListener('click', () => {
      localStorage.removeItem(STORAGE_KEY);
      state = loadInitialState();
      refreshAllAIEngines();
      showToast('Reset to default profile');
    });
  }

  /* ===================== 3. CAREER DISCOVERY ===================== */
  function renderCareers(el) {
    const res = state.careerResults;
    const recs = res?.recommendations || [];

    el.innerHTML = `
      <div class="card" style="margin-bottom:18px;">
        <div class="card-header">
          <div>
            <h3 class="card-title">Personalized Career Path Discovery</h3>
            <p class="card-subtitle">${esc(res?.summary || 'Matched against your education, skills, and interests.')}</p>
          </div>
          <span class="badge badge-accent">${esc(res?.source || 'AI Engine')}</span>
        </div>
      </div>

      <div class="grid-2">
        ${recs
          .map((c) => {
            const isTarget = c.careerId === state.targetRoleId;
            return `
          <div class="card" style="display:flex; flex-direction:column; justify-content:space-between; ${isTarget ? 'border-color:var(--accent); box-shadow:0 0 0 2px var(--accent-soft);' : ''}">
            <div>
              <div class="card-header">
                <div>
                  <h3 class="card-title">${esc(c.title)} ${isTarget ? '<span class="badge badge-accent">Active Target</span>' : ''}</h3>
                  <p class="card-subtitle">${esc(c.tagline)}</p>
                </div>
                <span class="badge ${c.matchScore >= 75 ? 'badge-success' : 'badge-warning'}">${c.matchScore}% Match</span>
              </div>

              <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:12px;">
                <span class="badge badge-neutral">Demand: ${esc(c.demand)}</span>
                <span class="badge badge-neutral">Est. Comp: ${esc(c.avgSalaryIndia)}</span>
              </div>

              <p style="font-size:13px; color:var(--text-secondary); margin:0 0 10px;">
                <strong>Why it fits you:</strong> ${esc(c.reasoning)}
              </p>

              <div style="margin-bottom:10px;">
                <div style="font-size:12px; font-weight:700; color:var(--text-muted); margin-bottom:5px;">RECOMMENDED SKILLS</div>
                <div class="chip-pool">
                  ${(c.recommendedSkills || [])
                    .map((sk) => {
                      const has = window.CareerAI.skillMatches(state.profile.skills, sk);
                      return `<span class="badge ${has ? 'badge-success' : 'badge-neutral'}">${has ? '✓ ' : ''}${esc(sk)}</span>`;
                    })
                    .join('')}
                </div>
              </div>

              <p style="font-size:12.5px; margin:8px 0 4px;"><strong>Suggested Next Step:</strong> ${esc(c.suggestedNextStep)}</p>
              <p style="font-size:12.5px; margin:0 0 14px; color:var(--accent);"><strong>Suggested Action:</strong> ${esc(c.suggestedAction)}</p>
            </div>

            <div style="display:flex; gap:8px; padding-top:12px; border-top:1px solid var(--border-subtle);">
              <button class="btn btn-primary btn-sm" data-pick-career="${esc(c.careerId)}">
                ${isTarget ? 'View Gap & Roadmap →' : 'Set as Target Role →'}
              </button>
            </div>
          </div>`;
          })
          .join('')}
      </div>
    `;

    el.querySelectorAll('[data-pick-career]').forEach((btn) =>
      btn.addEventListener('click', async () => {
        await selectTargetRole(btn.dataset.pickCareer);
        navigateTo('gap');
      })
    );
  }

  async function selectTargetRole(careerId) {
    state.targetRoleId = careerId;
    const career = getTargetCareerObj();
    state.profile.careerGoal = career.title;
    logActivity(`Selected target role: ${career.title}`);
    saveState();
    await refreshAllAIEngines({ silent: true });
    showToast(`Target role set to ${career.title}`);
  }

  /* ===================== 4. SKILL ASSESSMENT ===================== */
  function startAssessment(mode) {
    const bank = window.CareerData.ASSESSMENT_QUESTIONS;
    const target = getTargetCareerObj();
    const targetDomains = new Set((target.coreSkills || []).map((s) => s.domain));

    let chosen =
      mode === 'role'
        ? bank.filter((q) => targetDomains.has(q.domain))
        : [...bank];
    if (chosen.length < 5) chosen = bank.slice(0, 8);
    chosen = chosen.slice(0, 10);

    state.assessment = {
      active: true,
      mode,
      questions: chosen,
      currentIndex: 0,
      answers: {},
      completed: false,
      overallScore: null,
      domainAccuracy: {},
    };
    saveState();
    render();
  }

  function finishAssessment() {
    const a = state.assessment;
    const domainStats = {};
    let correct = 0;
    const verifiedSkills = new Set(state.profile.skills || []);

    a.questions.forEach((q) => {
      if (!domainStats[q.domain]) domainStats[q.domain] = { right: 0, total: 0 };
      domainStats[q.domain].total += 1;
      if (a.answers[q.id] === q.correctIndex) {
        correct += 1;
        domainStats[q.domain].right += 1;
        verifiedSkills.add(q.skill);
      }
    });

    const domainAccuracy = {};
    Object.entries(domainStats).forEach(([dom, st]) => {
      domainAccuracy[dom] = Math.round((st.right / st.total) * 100);
    });

    const overallScore = Math.round((correct / Math.max(1, a.questions.length)) * 100);
    state.assessment = {
      ...a,
      active: false,
      completed: true,
      overallScore,
      domainAccuracy,
    };

    // Auto-add verified skills passed in quiz to profile (Adaptability!)
    state.profile.skills = Array.from(verifiedSkills);
    logActivity(`Completed Skill Assessment (${overallScore}% score) — profile & readiness recalibrated!`);
    saveState();
    refreshAllAIEngines({ silent: true });
  }

  function renderAssessment(el) {
    const a = state.assessment;
    const target = getTargetCareerObj();

    if (a.active && a.questions.length) {
      const q = a.questions[a.currentIndex];
      const chosen = a.answers[q.id];
      const isAnswered = typeof chosen === 'number';

      el.innerHTML = `
        <div class="card" style="max-width:760px; margin:0 auto;">
          <div class="card-header">
            <div>
              <span class="badge badge-accent">Question ${a.currentIndex + 1} of ${a.questions.length} · ${esc(q.skill)}</span>
              <h3 class="card-title" style="margin-top:8px;">${esc(q.question)}</h3>
            </div>
            <button class="btn btn-ghost btn-sm" id="cancelQuizBtn">Exit</button>
          </div>

          <div style="margin:14px 0;">
            ${q.options
              .map((opt, idx) => {
                let cls = 'quiz-option';
                if (isAnswered) {
                  if (idx === q.correctIndex) cls += ' correct';
                  else if (idx === chosen) cls += ' wrong';
                }
                return `<button class="${cls}" data-opt="${idx}" ${isAnswered ? 'disabled' : ''}>
                  <strong>${String.fromCharCode(65 + idx)}.</strong> <span>${esc(opt)}</span>
                </button>`;
              })
              .join('')}
          </div>

          ${
            isAnswered
              ? `
            <div style="padding:12px 14px; border-radius:10px; background:var(--bg-muted); margin-bottom:14px; font-size:13.5px;">
              <strong>${chosen === q.correctIndex ? '✅ Correct!' : '💡 Explanation:'}</strong> ${esc(q.explanation)}
            </div>
            <div style="display:flex; justify-content:flex-end;">
              <button class="btn btn-primary" id="nextQuizBtn">
                ${a.currentIndex + 1 >= a.questions.length ? 'Finish &amp; Calibrate Profile →' : 'Next Question →'}
              </button>
            </div>`
              : `<p style="font-size:12.5px; color:var(--text-muted);">Select an option to check your answer and unlock explanation.</p>`
          }
        </div>
      `;

      el.querySelectorAll('[data-opt]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.assessment.answers[q.id] = Number(btn.dataset.opt);
          saveState();
          renderAssessment(el);
        });
      });

      document.getElementById('cancelQuizBtn').addEventListener('click', () => {
        state.assessment.active = false;
        saveState();
        renderAssessment(el);
      });

      const nextBtn = document.getElementById('nextQuizBtn');
      if (nextBtn) {
        nextBtn.addEventListener('click', () => {
          if (a.currentIndex + 1 >= a.questions.length) {
            finishAssessment();
          } else {
            state.assessment.currentIndex += 1;
            saveState();
            renderAssessment(el);
          }
        });
      }
      return;
    }

    el.innerHTML = `
      <div class="grid-2" style="margin-bottom:18px;">
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Diagnostic Skill Assessment</h3>
              <p class="card-subtitle">Evaluate your real technical proficiency. Passing questions automatically verifies skills on your profile and updates your Readiness Score.</p>
            </div>
          </div>
          <div style="display:flex; gap:10px; flex-wrap:wrap; margin-top:12px;">
            <button class="btn btn-primary" id="startRoleQuizBtn">🎯 Test for ${esc(target.title)}</button>
            <button class="btn btn-secondary" id="startFullQuizBtn">🌐 Full 10-Skill Diagnostic</button>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Latest Assessment Summary</h3>
              <p class="card-subtitle">${a.completed ? `Completed ${a.questions.length} questions` : 'No assessment taken yet'}</p>
            </div>
            ${a.completed ? `<span class="badge badge-success">${a.overallScore}% Score</span>` : ''}
          </div>
          ${
            a.completed
              ? `<div style="display:flex; flex-direction:column; gap:8px;">
                  ${Object.entries(a.domainAccuracy || {})
                    .map(([domId, pct]) => {
                      const domLabel = window.CareerData.DOMAINS.find((d) => d.id === domId)?.label || domId;
                      return `
                        <div>
                          <div style="display:flex; justify-content:space-between; font-size:12.5px; margin-bottom:4px;">
                            <span>${esc(domLabel)}</span><strong>${pct}%</strong>
                          </div>
                          <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
                        </div>`;
                    })
                    .join('')}
                </div>`
              : `<p style="font-size:13.5px; color:var(--text-secondary);">Take a 2-minute diagnostic quiz to uncover strengths and calibrate your AI Skill Gap Analysis.</p>`
          }
        </div>
      </div>
    `;

    document.getElementById('startRoleQuizBtn').addEventListener('click', () => startAssessment('role'));
    document.getElementById('startFullQuizBtn').addEventListener('click', () => startAssessment('full'));
  }

  /* ===================== 5. SKILL GAP ANALYSIS ===================== */
  function renderSkillGap(el) {
    const gap = state.gapAnalysis;
    const careers = window.CareerData.CAREERS;

    el.innerHTML = `
      <div class="card" style="margin-bottom:18px;">
        <div class="card-header" style="flex-wrap:wrap;">
          <div>
            <h3 class="card-title">AI-Powered Skill Gap Analysis</h3>
            <p class="card-subtitle">Detailed comparison between your current skills and industry role benchmarks.</p>
          </div>
          <div style="display:flex; align-items:center; gap:8px;">
            <label for="gapRoleSelect" style="font-size:12.5px; font-weight:600;">Target Role:</label>
            <select class="select" id="gapRoleSelect" style="width:auto; min-width:210px;">
              ${careers
                .map((c) => `<option value="${esc(c.id)}" ${c.id === state.targetRoleId ? 'selected' : ''}>${esc(c.title)}</option>`)
                .join('')}
            </select>
          </div>
        </div>

        <div style="display:flex; align-items:center; gap:24px; flex-wrap:wrap; margin-top:8px;">
          <div id="gapRingContainer"></div>
          <div style="flex:1; min-width:250px;">
            <div style="margin-bottom:10px;">
              <span class="badge badge-accent">${esc(gap?.source || 'AI Engine')}</span>
            </div>
            <p style="margin:0 0 8px; font-size:14px;"><strong>Existing Strengths:</strong> ${esc(gap?.existingSummary || '')}</p>
            <p style="margin:0 0 8px; font-size:14px;"><strong>Identified Gap:</strong> ${esc(gap?.identifiedGap || '')}</p>
            <p style="margin:0 0 12px; font-size:14px; color:var(--accent);"><strong>Recommended Next Step:</strong> ${esc(gap?.recommendedNextStep || '')}</p>
            <button class="btn btn-primary btn-sm" data-goto="roadmap">Open Personalized Roadmap →</button>
          </div>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">✅ Existing Skills (${gap?.existingSkills?.length || 0})</h3>
              <p class="card-subtitle">Skills you already possess for ${esc(gap?.targetRole || '')}</p>
            </div>
          </div>
          ${
            gap?.existingSkills?.length
              ? `<div class="chip-pool">
                  ${gap.existingSkills
                    .map((s) => `<span class="badge badge-success">✓ ${esc(s.name)} (${esc(s.priority)})</span>`)
                    .join('')}
                </div>`
              : `<p style="font-size:13.5px; color:var(--text-muted);">No matching role skills logged yet — add your skills in Student Profile or pass a Skill Assessment.</p>`
          }
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">📌 Skills to Develop (${gap?.skillsToDevelop?.length || 0})</h3>
              <p class="card-subtitle">Prioritized by industry impact (P0 = Critical, P1 = Core, P2 = Bonus)</p>
            </div>
          </div>
          ${
            gap?.skillsToDevelop?.length
              ? `<div style="display:flex; flex-direction:column; gap:8px;">
                  ${gap.skillsToDevelop
                    .map((s) => {
                      const cls = s.priority === 'P0' ? 'badge-danger' : s.priority === 'P1' ? 'badge-warning' : 'badge-neutral';
                      return `
                        <div style="display:flex; justify-content:space-between; align-items:center; padding:8px 10px; background:var(--bg-app); border-radius:8px; border:1px solid var(--border-subtle);">
                          <strong>${esc(s.name)}</strong>
                          <span class="badge ${cls}">${esc(s.priority)} Priority</span>
                        </div>`;
                    })
                    .join('')}
                </div>`
              : `<p style="font-size:13.5px; color:var(--success);">All core skills covered! Focus on portfolio projects and mock interviews.</p>`
          }
        </div>
      </div>
    `;

    window.CareerCharts.renderReadinessRing(
      document.getElementById('gapRingContainer'),
      gap ? gap.readinessScore : 30,
      'Readiness'
    );

    document.getElementById('gapRoleSelect').addEventListener('change', (e) => {
      selectTargetRole(e.target.value);
    });
    el.querySelectorAll('[data-goto]').forEach((b) =>
      b.addEventListener('click', () => navigateTo(b.dataset.goto))
    );
  }

  /* ===================== 6. PERSONALIZED LEARNING ROADMAP ===================== */
  function renderRoadmap(el) {
    const rm = state.roadmap;
    const stats = getRoadmapStats();

    el.innerHTML = `
      <div class="card" style="margin-bottom:18px;">
        <div class="card-header" style="flex-wrap:wrap;">
          <div>
            <h3 class="card-title">${esc(rm?.targetRole || '')} — ${rm?.totalWeeks || 12}-Week Learning Roadmap</h3>
            <p class="card-subtitle">${esc(rm?.adaptationNote || '')} (${rm?.weeklyHours || 10} hrs/week · ~${rm?.totalHours || 120} total hrs)</p>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button class="btn btn-secondary btn-sm" id="exportRoadmapMdBtn">⬇ Export Markdown</button>
            <button class="btn btn-primary btn-sm" id="readaptRoadmapBtn">✨ Re-adapt with AI</button>
          </div>
        </div>
        <div style="display:flex; justify-content:space-between; font-size:12.5px; margin-bottom:6px;">
          <span>Overall Milestone Progress (${stats.done}/${stats.total} tasks completed)</span>
          <strong>${stats.pct}%</strong>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${stats.pct}%"></div></div>
      </div>

      <div class="card" style="margin-bottom:18px; overflow-x:auto;">
        <h4 style="margin:0 0 12px; font-size:14.5px;">Structured Timeline Overview</h4>
        <table class="roadmap-table">
          <thead>
            <tr>
              <th>Timeline</th>
              <th>Learning Focus</th>
              <th>Suggested Activity</th>
              <th>Est. Hours</th>
              <th>Deliverable</th>
            </tr>
          </thead>
          <tbody>
            ${(rm?.phases || [])
              .map(
                (p) => `
              <tr>
                <td><strong>${esc(p.timeline)}</strong></td>
                <td>
                  <strong>${esc(p.focus)}</strong>
                  ${p.fastTracked ? '<div><span class="badge badge-success">Fast-Tracked</span></div>' : ''}
                </td>
                <td>${esc(p.activity)}</td>
                <td>~${p.estimatedHours}h</td>
                <td>${esc(p.deliverable)}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>

      <div>
        ${(rm?.phases || [])
          .map((phase) => {
            const pDone = phase.tasks.filter((t) => state.completedTaskIds.includes(t.id)).length;
            return `
          <div class="phase-card">
            <div class="card-header">
              <div>
                <span class="badge badge-accent">${esc(phase.timeline)} · ~${phase.estimatedHours} hrs</span>
                <h4 class="card-title" style="margin-top:6px;">${esc(phase.focus)}</h4>
                <p class="card-subtitle">${esc(phase.activity)}</p>
              </div>
              <span class="badge ${pDone === phase.tasks.length ? 'badge-success' : 'badge-neutral'}">${pDone}/${phase.tasks.length} Done</span>
            </div>

            <div style="margin-bottom:10px;">
              ${phase.tasks
                .map((t) => {
                  const checked = state.completedTaskIds.includes(t.id);
                  return `
                    <label class="task-item ${checked ? 'done' : ''}">
                      <input type="checkbox" data-task-id="${esc(t.id)}" ${checked ? 'checked' : ''} />
                      <span style="font-size:13.5px;">${esc(t.label)}</span>
                    </label>`;
                })
                .join('')}
            </div>

            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; padding-top:10px; border-top:1px solid var(--border-subtle); font-size:12.5px;">
              <div>
                <strong>Resources:</strong>
                ${(phase.resources || [])
                  .map(
                    (r) =>
                      `<a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer" style="color:var(--accent); margin-right:10px; text-decoration:none;">↗ ${esc(r.title)}</a>`
                  )
                  .join('')}
              </div>
              <div><strong>Milestone:</strong> ${esc(phase.deliverable)}</div>
            </div>
          </div>`;
          })
          .join('')}
      </div>
    `;

    el.querySelectorAll('[data-task-id]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const id = cb.dataset.taskId;
        if (cb.checked) {
          if (!state.completedTaskIds.includes(id)) state.completedTaskIds.push(id);
          state.studyHoursLogged += 2;
          logActivity('Completed a roadmap milestone (+2h study logged)');
        } else {
          state.completedTaskIds = state.completedTaskIds.filter((x) => x !== id);
        }
        saveState();
        renderRoadmap(el);
      });
    });

    document.getElementById('readaptRoadmapBtn').addEventListener('click', () => refreshAllAIEngines());
    document.getElementById('exportRoadmapMdBtn').addEventListener('click', () => {
      const md = [
        `# ${rm.targetRole} — ${rm.totalWeeks}-Week Learning Roadmap`,
        `> ${rm.adaptationNote}`,
        '',
        '| Timeline | Learning Focus | Suggested Activity | Deliverable |',
        '|---|---|---|---|',
        ...rm.phases.map(
          (p) => `| ${p.timeline} | ${p.focus} | ${p.activity} | ${p.deliverable} |`
        ),
        '',
        '## Actionable Checklist',
        ...rm.phases.flatMap((p) => [
          `### ${p.timeline}: ${p.focus}`,
          ...p.tasks.map((t) => `- [${state.completedTaskIds.includes(t.id) ? 'x' : ' '}] ${t.label}`),
          '',
        ]),
      ].join('\n');
      downloadFile(`${rm.careerId}-roadmap.md`, md, 'text/markdown');
    });
  }

  /* ===================== 7. PORTFOLIO PROJECTS ===================== */
  function renderProjects(el) {
    const career = getTargetCareerObj();
    const projects = career.projects || [];

    el.innerHTML = `
      <div class="card" style="margin-bottom:18px;">
        <div class="card-header">
          <div>
            <h3 class="card-title">Practical Portfolio Projects for ${esc(career.title)}</h3>
            <p class="card-subtitle">Apply your skills on real projects, track completion, and generate starter GitHub READMEs.</p>
          </div>
        </div>
      </div>

      <div class="grid-2">
        ${projects
          .map((proj) => {
            const st = state.projectStatuses[proj.id] || { status: 'not_started', repoUrl: '' };
            const lvlCls =
              proj.level === 'Beginner'
                ? 'badge-success'
                : proj.level === 'Intermediate'
                  ? 'badge-warning'
                  : 'badge-danger';
            return `
          <div class="card" style="display:flex; flex-direction:column; justify-content:space-between;">
            <div>
              <div class="card-header">
                <div>
                  <h3 class="card-title">${esc(proj.title)}</h3>
                  <div style="display:flex; gap:6px; margin-top:6px; flex-wrap:wrap;">
                    <span class="badge ${lvlCls}">${esc(proj.level)}</span>
                    <span class="badge badge-neutral">⏱ ${esc(proj.duration)}</span>
                  </div>
                </div>
                <select class="select" data-proj-status="${esc(proj.id)}" style="width:auto; padding:6px 10px; font-size:12.5px;">
                  <option value="not_started" ${st.status === 'not_started' ? 'selected' : ''}>Not Started</option>
                  <option value="in_progress" ${st.status === 'in_progress' ? 'selected' : ''}>In Progress</option>
                  <option value="completed" ${st.status === 'completed' ? 'selected' : ''}>Completed ✓</option>
                </select>
              </div>

              <p style="font-size:13.5px; color:var(--text-secondary); margin:0 0 10px;">${esc(proj.summary)}</p>

              <div class="chip-pool" style="margin-bottom:12px;">
                ${proj.skills.map((s) => `<span class="badge badge-accent">${esc(s)}</span>`).join('')}
              </div>

              <div style="font-size:12.5px; font-weight:700; margin-bottom:4px;">Implementation Steps:</div>
              <ol style="margin:0 0 14px; padding-left:18px; font-size:13px; color:var(--text-secondary);">
                ${proj.steps.map((s) => `<li style="margin-bottom:4px;">${esc(s)}</li>`).join('')}
              </ol>
            </div>

            <div style="padding-top:12px; border-top:1px solid var(--border-subtle); display:flex; gap:8px; flex-wrap:wrap;">
              <input class="input" data-proj-repo="${esc(proj.id)}" value="${esc(st.repoUrl || '')}" placeholder="Paste your GitHub repo link..." style="flex:1; min-width:180px; padding:7px 10px; font-size:12.5px;" />
              <button class="btn btn-secondary btn-sm" data-proj-readme="${esc(proj.id)}">📄 Starter README</button>
            </div>
          </div>`;
          })
          .join('')}
      </div>
    `;

    el.querySelectorAll('[data-proj-status]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const id = sel.dataset.projStatus;
        const prev = state.projectStatuses[id] || { repoUrl: '' };
        state.projectStatuses[id] = { ...prev, status: sel.value };
        if (sel.value === 'completed') {
          const proj = projects.find((p) => p.id === id);
          if (proj) {
            proj.skills.forEach((sk) => {
              if (!window.CareerAI.skillMatches(state.profile.skills, sk)) {
                state.profile.skills.push(sk);
              }
            });
            logActivity(`Completed project "${proj.title}" — profile skills updated!`);
          }
        }
        saveState();
        refreshAllAIEngines({ silent: true });
      });
    });

    el.querySelectorAll('[data-proj-repo]').forEach((inp) => {
      inp.addEventListener('change', () => {
        const id = inp.dataset.projRepo;
        const prev = state.projectStatuses[id] || { status: 'in_progress' };
        state.projectStatuses[id] = { ...prev, repoUrl: inp.value.trim() };
        saveState();
        showToast('Saved project GitHub link');
      });
    });

    el.querySelectorAll('[data-proj-readme]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const proj = projects.find((p) => p.id === btn.dataset.projReadme);
        if (!proj) return;
        const readme = `# ${proj.title}\n\n**Target Role:** ${career.title} | **Level:** ${proj.level}\n\n## Problem & Solution\n${proj.summary}\n\n## Tech Stack\n${proj.skills.map((s) => `- ${s}`).join('\n')}\n\n## Implementation Milestones\n${proj.steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}\n\n## Author\nBuilt by ${state.profile.name || 'Student'} (${state.profile.education})`;
        openModal(`
          <div class="card-header">
            <h3 class="card-title">Starter README.md — ${esc(proj.title)}</h3>
            <button class="btn btn-ghost btn-sm" id="closeModalBtn">✕</button>
          </div>
          <pre style="background:var(--bg-app); padding:14px; border-radius:10px; border:1px solid var(--border-subtle); overflow-x:auto; font-size:12.5px; white-space:pre-wrap;">${esc(readme)}</pre>
          <div style="display:flex; gap:8px; justify-content:flex-end; margin-top:12px;">
            <button class="btn btn-primary btn-sm" id="copyReadmeBtn">Copy README</button>
          </div>
        `);
        document.getElementById('closeModalBtn').addEventListener('click', closeModal);
        document.getElementById('copyReadmeBtn').addEventListener('click', () => {
          navigator.clipboard?.writeText(readme);
          showToast('Copied starter README to clipboard!');
        });
      });
    });
  }

  /* ===================== 8. INTERVIEW & RESUME PREP ===================== */
  function renderInterview(el) {
    const career = getTargetCareerObj();
    const questions = career.interviewQuestions || [];
    const idx = Math.min(state.interview.selectedQuestionIdx || 0, Math.max(0, questions.length - 1));
    const currentQ = questions[idx] || {
      q: 'Describe a challenging technical problem you solved recently and how you approached debugging it.',
      keywords: ['problem', 'root cause', 'solution', 'impact'],
      sampleTip: 'Use the STAR method: Situation, Task, Action, and measurable Result.',
    };
    const ev = state.interview.lastEval;

    const completedProjects = (career.projects || []).filter(
      (p) => state.projectStatuses[p.id]?.status === 'completed'
    );

    const resumeBullets = [
      `• Pursuing ${state.profile.education || 'Computer Science'} with hands-on proficiency in ${(state.profile.skills || []).slice(0, 6).join(', ') || 'Python, Git'}.`,
      ...(completedProjects.length
        ? completedProjects.map(
            (p) => `• Engineered "${p.title}" using ${p.skills.join(', ')}; ${p.summary}`
          )
        : [
            `• Developing industry-aligned portfolio project for ${career.title} focusing on ${(career.coreSkills || []).slice(0, 4).map((s) => s.name).join(', ')}.`,
          ]),
      `• Completed structured ${state.profile.timelineWeeks}-week ${career.title} learning milestones (${getRoadmapStats().pct}% complete).`,
    ];

    el.innerHTML = `
      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">AI Mock Interview Simulator (${esc(career.title)})</h3>
              <p class="card-subtitle">Practice role-specific technical questions and receive structured AI feedback.</p>
            </div>
          </div>

          <div class="field">
            <label for="interviewQSelect">Choose Question</label>
            <select class="select" id="interviewQSelect">
              ${questions
                .map((qObj, i) => `<option value="${i}" ${i === idx ? 'selected' : ''}>Q${i + 1}: ${esc(qObj.q.slice(0, 75))}...</option>`)
                .join('')}
            </select>
          </div>

          <div style="padding:12px 14px; border-radius:10px; background:var(--bg-muted); margin-bottom:12px; font-weight:600; font-size:14px;">
            ${esc(currentQ.q)}
          </div>

          <div class="field">
            <label for="interviewAnswer">Your Answer</label>
            <textarea class="textarea" id="interviewAnswer" rows="5" placeholder="Write your interview answer as if speaking to an interviewer...">${esc(state.interview.draftAnswer || '')}</textarea>
          </div>

          <button class="btn btn-primary" id="evaluateAnswerBtn">✨ Evaluate My Answer</button>

          ${
            ev
              ? `
            <div style="margin-top:16px; padding:14px; border-radius:12px; border:1px solid var(--border-subtle); background:var(--bg-app);">
              <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                <strong>Evaluation Score: ${ev.score}/100</strong>
                <span class="badge badge-accent">${esc(ev.source)}</span>
              </div>
              <p style="margin:0 0 8px; font-size:13.5px;">${esc(ev.verdict)}</p>
              ${ev.strengths?.length ? `<p style="margin:0 0 6px; font-size:13px;"><strong>✅ Strengths:</strong> ${esc(ev.strengths.join('; '))}</p>` : ''}
              ${ev.missingConcepts?.length ? `<p style="margin:0 0 6px; font-size:13px;"><strong>📌 Add These Concepts:</strong> ${esc(ev.missingConcepts.join(', '))}</p>` : ''}
              <p style="margin:0; font-size:13px; color:var(--text-secondary);"><strong>💡 Model Answer Tip:</strong> ${esc(ev.improvedAnswer)}</p>
            </div>`
              : ''
          }
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">ATS Resume Bullet Generator</h3>
              <p class="card-subtitle">Auto-generated impact bullets from your profile, skills, and completed projects.</p>
            </div>
          </div>

          <pre id="resumeBulletsBox" style="background:var(--bg-app); border:1px solid var(--border-subtle); border-radius:10px; padding:14px; white-space:pre-wrap; font-size:13px; line-height:1.6;">${esc(resumeBullets.join('\n\n'))}</pre>
          <button class="btn btn-secondary btn-sm" id="copyBulletsBtn" style="margin-top:10px;">📋 Copy Resume Bullets</button>

          <hr style="border:none; border-top:1px solid var(--border-subtle); margin:18px 0;" />
          <h4 style="margin:0 0 8px; font-size:14.5px;">Quick Opportunity Readiness Checklist</h4>
          <ul style="margin:0; padding-left:18px; font-size:13px; color:var(--text-secondary);">
            <li>Keep GitHub pinned with 2+ documented projects (include architecture + demo link).</li>
            <li>Target readiness >= 70% before applying for ${esc(career.title)} internships.</li>
            <li>Use the AI Career Mentor drawer for tailored behavioral &amp; resume feedback.</li>
          </ul>
        </div>
      </div>
    `;

    document.getElementById('interviewQSelect').addEventListener('change', (e) => {
      state.interview.selectedQuestionIdx = Number(e.target.value);
      state.interview.lastEval = null;
      saveState();
      renderInterview(el);
    });

    document.getElementById('interviewAnswer').addEventListener('input', (e) => {
      state.interview.draftAnswer = e.target.value;
    });

    document.getElementById('evaluateAnswerBtn').addEventListener('click', async () => {
      const btn = document.getElementById('evaluateAnswerBtn');
      btn.textContent = '⏳ Evaluating...';
      btn.disabled = true;
      const ans = document.getElementById('interviewAnswer').value;
      state.interview.draftAnswer = ans;
      const result = await window.CareerAI.evaluateInterviewAnswer(
        currentQ,
        ans,
        career.title,
        state.userApiKey
      );
      state.interview.lastEval = result;
      saveState();
      renderInterview(el);
    });

    document.getElementById('copyBulletsBtn').addEventListener('click', () => {
      navigator.clipboard?.writeText(resumeBullets.join('\n'));
      showToast('Copied ATS resume bullets!');
    });
  }

  /* ===================== MENTOR DRAWER & SETTINGS MODAL ===================== */
  function renderMentorMessages() {
    const box = document.getElementById('mentorMessages');
    if (!box) return;
    box.innerHTML = state.mentorHistory
      .map(
        (m) => `<div class="msg ${m.role === 'user' ? 'msg-user' : 'msg-ai'}">${esc(m.text)}</div>`
      )
      .join('');
    box.scrollTop = box.scrollHeight;
  }

  async function sendMentorMessage(text) {
    const clean = text.trim();
    if (!clean) return;
    state.mentorHistory.push({ role: 'user', text: clean });
    renderMentorMessages();

    state.mentorHistory.push({ role: 'ai', text: 'Thinking...' });
    renderMentorMessages();

    const reply = await window.CareerAI.askMentor(
      clean,
      {
        profile: state.profile,
        gapAnalysis: state.gapAnalysis,
        roadmap: state.roadmap,
      },
      state.userApiKey
    );

    state.mentorHistory[state.mentorHistory.length - 1] = {
      role: 'ai',
      text: reply.text,
    };
    saveState();
    renderMentorMessages();
  }

  function openModal(html) {
    const backdrop = document.getElementById('appModalBackdrop');
    const card = document.getElementById('appModalCard');
    if (!backdrop || !card) return;
    card.innerHTML = html;
    backdrop.classList.add('open');
  }

  function closeModal() {
    document.getElementById('appModalBackdrop')?.classList.remove('open');
  }

  function openAISettingsModal() {
    openModal(`
      <div class="card-header">
        <div>
          <h3 class="card-title">AI Engine Configuration</h3>
          <p class="card-subtitle">Works out-of-the-box with Smart Local Engine, or connect Google Gemini API for live LLM generation.</p>
        </div>
        <button class="btn btn-ghost btn-sm" id="closeAiModal">✕</button>
      </div>
      <div class="field">
        <label for="geminiKeyInput">Optional Google Gemini API Key (Stored locally in your browser)</label>
        <input class="input" id="geminiKeyInput" type="password" value="${esc(state.userApiKey || '')}" placeholder="AIza..." />
        <small style="color:var(--text-muted);">When deployed on Vercel, you can instead set <code>GEMINI_API_KEY</code> in Vercel Environment Variables so keys stay server-side.</small>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px;">
        <button class="btn btn-secondary btn-sm" id="clearAiKeyBtn">Use Local Engine</button>
        <button class="btn btn-primary btn-sm" id="saveAiKeyBtn">Save &amp; Test AI</button>
      </div>
    `);
    document.getElementById('closeAiModal').addEventListener('click', closeModal);
    document.getElementById('clearAiKeyBtn').addEventListener('click', () => {
      state.userApiKey = '';
      saveState();
      closeModal();
      refreshAllAIEngines();
    });
    document.getElementById('saveAiKeyBtn').addEventListener('click', () => {
      state.userApiKey = document.getElementById('geminiKeyInput').value.trim();
      saveState();
      closeModal();
      refreshAllAIEngines();
    });
  }

  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function navigateTo(tab) {
    state.activeTab = tab;
    document.getElementById('sidebar')?.classList.remove('open');
    saveState();
    render();
  }

  function initEvents() {
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => navigateTo(btn.dataset.tab));
    });

    document.getElementById('mobileMenuBtn')?.addEventListener('click', () => {
      document.getElementById('sidebar')?.classList.toggle('open');
    });

    document.getElementById('toggleThemeBtn')?.addEventListener('click', () => {
      state.darkMode = !state.darkMode;
      saveState();
      render();
    });

    document.getElementById('logHoursBtn')?.addEventListener('click', () => {
      state.studyHoursLogged += 1;
      logActivity(`Logged +1 study hour (Total: ${state.studyHoursLogged}h)`);
      saveState();
      render();
      showToast('Logged +1 hour of study!');
    });

    document.getElementById('runFullAiRefreshBtn')?.addEventListener('click', () => refreshAllAIEngines());
    document.getElementById('aiStatusBtn')?.addEventListener('click', openAISettingsModal);

    const openMentor = () => {
      renderMentorMessages();
      document.getElementById('mentorDrawerBackdrop')?.classList.add('open');
    };
    const closeMentor = () => {
      document.getElementById('mentorDrawerBackdrop')?.classList.remove('open');
    };

    document.getElementById('fabMentorBtn')?.addEventListener('click', openMentor);
    document.getElementById('openMentorFromNav')?.addEventListener('click', openMentor);
    document.getElementById('closeMentorBtn')?.addEventListener('click', closeMentor);
    document.getElementById('mentorDrawerBackdrop')?.addEventListener('click', (e) => {
      if (e.target.id === 'mentorDrawerBackdrop') closeMentor();
    });
    document.getElementById('appModalBackdrop')?.addEventListener('click', (e) => {
      if (e.target.id === 'appModalBackdrop') closeModal();
    });

    document.querySelectorAll('.mentor-quick').forEach((btn) => {
      btn.addEventListener('click', () => sendMentorMessage(btn.dataset.q));
    });

    document.getElementById('mentorForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const inp = document.getElementById('mentorInput');
      const val = inp.value;
      inp.value = '';
      sendMentorMessage(val);
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    initEvents();
    refreshAllAIEngines({ silent: true });
  });
})();
