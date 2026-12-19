# האחות הגדולה – BigSis Frontend

React + Vite PWA (Hebrew, RTL) for the BigSis online-safety companion.
It talks to the FastAPI backend in `..\bigsis-backend`.

## 1. Run everything on Windows (one click)

Double-click **`start-bigsis.bat`**. Or right-click it → *Send to → Desktop (create shortcut)*.

The launcher:

1. Finds `main.py` in `..\bigsis-backend` or `..\bigsis-backend\vibecheck`. It starts the backend on port 8000 (`--host 0.0.0.0`) in a minimized window.
   - If a `venv` / `.venv` exists, it is used.
   - Otherwise the system Python is used if it already has the packages.
   - If not, a `.venv` is created and `requirements.txt` is installed (first run only).
2. Runs `npm install` if `node_modules` is missing. Then it starts Vite on port 5173 in a minimized window and waits until it's ready.
3. Opens the app in Edge or Chrome **App Mode** (430×860, no toolbars).

If either server is already running, it isn't started again. To stop the servers, close the minimized **BigSis Backend** and **BigSis Frontend** windows.

Requirements: Node.js 18+ and Python 3.10+.

**AI analysis needs an OpenAI key.** Put `OPENAI_API_KEY=sk-...` in `bigsis-backend\vibecheck\.env`. Without it, the backend runs in a local fallback mode that only recognises a fixed list of clear red-flag phrases. The simulator's **"הודעה חשודה"** demo messages are written to trigger that fallback.

### Manual commands

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production build in dist/
```

The backend URL comes from `.env` (`VITE_API_URL=http://localhost:8000`). You can override it in the app under **הגדרות → כתובת שרת**.

## 2. Open it on an Android phone (same Wi-Fi)

1. Start everything with `start-bigsis.bat`. The launcher window prints the phone address, e.g. `http://192.168.1.20:5173`. You can also run `ipconfig` and use the PC's IPv4 address.
2. On the phone, open that address in **Chrome**. The app automatically uses `http://<PC-IP>:8000` for the backend. If it can't connect, set the address manually under **הגדרות → כתובת שרת**.
3. If the phone can't reach the PC, allow Node.js and Python through Windows Firewall on **Private** networks. Windows usually asks the first time each one runs.
4. **Install to the home screen:** in Chrome, open the menu ⋮ → **Add to Home screen / Install app**.
   - Over plain `http://` on a LAN IP, Chrome adds a home-screen shortcut, but the service worker (offline support) is disabled. Browsers allow service workers only on `https` or `localhost`.
   - For a full PWA install while testing, open `chrome://flags/#unsafely-treat-insecure-origin-as-secure` on the phone. Add `http://<PC-IP>:5173`, then relaunch Chrome.
   - For production, serve `dist/` over HTTPS.

## Project structure

```
src/
  api/bigsisApi.js       GET /health, POST /analyze, /analyze-image, /generate-report
  services/              device layer (storage, clipboard, dialer, file download,
                         notifications, API URL, PWA) – swap for Capacitor plugins later
  context/               app data (contacts, trials, incidents), UI services (toast, authority sheet, report, chat) + hash router
  components/            ExplanationCard, FloatingBubble, PlatformPicker, ReportDocument (PDF), modals, badges…
  pages/                 Home, ContactProfile, ManualCheck, ChatSimulator, Emergency, Guide, Settings
  styles/index.css       Tailwind entry + animations
public/                  manifest.json, sw.js, icons
scripts/generate-icons.mjs   regenerates the PNG app icons (npm run icons)
scripts/record-demo.mjs      records demo/bigsis-walkthrough.mp4 + demo/sample-report.pdf (npm run demo:video)
```

## Features at a glance

- **Status bar:** shows the server connection (connected / unavailable / demo mode).
- **Demo mode** (הגדרות → מצב דמו מקומי): analysis runs on local keyword rules with no server. Useful when the backend is off.
- **Supported apps** (`src/services/platforms.js`), by popularity: WhatsApp, Instagram, TikTok, Snapchat, then (behind
  "show more") Telegram, Discord, Roblox, X, Messenger.
- **Per-app names:** each app is a toggle (all OFF for a new contact). Turning one on opens a field for the person's
  username on that app.
- **Opt-out monitoring:** onboarding lets her pick saved contacts to monitor. An unknown sender who writes first is
  monitored automatically for 3/5/7 days (הגדרות). If something is flagged, the bubble offers "add to permanent
  monitoring"; otherwise the person moves to the collapsible "נוספו אנשי קשר חדשים – האם תרצי לנטר אותם?" list on Home.
- **Alert card / bubble order:** alert title → what was said → why it was flagged → how to handle it (coping tips,
  `components/coping.js`) → actions: suggested replies (copy) → block → 105 on WhatsApp → emergency contact.
- **"התקשר לגורם מוסמך":** a sheet with 105 by phone, 105 on WhatsApp (`wa.me/972521210105`) and her emergency contacts.
- **PDF report:** A4, RTL, numbered incidents with exact date + time, title, quote, why, coping (no suggested replies).
  The quote is kept in memory only, so a report made after the app was closed shows the incident without it.
- **Chat simulator:** the alert bubble can be dragged; a ✕ appears at the bottom — drop it there to hide the bubble.
- **Emergency contacts:** up to 3, with relation, one-tap call / SMS / WhatsApp with a help message, and a copyable invite for a supporting friend.

Styling uses Tailwind CSS 3, lucide-react icons and the Heebo font (bundled locally, no Google Fonts request).

## Privacy

- `localStorage` holds only contacts (name, per-app names, status, `risk_level`, `detected_patterns`, and an incident log of time / title / why — never the message text), emergency contacts and settings.
- Chat message text is **never** stored. Simulator messages live in memory and are gone when you leave the screen.
- **הגדרות → מחיקת כל הנתונים** clears everything.

## Timeouts

- Live chat monitoring: 8 s timeout (measured server latency for risky messages is 3–5 s), **fail-open**. If the check doesn't return in time, the chat continues without an alert. The simulator marks that message "לא נבדק".
- Manual check: 10 s timeout, with a gentle Hebrew error message on failure.

## 3. Android app (real monitoring of chat apps)

A web page can't read other apps' notifications or draw over them, so the Android app is the same React UI
wrapped with **Capacitor 6**, plus a native Kotlin layer in `android/app/src/main/java/com/bigsis/app/`:

| File | What it does (characterization §) |
|---|---|
| `monitor/BigSisNotificationListener.kt` | `NotificationListenerService`: filters the 9 supported apps, skips groups, matches the sender (or puts an unknown first-time sender on trial), sends the message + last 3 as context to `POST /analyze` (4.3) |
| `monitor/MessageExtraction.kt` | Reads sender/text from `MessagingStyle` (or title/text), name normalisation + per-app names + phone matching, unknown-sender detection, RAM-only message buffer (4.2, 4.3) |
| `monitor/PhoneBook.kt` | Phone contacts for the onboarding picker and to tell saved contacts from unknown numbers (`READ_CONTACTS`) |
| `monitor/Coping.kt` | Coping tips per risk pattern + per-app blocking steps (same tables as the web) |
| `monitor/Analyzer.kt` | HTTPS call to the Render server, 7-field contract, fail-open (4.4) |
| `monitor/OverlayController.kt`, `OverlayCard.kt` | Floating bubble (drag to the bottom ✕ to hide) → card over any app: title, quote, why, coping, replies, block, 105 WhatsApp, emergency contact, add-to-monitoring, PDF (4.6–4.12) |
| `monitor/ProtectionService.kt` | Foreground service + persistent "ההגנה פעילה" notification with a "כיבוי" action (4.3, 4.14) |
| `monitor/DeviceActions.kt` | `ACTION_DIAL`, `ACTION_SENDTO`, 105 WhatsApp, opening the chat to block, clipboard, saving the PDF to Downloads/BigSis (4.8–4.12) |
| `BigSisPlugin.kt` | Bridge to the UI (`src/services/native.js`): permission status/requests, state sync, risk events, contact picker |

The UI keeps contacts and settings; it pushes a mirror to native storage (no message text). Risk found in the
background is queued as `{contactId, risk_level, title, explanation, detected_patterns, at}` (and new trials as contact
events) and merged into the contact list when the app opens.

### Build the APK

Requirements: Node 18+, JDK 17+, Android SDK (platform 34). Android Studio installs everything; set `sdk.dir` in
`android/local.properties` if you only use the command line.

```bash
npm run android:apk          # web build → cap sync → android/app/build/outputs/apk/debug/app-debug.apk
npm run android:open         # or open the project in Android Studio and press Run
```

The app talks to `https://bigsis-backend-g9kb.onrender.com` (from `.env.production`). It can be changed in
**הגדרות → כתובת שרת**.

### Installing on a phone (sideloaded APK)

1. Copy `app-debug.apk` to the phone and install it (allow "install unknown apps").
2. Go through the onboarding. On Android 13+ the system blocks **Notification access** for apps that weren't installed
   from a store ("הגדרה מוגבלת"). Open **App info → ⋮ → Allow restricted settings**, then grant it. The onboarding
   screen has a button for this.
3. Pick saved contacts in onboarding, or add someone and turn on their apps — write the name **exactly as it appears in
   notifications** (WhatsApp: the saved contact name; Instagram / TikTok…: the username).
4. **הגדרות → הצגת בועת דוגמה** shows a sample bubble, to check the overlay without a real conversation.

### Limits to know

- Android doesn't let one app block someone inside another app: "block" opens that exact chat and shows the steps.
- Snapchat and Roblox often show no message text in notifications ("sent you a chat"), so there is little to analyse.
- Only what the notification shows is analysed: long messages can be cut, and nothing is read while that chat is open on screen
  (most apps don't notify then). Group chats are skipped in phase 1.
- Some phone brands (Xiaomi, Huawei, Oppo, Samsung "deep sleep") kill background apps anyway. Besides the battery
  exemption, add BigSis to the brand's "autostart" / "never sleeping apps" list.
- `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` and the `specialUse` foreground service need justification in Google Play
  review.
