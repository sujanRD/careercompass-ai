# CareerCompass AI — AI-Powered Career Development Platform

> Built for the **UnsaidTalks AI-Powered Career Development Platform Hackathon (29 November 2026)**.

## 🎥 Live Working Demonstration Video (Mandatory)

- **Google Drive Demo Video Link:** `https://drive.google.com/file/d/13u-jPubePyv19r_UhMq03tt1OFfyacO0/view?usp=sharing` *(Set link sharing to "Anyone with the link can view" before submitting on Unstop)*
- **Live Deployed URL (Optional):** `https://sujanrd.github.io/careercompass-ai/`

---

## 💡 Problem Statement & Solution Overview

Students and fresh graduates often rely on scattered tutorials, generic roadmaps, and unstructured career advice—spending months learning without clarity on where they stand or what to do next.

**CareerCompass AI** is an intelligent career companion that guides students from career confusion to an industry-ready portfolio through a unified, adaptive workflow:

1. **User Onboarding & Student Profile:** Captures education, experience level, current skills, interests, career goal (or *"Not sure"*), weekly study hours, and target timeline—plus 1-click Demo Presets matching all hackathon scenarios.
2. **AI Career Path Discovery:** Ranks technology career paths (`AI/ML Engineer`, `Data Scientist`, `Full Stack Developer`, `Frontend Engineer`, `Backend Engineer`, `Cloud & DevOps Engineer`, `Cybersecurity Analyst`) with match scores, personalized reasoning, recommended skills, next steps, and starter actions.
3. **Interactive Skill Assessment:** Technical diagnostic quiz across 8 core domains with instant explanations that automatically verifies skills and recalibrates the student's Readiness Score.
4. **AI-Powered Skill Gap Analysis:** Compares the student's current profile against target role benchmarks, separating **Existing Strengths** from **Priority Gaps (P0/P1/P2)** with an 8-domain **SVG Skill Radar Chart**.
5. **Personalised Adaptive Learning Roadmap:** Generates week-by-week phases scaled to the student's `hours/week` and `target weeks`, fast-tracks already-known skills, includes checkable milestones + curated resources, and exports to Markdown (`.md`).
6. **Practical Portfolio Projects:** Recommends Beginner, Intermediate, and Advanced projects with implementation checklists, status tracking, GitHub link saving, and 1-click **Starter README.md** generation.
7. **Progress Tracking & Adaptability:** Tracks readiness %, completed tasks, study hours logged, and dynamically adapts recommendations as skills and milestones are completed.
8. **Interview & Resume Preparation + AI Career Mentor:** Includes an AI Mock Interview Answer Evaluator, ATS Resume Bullet Generator, and a context-aware AI Career Mentor chat drawer.

---

## 🤖 AI Tools, APIs, Models & Technologies Used

- **Frontend:** HTML5, CSS3 (Custom Theme + Dark Mode), Vanilla ES6+ JavaScript, Pure SVG Data Visualizations (Readiness Ring & 8-Domain Skill Radar)
- **Backend / Serverless AI Proxy:** Vercel Serverless Function ([`api/ai.js`](api/ai.js))
- **AI Models & APIs (Dual-Mode Hybrid Architecture):**
  - **Google Gemini API (`gemini-2.5-flash`)** — Used for personalized career recommendations, skill gap diagnosis, adaptive roadmap generation, mock interview answer evaluation, and contextual AI mentor chat (via `GEMINI_API_KEY` on Vercel or optional user BYOK in AI Settings).
  - **OpenAI-Compatible API (`gpt-4o-mini` / Groq / OpenRouter)** — Supported via optional `OPENAI_API_KEY` environment variable in [`api/ai.js`](api/ai.js).
  - **Smart Local Career Intelligence Engine (`js/aiEngine.js`)** — Deterministic + heuristic fallback engine so 100% of features work reliably even offline or without API keys configured.
- **Persistence:** Browser `localStorage` with JSON profile export and Markdown roadmap export.

---

## 📁 Project Structure

```text
careercompass-ai/
├── index.html          # Main application shell & navigation
├── css/
│   └── styles.css      # Responsive UI theme, dark mode, cards, modals
├── js/
│   ├── data.js         # Career benchmarks, presets & diagnostic question bank
│   ├── aiEngine.js     # Dual-mode AI engine (Gemini / OpenAI / Smart Local fallback)
│   ├── charts.js       # Pure SVG Readiness Ring & 8-Domain Skill Radar
│   └── app.js          # Application state, interactive views & Mentor drawer
├── api/
│   └── ai.js           # Vercel serverless function for secure AI API calls
├── vercel.json         # Vercel deployment configuration
├── package.json        # Optional local static serve script
├── .env.example        # Environment variable template
└── README.md           # Documentation & setup instructions
```

---

## 🚀 Setup & Deployment Instructions

### Option 1: Deploy to Vercel (Recommended — Enables Live Server-Side Gemini AI)
1. Push this repository to a **public** GitHub repository.
2. Go to [vercel.com](https://vercel.com), click **Add New Project**, and import your GitHub repository.
3. Under **Environment Variables**, add:
   - `GEMINI_API_KEY` = your free key from [Google AI Studio](https://aistudio.google.com/apikey) *(optional — the app also runs smoothly using the built-in Smart Career Engine without any key)*.
4. Click **Deploy**. Your platform will be live in seconds!

### Option 2: Deploy to GitHub Pages (100% Free Static Hosting)
1. Push all files to a **public** GitHub repository.
2. Open **Settings → Pages** in your repository.
3. Under **Source**, choose **Deploy from a branch** → `main` → `/ (root)` and click **Save**.
4. Open the published GitHub Pages URL. Users can optionally click the top-right **AI Engine** pill to paste a Gemini API key locally, or use the built-in Smart Career Engine immediately.

### Option 3: Run Locally
- **Zero-install:** Simply double-click `index.html` to open it in Chrome, Edge, or Firefox!
- **Or with any local server:**
  ```bash
  npx serve . -l 3000
  # or
  python -m http.server 3000
  ```
  Then open `http://localhost:3000`.

---

## ✅ Hackathon Submission Checklist (Unstop)
- [ ] GitHub repository visibility is set to **Public**
- [ ] Live project demo screen recording uploaded to **Google Drive** (anyone with link can view) and linked at the top of this `README.md`
- [ ] Public GitHub repository link submitted on the Unstop portal
