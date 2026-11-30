// End-to-End-Test: spielt alle vier Welten durch. Start: npm test
// ponytail: nutzt das installierte Google Chrome (channel "chrome"), kein Browser-Download nötig.
import { chromium } from "playwright";
import assert from "node:assert/strict";

const URL = new globalThis.URL("index.html", import.meta.url).href;
const SHOTS = process.env.SHOTS; // optional: Ordner für Screenshots
const browser = await chromium.launch({ channel: "chrome", args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
let failed = 0;

async function open(viewport = { width: 1280, height: 800 }, opts = {}) {
  const page = await browser.newPage({ viewport, ...opts });
  page.errors = [];
  page.on("pageerror", e => page.errors.push(e.message));
  page.on("console", m => m.type() === "error" && page.errors.push(m.text()));
  await page.goto(URL);
  await page.waitForSelector("#boot", { state: "detached", timeout: 30000 });
  return page;
}
const shot = (page, name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png` });
async function test(name, fn) {
  try { await fn(); console.log("✅", name); }
  catch (e) { failed++; console.log("❌", name, "\n  ", e.message.split("\n").slice(0, 4).join("\n   ")); }
}
const next = page => page.click(".screen:not([hidden]) .fb button");
const fb = async page => (await page.waitForSelector(".screen:not([hidden]) .fb")).textContent();

const page = await open();

await test("Startseite: 4 Kacheln, keine Fehler", async () => {
  assert.equal(await page.locator(".tile").count(), 4);
  assert.match(await page.textContent("[data-done=kiss]"), /Noch nicht gespielt/);
  await shot(page, "home");
});

await test("KISS: Ziehen, Tastatur, Buttons, Auswertung", async () => {
  await page.click("[data-go=kiss]");
  await page.waitForSelector("#kiss .round.y");
  const { width: w, height: h } = page.viewportSize();
  // Kleiner Zug darf nicht auslösen
  await page.mouse.move(w / 2, h * .4); await page.mouse.down(); await page.mouse.move(w / 2 + 40, h * .4, { steps: 5 }); await page.mouse.up();
  await page.waitForTimeout(600);
  assert.equal(await page.locator("#kiss .fb").count(), 0, "kleiner Zug hat entschieden");
  // Großer Zug nach rechts entscheidet
  await page.mouse.move(w / 2, h * .4); await page.mouse.down(); await page.mouse.move(w / 2 + 450, h * .4, { steps: 12 }); await page.mouse.up();
  let ok = 0;
  ok += (await fb(page)).startsWith("✅");
  await shot(page, "kiss-feedback");
  await next(page);
  assert.match(await page.textContent("#kiss .meta"), /Karte 2 \/ 10/);
  await page.keyboard.press("ArrowLeft");
  ok += (await fb(page)).startsWith("✅");
  await page.keyboard.press("ArrowRight"); // während Feedback: darf nichts tun
  await next(page);
  for (let i = 2; i < 10; i++) {
    await page.click("#kiss .round.y");
    ok += (await fb(page)).startsWith("✅");
    await next(page);
  }
  assert.match(await page.textContent("#kiss .end"), new RegExp(`${ok} von 10`));
  await shot(page, "kiss-end");
});

const DRY_RIGHT = ["Don't Repeat Yourself", "eine einzige, eindeutige Repräsentation haben", "In eine gemeinsame Funktion auslagern", "Eine Konstante MWST_SATZ einführen",
  "Änderungen werden an einer Stelle vergessen → Inkonsistenz", "Getrennt lassen – das ist nur zufällige Ähnlichkeit", "Erst beim dritten Vorkommen abstrahieren", "WET – Write Everything Twice"];
const dryOpts = page => page.locator("#dry .opt").allTextContents();

await test("DRY: Fata Morgana kostet Wasser, Oase erreichen", async () => {
  await page.click("[data-go=home]"); await page.click("[data-go=dry]");
  for (let step = 0; step < 8; step++) {
    await page.waitForSelector("#dry .opt:not([disabled])");
    assert.match(await page.textContent("#dry .stats"), new RegExp(`Etappe ${step + 1} / 8`));
    let opts = await dryOpts(page);
    if (step === 0) {
      await page.locator("#dry .opt").nth(opts.findIndex(o => !DRY_RIGHT.includes(o))).click();
      assert.match(await fb(page), /Fata Morgana/);
      assert.match(await page.textContent("#dry .stats"), /💧💧🫙/);
      await next(page); opts = await dryOpts(page);
    }
    await page.locator("#dry .opt").nth(opts.findIndex(o => DRY_RIGHT.includes(o))).click();
    assert.match(await fb(page), /Richtiger Weg/);
    if (step === 3) await shot(page, "dry-mid");
    await next(page);
  }
  assert.match(await page.textContent("#dry .end"), /Oase erreicht.*7 von 8/s);
  await page.waitForTimeout(2500); await shot(page, "dry-end");
});

await test("DRY: Verdursten nach 3 Fehlern", async () => {
  await page.click("#dry [data-go=dry]");
  for (let k = 0; k < 3; k++) {
    await page.waitForSelector("#dry .opt:not([disabled])");
    const opts = await dryOpts(page);
    await page.locator("#dry .opt").nth(opts.findIndex(o => !DRY_RIGHT.includes(o))).click();
    await fb(page); await next(page);
  }
  assert.match(await page.textContent("#dry .end"), /Verdurstet/);
});

const NEED = [["Aufgabe anlegen", "Aufgabe abhaken", "Aufgabe löschen", "Tests für die Kernfunktionen"],
  ["Eingabefelder Name/E-Mail/Nachricht", "E-Mail-Validierung", "Versand an Support-Adresse", "Fehlermeldung bei leeren Feldern"],
  ["Features erst bauen, wenn sie gebraucht werden", "YAGNI = You Aren't Gonna Need It", "Unnötiger Code muss trotzdem gewartet werden", "Später refactoren ist billiger als heute spekulieren"]];
const chip = (page, name) => page.locator("#yagni .chip", { hasText: name }).first();

await test("YAGNI: perfekt, überpackt, vergessen", async () => {
  await page.click("#dry [data-go=home]"); await page.click("[data-go=yagni]");
  // Runde 1: perfekt (+ einmal rein/raus togglen)
  await chip(page, "Plugin-System").click(); await chip(page, "Plugin-System").click();
  assert.equal(await chip(page, "Plugin-System").getAttribute("class"), "chip");
  for (const n of NEED[0]) await chip(page, n).click();
  assert.match(await page.textContent("#yagni .count"), /4 eingepackt/);
  await page.waitForTimeout(1200); await shot(page, "yagni-packed");
  await page.click("#yagni .close");
  assert.match(await fb(page), /Perfekt gepackt/);
  await shot(page, "yagni-perfect");
  await next(page);
  // Runde 2: ein Teil zu viel → Koffer klemmt
  for (const n of [...NEED[1], "KI-Chatbot"]) await chip(page, n).click();
  await page.click("#yagni .close");
  assert.match(await fb(page), /geht nicht zu.*7\/8/s);
  await chip(page, "Eingabefelder").click({ force: true }); // nach dem Schließen gesperrt
  assert.match(await chip(page, "Eingabefelder").getAttribute("class"), /ok/);
  await shot(page, "yagni-jam");
  await next(page);
  // Runde 3: ein Teil vergessen
  for (const n of NEED[2].slice(1)) await chip(page, n).click();
  await page.click("#yagni .close");
  assert.match(await fb(page), /1 benötigtes Teil vergessen/);
  await next(page);
  assert.match(await page.textContent("#yagni .end"), /22 von 24/);
});

const SOLID_KEY = [["User`", "S"], ["Invoice", "S"], ["PaymentService", "O"], ["Rabattarten", "O"], ["Quadrat", "L"], ["ReadOnlyList", "L"],
  ["EinfacherDrucker", "I"], ["IWorker", "I"], ["OrderService", "D"], ["FileLogger", "D"]];

await test("SOLID: falsche Säule wackelt, Tempel wird fertig", async () => {
  await page.click("#yagni [data-go=home]"); await page.click("[data-go=solid]");
  for (let i = 0; i < 10; i++) {
    await page.waitForSelector("#solid .letters button:not([disabled])");
    const q = await page.textContent("#solid .q");
    const k = SOLID_KEY.find(([s]) => q.includes(s.replace("`", "")))[1];
    if (i === 0) {
      await page.keyboard.press(k === "S" ? "d" : "s");
      assert.match(await fb(page), /Nicht/);
      assert.equal(await page.locator("#solid .letters button:not([disabled])").count(), 0);
      await next(page);
    }
    await page.click(`#solid .letters button[data-k=${k}]`);
    assert.match(await fb(page), new RegExp(`Richtig – ${k}`));
    if (i === 5) await shot(page, "solid-mid");
    await next(page);
  }
  await page.waitForSelector("#solid .end", { timeout: 5000 });
  assert.match(await page.textContent("#solid .end"), /Der Tempel steht.*9 von 10/s);
  if (SHOTS) await page.waitForTimeout(8000); await shot(page, "solid-end");
});

await test("Startseite zeigt Bestwerte", async () => {
  await page.click("#solid [data-go=home]");
  for (const g of ["kiss", "dry", "yagni", "solid"]) assert.match(await page.textContent(`[data-done=${g}]`), /Bestwert: \d+%/);
  assert.match(await page.textContent("[data-done=solid]"), /90%/);
});

await test("Startseite: Klick auf 3D-Objekt öffnet Welt", async () => {
  const { width: w, height: h } = page.viewportSize();
  await page.mouse.move(w * .38, h * .45); await page.waitForTimeout(300);
  await page.mouse.click(w * .38, h * .45); // ungefähr das Kamel
  await page.waitForSelector("#dry:not([hidden])", { timeout: 3000 });
});

await test("Keine JS-Fehler (Desktop)", async () => assert.deepEqual(page.errors, []));
await page.close(); // Software-WebGL im Hintergrund bremst sonst die nächste Seite aus

await test("Mobil: alles im Bild, kein horizontaler Überlauf", async () => {
  const m = await open({ width: 390, height: 844 }, { isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  for (const g of ["home", "kiss", "dry", "yagni", "solid"]) {
    if (g !== "home") { await m.click(".screen:not([hidden]) [data-go=home]").catch(() => {}); await m.click(`.tile[data-go=${g}]`); await m.waitForTimeout(1500); }
    const over = await m.evaluate(() => [...document.querySelectorAll(".screen:not([hidden]) *")].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1 || r.bottom > innerHeight + 1); }).map(e => e.className || e.tagName));
    assert.deepEqual(over, [], `${g}: Elemente außerhalb des Bildschirms`);
    await shot(m, `mobile-${g}`);
  }
  assert.deepEqual(m.errors, []);
});

await browser.close();
console.log(failed ? `\n${failed} Test(s) fehlgeschlagen` : "\nAlle Tests bestanden");
process.exit(failed ? 1 : 0);
