/**
 * CareerCompass AI — Hybrid AI Intelligence Engine
 * Supports:
 * 1) Server-side /api/ai (Vercel Serverless with GEMINI_API_KEY / OPENAI_API_KEY)
 * 2) Optional client-side Gemini API key (for static GitHub Pages / local runs)
 * 3) Smart Local Career Intelligence Engine fallback (100% functional offline & zero-key)
 */
(function (global) {
  'use strict';

  const normalize = (s) => String(s || '').trim().toLowerCase();

  function skillMatches(userSkills, targetSkill) {
    const target = normalize(targetSkill);
    return (userSkills || []).some((u) => {
      const nu = normalize(u);
      if (nu === target) return true;
      if (target === 'machine learning' && nu.includes('machine learning')) return true;
      if (target === 'basic mathematics' && (nu.includes('math') || nu.includes('linear algebra') || nu.includes('statistics'))) return true;
      if (target === 'rest apis' && (nu.includes('api') || nu.includes('backend'))) return true;
      if (target === 'databases' && (nu.includes('sql') || nu.includes('mongo') || nu.includes('postgres'))) return true;
      return false;
    });
  }

  function computeDomainScores(profile, assessmentResults) {
    const { DOMAINS, SKILL_DOMAIN_MAP } = global.CareerData;
    const scores = {};
    DOMAINS.forEach((d) => {
      scores[d.id] = 15; // baseline awareness
    });

    const expBoost =
      profile.experience === 'Advanced' ? 25 : profile.experience === 'Intermediate' ? 14 : 5;

    (profile.skills || []).forEach((skill) => {
      const key = normalize(skill);
      const dom = SKILL_DOMAIN_MAP[key];
      if (dom) {
        scores[dom] = Math.min(95, (scores[dom] || 15) + 28 + expBoost * 0.4);
      } else if (key.includes('sql') || key.includes('db')) {
        scores.databases = Math.min(95, scores.databases + 30);
      } else if (key.includes('ml') || key.includes('ai')) {
        scores.ai_ml = Math.min(95, scores.ai_ml + 30);
      } else if (key.includes('cloud') || key.includes('aws') || key.includes('docker')) {
        scores.cloud_devops = Math.min(95, scores.cloud_devops + 30);
      }
    });

    // Factor in verified assessment accuracy per domain
    if (assessmentResults && assessmentResults.domainAccuracy) {
      Object.entries(assessmentResults.domainAccuracy).forEach(([dom, acc]) => {
        if (typeof acc === 'number') {
          scores[dom] = Math.round((scores[dom] * 0.45) + (acc * 0.55));
        }
      });
    }

    return scores;
  }

  // Call Live AI (Vercel /api/ai or direct Gemini BYOK), returning parsed JSON or text
  async function callLiveAI({ task, prompt, systemInstruction, expectJson = true, userApiKey = '' }) {
    // 1. Try direct browser Gemini key if user explicitly entered one in Settings
    if (userApiKey && userApiKey.trim()) {
      const model = 'gemini-2.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(userApiKey.trim())}`;
      const body = {
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.35,
          ...(expectJson ? { responseMimeType: 'application/json' } : {}),
        },
      };
      if (systemInstruction) {
        body.systemInstruction = { parts: [{ text: systemInstruction }] };
      }
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.error?.message || 'Gemini API error');
      }
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim() || '';
      return {
        provider: 'Gemini Live (BYOK)',
        raw: text,
        parsed: expectJson ? JSON.parse(text) : text,
      };
    }

    // 2. Try Vercel Serverless /api/ai (only works over http/https when deployed or on vercel dev)
    if (window.location.protocol.startsWith('http')) {
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ task, prompt, systemInstruction, expectJson }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.text && data.provider !== 'fallback') {
          return {
            provider: data.provider === 'gemini' ? 'Gemini Live (Server)' : 'OpenAI Live (Server)',
            raw: data.text,
            parsed: expectJson ? JSON.parse(data.text) : data.text,
          };
        }
      }
    }

    return null; // Gracefully fall back to Smart Local Career Engine
  }

  async function checkServerAIStatus(userApiKey) {
    if (userApiKey && userApiKey.trim()) {
      return { mode: 'live', label: 'AI Live: Gemini (BYOK)' };
    }
    if (window.location.protocol.startsWith('http')) {
      try {
        const res = await fetch('/api/ai');
        if (res.ok) {
          const data = await res.json();
          if (data.available) {
            return {
              mode: 'live',
              label: `AI Live: ${data.provider === 'gemini' ? 'Gemini' : 'OpenAI'} (Server)`,
            };
          }
        }
      } catch (_) {
        // ignore when static server doesn't implement /api/ai
      }
    }
    return { mode: 'hybrid', label: 'Smart Career Engine (Local AI)' };
  }

  // Local deterministic + adaptive career recommendation
  function localRecommendCareers(profile) {
    const { CAREERS } = global.CareerData;
    const userInterests = (profile.interests || []).map(normalize);
    const userSkills = profile.skills || [];
    const goal = normalize(profile.careerGoal);

    const ranked = CAREERS.map((career) => {
      let interestHits = 0;
      career.interests.forEach((int) => {
        if (userInterests.some((ui) => ui.includes(normalize(int)) || normalize(int).includes(ui))) {
          interestHits += 1;
        }
      });

      let weightedSkillScore = 0;
      let totalWeight = 0;
      const matchedSkills = [];
      const missingSkills = [];

      career.coreSkills.forEach((sk) => {
        const weight = sk.priority === 'P0' ? 3 : sk.priority === 'P1' ? 2 : 1;
        totalWeight += weight;
        if (skillMatches(userSkills, sk.name)) {
          weightedSkillScore += weight;
          matchedSkills.push(sk.name);
        } else {
          missingSkills.push(sk.name);
        }
      });

      const skillRatio = totalWeight ? weightedSkillScore / totalWeight : 0;
      const interestRatio = career.interests.length ? interestHits / career.interests.length : 0;
      const goalBoost = goal && goal !== 'not sure' && normalize(career.title).includes(goal) ? 18 : 0;

      // Blend interest alignment (55%), skill readiness (35%), goal boost
      let matchScore = Math.round(35 + interestRatio * 38 + skillRatio * 24 + goalBoost);
      matchScore = Math.max(42, Math.min(97, matchScore));

      const recommendedSkills = [
        ...matchedSkills.slice(0, 2),
        ...missingSkills.slice(0, 4),
      ].slice(0, 5);

      return {
        careerId: career.id,
        title: career.title,
        matchScore,
        tagline: career.tagline,
        demand: career.demand,
        avgSalaryIndia: career.avgSalaryIndia,
        matchedSkills,
        recommendedSkills,
        suggestedNextStep: career.suggestedNextStep,
        suggestedAction: career.suggestedAction,
        reasoning:
          interestHits > 0
            ? `Strong alignment with your interest in ${career.interests.filter((i) => userInterests.some((ui) => normalize(i).includes(ui) || ui.includes(normalize(i)))).join(' & ')} and current foundation in ${matchedSkills.length ? matchedSkills.join(', ') : 'core problem solving'}.`
            : `Accessible transition path building upon ${matchedSkills.length ? matchedSkills.join(', ') : 'your foundational skills'}.`,
      };
    });

    ranked.sort((a, b) => b.matchScore - a.matchScore);
    return {
      source: 'Smart Career Engine',
      summary:
        profile.careerGoal === 'Not sure' || !profile.careerGoal
          ? `Based on your background (${profile.education || 'Student'}), interests (${(profile.interests || []).join(', ') || 'Technology'}), and skills (${(profile.skills || []).join(', ') || 'Foundational'}), your top matched paths are ${ranked[0].title} (${ranked[0].matchScore}%) and ${ranked[1].title} (${ranked[1].matchScore}%).`
          : `Evaluated career alignment against your target role (${profile.careerGoal}) and related adjacent paths.`,
      recommendations: ranked,
    };
  }

  async function recommendCareers(profile, userApiKey = '') {
    const fallback = localRecommendCareers(profile);
    try {
      const prompt = `You are an expert tech career advisor for university students.
Student Profile:
- Education: ${profile.education}
- Experience: ${profile.experience}
- Current Skills: ${(profile.skills || []).join(', ') || 'None specified'}
- Interests: ${(profile.interests || []).join(', ') || 'General Tech'}
- Stated Career Goal: ${profile.careerGoal || 'Not sure'}

Evaluate these exact career IDs: ${global.CareerData.CAREERS.map((c) => `${c.id} (${c.title})`).join(', ')}.
Return valid JSON:
{
  "summary": "2-sentence personalized career discovery insight",
  "topInsights": [
    {
      "careerId": "one of the exact IDs above",
      "matchScore": 88,
      "reasoning": "1-2 sentences personalized to their skills & interests",
      "suggestedNextStep": "actionable next step",
      "suggestedAction": "concrete beginner/intermediate action"
    }
  ]
}`;
      const ai = await callLiveAI({
        task: 'career_recommendations',
        prompt,
        systemInstruction: 'Return concise, practical JSON only.',
        expectJson: true,
        userApiKey,
      });
      if (ai && ai.parsed && Array.isArray(ai.parsed.topInsights)) {
        const insightMap = new Map(ai.parsed.topInsights.map((i) => [i.careerId, i]));
        const merged = fallback.recommendations.map((rec) => {
          const hit = insightMap.get(rec.careerId);
          return hit
            ? {
                ...rec,
                matchScore: typeof hit.matchScore === 'number' ? Math.max(30, Math.min(99, hit.matchScore)) : rec.matchScore,
                reasoning: hit.reasoning || rec.reasoning,
                suggestedNextStep: hit.suggestedNextStep || rec.suggestedNextStep,
                suggestedAction: hit.suggestedAction || rec.suggestedAction,
              }
            : rec;
        });
        merged.sort((a, b) => b.matchScore - a.matchScore);
        return {
          source: ai.provider,
          summary: ai.parsed.summary || fallback.summary,
          recommendations: merged,
        };
      }
    } catch (_) {
      // Fall back gracefully
    }
    return fallback;
  }

  function localAnalyzeSkillGap(profile, targetRoleId, assessmentResults) {
    const { CAREERS } = global.CareerData;
    const career = CAREERS.find((c) => c.id === targetRoleId) || CAREERS[0];
    const userSkills = profile.skills || [];

    const existingSkills = [];
    const skillsToDevelop = [];
    let earnedWeight = 0;
    let totalWeight = 0;

    career.coreSkills.forEach((sk) => {
      const weight = sk.priority === 'P0' ? 3 : sk.priority === 'P1' ? 2 : 1;
      totalWeight += weight;
      if (skillMatches(userSkills, sk.name)) {
        earnedWeight += weight;
        existingSkills.push(sk);
      } else {
        skillsToDevelop.push(sk);
      }
    });

    // Add assessment accuracy bonus/adjustment if taken
    let readinessScore = totalWeight ? Math.round((earnedWeight / totalWeight) * 100) : 20;
    if (assessmentResults && typeof assessmentResults.overallScore === 'number') {
      readinessScore = Math.round(readinessScore * 0.7 + assessmentResults.overallScore * 0.3);
    }
    readinessScore = Math.max(12, Math.min(98, readinessScore));

    // Categorize existing strengths cleanly (e.g., Frontend Fundamentals)
    const hasFrontend = ['HTML', 'CSS', 'JavaScript'].every((s) => skillMatches(userSkills, s));
    const existingGroupLabel = hasFrontend && career.id === 'full-stack-developer'
      ? 'Frontend Fundamentals (' + existingSkills.map((s) => s.name).join(', ') + ')'
      : existingSkills.length
        ? existingSkills.map((s) => s.name).join(', ')
        : 'Foundational problem-solving & willingness to learn';

    const p0Missing = skillsToDevelop.filter((s) => s.priority === 'P0').map((s) => s.name);
    const domainGaps = [...new Set(skillsToDevelop.map((s) => s.domain))];
    const domainNames = {
      programming: 'core programming & CS fundamentals',
      math_data: 'mathematics, statistics & data wrangling',
      frontend: 'modern frontend frameworks (React/TypeScript)',
      backend: 'backend development & REST APIs',
      databases: 'relational & NoSQL database knowledge',
      ai_ml: 'machine learning & model evaluation',
      cloud_devops: 'containers & cloud deployment',
      security_tools: 'Git workflows & security practices',
    };

    const identifiedGap =
      skillsToDevelop.length === 0
        ? `You already cover all core skills for ${career.title}! Focus on production-scale portfolio projects and system design interviews.`
        : `Primary gaps are in ${domainGaps.slice(0, 3).map((d) => domainNames[d] || d).join(', ')}. Priority focus: ${p0Missing.slice(0, 4).join(', ') || skillsToDevelop.slice(0, 3).map((s) => s.name).join(', ')}.`;

    return {
      source: 'Smart Career Engine',
      careerId: career.id,
      targetRole: career.title,
      readinessScore,
      existingSummary: existingGroupLabel,
      existingSkills,
      skillsToDevelop,
      identifiedGap,
      recommendedNextStep: career.suggestedNextStep,
    };
  }

  async function analyzeSkillGap(profile, targetRoleId, assessmentResults, userApiKey = '') {
    const fallback = localAnalyzeSkillGap(profile, targetRoleId, assessmentResults);
    try {
      const prompt = `Perform a crisp Skill Gap Analysis for a student.
Target Role: ${fallback.targetRole}
Education & Level: ${profile.education} (${profile.experience})
Current Skills: ${(profile.skills || []).join(', ') || 'None'}
Existing Matched Core Skills: ${fallback.existingSkills.map((s) => s.name).join(', ') || 'None'}
Missing Skills: ${fallback.skillsToDevelop.map((s) => `${s.name} (${s.priority})`).join(', ') || 'None'}
Skill Readiness Estimate: ${fallback.readinessScore}%

Return JSON:
{
  "existingSummary": "concise summary of their existing strengths",
  "identifiedGap": "clear 1-2 sentence diagnosis of the most critical missing competencies",
  "recommendedNextStep": "concrete, actionable next step tailored to this student"
}`;
      const ai = await callLiveAI({
        task: 'skill_gap_analysis',
        prompt,
        systemInstruction: 'Return practical, encouraging career guidance in JSON.',
        expectJson: true,
        userApiKey,
      });
      if (ai && ai.parsed) {
        return {
          ...fallback,
          source: ai.provider,
          existingSummary: ai.parsed.existingSummary || fallback.existingSummary,
          identifiedGap: ai.parsed.identifiedGap || fallback.identifiedGap,
          recommendedNextStep: ai.parsed.recommendedNextStep || fallback.recommendedNextStep,
        };
      }
    } catch (_) {
      // Fallback
    }
    return fallback;
  }

  function localGenerateRoadmap(profile, targetRoleId, completedTaskIds = []) {
    const { CAREERS } = global.CareerData;
    const career = CAREERS.find((c) => c.id === targetRoleId) || CAREERS[0];
    const totalWeeks = Math.max(4, Math.min(24, Number(profile.timelineWeeks) || 12));
    const weeklyHours = Math.max(3, Math.min(40, Number(profile.weeklyHours) || 10));
    const userSkills = profile.skills || [];

    const phases = career.roadmapPhases;
    const weeksPerPhase = Math.max(1, Math.floor(totalWeeks / phases.length));
    let currentWeek = 1;

    const generatedPhases = phases.map((phase, idx) => {
      const isLast = idx === phases.length - 1;
      const startWeek = currentWeek;
      const endWeek = isLast ? totalWeeks : Math.min(totalWeeks, currentWeek + weeksPerPhase - 1);
      currentWeek = endWeek + 1;

      const knownInPhase = phase.requiredSkills.filter((sk) => skillMatches(userSkills, sk));
      const allKnown = knownInPhase.length === phase.requiredSkills.length && phase.requiredSkills.length > 0;

      const tasks = phase.tasks.map((t, tIdx) => {
        const id = `${career.id}-p${idx}-t${tIdx}`;
        return {
          id,
          label: t,
          completed: completedTaskIds.includes(id),
        };
      });

      const phaseHours = Math.max(1, endWeek - startWeek + 1) * weeklyHours;

      return {
        id: `${career.id}-phase-${idx}`,
        timeline: startWeek === endWeek ? `Week ${startWeek}` : `Weeks ${startWeek}–${endWeek}`,
        focus: phase.focus,
        activity: allKnown
          ? `Fast-track review (${knownInPhase.join(', ')} already on profile): ${phase.activity}`
          : phase.activity,
        fastTracked: allKnown,
        knownSkills: knownInPhase,
        estimatedHours: phaseHours,
        tasks,
        resources: phase.resources,
        deliverable: phase.deliverable,
      };
    });

    return {
      source: 'Smart Career Engine',
      careerId: career.id,
      targetRole: career.title,
      totalWeeks,
      weeklyHours,
      totalHours: totalWeeks * weeklyHours,
      adaptationNote:
        userSkills.length > 0
          ? `Adapted for ${weeklyHours} hrs/week over ${totalWeeks} weeks, accounting for your existing skills (${userSkills.slice(0, 5).join(', ')}).`
          : `Structured ${totalWeeks}-week beginner-friendly plan at ${weeklyHours} hrs/week.`,
      phases: generatedPhases,
    };
  }

  async function generateRoadmap(profile, targetRoleId, completedTaskIds = [], userApiKey = '') {
    const fallback = localGenerateRoadmap(profile, targetRoleId, completedTaskIds);
    try {
      const prompt = `Create an adaptive, structured learning roadmap for a student.
Target Role: ${fallback.targetRole}
Current Skills: ${(profile.skills || []).join(', ') || 'Beginner'}
Experience: ${profile.experience}
Available Time: ${fallback.weeklyHours} hours/week
Target Timeline: ${fallback.totalWeeks} weeks

Base phases to tailor and enrich:
${fallback.phases.map((p) => `- ${p.timeline}: ${p.focus} (${p.activity})`).join('\n')}

Return JSON:
{
  "adaptationNote": "1 sentence explaining how this roadmap adapts to their current skills and schedule",
  "phases": [
    {
      "focus": "Phase title",
      "activity": "Tailored 1-sentence suggested activity",
      "tasks": ["Concrete task 1", "Concrete task 2", "Concrete task 3"],
      "deliverable": "Concrete milestone deliverable"
    }
  ]
}
Keep exact count of ${fallback.phases.length} phases.`;

      const ai = await callLiveAI({
        task: 'personalized_roadmap',
        prompt,
        systemInstruction: 'Return actionable, realistic learning roadmap JSON.',
        expectJson: true,
        userApiKey,
      });

      if (ai && ai.parsed && Array.isArray(ai.parsed.phases) && ai.parsed.phases.length > 0) {
        const mergedPhases = fallback.phases.map((base, idx) => {
          const custom = ai.parsed.phases[idx];
          if (!custom) return base;
          const customTasks = Array.isArray(custom.tasks) && custom.tasks.length
            ? custom.tasks.slice(0, 4).map((label, tIdx) => {
                const id = `${fallback.careerId}-p${idx}-t${tIdx}`;
                return { id, label: String(label), completed: completedTaskIds.includes(id) };
              })
            : base.tasks;
          return {
            ...base,
            focus: custom.focus || base.focus,
            activity: custom.activity || base.activity,
            tasks: customTasks,
            deliverable: custom.deliverable || base.deliverable,
          };
        });

        return {
          ...fallback,
          source: ai.provider,
          adaptationNote: ai.parsed.adaptationNote || fallback.adaptationNote,
          phases: mergedPhases,
        };
      }
    } catch (_) {
      // Fallback
    }
    return fallback;
  }

  async function evaluateInterviewAnswer(questionObj, userAnswer, roleTitle, userApiKey = '') {
    const answerText = String(userAnswer || '').trim();
    if (!answerText) {
      return {
        score: 0,
        verdict: 'Please enter an answer to evaluate.',
        strengths: [],
        missingConcepts: questionObj.keywords,
        improvedAnswer: questionObj.sampleTip,
        source: 'Validator',
      };
    }

    try {
      const prompt = `Evaluate a student's mock interview response for a ${roleTitle} role.
Question: ${questionObj.q}
Student's Answer: ${answerText}
Key Concepts Expected: ${questionObj.keywords.join(', ')}

Return JSON:
{
  "score": 0-100,
  "verdict": "Short 1-sentence overall assessment",
  "strengths": ["1-2 things they got right"],
  "missingConcepts": ["1-3 key technical points they missed"],
  "improvedAnswer": "A concise, crisp 3-4 sentence model interview answer"
}`;
      const ai = await callLiveAI({
        task: 'interview_evaluation',
        prompt,
        systemInstruction: 'Be constructive, accurate, and encouraging. Return JSON only.',
        expectJson: true,
        userApiKey,
      });
      if (ai && ai.parsed && typeof ai.parsed.score === 'number') {
        return {
          ...ai.parsed,
          source: ai.provider,
        };
      }
    } catch (_) {
      // Fall back to keyword + depth evaluation
    }

    const lower = answerText.toLowerCase();
    const matched = (questionObj.keywords || []).filter((kw) => lower.includes(kw.toLowerCase()));
    const missing = (questionObj.keywords || []).filter((kw) => !lower.includes(kw.toLowerCase()));
    const wordCount = answerText.split(/\s+/).filter(Boolean).length;
    const kwRatio = questionObj.keywords.length ? matched.length / questionObj.keywords.length : 0.5;
    const lengthBonus = wordCount >= 35 ? 25 : wordCount >= 18 ? 15 : 6;
    const score = Math.min(96, Math.max(25, Math.round(25 + kwRatio * 50 + lengthBonus)));

    return {
      score,
      verdict:
        score >= 78
          ? 'Strong, structured explanation covering core technical concepts!'
          : score >= 55
            ? 'Good start! Adding a few missing technical terms and a concrete example will make this interview-ready.'
            : 'Too brief or missing key technical mechanisms — review the suggested concepts below.',
      strengths: matched.length
        ? [`Correctly referenced: ${matched.join(', ')}`]
        : ['Attempted to explain the concept in your own words'],
      missingConcepts: missing.slice(0, 4),
      improvedAnswer: questionObj.sampleTip,
      source: 'Smart Career Engine',
    };
  }

  async function askMentor(userMessage, context, userApiKey = '') {
    const { profile, gapAnalysis, roadmap } = context;
    try {
      const prompt = `Student Context:
- Name: ${profile.name || 'Student'}
- Education: ${profile.education}
- Target Role: ${gapAnalysis?.targetRole || profile.careerGoal}
- Readiness: ${gapAnalysis?.readinessScore || 30}%
- Current Skills: ${(profile.skills || []).join(', ')}
- Missing Priority Skills: ${(gapAnalysis?.skillsToDevelop || []).slice(0, 5).map((s) => s.name).join(', ')}
- Schedule: ${profile.weeklyHours} hrs/week over ${profile.timelineWeeks} weeks
- Current Roadmap Phases: ${(roadmap?.phases || []).map((p) => `${p.timeline}: ${p.focus}`).join('; ')}

Student asks: "${userMessage}"

Provide a concise, practical, motivating response (max 140 words) with clear bullet points tailored specifically to their profile.`;

      const ai = await callLiveAI({
        task: 'career_mentor_chat',
        prompt,
        systemInstruction: 'You are CareerCompass AI, an intelligent, encouraging career mentor for tech students.',
        expectJson: false,
        userApiKey,
      });

      if (ai && ai.parsed) {
        return { text: ai.parsed, source: ai.provider };
      }
    } catch (_) {
      // Fall back to intelligent contextual response
    }

    const msg = normalize(userMessage);
    const role = gapAnalysis?.targetRole || 'your target role';
    const topGaps = (gapAnalysis?.skillsToDevelop || []).slice(0, 3).map((s) => s.name);

    if (msg.includes('resume') || msg.includes('cv') || msg.includes('bullet')) {
      return {
        source: 'Smart Career Engine',
        text: `For **${role}**, structure your resume around impact bullets:\n• Highlight your core stack (${(profile.skills || []).slice(0, 4).join(', ') || 'Python, Git'}).\n• Quantify every project ("Built X using Y, improving Z by N%").\n• Prioritize finishing 1–2 portfolio projects from the **Projects** tab and linking live demos + clean GitHub READMEs.`,
      };
    }

    if (msg.includes('next') || msg.includes('start') || msg.includes('focus') || msg.includes('week')) {
      const firstPhase = roadmap?.phases?.[0];
      return {
        source: 'Smart Career Engine',
        text: `At **${profile.weeklyHours} hrs/week**, your highest-leverage focus right now for **${role}** is **${firstPhase ? firstPhase.focus : topGaps.join(', ')}**.\n• Priority missing skills to unlock next: ${topGaps.length ? topGaps.join(', ') : 'Advanced system design & deployment'}.\n• Suggested milestone: ${firstPhase ? firstPhase.deliverable : 'Complete 1 end-to-end portfolio project'}.`,
      };
    }

    if (msg.includes('interview') || msg.includes('prepare')) {
      return {
        source: 'Smart Career Engine',
        text: `To get interview-ready for **${role}** (currently **${gapAnalysis?.readinessScore || 30}%** ready):\n1. Practice explaining your existing projects using the STAR method.\n2. Close your top gaps in **${topGaps.join(', ') || 'core concepts'}**.\n3. Head to the **Interview Prep** tab to test yourself on role-specific questions with instant feedback.`,
      };
    }

    return {
      source: 'Smart Career Engine',
      text: `You're currently at **${gapAnalysis?.readinessScore || 30}% readiness** for **${role}**.\n• **Strongest foundation:** ${gapAnalysis?.existingSummary || (profile.skills || []).join(', ') || 'Getting started'}\n• **Top skills to build next:** ${topGaps.length ? topGaps.join(', ') : 'Portfolio & Interview polish'}\n• **Actionable tip:** Dedicate 60% of your ${profile.weeklyHours} hrs/week to hands-on building and 40% to core concepts.`,
    };
  }

  global.CareerAI = {
    computeDomainScores,
    checkServerAIStatus,
    recommendCareers,
    analyzeSkillGap,
    generateRoadmap,
    evaluateInterviewAnswer,
    askMentor,
    skillMatches,
  };
})(window);
