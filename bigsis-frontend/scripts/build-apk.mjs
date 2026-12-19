/**
 * Runs the Gradle wrapper by its explicit path (works on Windows even when cmd.exe is set not to
 * search the current folder, and on macOS / Linux).
 */
import { execFileSync, execSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const android = join(resolve(dirname(fileURLToPath(import.meta.url)), ".."), "android");
const win = process.platform === "win32";
const wrapper = join(android, win ? "gradlew.bat" : "gradlew");
// .bat files need a shell on Windows; quote the path in case the project folder has spaces.
if (win) execSync(`"${wrapper}" assembleDebug`, { cwd: android, stdio: "inherit" });
else execFileSync(wrapper, ["assembleDebug"], { cwd: android, stdio: "inherit" });
console.log(`\nAPK: ${join(android, "app", "build", "outputs", "apk", "debug", "app-debug.apk")}`);
