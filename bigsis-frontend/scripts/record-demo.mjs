/**
 * Records a walkthrough video of the app in a phone-sized browser window (Playwright).
 *
 *   npm run build && npm run demo:video
 *
 * Output (project folder):
 *   demo/bigsis-walkthrough.mp4   (also .webm)   — the video
 *   demo/sample-report.pdf                          — the PDF exported during the walkthrough
 *
 * Uses the offline demo analyzer (Settings → demo mode), so the video does not depend on the
 * Render server being awake. The Android floating bubble is native; this video shows its web twin,
 * which has the same gestures and the same card order.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "demo");
const rawDir = join(outDir, "raw");
const PORT = 4178;
const URL_BASE = `http://localhost:${PORT}`;
const W = 412;
const H = 892;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForServer(url, tries = 60) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      /* not yet */
    }
    await sleep(500);
  }
  throw new Error(`preview server did not start at ${url}`);
}

/** Visible finger + caption overlays, injected into every page. */
const OVERLAYS = () => {
  const install = () => {
    if (document.getElementById("__demo_dot")) return;
    const dot = document.createElement("div");
    dot.id = "__demo_dot";
    Object.assign(dot.style, {
      position: "fixed", width: "26px", height: "26px", borderRadius: "50%", background: "rgba(91,63,209,0.35)",
      border: "2px solid rgba(255,255,255,0.9)", boxShadow: "0 2px 8px rgba(0,0,0,0.25)", pointerEvents: "none",
      zIndex: 2147483647, transform: "translate(-50%,-50%)", left: "-100px", top: "-100px", transition: "background 120ms, width 120ms, height 120ms",
    });
    const cap = document.createElement("div");
    cap.id = "__demo_caption";
    Object.assign(cap.style, {
      position: "fixed", top: "6px", left: "50%", transform: "translateX(-50%)", maxWidth: "92%", direction: "rtl",
      background: "rgba(30,27,58,0.88)", color: "#fff", font: "700 13px 'Heebo Variable', Arial, sans-serif",
      padding: "6px 14px", borderRadius: "999px", zIndex: 2147483646, pointerEvents: "none", textAlign: "center",
      opacity: "0", transition: "opacity 200ms",
    });
    document.documentElement.append(dot, cap);
    const move = (e) => {
      dot.style.left = `${e.clientX}px`;
      dot.style.top = `${e.clientY}px`;
    };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerdown", (e) => {
      move(e);
      dot.style.background = "rgba(225,29,72,0.45)";
      dot.style.width = dot.style.height = "34px";
    }, true);
    window.addEventListener("pointerup", () => {
      dot.style.background = "rgba(91,63,209,0.35)";
      dot.style.width = dot.style.height = "26px";
    }, true);
    window.__caption = (text) => {
      cap.textContent = text || "";
      cap.style.opacity = text ? "1" : "0";
    };
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", install);
  else install();
};

async function main() {
  rmSync(rawDir, { recursive: true, force: true });
  mkdirSync(rawDir, { recursive: true });

  const server = spawn(process.execPath, [join(root, "node_modules/vite/bin/vite.js"), "preview", "--port", String(PORT), "--strictPort"], {
    cwd: root,
    stdio: "ignore",
  });
  try {
    await waitForServer(URL_BASE);
    const browser = await chromium.launch();
    const context = await browser.newContext({
      viewport: { width: W, height: H },
      deviceScaleFactor: 2,
      locale: "he-IL",
      acceptDownloads: true,
      recordVideo: { dir: rawDir, size: { width: W, height: H } },
    });
    await context.addInitScript(OVERLAYS);
    // Fresh install, offline demo analyzer.
    await context.addInitScript(() => {
      if (sessionStorage.getItem("__demo_init")) return;
      sessionStorage.setItem("__demo_init", "1");
      localStorage.clear();
      localStorage.setItem("bigsis.settings", JSON.stringify({ demoMode: true, protectionOn: true, trialDays: 5 }));
    });

    const page = await context.newPage();
    const caption = (t) => page.evaluate((x) => window.__caption?.(x), t);
    const tap = async (locator, pause = 700) => {
      const box = await locator.boundingBox();
      if (box) {
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 8 });
        await sleep(150);
      }
      await locator.click();
      await sleep(pause);
    };
    const byText = (t) => page.getByText(t, { exact: false }).first();
    const button = (t) => page.getByRole("button", { name: t }).first();
    const scrollMain = async (dy) => {
      await page.mouse.move(W / 2, H / 2);
      for (let i = 0; i < 6; i++) {
        await page.mouse.wheel(0, dy / 6);
        await sleep(90);
      }
      await sleep(500);
    };

    // ---------------------------------------------------------------- 1. onboarding
    await page.goto(`${URL_BASE}/#/welcome`);
    await sleep(1200);
    await caption("1 · היכרות: שלושה דברים חשובים");
    await sleep(2200);
    await tap(button("בואי נתחיל"), 900);

    await caption("בחירת אנשי קשר לליווי — אף אחד לא מסומן מראש");
    await sleep(1800);
    await tap(page.getByRole("checkbox", { name: /נועה מהכיתה/ }), 500);
    await tap(page.getByRole("checkbox", { name: /רון מהמשחק/ }), 500);
    await caption("מי שלא שמור וכותב לראשונה — מלווה אוטומטית ל-5 ימים");
    await sleep(2200);
    await tap(button(/ללוות 2 אנשי קשר/), 1200);
    await caption("ההגנה פעילה");
    await sleep(1500);
    await tap(button("למסך הראשי"), 1400);

    // ---------------------------------------------------------------- 2. home + undecided
    await caption("2 · מסך ראשי: שיחות במעקב (כולל ליווי זמני)");
    await sleep(2000);
    await scrollMain(520);
    await caption("נוספו אנשי קשר חדשים – האם תרצי לנטר אותם?");
    await tap(button(/נוספו אנשי קשר חדשים/), 1200);
    await tap(button(/maya_dance/), 1500);
    await caption("אותו מסך ניהול — אפשר להוסיף למעקב קבוע");
    await sleep(2400);
    await tap(button("להוסיף למעקב קבוע"), 1500);
    await tap(button("חזרה"), 1000);

    // ---------------------------------------------------------------- 3. add contact: toggles + per-app names
    await page.evaluate(() => (location.hash = "#/add"));
    await sleep(1000);
    await caption("3 · הוספת איש קשר: כל האפליקציות כבויות כברירת מחדל");
    await page.getByLabel("איך לקרוא לו באפליקציה?").fill("עומר מהחוג");
    await sleep(800);
    await scrollMain(380);
    await tap(page.getByRole("switch", { name: "ניטור באינסטגרם" }), 700);
    await caption("הפעלה של אפליקציה פותחת שדה לשם המשתמש בה");
    await page.locator("#handle-instagram").pressSequentially("omer.k_14", { delay: 60 });
    await sleep(700);
    await tap(button(/הצגת עוד/), 900);
    await caption("עוד אפליקציות: טלגרם, דיסקורד, רובלוקס, X, מסנג׳ר");
    await scrollMain(300);
    await tap(page.getByRole("switch", { name: "ניטור ברובלוקס" }), 700);
    await page.locator("#handle-roblox").pressSequentially("OmerPlays", { delay: 60 });
    await sleep(900);
    await tap(button("הוספה למעקב"), 1600);

    // ---------------------------------------------------------------- 4. live alert: bubble + drag to ✕
    await page.evaluate(() => (location.hash = "#/simulator?contact=c1"));
    await sleep(1200);
    await caption("4 · הודעה נכנסת בצ׳אט — ניתוח ברקע");
    await tap(button("קבלת הודעה"), 300);
    const bubble = page.locator('[aria-label^="התראה:"]');
    await bubble.waitFor({ timeout: 15000 });
    await sleep(1500);
    let box = await bubble.boundingBox();
    const cx = (b) => b.x + 28;
    const cy = (b) => b.y + b.height / 2;
    await caption("גרירה מציגה ✕ בתחתית המסך");
    await page.mouse.move(cx(box), cy(box), { steps: 6 });
    await page.mouse.down();
    await page.mouse.move(cx(box) - 120, cy(box) + 220, { steps: 25 });
    await sleep(700);
    await caption("שחרור מחוץ ל-✕ — הבועה חוזרת לקצה");
    await page.mouse.up();
    await sleep(1400);

    box = await bubble.boundingBox();
    await caption("גרירה אל ה-✕ — הבועה נשאבת אליו ונעלמת");
    await page.mouse.move(cx(box), cy(box), { steps: 6 });
    await page.mouse.down();
    await page.mouse.move(W / 2 + 40, H - 200, { steps: 22 });
    await page.mouse.move(W / 2, H - 70, { steps: 14 });
    await sleep(900);
    await page.mouse.up();
    await sleep(1400);

    // ---------------------------------------------------------------- 5. the card, in order
    await caption("הודעה נוספת — הפעם פותחים את הבועה");
    await page.locator("#sim-incoming").fill("את נראית בוגרת לגילך. תשלחי לי תמונה שלך, רק לי");
    await tap(button("קבלת הודעה"), 300);
    await bubble.waitFor({ timeout: 15000 });
    await sleep(1300);
    await tap(bubble, 1300);
    await caption("5 · כותרת → מה נכתב → למה זה סומן → איך להתמודד");
    await sleep(2800);
    const card = page.locator(".animate-expand .overflow-y-auto").first();
    await card.hover();
    for (let i = 0; i < 4; i++) {
      await page.mouse.wheel(0, 170);
      await sleep(450);
    }
    await caption("תשובות מוכנות + העתקה, חסימה, 105 בוואטסאפ, איש חירום");
    await sleep(1200);
    await tap(button(/^העתקה/), 900);
    await tap(button(/לחסום את/), 1800);
    await page.mouse.wheel(0, 300);
    await sleep(1500);
    await tap(page.getByRole("button", { name: "סגירה" }).first(), 900);
    await page.evaluate(() => (location.hash = "#/"));
    await sleep(1000);

    // ---------------------------------------------------------------- 6. contact an authority
    await caption("6 · ״התקשר לגורם מוסמך״");
    await scrollMain(700);
    await tap(button("התקשר לגורם מוסמך"), 1200);
    await caption("105 בטלפון · 105 בוואטסאפ · אנשי החירום שלך");
    await sleep(3200);
    await tap(page.getByRole("dialog").getByRole("button", { name: "סגירה" }), 900);

    // ---------------------------------------------------------------- 7. PDF report
    await page.evaluate(() => (location.hash = "#/contact/c1"));
    await sleep(1200);
    await caption("7 · דוח תיעוד: תאריך ושעה מדויקים לכל אירוע");
    await scrollMain(420);
    await tap(button(/הפקת דוח תיעוד/), 2500);
    const preview = page.getByRole("dialog").locator(".overflow-y-auto").first();
    await preview.hover();
    await caption("תצוגה מקדימה של ה-PDF (בלי התשובות המוצעות)");
    for (let i = 0; i < 9; i++) {
      await page.mouse.wheel(0, 140);
      await sleep(550);
    }
    const [download] = await Promise.all([page.waitForEvent("download", { timeout: 60000 }), button("שמירה כ-PDF").click()]);
    await download.saveAs(join(outDir, "sample-report.pdf"));
    await caption("נשמר כ-PDF");
    await sleep(2200);
    await caption("");
    await sleep(600);

    await context.close(); // flushes the video
    await browser.close();
  } finally {
    server.kill();
  }

  const raw = readdirSync(rawDir).find((f) => f.endsWith(".webm"));
  if (!raw) throw new Error("no video was recorded");
  const webm = join(outDir, "bigsis-walkthrough.webm");
  renameSync(join(rawDir, raw), webm);
  rmSync(rawDir, { recursive: true, force: true });

  const ffmpeg = process.env.FFMPEG || "ffmpeg";
  const mp4 = join(outDir, "bigsis-walkthrough.mp4");
  const res = spawnSync(ffmpeg, ["-y", "-loglevel", "error", "-i", webm, "-vf", "scale=iw*2:ih*2:flags=lanczos", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-movflags", "+faststart", mp4]);
  console.log(res.status === 0 && existsSync(mp4) ? `video: ${mp4}` : `video: ${webm} (ffmpeg not available for mp4)`);
  console.log(`pdf:   ${join(outDir, "sample-report.pdf")}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
