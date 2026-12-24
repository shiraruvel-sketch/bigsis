# BigSis 🛡️

**Real-time, privacy-first chat safety companion for teenage girls.**  
Built during the **QueenB × AppsFlyer Hackathon**.

## The Problem
Reports of online harm to youth in Israel (105 Hotline) surged by 70% to over 16,000 cases in the past year. Traditional parental-control apps rely on blocking, keyword filtering, and reporting to parents — solutions teens distrust, bypass, and rate poorly.

## Our Solution
**BigSis** flips the model from surveillance to empowerment. Instead of monitoring every chat and reporting to parents, it acts like an older sister sitting quietly on the teen's side:
- **Smart, Selective Monitoring:** Only *new* contacts are monitored automatically for 3–5 days, after which the user chooses whether to mark them as safe or continue monitoring.
- **Context-Aware AI:** Runs on Android over messaging apps (WhatsApp, Instagram, TikTok, etc.) and detects manipulation patterns and context — not just banned keywords.
- **Discreet, Actionable Support:** Displays a subtle risk-colored floating bubble. Tapping it explains what looks suspicious in plain language, offers ready-to-copy exit replies, and lets the user export a local PDF report or reach out to Hotline 105 / a trusted contact — only if she chooses to.
- **Privacy by Design:** Stateless backend with zero cloud database and zero message storage. Messages are analyzed in real time and discarded.

## Tech Stack
- **Android / Mobile:** Kotlin (`NotificationListener`, `AccessibilityService`, native overlay), Capacitor
- **Frontend:** React, Vite, Tailwind CSS
- **Backend:** Python, FastAPI (Stateless API)
- **AI:** OpenAI (`gpt-4o-mini`) with custom Hebrew manipulation-detection prompts

## In Progress / Roadmap
- **Local Conversation Memory (`PR #1` – `feat/local-conversation-summary`):** On-device sandboxed profile summaries to detect gradual manipulation and factual contradictions over time without storing raw messages on the server.
- School pilot with interactive safety learning module, voice & group chat support, iOS expansion, and on-device offline inference.

## Team
- **Efrat Gvirtz** ([@EFRAT537](https://github.com/EFRAT537)) – Product & research, AI prompt engineering, local conversation memory module (`PR #1`)
- **Shira Ruvel** ([@shiraruvel-sketch](https://github.com/shiraruvel-sketch)) – Backend Development (Python, FastAPI), System Architecture & Fail-Open App Integration
- **May Raz**
- **Sivan Yosupov** ([@sivan-yosupov](https://github.com/sivan-yosupov)) – Frontend Development, Product, Specification & UI/UX Design
- **Racheli Himmelman**
- **Mentor:** Ori Itzhaki
