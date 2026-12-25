const { test, expect } = require("@playwright/test");

function todayValue() {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0")
  ].join("-");
}

function addDaysValue(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")
  ].join("-");
}

test.beforeEach(async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: "domcontentloaded" });
});

// The top strip is the wallpaper control now, so sections open from the
// desktop shortcuts. Very short landscape windows hide that row; the dock is
// the last fallback.
async function openSurface(page, { tab, windowName, label }) {
  const surfaceTab = page.getByRole("tab", { name: tab });
  if (await surfaceTab.isVisible()) {
    await surfaceTab.click();
    return;
  }
  const icon = page.getByRole("button", { name: `Open ${label}` });
  if (await icon.isVisible()) {
    await icon.click();
    return;
  }
  await page.locator(`.taskbar-item[data-taskbar-window="${windowName}"]`).click();
}

async function openNotesSurface(page) {
  await openSurface(page, { tab: "Notes", windowName: "notes", label: "Notes" });
}

async function openPlannerSurface(page) {
  await openSurface(page, { tab: "Planner", windowName: "planner", label: "Planner" });
}

async function openReadmeSurface(page) {
  await openSurface(page, { tab: "README.txt", windowName: "readme", label: "README" });
}

// Desktop and tablet show the view switch in the sidebar; collapsed layouts
// use the segmented control in the header. Exactly one is displayed at a time.
function viewSwitch(page, view) {
  return page.locator(
    `.side-row[data-view="${view}"]:visible, .planner-view-tab[data-view="${view}"]:visible`
  );
}

async function openPlannerView(page, view) {
  await viewSwitch(page, view).click();
}

async function openCalendarView(page, mode = "month") {
  await openPlannerView(page, mode);
}

async function openTodayView(page) {
  await openPlannerView(page, "today");
}

test("planner UI fits the viewport", async ({ page }) => {
  await expect(page.getByRole("button", { name: "Open Planner" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Open Notes" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Open README" })).toBeVisible();
  await expect(page.getByLabel("Planner app")).toBeHidden();

  await page.getByRole("button", { name: "Open Planner" }).click();
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  // Only one view switch is on screen: the header control appears where the
  // sidebar is collapsed, never next to it.
  if (await page.locator(".planner-sidebar").isVisible()) {
    await expect(page.locator(".planner-view-tabs")).toBeHidden();
  } else {
    await expect(page.locator(".planner-view-tabs")).toBeVisible();
  }
  await expect(viewSwitch(page, "today")).toBeVisible();
  await expect(viewSwitch(page, "week")).toBeVisible();
  await expect(viewSwitch(page, "month")).toBeVisible();
  await expect(page.locator("#task-quick-input")).toBeVisible();
  await expect(page.getByPlaceholder("Add a task", { exact: true })).toBeHidden();
  await page.locator("#task-quick-input").fill("Plan the week");
  await page.locator("#task-quick-input").press("Control+Enter");
  await expect(page.getByPlaceholder("Add a task", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancel" })).toBeVisible();
  await expect(page.getByPlaceholder("Add a task for today")).toHaveCount(0);
  await expect(page.getByLabel("Focus timer", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Export today's tasks and events to calendar" })).toBeVisible();

  const horizontalOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  expect(horizontalOverflow).toBe(false);
});

test("wallpaper can be changed from the top strip and is remembered", async ({ page }) => {
  const toggle = page.getByRole("button", { name: "Change wallpaper" });
  const menu = page.getByRole("dialog", { name: "Choose a wallpaper" });
  // Phones and portrait tablets get the dedicated portrait crop, so the
  // expected file depends on the project's viewport.
  const portrait = await page.evaluate(() => matchMedia("(max-width: 900px) and (orientation: portrait)").matches);
  const wallpaperFile = name => name === "sky"
    ? (portrait ? "assets/wallpapers/sky-portrait.avif" : "bg-2.jpg")
    : `assets/wallpapers/${name}-${portrait ? "portrait" : "wide"}.avif`;
  await expect(toggle).toBeVisible();
  await expect(menu).toBeHidden();

  // The control sits in the center slot the section tabs used to occupy.
  const bar = await page.locator(".menu-bar").boundingBox();
  const button = await toggle.boundingBox();
  const center = button.x + button.width / 2;
  expect(center).toBeGreaterThan(bar.x + bar.width * 0.4);
  expect(center).toBeLessThan(bar.x + bar.width * 0.6);

  await toggle.click();
  await expect(menu).toBeVisible();
  await expect(page.getByRole("radio", { name: "Sky" })).toHaveAttribute("aria-checked", "true");
  await expect(page.locator(".wallpaper-badge")).toHaveText("Default");

  // The choices are real photo files, not gradient placeholders.
  for (const name of ["Clouds", "Alpine", "Forest", "Coast", "Night", "Desert"]) {
    await expect(page.getByRole("radio", { name })).toBeVisible();
  }

  await page.getByRole("radio", { name: "Alpine" }).click();
  await expect(menu).toBeHidden();
  await expect(page.locator("body")).toHaveAttribute("data-wallpaper", "alpine");
  expect(await page.evaluate(() => localStorage.getItem("random_notes_wallpaper_v1"))).toBe("alpine");
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundImage)).toContain(wallpaperFile("alpine"));

  // The preference survives a reload, and the picker shows the saved choice.
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.locator("body")).toHaveAttribute("data-wallpaper", "alpine");
  await toggle.click();
  await expect(page.getByRole("radio", { name: "Alpine" })).toHaveAttribute("aria-checked", "true");

  // Arrow keys move through the photos and apply them as they go.
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Forest" })).toBeFocused();
  await expect(page.locator("body")).toHaveAttribute("data-wallpaper", "forest");

  // Escape closes the picker and returns focus to the control.
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(toggle).toBeFocused();

  // Sky clears the override so the original painted wallpaper comes back.
  await toggle.click();
  await page.getByRole("radio", { name: "Sky" }).click();
  expect(await page.evaluate(() => document.body.getAttribute("data-wallpaper"))).toBeNull();
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundImage)).toContain(wallpaperFile("sky"));

  // The explicit reset works from the keyboard: Tab from the selected photo
  // reaches Reset without closing the picker, and Enter applies it.
  await toggle.click();
  await page.getByRole("radio", { name: "Desert" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-wallpaper", "desert");
  await toggle.click();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Reset to default" })).toBeFocused();
  await expect(menu).toBeVisible();
  await page.keyboard.press("Enter");
  expect(await page.evaluate(() => document.body.getAttribute("data-wallpaper"))).toBeNull();
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundImage)).toContain(wallpaperFile("sky"));
  expect(await page.evaluate(() => localStorage.getItem("random_notes_wallpaper_v1"))).toBe("sky");

  // Tabbing past the last stop closes the picker instead of trapping focus.
  await toggle.click();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(menu).toBeHidden();
  await expect(toggle).toBeFocused();

  // Shift+Tab mirrors that: Reset steps back to the selected photo, and the
  // photo steps back out to the control.
  await toggle.click();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(page.getByRole("radio", { name: "Sky" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(menu).toBeHidden();
  await expect(toggle).toBeFocused();

  // The cloud photo from the previous build is still available as its own
  // choice rather than being lost.
  await toggle.click();
  await page.getByRole("radio", { name: "Clouds" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-wallpaper", "clouds");
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundImage)).toContain(wallpaperFile("clouds"));
});

test("wallpaper arrow previews commit once when the picker closes", async ({ page }) => {
  await page.reload({ waitUntil: "domcontentloaded" });
  const toggle = page.getByRole("button", { name: "Change wallpaper" });
  const menu = page.getByRole("dialog", { name: "Choose a wallpaper" });
  const themeColor = () => page.locator('meta[name="theme-color"]').getAttribute("content");
  const writes = () => page.evaluate(() => window.__wallpaperWrites);

  // Count storage writes after load, without changing the starting choice.
  await page.evaluate(() => {
    window.__wallpaperWrites = [];
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "random_notes_wallpaper_v1") window.__wallpaperWrites.push(value);
      return original.call(this, key, value);
    };
  });
  const initialTheme = await themeColor();

  await toggle.focus();
  await page.keyboard.press("ArrowDown");
  await expect(menu).toBeVisible();
  await expect(page.getByRole("radio", { name: "Sky" })).toBeFocused();

  // Arrows, End, and Home repaint the desktop and move the radio selection,
  // but neither write storage nor retint the browser until the picker closes.
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("body")).toHaveAttribute("data-wallpaper", "alpine");
  await expect(page.getByRole("radio", { name: "Alpine" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("radio", { name: "Sky" })).toHaveAttribute("aria-checked", "false");
  expect(await writes()).toEqual([]);
  expect(await themeColor()).toBe(initialTheme);

  await page.keyboard.press("End");
  await expect(page.getByRole("radio", { name: "Clouds" })).toBeFocused();
  await expect(page.getByRole("radio", { name: "Clouds" })).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("body")).toHaveAttribute("data-wallpaper", "clouds");
  await page.keyboard.press("Home");
  await expect(page.getByRole("radio", { name: "Sky" })).toBeFocused();
  await expect(page.locator("body")).not.toHaveAttribute("data-wallpaper", /.+/);
  expect(await writes()).toEqual([]);
  expect(await themeColor()).toBe(initialTheme);

  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(toggle).toBeFocused();
  await expect.poll(writes).toEqual(["alpine"]);
  expect(await page.evaluate(() => localStorage.getItem("random_notes_wallpaper_v1"))).toBe("alpine");
  expect(await themeColor()).toBe("#8ea4bd");
  await expect(page.locator("#sr-status")).toHaveText("Alpine wallpaper applied.");

  // Closing without moving through the photos does not rewrite anything.
  await toggle.click();
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  expect(await writes()).toEqual(["alpine"]);

  // Choosing a photo commits on the click and closes; choosing it again later
  // closes without a redundant write.
  await toggle.click();
  await page.getByRole("radio", { name: "Coast" }).click();
  await expect(menu).toBeHidden();
  await expect.poll(writes).toEqual(["alpine", "coast"]);
  expect(await themeColor()).toBe("#8fc4cf");

  await toggle.click();
  await page.getByRole("radio", { name: "Coast" }).click();
  await expect(menu).toBeHidden();
  expect(await writes()).toEqual(["alpine", "coast"]);

  // Reset commits Sky exactly once.
  await toggle.click();
  await page.getByRole("button", { name: "Reset to default" }).click();
  await expect(menu).toBeHidden();
  await expect.poll(writes).toEqual(["alpine", "coast", "sky"]);
  expect(await themeColor()).toBe("#c9b7c9");
});

test("portrait screens use art-directed wallpaper crops", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const portrait = await page.evaluate(() => matchMedia("(max-width: 900px) and (orientation: portrait)").matches);
  test.skip(!portrait, "wide or landscape screens use the wide originals");

  for (const name of ["sky", "clouds", "alpine", "forest", "coast", "night", "desert"]) {
    await page.evaluate(wallpaper => {
      if (wallpaper === "sky") document.body.removeAttribute("data-wallpaper");
      else document.body.setAttribute("data-wallpaper", wallpaper);
    }, name);

    const source = await page.evaluate(() => {
      const match = getComputedStyle(document.body).backgroundImage.match(/url\("([^"]*portrait\.avif)"\)/);
      return match ? match[1] : "";
    });
    expect(source).toContain(`${name}-portrait.avif`);

    // Check the file really decodes, not just that the CSS names it.
    const size = await page.evaluate(src => new Promise((resolve, reject) => {
      const probe = new Image();
      probe.onload = () => resolve([probe.naturalWidth, probe.naturalHeight]);
      probe.onerror = () => reject(new Error(`Could not load ${src}`));
      probe.src = src;
    }), source);
    expect(size[0]).toBeGreaterThan(0);
    expect(size[1]).toBeGreaterThan(size[0]);
  }
});

test("offline shell precache stays lightweight and complete", async ({ page }) => {
  const fs = require("fs");
  const path = require("path");
  const source = fs.readFileSync(path.join(__dirname, "..", "sw.js"), "utf8");
  const block = source.match(/const SHELL_ASSETS = \[([\s\S]*?)\];/);
  expect(block).not.toBeNull();
  const assets = [...block[1].matchAll(/"\.\/([^"]+)"/g)].map(match => match[1]);
  expect(assets.length).toBeGreaterThan(0);

  let total = 0;
  for (const asset of assets) {
    const response = await page.request.get(`/${asset}`);
    expect(response.ok(), asset).toBe(true);
    total += (await response.body()).length;
  }

  // Guard against wallpapers creeping back up to multi-megabyte 4K files:
  // wide copies stay at 2560px, portrait crops at 1200px and thumbs at 320px.
  expect(total).toBeLessThan(2.5 * 1024 * 1024);
});

test("wallpaper picker compacts into a bottom sheet on short screens", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 500 });
  await page.goto("/", { waitUntil: "domcontentloaded" });

  const toggle = page.getByRole("button", { name: "Change wallpaper" });
  const menu = page.getByRole("dialog", { name: "Choose a wallpaper" });
  await toggle.click();
  await expect(menu).toBeVisible();
  // Let the 150ms sheet settle before measuring its resting geometry.
  await menu.evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)));

  const box = await menu.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(-0.5);
  expect(box.x + box.width).toBeLessThanOrEqual(390.5);
  expect(box.y + box.height).toBeLessThanOrEqual(500.5);
  // Docked to the bottom edge, shorter than the full four-row panel.
  expect(500 - (box.y + box.height)).toBeLessThan(1.5);
  expect(box.height).toBeLessThan(340);
  expect(box.y).toBeGreaterThan(120);

  // All seven photos remain reachable, including the last full-width tile.
  await expect(page.getByRole("radio")).toHaveCount(7);
  const clouds = page.getByRole("radio", { name: "Clouds" });
  await expect(clouds).toBeVisible();
  const cloudsBox = await clouds.boundingBox();
  expect(cloudsBox.y + cloudsBox.height).toBeLessThanOrEqual(box.y + box.height + 0.5);

  const columns = await page.locator(".wallpaper-grid").evaluate(element =>
    getComputedStyle(element).gridTemplateColumns.split(" ").length
  );
  expect(columns).toBe(3);

  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
});

test("focused wallpaper photo draws a two-tone ring", async ({ page }) => {
  const toggle = page.getByRole("button", { name: "Change wallpaper" });
  const menu = page.getByRole("dialog", { name: "Choose a wallpaper" });
  await toggle.focus();
  await page.keyboard.press("ArrowDown");
  await expect(menu).toBeVisible();
  await expect(page.getByRole("radio", { name: "Sky" })).toBeFocused();

  const ring = await page.getByRole("radio", { name: "Sky" }).evaluate(button => ({
    outline: getComputedStyle(button).outlineStyle,
    shadow: getComputedStyle(button.querySelector(".wallpaper-swatch")).boxShadow
  }));
  expect(ring.outline).toBe("none");
  // White inner ring against the photo, then the accent ring outside it.
  expect(ring.shadow).toContain("rgb(255, 255, 255) 0px 0px 0px 2px");
  expect(ring.shadow).toContain("rgb(109, 107, 198) 0px 0px 0px 4px");
  expect(ring.shadow.indexOf("rgb(255, 255, 255)")).toBeLessThan(ring.shadow.indexOf("rgb(109, 107, 198)"));
});

test("short landscape screens keep a compact anchored wallpaper grid", async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto("/", { waitUntil: "domcontentloaded" });

  const toggle = page.getByRole("button", { name: "Change wallpaper" });
  const menu = page.getByRole("dialog", { name: "Choose a wallpaper" });
  await toggle.click();
  await expect(menu).toBeVisible();
  await menu.evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)));

  const box = await menu.boundingBox();
  const dock = await page.locator(".taskbar").boundingBox();
  expect(box.y + box.height).toBeLessThanOrEqual(390.5);
  expect(box.y + box.height).toBeLessThan(dock.y);
  expect(box.height).toBeLessThan(240);

  const columns = await page.locator(".wallpaper-grid").evaluate(element =>
    getComputedStyle(element).gridTemplateColumns.split(" ").length
  );
  expect(columns).toBe(4);
  await expect(page.getByRole("radio", { name: "Clouds" })).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
});

test("phone shell stays compact and the week strip opens on today", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => {
    const today = new Date();
    const key = [
      today.getFullYear(),
      String(today.getMonth() + 1).padStart(2, "0"),
      String(today.getDate()).padStart(2, "0")
    ].join("-");
    const tasks = Array.from({ length: 8 }, (_, index) => ({
      id: `phone-${index}`,
      type: "task",
      title: `Phone task ${index + 1}`,
      body: "",
      dueDate: key,
      done: false,
      focusedMin: 0,
      createdAt: Date.now() - index,
      updatedAt: Date.now() - index
    }));
    localStorage.setItem("random_notes_v1", JSON.stringify(tasks));
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);

  // The three desktop shortcuts collapse to icon-sized buttons and the brand
  // text steps aside for the wallpaper control.
  const icons = page.locator(".desktop-icons .desktop-icon");
  await expect(icons).toHaveCount(3);
  const iconBox = await icons.first().boundingBox();
  expect(iconBox.width).toBeLessThanOrEqual(48);
  await expect(page.locator(".menu-brand-name")).toBeHidden();

  const shell = await page.evaluate(() => {
    const win = document.querySelector(".app-window.active-surface");
    const dock = document.querySelector(".taskbar");
    return {
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
      windowBottom: win.getBoundingClientRect().bottom,
      dockTop: dock.getBoundingClientRect().top
    };
  });
  expect(shell.overflowX).toBe(false);
  // The whole window, status line included, sits above the dock.
  expect(shell.windowBottom).toBeLessThanOrEqual(shell.dockTop + 1);

  await openCalendarView(page, "week");
  const strip = page.locator(".calendar-view.is-week");
  await expect(strip).toBeVisible();
  const layout = await page.evaluate(() => {
    const view = document.querySelector(".calendar-view.is-week");
    const week = document.querySelector(".calendar-week");
    const today = document.querySelector(".calendar-week-col.is-today");
    const viewRect = view.getBoundingClientRect();
    const todayRect = today.getBoundingClientRect();
    return {
      display: getComputedStyle(week).display,
      snap: getComputedStyle(view).scrollSnapType,
      scrollable: view.scrollWidth > view.clientWidth + 1,
      todayInView: todayRect.left < viewRect.right && todayRect.right > viewRect.left
    };
  });
  expect(layout.display).toBe("flex");
  expect(layout.snap).toContain("x");
  expect(layout.scrollable).toBe(true);
  expect(layout.todayInView).toBe(true);
});

test("focus starts from the idle dock and the sidebar has no Focus row", async ({ page }) => {
  await openPlannerSurface(page);
  const dock = page.locator("#focus-dock");
  const desk = page.locator("#focus-desk");

  // The sidebar no longer carries the timer; the dock is the entry at every width.
  await expect(page.locator("#focus-row")).toHaveCount(0);
  await expect(page.locator(".planner-sidebar").getByRole("button", { name: "Focus" })).toHaveCount(0);

  // No task, no minutes: an inert timer would only add chrome anywhere.
  await expect(dock).toBeHidden();

  await page.locator("#task-quick-input").fill("Draft Q4 report");
  await page.locator("#task-quick-input").press("Enter");
  await page.locator("#task-quick-input").fill("Reply to Anita about the deck");
  await page.locator("#task-quick-input").press("Enter");

  // Once a task exists the idle dock is the visible way into the desk.
  await expect(dock).toBeVisible();
  await page.locator("#focus-start").click();

  // The desk returns: task choice, sprint length, then an explicit start.
  await expect(desk).toBeVisible();
  await expect(desk.locator(".focus-desk-task")).toHaveCount(2);
  await desk.getByRole("button", { name: /Reply to Anita about the deck/ }).click();
  await expect(desk.locator('[data-focus-task][aria-pressed="true"]')).toContainText("Reply to Anita about the deck");

  await desk.locator('[data-focus-min="15"]').click();
  await expect(page.locator("#focus-desk-note")).toHaveText("15 min focus · 5 min break");
  await page.locator("#focus-desk-start").click();

  await expect(desk).toBeHidden();
  await expect(page.locator("#focus-phase")).toHaveText("Focus");
  await expect(page.locator("#focus-task")).toContainText("Reply to Anita about the deck");
  await expect(page.locator("#focus-time")).toHaveText("15:00");
  await expect(dock).toBeVisible();
  await expect(dock).not.toHaveClass(/is-idle/);
  await expect(page.locator("#focus-pill")).toBeVisible();
  await expect(page.locator("#focus-pill-time")).toHaveText(/^\d{2}:\d{2}$/);
  await expect(page.locator("#focus-pill-label")).toHaveText("Reply to Anita about the deck");
});

test("the focus desk is dismissible without starting anything", async ({ page }) => {
  await page.evaluate(() => {
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { id: "focus-a", type: "task", title: "Draft Q4 report", body: "", dueDate: "", done: false, focusedMin: 0, createdAt: Date.now(), updatedAt: Date.now() }
    ]));
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);

  const desk = page.locator("#focus-desk");
  const start = page.locator("#focus-start");
  const pill = page.locator("#focus-pill");

  await start.click();
  await expect(desk).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(desk).toBeHidden();
  await expect(start).toBeFocused();

  // The idle Focus pill in the Planner title bar opens the same desk, and
  // Escape returns focus to it.
  await expect(pill).toBeVisible();
  await expect(pill).toHaveAttribute("aria-label", "Start a focus sprint");
  await pill.click();
  await expect(desk).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(desk).toBeHidden();
  await expect(pill).toBeFocused();

  await start.click();
  await expect(desk).toBeVisible();
  await page.locator("#view-title").click();
  await expect(desk).toBeHidden();

  // Nothing started behind the panel: the pill is still the idle "Focus".
  await expect(pill).toBeVisible();
  await expect(pill).toHaveClass(/is-idle/);
  await expect(page.locator("#focus-pill-label")).toHaveText("Focus");
  await expect(page.locator("#focus-phase")).toHaveText("Ready");
});

test("focus starts from a task and never starts on its own", async ({ page }) => {
  const today = todayValue();
  await page.evaluate(today => {
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { id: "focus-a", type: "task", title: "Draft Q4 report", body: "", dueDate: today, done: false, focusedMin: 0, createdAt: Date.now(), updatedAt: Date.now() },
      { id: "focus-b", type: "task", title: "Reply to Anita about the deck", body: "", dueDate: today, done: false, focusedMin: 0, createdAt: Date.now() - 1, updatedAt: Date.now() - 1 },
      { id: "focus-c", type: "task", title: "Book studio B", body: "", dueDate: today, done: false, focusedMin: 0, createdAt: Date.now() - 2, updatedAt: Date.now() - 2 }
    ]));
  }, today);
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);

  const dock = page.locator("#focus-dock");
  const start = page.locator("#focus-start");
  const pill = page.locator("#focus-pill");
  const cardA = page.locator("#task-list .task-card", { hasText: "Draft Q4 report" });
  const cardB = page.locator("#task-list .task-card", { hasText: "Reply to Anita about the deck" });

  // The idle dock is the entry on every viewport, ready with the first task.
  await expect(dock).toBeVisible();
  // Nothing starts by itself: the dock just names the agenda's first open task.
  await expect(start).toBeEnabled();
  await expect(page.locator("#focus-task")).toContainText("Up next: Draft Q4 report");
  await expect(page.locator("#focus-phase")).toHaveText("Ready");
  await expect(pill).toBeVisible();
  await expect(pill).toHaveClass(/is-idle/);
  await expect(page.locator("#focus-pill-label")).toHaveText("Focus");
  await expect(page.locator(".focus-queue")).toHaveCount(0);

  // A card action starts that specific task, not the up-next one.
  await cardB.getByRole("button", { name: "Start focus on Reply to Anita about the deck" }).click();
  await expect(page.locator("#focus-phase")).toHaveText("Focus");
  await expect(page.locator("#focus-task")).toContainText("Reply to Anita about the deck");
  await expect(page.locator("#focus-pause")).toBeVisible();
  await expect(page.locator("#focus-pause")).toHaveText("Pause");
  await expect(pill).toBeVisible();
  await expect(page.locator("#focus-pill-label")).toHaveText("Reply to Anita about the deck");
  await expect(page.locator("#focus-pill-time")).toHaveText(/^\d{2}:\d{2}$/);
  await expect(cardA.getByRole("button", { name: "Switch focus to Draft Q4 report" })).toBeVisible();

  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("random_notes_focus_v1")));
  expect(stored).not.toHaveProperty("queue");

  await page.locator("#focus-pause").click();
  await expect(page.locator("#focus-pause")).toHaveText("Resume");
  await expect(pill).toBeVisible();
  await expect(page.locator("#focus-pill-label")).toHaveText("Reply to Anita about the deck");
  await page.locator("#focus-pause").click();
  await expect(page.locator("#focus-pause")).toHaveText("Pause");

  await openPlannerView(page, "week");
  await expect(dock).toBeHidden();
  await expect(pill).toBeVisible();

  await openTodayView(page);
  await expect(dock).toBeVisible();
  // Leaving a session is the offer's Done: finish the sprint, then decline the
  // break. There is deliberately no separate End button in the dock.
  await page.locator("#focus-finish").click();
  await expect(page.locator("#focus-offer")).toBeVisible();
  await page.locator("#focus-offer-done").click();
  await expect(page.locator("#focus-phase")).toHaveText("Ready");
  await expect(dock).toBeVisible();
  await expect(pill).toBeVisible();
  await expect(pill).toHaveClass(/is-idle/);
  await expect(pill).toHaveAttribute("aria-label", "Start a focus sprint");
  await expect(page.locator("#focus-pill-label")).toHaveText("Focus");
});

// The running dock is a dial, not a stacked card: phase, transport, and gear
// share the top line, and the sprint ring and its copy sit underneath. Where
// the panel has room for the full toolbar the dock stays about three rows tall
// instead of pushing the agenda down the window.
test("the running focus dock keeps its controls on one line", async ({ page }) => {
  const today = todayValue();
  await page.evaluate(today => {
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { id: "bar-a", type: "task", title: "Draft Q4 report", body: "", dueDate: today, done: false, focusedMin: 41, createdAt: Date.now(), updatedAt: Date.now() },
      { id: "bar-b", type: "task", title: "Reply to Anita about the deck", body: "", dueDate: today, done: false, focusedMin: 0, createdAt: Date.now() - 1, updatedAt: Date.now() - 1 }
    ]));
  }, today);
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);
  await page
    .locator("#task-list .task-card", { hasText: "Draft Q4 report" })
    .getByRole("button", { name: "Start focus on Draft Q4 report" })
    .click();

  const panel = page.locator("#focus-dock .focus-panel");
  await expect(panel).toBeVisible();
  const box = await panel.boundingBox();
  // The 96px dial sets the card's floor; a runaway layout would sail past it.
  expect(box.height).toBeLessThanOrEqual(200);

  // Nothing is clipped or squeezed out of the card.
  expect(await panel.evaluate(el => el.scrollWidth > el.clientWidth + 1)).toBe(false);

  const [phase, actions, gear, finish, dial, clock] = await Promise.all([
    page.locator("#focus-phase").boundingBox(),
    page.locator("#focus-actions").boundingBox(),
    page.locator("#focus-settings-btn").boundingBox(),
    page.locator("#focus-finish").boundingBox(),
    page.locator("#focus-dial").boundingBox(),
    page.locator("#focus-time").boundingBox()
  ]);
  if (box.width >= 350) {
    // The pill and the buttons ride the same line.
    expect(Math.abs(phase.y + phase.height / 2 - (actions.y + actions.height / 2))).toBeLessThan(10);
    // The gear parks past the last button rather than between the two groups.
    expect(gear.x).toBeGreaterThanOrEqual(finish.x + finish.width - 1);
  }
  expect(gear.x + gear.width).toBeLessThanOrEqual(box.x + box.width + 1);
  expect(gear.y).toBeGreaterThanOrEqual(box.y - 1);

  // The clock is the centre of the dial, not a separate column beside it.
  expect(dial.width).toBe(dial.height);
  expect(Math.abs((clock.x + clock.width / 2) - (dial.x + dial.width / 2))).toBeLessThan(2);
  expect(Math.abs((clock.y + clock.height / 2) - (dial.y + dial.height / 2))).toBeLessThan(2);
});

test("the focus dial draws the sprint as a ring", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 12, 10, 0, 0) });
  await page.evaluate(() => {
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { id: "ring-a", type: "task", title: "Draft Q4 report", body: "", dueDate: "2026-11-12", done: false, focusedMin: 0, createdAt: Date.now(), updatedAt: Date.now() }
    ]));
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);
  await page.getByRole("button", { name: "Start focus on Draft Q4 report" }).click();

  const dial = page.locator("#focus-dial");
  const arc = page.locator("#focus-ring-arc");
  await expect(dial).toBeVisible();
  await expect(page.locator("#focus-time")).toHaveText("25:00");

  const circumference = 2 * Math.PI * 44;
  const readRing = () => arc.evaluate(el => ({
    offset: parseFloat(el.style.strokeDashoffset),
    dash: parseFloat(el.style.strokeDasharray)
  }));
  const readHand = () => page.locator("#focus-ring-hand")
    .evaluate(el => Number(el.style.transform.replace(/[^\d.-]/g, "")));

  // The full circle is the sprint; at the start none of it has been spent.
  let ring = await readRing();
  expect(ring.dash).toBeCloseTo(circumference, 1);
  expect(ring.offset).toBeCloseTo(circumference, 1);
  expect(await readHand()).toBeCloseTo(0, 1);

  // Five minutes in, the arc and the hand have both moved a fifth of the way.
  await page.clock.fastForward(5 * 60 * 1000);
  await expect(page.locator("#focus-time")).toHaveText("20:00");
  ring = await readRing();
  expect(ring.offset).toBeCloseTo(circumference * 0.8, 1);
  expect(await readHand()).toBeCloseTo(72, 0);

  // The offer is a decision, so the dial leaves with the clock.
  await page.locator("#focus-finish").click();
  await expect(page.locator("#focus-offer")).toBeVisible();
  await expect(dial).toBeHidden();
});

test("focus mode shows the live sprint and leaving never stops it", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 12, 10, 0, 0) });
  await page.evaluate(() => {
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { id: "mode-a", type: "task", title: "Draft Q4 report", body: "", dueDate: "2026-11-12", done: false, focusedMin: 0, createdAt: Date.now(), updatedAt: Date.now() }
    ]));
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);
  await page.getByRole("button", { name: "Start focus on Draft Q4 report" }).click();
  await page.clock.fastForward(5 * 60 * 1000);

  // The corner icon is the explicit way in; the dial is the quick one.
  await page.locator("#focus-expand").click();
  const room = page.locator("#focus-mode");
  await expect(room).toBeVisible();
  await expect(room.getByRole("dialog", { name: "Focus" })).toBeVisible();
  await expect(page.locator("#focus-mode-phase")).toHaveText("Focus");
  await expect(page.locator("#focus-mode-clock")).toHaveText("20:00");
  await expect(page.locator("#focus-mode-task")).toContainText("Draft Q4 report");
  await expect(page.locator("#focus-mode-goal")).toHaveText("5 / 60 min today");
  expect(await page.evaluate(() => document.getElementById("main-content").inert)).toBe(true);

  // The big ring is the dock's ring: hand at 72° and four fifths still to run.
  const circumference = 2 * Math.PI * 46;
  expect(await page.locator("#focus-mode-arc").evaluate(el => parseFloat(el.style.strokeDashoffset)))
    .toBeCloseTo(circumference * 0.8, 0);
  expect(await page.locator("#focus-mode-hand").evaluate(el => Number(el.style.transform.replace(/[^\d.-]/g, ""))))
    .toBeCloseTo(72, 0);

  // Tab cannot walk out into the inert desktop.
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  expect(await room.evaluate(el => el.contains(document.activeElement))).toBe(true);

  await page.keyboard.press("Escape");
  await expect(room).toBeHidden();
  expect(await page.evaluate(() => document.getElementById("main-content").inert)).toBe(false);
  // Focus lands back on the control that opened the room.
  await expect(page.locator("#focus-expand")).toBeFocused();

  // The backdrop is the second exit, and it behaves the same way.
  await page.locator("#focus-expand").click();
  await expect(room).toBeVisible();
  await page.locator(".focus-mode-backdrop").click({ position: { x: 4, y: 4 } });
  await expect(room).toBeHidden();

  // Leaving is a view change: the sprint kept counting while the room was up.
  await page.clock.fastForward(60 * 1000);
  await expect(page.locator("#focus-time")).toHaveText("19:00");
});

test("focus mode carries the sprint, break, and offer", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 12, 10, 0, 0) });
  await page.evaluate(() => {
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { id: "mode-b", type: "task", title: "Draft Q4 report", body: "", dueDate: "2026-11-12", done: false, focusedMin: 0, createdAt: Date.now(), updatedAt: Date.now() }
    ]));
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);
  await page.getByRole("button", { name: "Start focus on Draft Q4 report" }).click();

  // The dial itself is the other way in.
  await page.locator("#focus-dial").click();
  await expect(page.locator("#focus-mode")).toBeVisible();

  // Pausing in the room pauses the session everywhere.
  await page.locator("#focus-mode-pause").click();
  await expect(page.locator("#focus-mode-pause")).toHaveText("Resume");
  await expect(page.locator("#focus-mode-meta")).toHaveText("Paused");
  await expect(page.locator("#focus-pause")).toHaveText("Resume");
  await page.clock.fastForward(60 * 1000);
  await expect(page.locator("#focus-mode-clock")).toHaveText("25:00");
  await page.locator("#focus-mode-pause").click();
  await expect(page.locator("#focus-mode-pause")).toHaveText("Pause");

  // Finishing opens the offer inside the room, not behind it.
  await page.locator("#focus-mode-finish").click();
  await expect(page.locator("#focus-mode-offer")).toBeVisible();
  await expect(page.locator("#focus-mode-controls")).toBeHidden();
  await expect(page.locator("#focus-mode-phase")).toHaveText("Sprint done");
  await expect(page.locator("#focus-mode-clock")).toHaveText("Done");

  await page.locator("#focus-mode-break").click();
  await expect(page.locator("#focus-mode")).toHaveClass(/is-break/);
  await expect(page.locator("#focus-mode-clock")).toHaveText("5:00");
  await expect(page.locator("#focus-mode-skip")).toBeVisible();
  await expect(page.locator("#focus-mode-finish")).toBeHidden();

  await page.clock.fastForward(5 * 60 * 1000 + 1000);
  await expect(page.locator("#focus-mode-phase")).toHaveText("Break over");
  await expect(page.locator("#focus-mode-break")).toHaveText("Back to work");
  await expect(page.locator("#focus-mode-keep")).toBeHidden();

  await page.locator("#focus-mode-break").click();
  await expect(page.locator("#focus-mode-phase")).toHaveText("Focus");
  await expect(page.locator("#focus-mode-clock")).toHaveText("25:00");

  // Done closes the room and the session together.
  await page.locator("#focus-mode-finish").click();
  await page.locator("#focus-mode-done").click();
  await expect(page.locator("#focus-mode")).toBeHidden();
  await expect(page.locator("#focus-phase")).toHaveText("Ready");
});

test("switching focus saves the current task first", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 12, 10, 0, 0) });
  await page.evaluate(() => {
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { id: "focus-a", type: "task", title: "Draft Q4 report", body: "", dueDate: "2026-11-12", done: false, focusedMin: 0, createdAt: Date.now(), updatedAt: Date.now() },
      { id: "focus-b", type: "task", title: "Reply to Anita about the deck", body: "", dueDate: "2026-11-12", done: false, focusedMin: 0, createdAt: Date.now() - 1, updatedAt: Date.now() - 1 }
    ]));
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);

  const cardA = page.locator("#task-list .task-card", { hasText: "Draft Q4 report" });
  const cardB = page.locator("#task-list .task-card", { hasText: "Reply to Anita about the deck" });
  await cardA.getByRole("button", { name: "Start focus on Draft Q4 report" }).click();
  await page.clock.fastForward(10 * 60 * 1000);

  // The timer counts live; committed minutes only land on switch or stop.
  await expect(page.locator("#focus-mins")).toHaveText("10 min on this task");
  await expect(page.locator("#focus-goal")).toHaveText("10 / 60 min today");

  await cardB.getByRole("button", { name: "Switch focus to Reply to Anita about the deck" }).click();
  await expect(page.locator("#focus-phase")).toHaveText("Focus");
  await expect(page.locator("#focus-task")).toContainText("Reply to Anita about the deck");
  await expect(cardA.locator(".task-focused")).toHaveText("10 min focused");
  await expect(page.locator("#focus-goal")).toHaveText("10 / 60 min today");
});

test("focus sprint logs minutes and asks what to do next", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 12, 10, 0, 0) });
  await page.evaluate(() => {
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { id: "focus-a", type: "task", title: "Draft Q4 report", body: "", dueDate: "2026-11-12", done: false, focusedMin: 0, createdAt: Date.now(), updatedAt: Date.now() },
      { id: "focus-b", type: "task", title: "Reply to Anita about the deck", body: "", dueDate: "2026-11-12", done: false, focusedMin: 0, createdAt: Date.now() - 1, updatedAt: Date.now() - 1 }
    ]));
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);

  const cardA = page.locator("#task-list .task-card", { hasText: "Draft Q4 report" });
  await cardA.getByRole("button", { name: "Start focus on Draft Q4 report" }).click();
  await expect(page.locator("#focus-time")).toHaveText("25:00");

  await page.clock.fastForward(25 * 60 * 1000 + 1000);
  await expect(page.locator("#focus-offer")).toBeVisible();
  // The offer names the finished sprint in the phase slot and the task below
  // it; the next step lives on the buttons, not in a second sentence.
  await expect(page.locator("#focus-phase")).toHaveText("Sprint done");
  await expect(page.locator("#focus-task")).toContainText("Draft Q4 report");
  await expect(page.locator("#focus-goal")).toHaveText("25 / 60 min today");
  await expect(page.locator("#focus-pill-label")).toHaveText("Sprint done");
  await expect(page.locator("#focus-pill-time")).toBeHidden();

  // Completing the task is always a manual action.
  await expect(cardA.locator(".check")).not.toBeChecked();
  await expect(cardA.locator(".task-focused")).toHaveText("25 min focused");

  const stored = await page.evaluate(() => ({
    focus: JSON.parse(localStorage.getItem("random_notes_focus_v1")),
    items: JSON.parse(localStorage.getItem("random_notes_v1"))
  }));
  expect(stored.focus.dayMin).toBe(25);
  expect(stored.items.find(item => item.id === "focus-a").focusedMin).toBe(25);

  await page.locator("#focus-offer-done").click();
  await expect(page.locator("#focus-phase")).toHaveText("Ready");
  await expect(page.locator("#focus-pill")).toBeVisible();
  await expect(page.locator("#focus-pill")).toHaveClass(/is-idle/);
  await expect(page.locator("#focus-pill-label")).toHaveText("Focus");

  await cardA.locator(".check").click();
  // Checking it off moves it out of Today and hands the next sprint to Anita.
  await expect(cardA).toHaveCount(0);
  await expect(page.locator("#focus-task")).toContainText("Up next: Reply to Anita about the deck");
});

test("focus break is optional and returns to the same task", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 12, 10, 0, 0) });
  await page.evaluate(() => {
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { id: "focus-a", type: "task", title: "Draft Q4 report", body: "", dueDate: "2026-11-12", done: false, focusedMin: 0, createdAt: Date.now(), updatedAt: Date.now() }
    ]));
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);
  await page.getByRole("button", { name: "Start focus on Draft Q4 report" }).click();
  await page.clock.fastForward(25 * 60 * 1000 + 1000);

  await page.getByRole("button", { name: "5 min break" }).click();
  await expect(page.locator("#focus-phase")).toHaveText("Break");
  await expect(page.locator("#focus-skip")).toBeVisible();
  await expect(page.locator("#focus-pill")).toHaveClass(/is-break/);
  await expect(page.locator("#focus-pill-label")).toHaveText("Draft Q4 report");

  await page.clock.fastForward(5 * 60 * 1000 + 1000);
  await expect(page.locator("#focus-phase")).toHaveText("Break over");
  await expect(page.locator("#focus-offer-break")).toHaveText("Back to work");
  await expect(page.locator("#focus-offer-keep")).toBeHidden();
  await expect(page.locator("#focus-pill-label")).toHaveText("Break over");

  await page.getByRole("button", { name: "Back to work" }).click();
  await expect(page.locator("#focus-phase")).toHaveText("Focus");
  await expect(page.locator("#focus-task")).toContainText("Draft Q4 report");
  await expect(page.locator("#focus-time")).toHaveText("25:00");
});

test("focus timer chimes when a sprint or a break ends and can be muted", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 12, 10, 0, 0) });
  // Record the scheduled notes instead of making sound: the motif, not the
  // audio pipeline, is what this test is about.
  await page.addInitScript(() => {
    window.__chimes = [];
    class FakeAudioContext {
      constructor() {
        this.currentTime = 0;
        this.state = "running";
        this.destination = {};
      }
      resume() {
        this.state = "running";
        return Promise.resolve();
      }
      createGain() {
        return { connect() {}, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} } };
      }
      createOscillator() {
        const osc = {
          type: "sine",
          frequency: {
            value: 0,
            setValueAtTime(value) { osc.frequency.value = value; }
          },
          connect() {},
          disconnect() {},
          start(at) {
            // Notes go onto the audio clock; they ring at `at` unless a pause,
            // mute, or early finish stops them first.
            osc.entry = { at, freq: osc.frequency.value, cancelled: false };
            window.__chimes.push(osc.entry);
          },
          // The app stops a note's own tail at a scheduled time; only a bare
          // stop() (pause, mute, early finish) cancels a pending note.
          stop(when) { if (when === undefined && osc.entry) osc.entry.cancelled = true; }
        };
        return osc;
      }
    }
    window.AudioContext = FakeAudioContext;
    window.webkitAudioContext = FakeAudioContext;
  });
  await page.evaluate(() => {
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { id: "focus-a", type: "task", title: "Draft Q4 report", body: "", dueDate: "2026-11-12", done: false, focusedMin: 0, createdAt: Date.now(), updatedAt: Date.now() }
    ]));
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);

  const chimes = () => page.evaluate(() => window.__chimes.filter(entry => !entry.cancelled).map(entry => entry.freq));
  await page.getByRole("button", { name: "Start focus on Draft Q4 report" }).click();

  // Safari suspends a silent AudioContext in the background, so a quiet tone
  // keeps the graph "producing audio" for as long as the sprint runs.
  expect(await chimes()).toContain(60);

  // A finished sprint rises through a C major arpeggio. Each note carries an
  // octave partial so it survives a small speaker without becoming a beep.
  await page.clock.fastForward(25 * 60 * 1000 + 1000);
  await expect(page.locator("#focus-offer")).toBeVisible();
  expect(await chimes()).toEqual([523.25, 1046.5, 659.25, 1318.5, 783.99, 1567.98, 1046.5, 2093]);

  // A finished break is a shorter two-note knock, so the ear can tell them apart.
  await page.getByRole("button", { name: "5 min break" }).click();
  await page.clock.fastForward(5 * 60 * 1000 + 1000);
  await expect(page.locator("#focus-pill-label")).toHaveText("Break over");
  expect(await chimes()).toEqual([
    523.25, 1046.5, 659.25, 1318.5, 783.99, 1567.98, 1046.5, 2093,
    880, 1760, 659.25, 1318.5
  ]);

  // Muting is remembered and silences the next finished sprint.
  await page.getByRole("button", { name: "Back to work" }).click();
  await page.locator("#focus-settings-btn").click();
  const toggle = page.locator("#focus-sound-toggle");
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect(toggle).toHaveText("Off");

  await page.keyboard.press("Escape");
  await page.clock.fastForward(25 * 60 * 1000 + 1000);
  await expect(page.locator("#focus-offer")).toBeVisible();
  expect(await chimes()).toHaveLength(12);

  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("random_notes_focus_v1")));
  expect(stored.settings.sound).toBe(false);

  // The offer has no gear: a decision is not a settings moment. Continue the
  // task, then turn sound back on from the running dock. That gesture previews
  // the chime and arms the end-of-sprint one for the new block.
  await page.getByRole("button", { name: "Keep going" }).click();
  await expect(page.locator("#focus-phase")).toHaveText("Focus");
  await page.locator("#focus-settings-btn").click();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  expect((await chimes()).slice(-8)).toEqual([523.25, 1046.5, 659.25, 1318.5, 783.99, 1567.98, 1046.5, 2093]);

  // Checking a task off gets its own short tick, so a win is audible too.
  await page.evaluate(() => toggleDone("focus-a", true));
  expect((await chimes()).slice(-4)).toEqual([880, 1760, 1174.66, 2349.32]);
});

test("focus session resumes after reload from its absolute end time", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 12, 10, 0, 0) });
  await page.evaluate(() => {
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { id: "focus-a", type: "task", title: "Draft Q4 report", body: "", dueDate: "2026-11-12", done: false, focusedMin: 0, createdAt: Date.now(), updatedAt: Date.now() }
    ]));
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);
  await page.getByRole("button", { name: "Start focus on Draft Q4 report" }).click();
  await page.clock.fastForward(5 * 60 * 1000);
  await expect(page.locator("#focus-time")).toHaveText("20:00");

  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);
  await expect(page.locator("#focus-dock")).toBeVisible();
  await expect(page.locator("#focus-phase")).toHaveText("Focus");
  await expect(page.locator("#focus-time")).toHaveText("20:00");
  await expect(page.locator("#focus-pill")).toBeVisible();

  // The sprint can also finish while the tab is closed: the next load settles
  // it from endsAt instead of from a stale interval.
  await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem("random_notes_focus_v1"));
    state.session.endsAt = Date.now() - 1000;
    localStorage.setItem("random_notes_focus_v1", JSON.stringify(state));
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);
  await expect(page.locator("#focus-offer")).toBeVisible();
  await expect(page.locator("#focus-phase")).toHaveText("Sprint done");
  await expect(page.locator("#focus-goal")).toHaveText("25 / 60 min today");
  await expect(page.locator("#focus-pill-label")).toHaveText("Sprint done");
});

test("README opens as a generated daily checklist", async ({ page }) => {
  const yesterday = addDaysValue(-1);
  await page.evaluate(({ today, yesterday }) => {
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { id: "one", type: "task", title: "Ship the morning draft", body: "", dueDate: today, done: false, createdAt: Date.now(), updatedAt: Date.now() },
      { id: "two", type: "task", title: "Archive yesterday's clips", body: "", dueDate: yesterday, done: false, createdAt: Date.now(), updatedAt: Date.now() },
      { id: "three", type: "note", title: "Loose note", body: "Keep this separate", dueDate: "", done: false, createdAt: Date.now(), updatedAt: Date.now() }
    ]));
  }, { today: todayValue(), yesterday });
  await page.reload({ waitUntil: "domcontentloaded" });
  await openReadmeSurface(page);

  const readme = page.getByLabel("README app");
  await expect(readme).toBeVisible();
  await expect(readme.locator("#readme-content")).toContainText("README.txt");
  await expect(readme.locator("#readme-content")).toContainText("DAILY TO DO");
  await expect(readme.locator("#readme-content")).toContainText("[ ] Ship the morning draft");
  await expect(readme.locator("#readme-content")).toContainText("[ ] Archive yesterday's clips");
  await expect(readme.locator("#readme-content")).toContainText("Week:");
  await expect(readme.locator("#readme-content")).toContainText("Notes: 1");
  await expect(page.getByLabel("Planner app")).toBeHidden();
});

test("adds and completes a task for today", async ({ page }) => {
  await openPlannerSurface(page);
  await page.locator("#task-quick-input").fill("Edit script and film B-roll");
  await page.locator("#task-quick-input").press("Enter");

  const plannerWindow = page.getByLabel("Planner app");
  const saved = plannerWindow.getByLabel("Saved tasks");
  await expect(saved.getByText("Edit script and film B-roll")).toBeVisible();
  await expect(plannerWindow.getByText("1 task | 1 open")).toBeVisible();

  await plannerWindow.getByRole("checkbox", { name: "Mark task as done" }).click();
  // Checking a task off moves it out of Today.
  await expect(saved.getByText("Edit script and film B-roll")).toHaveCount(0);
  await expect(plannerWindow.getByText("0 tasks | 0 open")).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("random_notes_v1"))[0].done)).toBe(true);

  // It stays on its day in Week, where the day popup can reopen it.
  await openPlannerView(page, "week");
  const doneChip = page.locator('#calendar-view .calendar-chip[aria-label="Edit script and film B-roll (done)"]');
  await expect(doneChip).toBeVisible();
  await doneChip.click();
  const dayPopup = page.locator("#day-popup");
  await expect(dayPopup).toBeVisible();
  await dayPopup.getByRole("checkbox", { name: "Mark Edit script and film B-roll as open" }).click();
  await expect(dayPopup.getByRole("checkbox", { name: "Mark Edit script and film B-roll as done" })).not.toBeChecked();
  await page.keyboard.press("Escape");
  await expect(dayPopup).toBeHidden();

  // Reopened, it returns to Today and the open state survives a reload.
  await openTodayView(page);
  await expect(saved.getByText("Edit script and film B-roll")).toBeVisible();
  await expect(plannerWindow.getByText("1 task | 1 open")).toBeVisible();
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);
  const reloadedPlannerWindow = page.getByLabel("Planner app");
  await expect(reloadedPlannerWindow.getByLabel("Saved tasks").getByText("Edit script and film B-roll")).toBeVisible();
  await expect(reloadedPlannerWindow.getByText("1 task | 1 open")).toBeVisible();
});

test("quick capture keeps focus for consecutive tasks", async ({ page }) => {
  await openPlannerSurface(page);
  const quickInput = page.locator("#task-quick-input");
  await expect(quickInput).toBeFocused();

  await quickInput.fill("First quick task");
  await quickInput.press("Enter");
  await quickInput.fill("Second quick task");
  await quickInput.press("Enter");

  // The dock also names the up-next task, so scope this to the task list.
  const taskList = page.locator("#task-list");
  await expect(taskList.getByText("First quick task")).toBeVisible();
  await expect(taskList.getByText("Second quick task")).toBeVisible();
  await expect(quickInput).toHaveValue("");
  await expect(quickInput).toBeFocused();
});

test("Save button submits quick capture and resets", async ({ page }) => {
  await openPlannerSurface(page);
  const quickInput = page.locator("#task-quick-input");
  const saveButton = page.locator("#task-quick-save");

  await expect(saveButton).toBeVisible();
  await expect(saveButton).toBeDisabled();
  await expect(saveButton).toHaveAttribute("aria-label", "Save task");

  await quickInput.fill("Save button task");
  await expect(saveButton).toBeEnabled();
  await saveButton.click();

  // The dock also names the up-next task, so scope this to the task list.
  await expect(page.locator("#task-list").getByText("Save button task")).toBeVisible();
  await expect(quickInput).toHaveValue("");
  await expect(saveButton).toBeDisabled();
  await expect(quickInput).toBeFocused();
});

test("Tab in quick capture keeps normal keyboard navigation", async ({ page }) => {
  await openPlannerSurface(page);
  const quickInput = page.locator("#task-quick-input");
  await quickInput.click();
  await quickInput.press("Tab");

  // The full form must not open, and focus must not jump into the title field.
  await expect(quickInput).toBeVisible();
  await expect(page.locator("#task-title")).not.toBeFocused();
  await expect(page.getByPlaceholder("Add a task", { exact: true })).toBeHidden();
});

test("Enter during IME composition does not add a partial task", async ({ page }) => {
  await openPlannerSurface(page);
  const quickInput = page.locator("#task-quick-input");
  await quickInput.fill("にほん");

  await quickInput.evaluate(element => {
    const event = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    Object.defineProperty(event, "isComposing", { get: () => true });
    element.dispatchEvent(event);
  });

  await expect(page.getByLabel("Planner app").getByText("0 tasks | 0 open")).toBeVisible();
  await expect(quickInput).toHaveValue("にほん");
});

test("overdue tasks are labelled in the list", async ({ page }) => {
  await page.evaluate(({ yesterday }) => {
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { id: "late", type: "task", title: "Send the invoice", body: "", dueDate: yesterday, planView: "today", done: false, createdAt: Date.now(), updatedAt: Date.now() }
    ]));
  }, { yesterday: addDaysValue(-1) });
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);

  const card = page.getByLabel("Planner app").locator(".task-card", { hasText: "Send the invoice" });
  await expect(card).toHaveClass(/is-overdue/);
  await expect(card.locator(".task-date")).toBeVisible();
  await expect(card.locator(".task-late")).toHaveText("1 day late");

  // The date sits under the title, so a long title owns the full row width.
  const metaIsUnderTitle = await card.evaluate(element => {
    const title = element.querySelector(".item-title").getBoundingClientRect();
    const meta = element.querySelector(".task-meta").getBoundingClientRect();
    return meta.top >= title.bottom - 1;
  });
  expect(metaIsUnderTitle).toBe(true);
});

test("opening notes focuses the composer and Cmd+Enter saves", async ({ page }) => {
  await openNotesSurface(page);
  const noteBody = page.getByRole("textbox", { name: "body" });
  await expect(noteBody).toBeFocused();

  await noteBody.fill("Captured without clicking Save");
  await noteBody.press("Meta+Enter");

  await expect(page.getByText("1 note")).toBeVisible();
  await expect(noteBody).toHaveValue("");
  await expect(noteBody).toBeFocused();
});

test("keyboard shortcuts jump straight to task and note capture", async ({ page }) => {
  await page.keyboard.press("t");
  await expect(page.getByLabel("Planner app")).toBeVisible();
  await expect(page.locator("#task-quick-input")).toBeFocused();

  await page.keyboard.press("Escape");
  await page.keyboard.press("n");
  await expect(page.getByLabel("Notes app")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "body" })).toBeFocused();
});

test("exports only today's tasks to a calendar file", async ({ page }) => {
  await page.evaluate(tomorrow => {
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { id: "later", type: "task", title: "Tomorrow's task", body: "", dueDate: tomorrow, done: false, createdAt: Date.now() - 1, updatedAt: Date.now() - 1 }
    ]));
  }, addDaysValue(1));
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);
  await page.locator("#task-quick-input").fill("Review calendar sync");
  await page.locator("#task-quick-input").press("Enter");

  page.once("dialog", async dialog => {
    expect(dialog.message()).toContain("Export 1 task from today to a calendar file?");
    await dialog.accept();
  });
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export today's tasks and events to calendar" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe(`random-notes-today-${todayValue()}.ics`);

  const path = await download.path();
  const content = require("fs").readFileSync(path, "utf8");
  expect(content).toContain("BEGIN:VCALENDAR");
  expect(content).toContain("BEGIN:VEVENT");
  expect(content).toContain("SUMMARY:Review calendar sync");
  expect(content).toContain(`DTSTART;VALUE=DATE:${todayValue().replaceAll("-", "")}`);
  expect(content).toContain("DESCRIPTION:Status: Open");
  expect(content).not.toContain("Tomorrow's task");
  expect(content).toContain("END:VCALENDAR");
});

test("calendar views place tasks by due date", async ({ page }) => {
  // Fixed Wednesday 4 Nov 2026 so month/week boundaries are predictable in
  // every project (desktop, tablet, mobile).
  await page.clock.setFixedTime(new Date(2026, 10, 4, 12, 0, 0));
  const dates = {
    today: "2026-11-04",
    sameWeek: "2026-11-06",
    sameMonth: "2026-11-18",
    nextMonth: "2026-12-02"
  };
  await page.evaluate(dates => {
    const now = Date.now();
    const task = (id, title, dueDate, index) => ({
      id, type: "task", title, body: "", dueDate,
      done: false, createdAt: now - index, updatedAt: now - index
    });
    localStorage.setItem("random_notes_v1", JSON.stringify([
      task("one", "Today task", dates.today, 0),
      task("two", "Friday task", dates.sameWeek, 1),
      task("three", "Mid-month task", dates.sameMonth, 2),
      task("four", "December task", dates.nextMonth, 3),
      task("five", "Undated task", "", 4),
      task("six", "Extra one", dates.today, 5),
      task("seven", "Extra two", dates.today, 6),
      task("eight", "Extra three", dates.today, 7)
    ]));
  }, dates);
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);

  const agenda = page.getByLabel("Saved tasks");
  await expect(agenda.getByText("Today task", { exact: true })).toBeVisible();
  await expect(agenda.getByText("Undated task", { exact: true })).toBeVisible();
  await expect(agenda.getByText("Friday task", { exact: true })).toBeHidden();
  await expect(agenda.getByText("December task", { exact: true })).toBeHidden();

  const calendar = page.locator("#calendar-view");
  await openCalendarView(page, "week");
  await expect(page.locator("#view-title")).toContainText("2026");
  await expect(calendar.getByRole("button", { name: "Today task" })).toBeVisible();
  await expect(calendar.getByRole("button", { name: "Friday task" })).toBeVisible();
  await expect(calendar.getByRole("button", { name: "Mid-month task" })).toBeHidden();
  await expect(calendar.getByRole("button", { name: "December task" })).toBeHidden();
  await expect(calendar.getByRole("group", { name: "Tasks with no date" })).toContainText("Undated task");

  await openPlannerView(page, "month");
  await expect(page.locator("#view-title")).toContainText("2026");
  const novemberTitle = await page.locator("#view-title").innerText();
  await expect(calendar.getByRole("button", { name: "Today task" })).toBeVisible();
  await expect(calendar.getByRole("button", { name: "Friday task" })).toBeVisible();
  await expect(calendar.getByRole("button", { name: "Mid-month task" })).toBeVisible();
  await expect(calendar.locator('.calendar-day[data-date="2026-12-02"]')).toHaveClass(/is-outside/);

  const todayCell = page.locator('.calendar-day[data-date="2026-11-04"]');
  await expect(todayCell.locator(".calendar-chip")).toHaveCount(3);
  await todayCell.locator(".calendar-more").click();
  await expect(todayCell.locator(".calendar-chip")).toHaveCount(4);
  await expect(todayCell.locator(".calendar-more")).toHaveText("Show less");

  await page.getByRole("button", { name: "Next month" }).click();
  await expect(page.locator("#view-title")).not.toHaveText(novemberTitle);
  await expect(calendar.getByRole("button", { name: "December task" })).toBeVisible();
  await expect(calendar.getByRole("button", { name: "Today task" })).toBeHidden();
  await expect(calendar.getByRole("group", { name: "Tasks with no date" })).toContainText("Undated task");
});

test("planner view remembers the last week or month period", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 4, 12, 0, 0));
  await page.evaluate(() => {
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { id: "one", type: "task", title: "Today task", body: "", dueDate: "2026-11-04", done: false, createdAt: Date.now(), updatedAt: Date.now() },
      { id: "two", type: "task", title: "Friday task", body: "", dueDate: "2026-11-06", done: false, createdAt: Date.now(), updatedAt: Date.now() },
      { id: "three", type: "task", title: "Next week task", body: "", dueDate: "2026-11-12", done: false, createdAt: Date.now(), updatedAt: Date.now() },
      { id: "four", type: "task", title: "December task", body: "", dueDate: "2026-12-01", done: false, createdAt: Date.now(), updatedAt: Date.now() }
    ]));
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);

  const todaySwitch = viewSwitch(page, "today");
  const weekSwitch = viewSwitch(page, "week");
  const monthSwitch = viewSwitch(page, "month");

  await expect(todaySwitch).toHaveClass(/active/);
  await expect(weekSwitch).not.toHaveClass(/active/);
  await expect(page.locator('[data-side-count="today"]')).toHaveText("1");

  await monthSwitch.click();
  await expect(monthSwitch).toHaveClass(/active/);
  await expect(page.locator("#view-title")).toContainText("November 2026");
  await expect(page.locator("#calendar-view")).toContainText("Today task");

  await weekSwitch.click();
  await expect(weekSwitch).toHaveClass(/active/);
  await expect(page.locator("#view-title")).not.toContainText("November 2026");

  await openTodayView(page);
  await expect(todaySwitch).toHaveClass(/active/);
  await expect(page.locator("#task-list")).toBeVisible();

  await weekSwitch.click();
  await expect(weekSwitch).toHaveClass(/active/);

  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);
  await expect(weekSwitch).toHaveClass(/active/);
  await expect(page.locator("#calendar-view")).toBeVisible();
});

test("month grid supports arrow-key navigation and day popover", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 4, 12, 0, 0));
  await page.evaluate(() => {
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { id: "one", type: "task", title: "Today task", body: "", dueDate: "2026-11-04", done: false, createdAt: Date.now(), updatedAt: Date.now() }
    ]));
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);
  await openCalendarView(page, "month");

  const todayCell = page.locator('.calendar-day[data-date="2026-11-04"]');
  await todayCell.focus();
  await todayCell.press("ArrowRight");
  await expect(page.locator('.calendar-day[data-date="2026-11-05"]')).toBeFocused();

  await page.locator('.calendar-day[data-date="2026-11-04"] .calendar-day-num').click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Today task");
  await dialog.getByRole("checkbox", { name: "Mark Today task as done" }).click();
  await expect(dialog.getByRole("checkbox", { name: "Mark Today task as open" })).toBeChecked();
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator("#calendar-view").getByRole("button", { name: "Today task (done)" })).toBeVisible();
});

test("adding from a calendar day presets the task date", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 4, 12, 0, 0));
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);
  await openCalendarView(page, "month");

  await page.locator('.calendar-day[data-date="2026-11-18"] .calendar-day-num').click();
  await page.getByRole("button", { name: "+ Add task" }).click();
  await expect(page.getByRole("textbox", { name: "Task", exact: true })).toBeVisible();
  await expect(page.locator("#task-date")).toHaveValue("2026-11-18");
  // Task-first: an event's time and duration stay out of the way.
  await expect(page.locator("#task-time-field")).toBeHidden();
  await expect(page.locator("#task-duration-field")).toBeHidden();

  await page.getByRole("textbox", { name: "Task", exact: true }).fill("Plan the offsite");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator("#calendar-view").getByRole("button", { name: "Plan the offsite" })).toBeVisible();
});

test("the calendar header keeps range, navigation, and actions on one line", async ({ page }) => {
  const viewport = page.viewportSize();
  if (viewport && viewport.width <= 780) test.skip();
  await openPlannerSurface(page);
  await openCalendarView(page, "month");

  const prev = await page.locator("#calendar-prev").boundingBox();
  const next = await page.locator("#calendar-next").boundingBox();
  const tools = await page.locator(".planner-tools").boundingBox();
  const calendar = await page.locator("#calendar-view").boundingBox();
  const back = page.locator("#calendar-today");

  // The step arrows hug the period title instead of forming their own cluster.
  const title = await page.locator("#view-title").boundingBox();
  expect(prev.x + prev.width).toBeLessThanOrEqual(title.x + 1);
  expect(next.x).toBeGreaterThanOrEqual(title.x + title.width - 1);
  expect(Math.abs(prev.y - tools.y)).toBeLessThanOrEqual(2);
  expect(Math.abs(next.y - tools.y)).toBeLessThanOrEqual(2);

  // The actions sit on the same line, clear of the title and its arrows.
  expect(next.x + next.width).toBeLessThanOrEqual(tools.x + 1);
  expect(Math.abs(tools.y - title.y)).toBeLessThanOrEqual(6);
  // The current month has no way-back button and no month-chip strip.
  await expect(back).toBeHidden();
  await expect(page.locator("#month-window")).toHaveCount(0);

  // Nothing overlaps the grid below.
  expect(Math.max(tools.y + tools.height, title.y + title.height)).toBeLessThanOrEqual(calendar.y + 1);
  // No empty track under the head: with the tools on the title line the
  // calendar starts exactly where the header ends.
  const head = await page.locator(".main-pane > .panel-head").boundingBox();
  expect(calendar.y - (head.y + head.height)).toBeLessThanOrEqual(1);

  // Stepping away from the current month brings back the quiet shortcut
  // beside the actions, still on the same line.
  await page.getByRole("button", { name: "Next month" }).click();
  await expect(back).toBeVisible();
  const backBox = await back.boundingBox();
  const newTaskBox = await page.locator("#new-item-btn").boundingBox();
  expect(backBox.x + backBox.width).toBeLessThanOrEqual(newTaskBox.x + 1);
  expect(Math.abs(backBox.y - newTaskBox.y)).toBeLessThanOrEqual(2);
});

test("the calendar header stays on one line in a narrow desktop window", async ({ page }) => {
  const viewport = page.viewportSize();
  if (viewport && viewport.width <= 780) test.skip();
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.clock.setFixedTime(new Date(2026, 7, 15, 12, 0, 0));
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);
  await openCalendarView(page, "month");

  // September is the longest month name; stepping to it while the tools are
  // compact is the tightest fit on one line.
  await page.getByRole("button", { name: "Next month" }).click();
  await expect(page.locator("#view-title")).toHaveText("September 2026");
  await expect(page.locator("#calendar-today")).toBeVisible();

  const prev = await page.locator("#calendar-prev").boundingBox();
  const next = await page.locator("#calendar-next").boundingBox();
  const title = await page.locator("#view-title").boundingBox();
  const tools = await page.locator(".planner-tools").boundingBox();
  const head = await page.locator(".main-pane > .panel-head").boundingBox();
  const calendar = await page.locator("#calendar-view").boundingBox();

  // The arrows still hug the title and the actions share their line, clear
  // of the title with no overflow into the gap.
  expect(prev.x + prev.width).toBeLessThanOrEqual(title.x + 1);
  expect(next.x).toBeGreaterThanOrEqual(title.x + title.width - 1);
  expect(Math.abs(tools.y - title.y)).toBeLessThanOrEqual(8);
  expect(next.x + next.width).toBeLessThanOrEqual(tools.x + 1);
  expect(head.x + head.width).toBeLessThanOrEqual(tools.x + 1);
  expect(await page.locator("#view-title").evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  // The compact + still names itself for assistive tech.
  await expect(page.locator("#new-item-btn")).toHaveAttribute("aria-label", /^New task/);
  await expect(page.locator("#new-item-label")).toBeHidden();
  // The header keeps a single row, so the grid starts right below it.
  expect(calendar.y - (head.y + head.height)).toBeLessThanOrEqual(1);
});

test("month title arrows step months and away months offer a way back", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 4, 12, 0, 0));
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);
  await openCalendarView(page, "month");

  const title = page.locator("#view-title");
  const back = page.locator("#calendar-today");
  await expect(title).toHaveText("November 2026");
  await expect(back).toBeHidden();

  // The arrows sit on either side of the title.
  const titleBox = await title.boundingBox();
  const prevBox = await page.locator("#calendar-prev").boundingBox();
  const nextBox = await page.locator("#calendar-next").boundingBox();
  expect(prevBox.x + prevBox.width).toBeLessThanOrEqual(titleBox.x + 1);
  expect(nextBox.x).toBeGreaterThanOrEqual(titleBox.x + titleBox.width - 1);

  await page.getByRole("button", { name: "Next month" }).click();
  await expect(title).toHaveText("December 2026");
  await expect(back).toBeVisible();
  await expect(back).toHaveText("Back to Nov");
  await expect(back).toHaveAttribute("aria-label", "Back to November 2026");

  await back.click();
  await expect(title).toHaveText("November 2026");
  await expect(back).toBeHidden();

  await page.getByRole("button", { name: "Previous month" }).click();
  await expect(title).toHaveText("October 2026");
  await expect(back).toBeVisible();
  await expect(back).toHaveText("Back to Nov");

  await back.click();
  await expect(title).toHaveText("November 2026");
  await expect(back).toBeHidden();
});

test("week title arrows step weeks and offer a way back to this week", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 4, 12, 0, 0));
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);
  await openCalendarView(page, "week");

  const title = page.locator("#view-title");
  const back = page.locator("#calendar-today");
  const currentWeek = await title.innerText();
  await expect(back).toBeHidden();

  await page.getByRole("button", { name: "Next week" }).click();
  await expect(title).not.toHaveText(currentWeek);
  await expect(back).toBeVisible();
  await expect(back).toHaveText("Back to this week");

  await back.click();
  await expect(title).toHaveText(currentWeek);
  await expect(back).toBeHidden();

  await page.getByRole("button", { name: "Previous week" }).click();
  await expect(title).not.toHaveText(currentWeek);
  await expect(back).toBeVisible();
  await page.getByRole("button", { name: "Back to this week" }).click();
  await expect(title).toHaveText(currentWeek);
});

test("create button and quick capture follow Today or Calendar", async ({ page }) => {
  await openPlannerSurface(page);
  const newItem = page.locator("#new-item-btn");
  await expect(newItem).toHaveText(/New task/);
  await expect(page.locator("#quick-time-chip")).toBeHidden();
  await expect(page.locator("#quick-duration-chip")).toBeHidden();
  await expect(page.locator("#quick-kind")).toBeHidden();
  await expect(page.locator("#task-quick-save")).toHaveAttribute("aria-label", "Save task");

  await openCalendarView(page, "month");
  // Week and Month capture a plain task first; time and duration are opt-in.
  await expect(newItem).toHaveText(/New task/);
  await expect(page.locator("#task-quick-input")).toHaveAttribute("placeholder", /Add a task/);
  await expect(page.locator("#quick-kind")).toBeVisible();
  await expect(page.locator("#quick-time-chip")).toBeHidden();
  await expect(page.locator("#quick-duration-chip")).toBeHidden();

  await page.locator('#quick-kind [data-capture-kind="event"]').click();
  await expect(newItem).toHaveText(/New event/);
  await expect(page.locator("#task-quick-input")).toHaveAttribute("placeholder", /Add an event/);
  // The start time is the event's one necessary fact, so it stays at every
  // pane width. Duration steps aside below 480px, where the options button
  // opens the full form that holds the same field.
  await expect(page.locator("#quick-time-chip")).toBeVisible();
  const formWidth = await page.locator("#task-quick-form").evaluate(el => el.clientWidth);
  if (formWidth > 480) {
    await expect(page.locator("#quick-duration-chip")).toBeVisible();
  } else {
    await expect(page.locator("#quick-duration-chip")).toBeHidden();
  }
  // The capture date is already visible in the calendar selection; a passive
  // pill repeating it was removed from the quick-capture row.
  await expect(page.locator("#quick-date-chip")).toHaveCount(0);
  await expect(page.locator("#task-quick-form")).toHaveAttribute("aria-label", "Quick add event");
  await expect(page.locator("#task-quick-save")).toHaveAttribute("aria-label", "Save event");

  // The event chips plus Save must still fit inside the planner pane.
  const saveBox = await page.locator("#task-quick-save").boundingBox();
  const paneBox = await page.locator(".main-pane").boundingBox();
  expect(saveBox.x + saveBox.width).toBeLessThanOrEqual(paneBox.x + paneBox.width + 1);

  await page.locator('#quick-kind [data-capture-kind="task"]').click();
  await expect(newItem).toHaveText(/New task/);
  await expect(page.locator("#quick-time-chip")).toBeHidden();

  await newItem.click();
  await expect(page.locator("#task-quick-input")).toBeFocused();

  await openTodayView(page);
  await expect(newItem).toHaveText(/New task/);
  await expect(page.locator("#quick-time-chip")).toBeHidden();
  await expect(page.locator("#quick-kind")).toBeHidden();
});

test("quick-adds an event with a start time and duration", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 4, 12, 0, 0));
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);
  await openCalendarView(page, "month");
  const shellWidth = await page.locator(".planner-shell").evaluate(el => el.clientWidth);
  test.skip(shellWidth <= 660, "narrow panes keep time and duration in the full form");

  await page.locator('.calendar-day[data-date="2026-11-18"] .calendar-day-num').click();
  await page.getByRole("button", { name: "Done" }).click();

  await page.locator('#quick-kind [data-capture-kind="event"]').click();
  await page.locator("#quick-time-chip").click();
  await expect(page.locator("#quick-time-chip")).toHaveText("9:30 AM");

  await page.locator("#quick-duration-chip").click();
  await expect(page.locator("#quick-duration-chip")).toHaveText("1 hr 30 min");

  await page.locator("#task-quick-input").fill("Shoot day prep");
  await page.locator("#task-quick-input").press("Enter");

  const chip = page.locator('#calendar-view [data-id]', { hasText: "Shoot day prep" });
  await expect(chip).toBeVisible();
  await expect(chip).toHaveAttribute("aria-label", /Shoot day prep, 9:30 AM – 11:00 AM/);

  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("random_notes_v1")));
  const event = stored.find(item => item.title === "Shoot day prep");
  expect(event.type).toBe("event");
  expect(event.dueDate).toBe("2026-11-18");
  expect(event.startTime).toBe("09:30");
  expect(event.durationMin).toBe(90);

  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);
  await openCalendarView(page, "month");
  await expect(page.locator('#calendar-view [data-id]', { hasText: "Shoot day prep" })).toBeVisible();
});

test("week and month capture plain tasks by default", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 4, 12, 0, 0));
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);
  await openCalendarView(page, "week");

  // The default is a task: no event fields and no time or duration chips.
  await expect(page.locator("#quick-time-chip")).toBeHidden();
  await expect(page.locator('#quick-kind [data-capture-kind="task"]')).toHaveAttribute("aria-pressed", "true");

  await page.locator("#task-quick-input").fill("Book the studio");
  await page.locator("#task-quick-input").press("Enter");

  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("random_notes_v1")));
  const task = stored.find(item => item.title === "Book the studio");
  expect(task.type).toBe("task");
  expect(task.dueDate).toBe("2026-11-04");
  expect(task.startTime).toBe("");
  expect(task.durationMin).toBe(0);
  await expect(page.locator('#calendar-view [data-id]', { hasText: "Book the studio" })).toBeVisible();

  // Leaving the calendar and coming back returns to the task default.
  await page.locator('#quick-kind [data-capture-kind="event"]').click();
  await expect(page.locator('#quick-kind [data-capture-kind="event"]')).toHaveAttribute("aria-pressed", "true");
  await openTodayView(page);
  await openCalendarView(page, "month");
  await expect(page.locator('#quick-kind [data-capture-kind="task"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#quick-time-chip")).toBeHidden();
});

test("events appear in Today without a task checkbox", async ({ page }) => {
  const today = todayValue();
  const tomorrow = addDaysValue(1);
  await page.evaluate(({ today, tomorrow }) => {
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { id: "task", type: "task", title: "Write the brief", body: "", dueDate: today, done: false, createdAt: Date.now(), updatedAt: Date.now() },
      { id: "event", type: "event", title: "Dentist", body: "", dueDate: today, startTime: "09:30", durationMin: 45, done: false, createdAt: Date.now() - 1, updatedAt: Date.now() - 1 },
      { id: "later", type: "event", title: "Studio booking", body: "", dueDate: tomorrow, startTime: "14:00", durationMin: 60, done: false, createdAt: Date.now() - 2, updatedAt: Date.now() - 2 }
    ]));
  }, { today, tomorrow });
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);

  const eventCard = page.locator("#task-list .event-card", { hasText: "Dentist" });
  await expect(eventCard).toBeVisible();
  await expect(eventCard).toContainText("9:30 AM – 10:15 AM");
  await expect(eventCard.locator(".check")).toHaveCount(0);
  await expect(page.locator("#task-list .task-card", { hasText: "Write the brief" }).locator(".check")).toBeVisible();
  await expect(page.getByText("Studio booking", { exact: true })).toBeHidden();
});

test("editing an event keeps its type and updates the time", async ({ page }) => {
  const today = todayValue();
  await page.evaluate(today => {
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { id: "event", type: "event", title: "Dentist", body: "", dueDate: today, startTime: "09:30", durationMin: 45, done: false, createdAt: Date.now(), updatedAt: Date.now() }
    ]));
  }, today);
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);

  await page.getByRole("button", { name: "Edit event: Dentist" }).click();
  await expect(page.getByRole("textbox", { name: "Event", exact: true })).toHaveValue("Dentist");
  await expect(page.locator("#task-time")).toHaveValue("09:30");
  await expect(page.locator("#task-duration")).toHaveValue("45");

  await page.locator("#task-time").fill("11:00");
  await page.locator("#task-duration").selectOption("90");
  await page.getByRole("button", { name: "Update Event" }).click();

  const eventCard = page.locator("#task-list .event-card", { hasText: "Dentist" });
  await expect(eventCard).toContainText("11:00 AM – 12:30 PM");
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("random_notes_v1")));
  expect(stored[0].type).toBe("event");
  expect(stored[0].startTime).toBe("11:00");
  expect(stored[0].durationMin).toBe(90);
});

test("exports a timed event with start and end times", async ({ page }) => {
  const today = todayValue();
  await page.evaluate(today => {
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { id: "event", type: "event", title: "Dentist", body: "", dueDate: today, startTime: "14:00", durationMin: 90, done: false, createdAt: Date.now(), updatedAt: Date.now() }
    ]));
  }, today);
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);

  page.once("dialog", dialog => dialog.accept());
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export today's tasks and events to calendar" }).click();
  const content = require("fs").readFileSync(await (await downloadPromise).path(), "utf8");

  expect(content).toContain("SUMMARY:Dentist");
  expect(content).toMatch(/DTSTART:\d{8}T\d{6}Z/);
  expect(content).toMatch(/DTEND:\d{8}T\d{6}Z/);
  expect(content).not.toContain("DTSTART;VALUE=DATE");
  expect(content).toContain("TRANSP:OPAQUE");

  const start = content.match(/DTSTART:(\d{8})T(\d{6})Z/);
  const end = content.match(/DTEND:(\d{8})T(\d{6})Z/);
  expect(start).toBeTruthy();
  expect(end).toBeTruthy();
  const toDate = match => Date.UTC(
    Number(match[1].slice(0, 4)),
    Number(match[1].slice(4, 6)) - 1,
    Number(match[1].slice(6, 8)),
    Number(match[2].slice(0, 2)),
    Number(match[2].slice(2, 4)),
    Number(match[2].slice(4, 6))
  );
  expect(toDate(end) - toDate(start)).toBe(90 * 60 * 1000);
});

test("planner handles a long task queue with compact expandable rows", async ({ page }) => {
  const viewport = page.viewportSize();
  if (viewport && viewport.width <= 780) test.skip();

  const today = todayValue();
  await page.evaluate(dueDate => {
    const now = Date.now();
    const tasks = Array.from({ length: 24 }, (_, index) => ({
      id: `task-${index}`,
      type: "task",
      title: `Queue task ${index + 1}`,
      body: `Details for queue task ${index + 1}`,
      dueDate,
      done: false,
      createdAt: now - index,
      updatedAt: now - index
    }));
    localStorage.setItem("random_notes_v1", JSON.stringify(tasks));
  }, today);
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);

  const taskList = page.getByLabel("Saved tasks");
  await expect(taskList.getByRole("heading", { name: "Queue task 1", exact: true })).toBeVisible();

  const scrollState = await taskList.evaluate(element => ({
    clientHeight: element.clientHeight,
    scrollHeight: element.scrollHeight,
    overflowY: getComputedStyle(element).overflowY
  }));
  expect(scrollState.scrollHeight).toBeGreaterThan(scrollState.clientHeight);
  expect(scrollState.overflowY).toBe("auto");

  const firstTask = page.getByRole("group", { name: "Task Queue task 1", exact: true });
  await expect(firstTask.locator(".task-details")).toBeHidden();
  await firstTask.click();
  await expect(firstTask.locator(".task-details")).toBeVisible();
});

test("a resized planner keeps its task list above quick capture", async ({ page }) => {
  const viewport = page.viewportSize();
  if (viewport && viewport.width <= 780) test.skip();

  const today = todayValue();
  await page.evaluate(dueDate => {
    const now = Date.now();
    const tasks = Array.from({ length: 10 }, (_, index) => ({
      id: `resized-task-${index}`,
      type: "task",
      title: `Resized task ${index + 1}`,
      body: "",
      dueDate,
      done: false,
      createdAt: now - index,
      updatedAt: now - index
    }));
    localStorage.setItem("random_notes_v1", JSON.stringify(tasks));
    localStorage.setItem("random_notes_window_positions_v1", JSON.stringify({
      planner: { left: 100, top: 60, width: 960, height: 600 }
    }));
  }, today);
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);

  const taskList = page.getByLabel("Saved tasks");
  const quickForm = page.locator("#task-quick-form");
  const status = page.locator(".planner-status");
  await expect(taskList.getByRole("heading", { name: "Resized task 1", exact: true })).toBeVisible();

  const [listBox, quickBox, statusBox] = await Promise.all([
    taskList.boundingBox(),
    quickForm.boundingBox(),
    status.boundingBox()
  ]);
  expect(listBox.y + listBox.height).toBeLessThanOrEqual(quickBox.y + 1);
  expect(quickBox.y + quickBox.height).toBeLessThanOrEqual(statusBox.y + 1);

  const scrollState = await taskList.evaluate(element => ({
    clientHeight: element.clientHeight,
    scrollHeight: element.scrollHeight
  }));
  expect(scrollState.scrollHeight).toBeGreaterThan(scrollState.clientHeight);
});

test("quick capture stays above the dock on a short screen", async ({ page }) => {
  const viewport = page.viewportSize();
  if (viewport && viewport.width <= 780) test.skip();

  await page.setViewportSize({ width: 1280, height: 800 });
  const today = todayValue();
  await page.evaluate(dueDate => {
    const now = Date.now();
    const tasks = Array.from({ length: 12 }, (_, index) => ({
      id: `short-task-${index}`,
      type: "task",
      title: `Short screen task ${index + 1}`,
      body: "",
      dueDate,
      done: false,
      createdAt: now - index,
      updatedAt: now - index
    }));
    localStorage.setItem("random_notes_v1", JSON.stringify(tasks));
  }, today);
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);

  const quickInput = page.locator("#task-quick-input");
  const quickForm = page.locator("#task-quick-form");
  const dock = page.locator(".taskbar");
  await expect(quickInput).toBeVisible();

  const [formBox, dockBox] = await Promise.all([quickForm.boundingBox(), dock.boundingBox()]);
  expect(formBox.y + formBox.height).toBeLessThanOrEqual(dockBox.y + 1);
  expect(formBox.y + formBox.height).toBeLessThanOrEqual(800);

  // Playwright refuses to click if the dock (or anything else) covers it.
  await quickInput.click();
  await quickInput.fill("Added on a short screen");
  await quickInput.press("Enter");
  const taskList = page.getByLabel("Saved tasks");
  await expect(taskList.getByRole("heading", { name: "Added on a short screen", exact: true })).toBeVisible();
});

test("notes view captures loose thoughts separately", async ({ page }) => {
  await openNotesSurface(page);
  await expect(page.getByRole("heading", { name: "notes", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "saved notes", exact: true })).toBeVisible();
  await expect(page.locator("#note-body")).toBeVisible();
  await expect(page.getByRole("button", { name: "+ Add Note" })).toBeVisible();

  await page.getByRole("textbox", { name: "body" }).fill("Hook idea\nTry a softer intro before the task list.");
  await page.getByRole("button", { name: "+ Add Note" }).click();

  await expect(page.getByText("1 note")).toBeVisible();
  const notePreview = page.getByRole("group", { name: "Note preview" });
  await expect(notePreview.locator(".note-preview")).toContainText("Hook idea");
  await notePreview.click();
  const notePopup = page.getByRole("dialog", { name: /Note \|/ });
  await expect(notePopup).toBeVisible();
  await expect(notePopup.locator("#note-popup-text")).toContainText("Try a softer intro before the task list.");
  await notePopup.getByRole("button", { name: "Done" }).click();
  await expect(notePopup).toBeHidden();

  await openPlannerSurface(page);
  await expect(page.getByLabel("Saved tasks").getByText("Hook idea")).toBeHidden();

  await page.reload({ waitUntil: "domcontentloaded" });
  await openNotesSurface(page);
  await expect(page.getByRole("group", { name: "Note preview" }).locator(".note-preview")).toContainText("Hook idea");
});

test("exports a JSON backup of local items", async ({ page }) => {
  const now = Date.now();
  await page.evaluate(now => {
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { id: "backup-note", type: "note", title: "Backup note", body: "Keep this safe", dueDate: "", done: false, createdAt: now, updatedAt: now }
    ]));
  }, now);
  await page.reload({ waitUntil: "domcontentloaded" });
  await openNotesSurface(page);

  await page.getByRole("button", { name: "Sync" }).click();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export backup" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^random-notes-backup-\d{4}-\d{2}-\d{2}\.json$/);

  const path = await download.path();
  const backup = JSON.parse(require("fs").readFileSync(path, "utf8"));
  expect(backup.app).toBe("random-notes-planner");
  expect(backup.items).toHaveLength(1);
  expect(backup.items[0].body).toBe("Keep this safe");
});

test("imports a JSON backup by merging with local items", async ({ page }) => {
  const now = Date.now();
  await page.evaluate(now => {
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { id: "local-note", type: "note", title: "Local note", body: "Already here", dueDate: "", done: false, createdAt: now, updatedAt: now }
    ]));
  }, now);
  await page.reload({ waitUntil: "domcontentloaded" });
  await openNotesSurface(page);
  await page.getByRole("button", { name: "Sync" }).click();

  page.once("dialog", async dialog => {
    expect(dialog.message()).toContain("Import 1 item from backup?");
    await dialog.accept();
  });
  await page.locator("#backup-file").setInputFiles({
    name: "random-notes-backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({
      app: "random-notes-planner",
      version: 1,
      items: [
        { id: "imported-note", type: "note", title: "Imported note", body: "From backup", dueDate: "", done: false, createdAt: now + 1, updatedAt: now + 1 }
      ]
    }))
  });

  await expect(page.getByText("2 notes")).toBeVisible();
  await expect(page.getByRole("group", { name: "Note preview" }).filter({ hasText: "Already here" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Note preview" }).filter({ hasText: "From backup" })).toBeVisible();
});

test("notes can be searched and filtered", async ({ page }) => {
  const now = Date.now();
  const lastWeek = now - 8 * 24 * 60 * 60 * 1000;
  await page.evaluate(({ now, lastWeek }) => {
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { id: "one", type: "note", title: "Today clip", body: "Find the color reference", dueDate: "", done: false, createdAt: now, updatedAt: now },
      { id: "two", type: "note", title: "Archive idea", body: "Old location note", dueDate: "", done: false, createdAt: lastWeek, updatedAt: lastWeek },
      { id: "three", type: "note", title: "Morning note", body: "Call sheet question", dueDate: "", done: false, createdAt: now, updatedAt: now }
    ]));
  }, { now, lastWeek });
  await page.reload({ waitUntil: "domcontentloaded" });
  await openNotesSurface(page);

  const notesWindow = page.getByLabel("Notes app");
  await expect(notesWindow.getByText("3 notes")).toBeVisible();

  await notesWindow.getByRole("searchbox", { name: "Search notes" }).fill("color");
  await expect(notesWindow.getByText("1 of 3 notes")).toBeVisible();
  await expect(notesWindow.locator(".note-preview", { hasText: "Find the color reference" })).toBeVisible();
  await expect(notesWindow.locator(".note-preview", { hasText: "Old location note" })).toBeHidden();

  await notesWindow.getByRole("button", { name: "Filter notes by timeline" }).click();
  await notesWindow.getByRole("menuitemradio", { name: "Today" }).click();
  await expect(notesWindow.getByText("1 of 3 notes")).toBeVisible();

  await notesWindow.getByRole("searchbox", { name: "Search notes" }).fill("");
  await expect(notesWindow.getByText("2 of 3 notes")).toBeVisible();
  await expect(notesWindow.locator(".note-preview", { hasText: "Old location note" })).toBeHidden();

  await notesWindow.getByRole("button", { name: "Filter notes by timeline" }).click();
  await notesWindow.getByRole("menuitemradio", { name: "All" }).click();
  await expect(notesWindow.getByText("3 notes")).toBeVisible();
  await expect(notesWindow.locator(".note-preview", { hasText: "Old location note" })).toBeVisible();
});

test("notes list reveals large archives in batches", async ({ page }) => {
  const now = Date.now();
  await page.evaluate(now => {
    const notes = Array.from({ length: 25 }, (_, index) => ({
      id: `note-${index}`,
      type: "note",
      title: `Archive note ${index + 1}`,
      body: index === 24 ? "Deep archive keyword" : `Archive note ${index + 1}`,
      dueDate: "",
      done: false,
      createdAt: now - index,
      updatedAt: now - index
    }));
    localStorage.setItem("random_notes_v1", JSON.stringify(notes));
  }, now);
  await page.reload({ waitUntil: "domcontentloaded" });
  await openNotesSurface(page);

  const notesWindow = page.getByLabel("Notes app");
  await expect(notesWindow.getByText("25 notes")).toBeVisible();
  await expect(notesWindow.locator(".note-card")).toHaveCount(10);
  await expect(notesWindow.getByRole("button", { name: "Show 10 more" })).toBeVisible();

  await notesWindow.getByRole("button", { name: "Show 10 more" }).click();
  await expect(notesWindow.locator(".note-card")).toHaveCount(20);
  await expect(notesWindow.getByRole("button", { name: "Show 5 more" })).toBeVisible();
  expect(await page.evaluate(() => document.getElementById("note-list").contains(document.activeElement))).toBe(true);

  await notesWindow.getByRole("button", { name: "Show 5 more" }).click();
  await expect(notesWindow.locator(".note-card")).toHaveCount(25);
  expect(await page.evaluate(() => document.getElementById("note-list").contains(document.activeElement))).toBe(true);

  await notesWindow.getByRole("searchbox", { name: "Search notes" }).fill("Deep archive keyword");
  await expect(notesWindow.getByText("1 of 25 notes")).toBeVisible();
  await expect(notesWindow.locator(".note-card")).toHaveCount(1);
  await expect(notesWindow.locator(".note-preview")).toContainText("Deep archive keyword");
  await expect(notesWindow.getByRole("button", { name: /Show .* more/ })).toHaveCount(0);
});

test("short notes do not show expansion controls", async ({ page }) => {
  const now = Date.now();
  await page.evaluate(now => {
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { id: "short", type: "note", title: "Short note", body: "Buy stamps", dueDate: "", done: false, createdAt: now, updatedAt: now },
      { id: "long", type: "note", title: "Long note", body: "This note is intentionally long enough to require a preview control because the full text should not all be treated as already visible in the compact archive.", dueDate: "", done: false, createdAt: now - 1, updatedAt: now - 1 }
    ]));
  }, now);
  await page.reload({ waitUntil: "domcontentloaded" });
  await openNotesSurface(page);

  const notesWindow = page.getByLabel("Notes app");
  const shortNote = notesWindow.locator(".note-card", { hasText: "Buy stamps" });
  await expect(shortNote.getByRole("button", { name: "Show full note" })).toHaveCount(0);

  const longNote = notesWindow.locator(".note-card", { hasText: "This note is intentionally long" });
  await expect(longNote.getByRole("button", { name: "Show full note" })).toBeVisible();
});

test("long note previews wrap without clipping actions", async ({ page }) => {
  const longPreview = "I want to study human-centered digital product design focusing on how designers understand complex workflows and make better tools";
  await page.evaluate(body => {
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { id: "long-preview", type: "note", title: body, body, dueDate: "", done: false, createdAt: Date.now(), updatedAt: Date.now() }
    ]));
  }, longPreview);
  await page.reload({ waitUntil: "domcontentloaded" });
  await openNotesSurface(page);

  const note = page.getByLabel("Notes app").locator(".note-card", { hasText: "human-centered" });
  await expect(note).toBeVisible();
  const layout = await note.evaluate(element => {
    const preview = element.querySelector(".note-preview");
    return {
      cardOverflows: element.scrollWidth > element.clientWidth + 1,
      previewOverflows: preview.scrollWidth > preview.clientWidth + 1,
      actionsWidth: element.querySelector(".note-actions").getBoundingClientRect().width
    };
  });
  expect(layout.cardOverflows).toBe(false);
  expect(layout.previewOverflows).toBe(false);
  expect(layout.actionsWidth).toBeGreaterThan(0);
});

test("notes can be copied and long notes open in a popup", async ({ page }) => {
  const noteBody = "This note should copy cleanly.\nIt is long enough to open in a popup instead of expanding inside the card.";
  await page.evaluate(body => {
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { id: "copy-note", type: "note", title: "Copy note", body, dueDate: "", done: false, createdAt: Date.now(), updatedAt: Date.now() }
    ]));
  }, noteBody);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.evaluate(() => {
    window.__copiedText = "";
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async text => {
          window.__copiedText = text;
        }
      }
    });
  });
  await openNotesSurface(page);

  const note = page.getByLabel("Notes app").locator(".note-card", { hasText: "This note should copy cleanly" });
  await note.getByRole("button", { name: "Copy note" }).click();
  await expect(page.locator("#toast")).toHaveText("Note copied.");
  await expect.poll(() => page.evaluate(() => window.__copiedText)).toBe(noteBody);

  await note.getByRole("button", { name: "Show full note" }).click();
  const notePopup = page.getByRole("dialog", { name: /Note \|/ });
  await expect(notePopup).toBeVisible();
  await expect(notePopup.locator("#note-popup-text")).toContainText("instead of expanding inside the card");

  const popupStyle = await notePopup.locator("#note-popup-text").evaluate(element => {
    const styles = getComputedStyle(element);
    return {
      whiteSpace: styles.whiteSpace,
      overflowY: styles.overflowY
    };
  });
  expect(popupStyle.whiteSpace).toBe("pre-wrap");
  expect(["auto", "scroll"]).toContain(popupStyle.overflowY);

  await notePopup.getByRole("button", { name: "Close full note" }).click();
  await expect(notePopup).toBeHidden();
});

test("note popup respects a reduced mobile visual viewport", async ({ page }) => {
  const viewport = page.viewportSize();
  if (!viewport || viewport.width > 520) test.skip();

  await page.addInitScript(() => {
    const listeners = {};
    Object.defineProperty(window, "visualViewport", {
      configurable: true,
      value: {
        height: 520,
        offsetTop: 0,
        addEventListener: (name, callback) => {
          listeners[name] = callback;
        },
        removeEventListener: () => {}
      }
    });
  });

  await page.evaluate(() => {
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { id: "reduced", type: "note", title: "Reduced viewport", body: "This note opens while mobile browser controls reduce the real visible area.\n\nThe popup actions should stay above the taskbar.", dueDate: "", done: false, createdAt: Date.now(), updatedAt: Date.now() }
    ]));
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await openNotesSurface(page);
  await page.getByRole("button", { name: "Show full note" }).click();

  const popupBox = await page.locator(".note-popup-window").boundingBox();
  const actionsBox = await page.locator(".note-popup-actions").boundingBox();
  expect(popupBox).not.toBeNull();
  expect(actionsBox).not.toBeNull();
  expect(popupBox.y + popupBox.height).toBeLessThanOrEqual(520 - 28 + 1);
  expect(actionsBox.y + actionsBox.height).toBeLessThanOrEqual(520 - 28 + 1);
});

test("delete asks for confirmation", async ({ page }) => {
  await page.evaluate(today => {
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { id: "one", type: "task", title: "Keep or remove this", body: "Decide", dueDate: today, done: false, createdAt: Date.now(), updatedAt: Date.now() }
    ]));
  }, todayValue());
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);

  page.once("dialog", async dialog => {
    expect(dialog.message()).toContain("Delete this task?");
    await dialog.dismiss();
  });
  await page.getByRole("button", { name: "Delete task" }).click();
  await expect(page.getByLabel("Saved tasks").getByText("Keep or remove this")).toBeVisible();
  await expect(page.locator("#toast")).toHaveText("Item kept.");

  page.once("dialog", async dialog => {
    expect(dialog.message()).toContain("Delete this task?");
    await dialog.accept();
  });
  await page.getByRole("button", { name: "Delete task" }).click();
  await expect(page.getByLabel("Saved tasks").getByText("Keep or remove this")).toBeHidden();
  await expect(page.locator("#toast")).toHaveText("Item deleted.");
});

test("edit updates a task in place", async ({ page }) => {
  await page.evaluate(today => {
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { id: "one", type: "task", title: "Rewrite this task", body: "Tighten copy", dueDate: today, done: false, createdAt: Date.now(), updatedAt: Date.now() }
    ]));
  }, todayValue());
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);

  await page.getByRole("button", { name: "Edit task" }).click();
  await expect(page.getByRole("textbox", { name: "Task", exact: true })).toHaveValue("Rewrite this task");
  await expect(page.getByRole("textbox", { name: "Details" })).toHaveCount(0);
  await expect(page.getByLabel("Saved tasks").getByText("Rewrite this task")).toBeVisible();

  await page.getByRole("textbox", { name: "Task", exact: true }).fill("Rewrite this task again");
  await page.getByRole("button", { name: "Update Task" }).click();

  await expect(page.getByLabel("Saved tasks").getByText("Rewrite this task again")).toBeVisible();
  await expect(page.getByLabel("Saved tasks").getByText("Rewrite this task", { exact: true })).toBeHidden();
  await expect(page.locator("#toast")).toHaveText("Task updated.");
});

test("Today shows only open work and hides every checked-off task", async ({ page }) => {
  const today = todayValue();
  const yesterday = addDaysValue(-1);
  const lastWeek = addDaysValue(-9);
  await page.evaluate(({ today, yesterday, lastWeek }) => {
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { id: "open", type: "task", title: "Open task", body: "", dueDate: today, done: false, createdAt: Date.now(), updatedAt: Date.now() },
      { id: "done", type: "task", title: "Done today", body: "", dueDate: today, done: true, createdAt: Date.now() - 1, updatedAt: Date.now() - 1 },
      { id: "late", type: "task", title: "Late but open", body: "", dueDate: yesterday, done: false, createdAt: Date.now() - 2, updatedAt: Date.now() - 2 },
      { id: "old-done", type: "task", title: "Done last week", body: "", dueDate: lastWeek, done: true, createdAt: Date.now() - 3, updatedAt: Date.now() - 9 * 86400000 }
    ]));
  }, { today, yesterday, lastWeek });
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);

  const saved = page.getByLabel("Saved tasks");
  await expect(saved.getByText("Open task")).toBeVisible();
  await expect(saved.getByText("Late but open")).toBeVisible();
  // Checked-off work leaves Today whether it was finished today or earlier;
  // the calendar views still keep it reviewable on its day.
  await expect(saved.getByText("Done today")).toHaveCount(0);
  await expect(saved.getByText("Done last week")).toHaveCount(0);

  // There is no status filter any more: Today is the filter.
  await expect(page.getByRole("button", { name: "Task status filter" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "All", exact: true })).toHaveCount(0);
});

test("migrates old note and todo entries", async ({ page }) => {
  await page.evaluate(() => {
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { id: "old-task", note: "Launch thought", todo: "Send checklist", done: false, ts: Date.now() },
      { id: "old-note", note: "Plain note", todo: "", done: false, ts: Date.now() }
    ]));
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);

  await expect(page.getByLabel("Saved tasks").getByText("Send checklist")).toBeVisible();
  const migratedTask = page.getByRole("group", { name: "Task Send checklist" });
  await expect(migratedTask.locator(".task-details")).toBeHidden();
  await migratedTask.click();
  await expect(migratedTask.locator(".task-details")).toContainText("Launch thought");

  await openNotesSurface(page);
  await expect(page.getByRole("group", { name: "Note preview" }).locator(".note-preview")).toContainText("Plain note");
});

test("desktop window controls open, minimize, close, and full screen", async ({ page }) => {
  const plannerWindow = page.getByLabel("Planner app");

  await expect(plannerWindow).toBeHidden();
  await page.getByRole("button", { name: "Open Planner" }).click();
  await expect(plannerWindow).toBeVisible();

  await page.getByRole("button", { name: "Full screen Planner" }).click();
  await expect(plannerWindow).toHaveClass(/window-fullscreen/);

  await page.getByRole("button", { name: "Full screen Planner" }).click();
  await expect(plannerWindow).not.toHaveClass(/window-fullscreen/);

  await page.getByRole("button", { name: "Minimize Planner" }).click();
  await expect(plannerWindow).toBeHidden();

  await page.getByRole("button", { name: "Open Planner" }).click();
  await expect(plannerWindow).toBeVisible();

  await page.getByRole("button", { name: "Close Planner" }).click();
  await expect(plannerWindow).toBeHidden();

  await page.getByRole("button", { name: "Open Planner" }).click();
  await expect(plannerWindow).toBeVisible();
});

test("traffic light targets extend beyond the visible dot", async ({ page }) => {
  await page.getByRole("button", { name: "Open Planner" }).click();
  const plannerWindow = page.getByLabel("Planner app");
  await expect(plannerWindow).toBeVisible();

  const close = page.getByRole("button", { name: "Close Planner" });
  const box = await close.boundingBox();
  expect(box.width).toBeGreaterThanOrEqual(20);
  expect(box.height).toBeGreaterThanOrEqual(20);

  // Click just inside the transparent edge of the target, outside the visible dot.
  await page.mouse.click(box.x + 1, box.y + box.height / 2);
  await expect(plannerWindow).toBeHidden();
});

test("window controls sit before the centered window title", async ({ page }) => {
  await page.getByRole("button", { name: "Open Planner" }).click();
  const plannerWindow = page.getByLabel("Planner app");
  await expect(plannerWindow).toBeVisible();

  const layout = await plannerWindow.evaluate(windowEl => {
    const titlebar = windowEl.querySelector(".window-titlebar");
    const controls = titlebar.querySelector(".window-controls");
    const title = titlebar.querySelector(".window-title");
    const barRect = titlebar.getBoundingClientRect();
    const controlsRect = controls.getBoundingClientRect();
    const titleRect = title.getBoundingClientRect();
    return {
      controlsBeforeTitle: controlsRect.right <= titleRect.left,
      titleCentered: Math.abs((titleRect.left + titleRect.width / 2) - (barRect.left + barRect.width / 2)) < 2
    };
  });

  expect(layout.controlsBeforeTitle).toBe(true);
  expect(layout.titleCentered).toBe(true);
});

test("taskbar buttons open windows and start shows desktop", async ({ page }) => {
  const taskbar = page.getByLabel("Taskbar");
  const plannerWindow = page.getByLabel("Planner app");
  const notesWindow = page.getByLabel("Notes app");

  await taskbar.getByRole("button", { name: "Planner" }).click();
  await expect(plannerWindow).toBeVisible();
  await expect(taskbar.getByRole("button", { name: "Planner" })).toHaveAttribute("aria-pressed", "true");

  await taskbar.getByRole("button", { name: "Notes" }).click();
  await expect(notesWindow).toBeVisible();
  await expect(notesWindow).toHaveClass(/active-surface/);
  await expect(taskbar.getByRole("button", { name: "Notes" })).toHaveAttribute("aria-pressed", "true");

  await taskbar.getByRole("button", { name: "Start" }).click();
  await expect(plannerWindow).toBeHidden();
  await expect(notesWindow).toBeHidden();
});

test("desktop icons bring opened windows to the front", async ({ page }) => {
  const viewport = page.viewportSize();
  if (viewport && viewport.width <= 780) test.skip();

  await page.getByRole("button", { name: "Open Planner" }).click();
  await page.getByRole("button", { name: "Open Notes" }).click();

  const notesWindow = page.getByLabel("Notes app");
  await expect(notesWindow).toBeVisible();
  await expect(notesWindow).toHaveClass(/active-surface/);

  let frontWindow = await page.evaluate(() => {
    const titlebar = document.querySelector("[data-surface='notes'] .window-titlebar");
    const rect = titlebar.getBoundingClientRect();
    return document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)?.closest("[data-surface]")?.dataset.surface;
  });
  expect(frontWindow).toBe("notes");

  await page.getByRole("button", { name: "Open README" }).click();

  const readmeWindow = page.getByLabel("README app");
  await expect(readmeWindow).toBeVisible();
  await expect(readmeWindow).toHaveClass(/active-surface/);

  frontWindow = await page.evaluate(() => {
    const titlebar = document.querySelector("[data-surface='readme'] .window-titlebar");
    const rect = titlebar.getBoundingClientRect();
    return document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)?.closest("[data-surface]")?.dataset.surface;
  });
  expect(frontWindow).toBe("readme");
});

test("desktop icons recover windows from stale offscreen positions", async ({ page }) => {
  const viewport = page.viewportSize();
  if (viewport && viewport.width <= 780) test.skip();

  await page.evaluate(() => {
    localStorage.setItem("random_notes_window_positions_v1", JSON.stringify({
      notes: { left: 9999, top: 9999, width: 380, zIndex: "4" }
    }));
  });
  await page.reload({ waitUntil: "domcontentloaded" });

  await page.getByRole("button", { name: "Open Planner" }).click();
  await page.getByRole("button", { name: "Open Notes" }).click();

  const notesWindow = page.getByLabel("Notes app");
  await expect(notesWindow).toBeVisible();
  await expect(notesWindow).toHaveClass(/active-surface/);

  const result = await page.evaluate(() => {
    const notes = document.querySelector("[data-surface='notes']");
    const titlebar = notes.querySelector(".window-titlebar");
    const rect = notes.getBoundingClientRect();
    const titleRect = titlebar.getBoundingClientRect();
    return {
      visibleHorizontally: rect.left < window.innerWidth - 96 && rect.right > 96,
      visibleVertically: rect.top < window.innerHeight - 68 && rect.bottom > 96,
      frontWindow: document.elementFromPoint(
        titleRect.left + Math.min(titleRect.width / 2, 120),
        titleRect.top + titleRect.height / 2
      )?.closest("[data-surface]")?.dataset.surface
    };
  });

  expect(result.visibleHorizontally).toBe(true);
  expect(result.visibleVertically).toBe(true);
  expect(result.frontWindow).toBe("notes");
});

test("desktop icons can be dragged and keep their position", async ({ page }) => {
  const viewport = page.viewportSize();
  if (viewport && viewport.width <= 780) test.skip();

  const plannerIcon = page.getByRole("button", { name: "Open Planner" });
  const before = await plannerIcon.boundingBox();
  expect(before).toBeTruthy();

  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
  await page.mouse.down();
  await page.mouse.move(before.x + before.width / 2 + 96, before.y + before.height / 2 + 72, { steps: 4 });
  await page.mouse.up();

  const after = await plannerIcon.boundingBox();
  expect(after.x).toBeGreaterThan(before.x + 80);
  expect(after.y).toBeGreaterThan(before.y + 56);
  await expect(page.getByLabel("Planner app")).toBeHidden();

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("random_notes_icon_positions_v1")));
  expect(saved.planner.left).toBeCloseTo(after.x, 1);
  expect(saved.planner.top).toBeCloseTo(after.y, 1);

  await page.reload({ waitUntil: "domcontentloaded" });
  const restored = await plannerIcon.boundingBox();
  expect(restored.x).toBeCloseTo(after.x, 1);
  expect(restored.y).toBeCloseTo(after.y, 1);
});

test("desktop windows can be dragged and keep their position", async ({ page }) => {
  const viewport = page.viewportSize();
  if (viewport && viewport.width <= 780) test.skip();

  await page.getByRole("button", { name: "Open Notes" }).click();
  const notesWindow = page.getByLabel("Notes app");
  await expect(notesWindow).toBeVisible();

  const before = await notesWindow.boundingBox();
  const titlebar = notesWindow.locator(".window-titlebar");
  const handle = await titlebar.boundingBox();
  expect(before).toBeTruthy();
  expect(handle).toBeTruthy();

  // Traffic lights sit in the top-left of the title bar, so grab a neutral area.
  const grabX = handle.x + handle.width - 100;
  await page.mouse.move(grabX, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(grabX - 90, handle.y + 68, { steps: 8 });
  await page.mouse.up();

  const after = await notesWindow.boundingBox();
  expect(Math.abs(after.x - before.x)).toBeGreaterThan(20);
  expect(Math.abs(after.y - before.y)).toBeGreaterThan(20);

  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Open Notes" }).click();
  const restored = await page.getByLabel("Notes app").boundingBox();
  expect(Math.abs(restored.x - after.x)).toBeLessThanOrEqual(3);
  expect(Math.abs(restored.y - after.y)).toBeLessThanOrEqual(3);
});

test("desktop windows can be dragged upward", async ({ page }) => {
  const viewport = page.viewportSize();
  if (viewport && viewport.width <= 780) test.skip();

  await page.getByRole("button", { name: "Open Planner" }).click();
  const plannerWindow = page.getByLabel("Planner app");
  await expect(plannerWindow).toBeVisible();

  const before = await plannerWindow.boundingBox();
  const titlebar = plannerWindow.locator(".window-titlebar");
  const handle = await titlebar.boundingBox();
  expect(before).toBeTruthy();
  expect(handle).toBeTruthy();

  // Traffic lights sit in the top-left of the title bar, so grab a neutral area.
  const grabX = handle.x + handle.width - 100;
  await page.mouse.move(grabX, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(grabX + 16, handle.y - 120, { steps: 8 });
  await page.mouse.up();

  const after = await plannerWindow.boundingBox();
  expect(after.y).toBeLessThan(before.y - 20);
  expect(after.y).toBeGreaterThanOrEqual(0);
});

test("desktop windows can be resized and keep their size", async ({ page }) => {
  const viewport = page.viewportSize();
  if (viewport && viewport.width <= 780) test.skip();

  await page.getByRole("button", { name: "Open Planner" }).click();
  const plannerWindow = page.getByLabel("Planner app");
  await expect(plannerWindow).toBeVisible();

  const before = await plannerWindow.boundingBox();
  const rightGrip = await plannerWindow.locator('.window-resize-handle[data-resize="e"]').boundingBox();
  const cornerGrip = await plannerWindow.locator('.window-resize-handle[data-resize="se"]').boundingBox();
  expect(before).toBeTruthy();
  expect(rightGrip).toBeTruthy();
  expect(cornerGrip).toBeTruthy();

  // The right edge is the main resize affordance: drag it wider.
  const rightX = rightGrip.x + rightGrip.width / 2;
  const rightY = rightGrip.y + rightGrip.height / 2;
  const rightHit = await page.evaluate(({ x, y }) => {
    const element = document.elementFromPoint(x, y);
    return element && element.dataset ? element.dataset.resize : null;
  }, { x: rightX, y: rightY });
  expect(rightHit).toBe("e");

  await page.mouse.move(rightX, rightY);
  await page.mouse.down();
  await page.mouse.move(rightX + 180, rightY, { steps: 8 });
  await page.mouse.up();

  const wider = await plannerWindow.boundingBox();
  expect(wider.width).toBeGreaterThan(before.width + 100);

  // The bottom-right corner still changes the height. Re-query it because the
  // window (and therefore the grip) moved when it got wider.
  const movedCorner = await plannerWindow.locator('.window-resize-handle[data-resize="se"]').boundingBox();
  const cornerX = movedCorner.x + movedCorner.width / 2;
  const cornerY = movedCorner.y + movedCorner.height / 2;
  await page.mouse.move(cornerX, cornerY);
  await page.mouse.down();
  await page.mouse.move(cornerX, cornerY + 120, { steps: 8 });
  await page.mouse.up();

  const after = await plannerWindow.boundingBox();
  expect(after.height).toBeGreaterThan(before.height + 60);

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("random_notes_window_positions_v1")).planner);
  expect(saved.width).toBeGreaterThan(before.width);
  expect(saved.height).toBeGreaterThan(before.height);

  // Full screen must ignore the custom height and restore it afterwards.
  await plannerWindow.getByRole("button", { name: "Full screen Planner" }).click();
  const fullscreen = await plannerWindow.boundingBox();
  expect(fullscreen.width).toBeGreaterThan(after.width);
  await plannerWindow.getByRole("button", { name: "Full screen Planner" }).click();

  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Open Planner" }).click();
  const restored = await page.getByLabel("Planner app").boundingBox();
  expect(Math.abs(restored.width - after.width)).toBeLessThanOrEqual(3);
  expect(Math.abs(restored.height - after.height)).toBeLessThanOrEqual(3);
});

test("calendar and add-task form stay separated in a short window", async ({ page }) => {
  const viewport = page.viewportSize();
  if (viewport && viewport.width <= 780) test.skip();

  await page.clock.setFixedTime(new Date(2026, 10, 4, 12, 0, 0));
  await page.evaluate(() => {
    localStorage.setItem("random_notes_window_positions_v1", JSON.stringify({
      planner: { left: 100, top: 90, width: 1000, height: 500 }
    }));
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);
  await openCalendarView(page, "month");

  await page.locator('.calendar-day[data-date="2026-11-28"] .calendar-day-num').click();
  await page.getByRole("button", { name: "+ Add task" }).click();

  const calendarBox = await page.locator("#calendar-view").boundingBox();
  const formBox = await page.locator("#task-form").boundingBox();
  expect(calendarBox).toBeTruthy();
  expect(formBox).toBeTruthy();
  expect(formBox.y).toBeGreaterThanOrEqual(calendarBox.y + calendarBox.height - 1);
  await expect(page.locator("#task-title")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save" })).toBeVisible();
});

test("right edge grip stays reachable on short screens", async ({ page }) => {
  const viewport = page.viewportSize();
  if (viewport && viewport.width <= 780) test.skip();

  await page.setViewportSize({ width: 1000, height: 768 });
  await page.getByRole("button", { name: "Open Planner" }).click();
  const plannerWindow = page.getByLabel("Planner app");
  await expect(plannerWindow).toBeVisible();

  const before = await plannerWindow.boundingBox();
  const grip = await plannerWindow.locator('.window-resize-handle[data-resize="e"]').boundingBox();
  expect(grip).toBeTruthy();

  const x = grip.x + grip.width / 2;
  const y = grip.y + grip.height / 2;
  const hit = await page.evaluate(({ pointX, pointY }) => {
    const element = document.elementFromPoint(pointX, pointY);
    return element && element.dataset ? element.dataset.resize : null;
  }, { pointX: x, pointY: y });
  expect(hit).toBe("e");

  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 120, y, { steps: 8 });
  await page.mouse.up();

  const after = await plannerWindow.boundingBox();
  expect(after.width).toBeGreaterThan(before.width + 80);
});

test("day panel docks beside the calendar instead of over it", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 4, 12, 0, 0));
  await openPlannerSurface(page);
  await openCalendarView(page, "month");

  const day = page.locator('.calendar-day[data-date="2026-11-04"]');
  await day.focus();
  await page.keyboard.press("Enter");

  const panel = page.locator("#day-popup");
  await expect(panel).toBeVisible();
  // Let the slide-in finish so the measured box is the settled one.
  await panel.evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)));
  // Non-modal: the app behind the panel stays usable, so no inert background.
  await expect(page.locator("#main-content")).not.toHaveAttribute("inert", "");
  await expect(page.locator(".taskbar")).not.toHaveAttribute("inert", "");

  const geometry = await page.evaluate(() => {
    const box = element => {
      const rect = element.getBoundingClientRect();
      return {
        left: Math.round(rect.left),
        top: Math.round(rect.top),
        right: Math.round(rect.right),
        bottom: Math.round(rect.bottom),
        width: Math.round(rect.width)
      };
    };
    return {
      panel: box(document.getElementById("day-popup")),
      win: box(document.querySelector(".planner-window")),
      viewport: { width: window.innerWidth, height: window.innerHeight }
    };
  });
  // There is no scrim left behind: the card is either a companion beside the
  // window or a bottom sheet over its lower half.
  await expect(page.locator(".day-popup-backdrop")).toHaveCount(0);
  expect(geometry.panel.top).toBeGreaterThanOrEqual(0);
  expect(geometry.panel.right).toBeLessThanOrEqual(geometry.viewport.width);
  if (geometry.panel.left >= geometry.win.right) {
    expect(geometry.panel.width).toBeLessThan(geometry.win.width * 0.6);
  } else {
    expect(geometry.panel.width).toBeGreaterThan(geometry.win.width * 0.6);
    expect(geometry.panel.width).toBeLessThanOrEqual(geometry.win.width);
    expect(geometry.panel.bottom).toBeLessThanOrEqual(geometry.viewport.height);
  }

  // Where the panel is a companion card, the calendar stays reachable beside
  // it, so clicking another day retargets the open panel instead of stacking a
  // second one or dismissing it. The sheet covers the grid, so there is nothing
  // visible to click there.
  let expectedDay = "2026-11-04";
  if (geometry.panel.width < geometry.win.width - 8) {
    await page.locator('.calendar-day[data-date="2026-11-02"] .calendar-day-num').click();
    await expect(page.locator("#day-popup-title")).toHaveText(/ 2$/);
    await expect(panel).toHaveCount(1);
    expectedDay = "2026-11-02";
  }

  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  const restoredFocus = await page.evaluate(() => {
    const active = document.activeElement;
    return active?.dataset?.date || active?.closest?.(".calendar-day")?.dataset?.date || "";
  });
  expect(restoredFocus).toBe(expectedDay);
});

test("invalid stored dates fall back to today instead of rolling over", async ({ page }) => {
  const result = await page.evaluate(() => {
    const valid = parseLocalDate("2026-11-04");
    const impossible = parseLocalDate("2026-02-31");
    const today = new Date();
    return {
      valid: [valid.getFullYear(), valid.getMonth(), valid.getDate()],
      impossibleIsToday:
        impossible.getFullYear() === today.getFullYear() &&
        impossible.getMonth() === today.getMonth() &&
        impossible.getDate() === today.getDate()
    };
  });
  expect(result.valid).toEqual([2026, 10, 4]);
  expect(result.impossibleIsToday).toBe(true);
});

test("editing a task keeps its details", async ({ page }) => {
  await page.evaluate(today => {
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { id: "one", type: "task", title: "Keep details", body: "Tighten copy", dueDate: today, done: false, createdAt: Date.now(), updatedAt: Date.now() }
    ]));
  }, todayValue());
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);

  await page.getByRole("button", { name: "Edit task" }).click();
  await page.getByRole("textbox", { name: "Task", exact: true }).fill("Keep details edited");
  await page.getByRole("button", { name: "Update Task" }).click();

  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("random_notes_v1"))[0]);
  expect(stored.body).toBe("Tighten copy");
  await expect(page.getByLabel("Saved tasks").getByRole("button", { name: "Show task details" })).toBeVisible();
});

test("editing a note updates it in place and can be canceled", async ({ page }) => {
  await page.evaluate(() => {
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { id: "note-one", type: "note", title: "Original body", body: "Original body", dueDate: "", done: false, createdAt: 1700000000000, updatedAt: 1700000000000 }
    ]));
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await openNotesSurface(page);

  const note = page.getByLabel("Notes app").locator(".note-card").first();
  await note.getByRole("button", { name: "Edit note" }).click();
  await expect(page.locator("#note-body")).toHaveValue("Original body");
  await expect(page.getByRole("button", { name: "Update Note" })).toBeVisible();

  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(note).toBeVisible();
  let stored = await page.evaluate(() => JSON.parse(localStorage.getItem("random_notes_v1")));
  expect(stored).toHaveLength(1);
  expect(stored[0].body).toBe("Original body");

  await note.getByRole("button", { name: "Edit note" }).click();
  await page.locator("#note-body").fill("Updated body");
  await page.getByRole("button", { name: "Update Note" }).click();
  await expect(page.locator("#toast")).toHaveText("Note updated.");

  stored = await page.evaluate(() => JSON.parse(localStorage.getItem("random_notes_v1")));
  expect(stored).toHaveLength(1);
  expect(stored[0].body).toBe("Updated body");
  expect(stored[0].deletedAt).toBe(0);
  await expect(page.getByLabel("Notes app").locator(".note-card", { hasText: "Updated body" })).toBeVisible();
});

test("malformed backup dates are repaired or treated as undated", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 1, 10, 12, 0, 0));
  await page.evaluate(() => {
    const now = Date.now();
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { id: "repair", type: "task", title: "Repaired date task", body: "", dueDate: "2026-2-3", done: false, createdAt: now, updatedAt: now },
      { id: "fallback", type: "task", title: "No-date fallback task", body: "", dueDate: "2026-02-31", done: false, createdAt: now - 1, updatedAt: now - 1 }
    ]));
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);

  const agenda = page.getByLabel("Saved tasks");
  await expect(agenda.getByText("Repaired date task")).toBeVisible();
  await expect(agenda.getByText("No-date fallback task")).toBeVisible();

  await openCalendarView(page, "month");
  await expect(page.locator("#view-title")).toContainText("February 2026");
  await expect(page.locator('.calendar-day[data-date="2026-02-03"]').getByRole("button", { name: "Repaired date task" })).toBeVisible();
  await expect(page.locator(".calendar-tray")).toContainText("No-date fallback task");
});

test("global shortcuts do not move focus out of the open day panel", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 4, 12, 0, 0));
  await openPlannerSurface(page);
  await openCalendarView(page, "month");

  await page.locator('.calendar-day[data-date="2026-11-04"] .calendar-day-num').click();
  const popup = page.locator("#day-popup");
  await expect(popup).toBeVisible();

  await page.keyboard.press("n");
  await expect(popup).toBeVisible();
  await expect(page.getByLabel("Notes app")).toBeHidden();
  expect(await page.evaluate(() => document.getElementById("day-popup").contains(document.activeElement))).toBe(true);
});

test("month cells are full tap targets and set the quick-capture day", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 4, 12, 0, 0));
  await openPlannerSurface(page);
  await openCalendarView(page, "month");

  const cell = page.locator('.calendar-day[data-date="2026-11-18"]');
  const box = await cell.boundingBox();
  expect(box).toBeTruthy();
  await page.mouse.click(box.x + 8, box.y + box.height - 8);
  await expect(page.locator("#day-popup")).toBeVisible();
  await expect(page.locator("#day-popup-title")).toContainText("18");

  await page.keyboard.press("Escape");
  await expect(page.locator("#day-popup")).toBeHidden();
  await page.locator("#task-quick-input").fill("Selected day task");
  await page.keyboard.press("Enter");

  const dueDate = await page.evaluate(() => {
    const item = JSON.parse(localStorage.getItem("random_notes_v1")).find(entry => entry.title === "Selected day task");
    return item && item.dueDate;
  });
  expect(dueDate).toBe("2026-11-18");
});

test("week headings support arrow-key navigation", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 4, 12, 0, 0));
  await openPlannerSurface(page);
  await openCalendarView(page, "week");

  const focusedWeekDate = () => page.evaluate(() => {
    const column = document.activeElement && document.activeElement.closest(".calendar-week-col");
    return column && column.dataset.date;
  });

  await page.locator('.calendar-week-col[data-date="2026-11-04"] .calendar-week-head').focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(focusedWeekDate).toBe("2026-11-05");
  await page.keyboard.press("ArrowLeft");
  await expect.poll(focusedWeekDate).toBe("2026-11-04");
});

test("sidebar note count is hidden from the accessible name", async ({ page }) => {
  await openPlannerSurface(page);
  await expect(page.locator('[data-side-count="notes"]')).toHaveAttribute("aria-hidden", "true");
});

test("today count includes open undated tasks but not completed ones", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 4, 12, 0, 0));
  await page.evaluate(() => {
    const now = Date.now();
    const task = (id, title, dueDate, done, index) => ({
      id, type: "task", title, body: "", dueDate, done,
      createdAt: now - index, updatedAt: now - index
    });
    localStorage.setItem("random_notes_v1", JSON.stringify([
      task("today-open", "Today open", "2026-11-04", false, 0),
      task("undated-open", "Undated open", "", false, 1),
      task("undated-done", "Undated done", "", true, 2),
      task("today-done", "Today done", "2026-11-04", true, 3)
    ]));
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);

  await expect(page.locator('[data-side-count="today"]')).toHaveText("2");

  await openPlannerView(page, "month");
  await expect(page.locator("#calendar-view")).toBeVisible();
  await expect(page.locator("#calendar-view").getByRole("button", { name: "Today open" })).toBeVisible();
});

test("tablists support arrow keys", async ({ page }) => {
  await openPlannerSurface(page);
  // Opening Planner focuses quick capture on the next frame; let that settle so
  // it cannot steal focus from the tablist mid-test.
  await expect(page.locator("#task-quick-input")).toBeFocused();

  // The header view tabs only exist where the sidebar is collapsed.
  if (await page.locator(".planner-view-tabs").isVisible()) {
    const todayTab = page.getByRole("tab", { name: "Today", exact: true });
    const weekTab = page.getByRole("tab", { name: "Week", exact: true });
    const monthTab = page.getByRole("tab", { name: "Month", exact: true });
    await weekTab.focus();
    await page.keyboard.press("ArrowRight");
    await expect(monthTab).toBeFocused();
    await expect(monthTab).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Home");
    await expect(todayTab).toBeFocused();
    await expect(todayTab).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("End");
    await expect(monthTab).toBeFocused();
    await expect(monthTab).toHaveAttribute("aria-selected", "true");
  } else {
    // Desktop keeps the same switch in the sidebar.
    await expect(viewSwitch(page, "today")).toHaveClass(/active/);
    await openPlannerView(page, "week");
    await expect(viewSwitch(page, "week")).toHaveClass(/active/);
    await openTodayView(page);
    await expect(viewSwitch(page, "today")).toHaveClass(/active/);
  }

  // On the mobile/tablet layout the surface switch is a real tablist too.
  if (await page.locator(".surface-switch").isVisible()) {
    await page.getByRole("tab", { name: "Planner" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("tab", { name: "Notes" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByLabel("Notes app")).toBeVisible();
  }
});

test("window title bars move and resize with the keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);

  const plannerWindow = page.locator(".planner-window");
  const titlebar = plannerWindow.locator(".window-titlebar");
  const before = await plannerWindow.boundingBox();
  await titlebar.focus();
  await expect(titlebar).toBeFocused();

  await page.keyboard.press("ArrowRight");
  const moved = await plannerWindow.boundingBox();
  expect(moved.x).toBeCloseTo(before.x + 12, 0);

  await page.keyboard.press("Shift+ArrowDown");
  const resized = await plannerWindow.boundingBox();
  expect(resized.height).toBeCloseTo(moved.height + 24, 0);

  const saved = await page.evaluate(() => JSON.parse(
    localStorage.getItem("random_notes_window_positions_v1") || "{}"
  ).planner);
  expect(saved.left).toBeGreaterThanOrEqual(0);
  expect(saved.width).toBeGreaterThan(0);
  expect(saved.height).toBeGreaterThan(moved.height);
});

test("a saved window position cannot hide the title bar behind the menu bar", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "window dragging is desktop-only");
  await openPlannerSurface(page);

  // The old clamp allowed a window top of 8px, which the fixed menu bar covers.
  await page.evaluate(() => {
    const grid = document.querySelector(".desktop-grid").getBoundingClientRect();
    localStorage.setItem("random_notes_window_positions_v1", JSON.stringify({
      notes: { left: 40, top: 8 - grid.top, width: 360, zIndex: "12" }
    }));
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await openNotesSurface(page);

  const menuBox = await page.locator(".menu-bar").boundingBox();
  const windowBox = await page.locator(".notes-window").boundingBox();
  expect(windowBox.y).toBeGreaterThan(menuBox.y + menuBox.height);

  // The close control must receive clicks rather than the menu bar.
  const closeBox = await page.locator(".notes-window .close-control").boundingBox();
  const topElement = await page.evaluate(({ x, y }) => {
    const element = document.elementFromPoint(x, y);
    return element ? element.className : "";
  }, { x: closeBox.x + closeBox.width / 2, y: closeBox.y + closeBox.height / 2 });
  expect(topElement).toContain("close-control");
});

test("note filter popover is anchored to its button and stays inside the window", async ({ page }) => {
  await openNotesSurface(page);
  const toggle = page.getByRole("button", { name: "Filter notes by timeline" });
  await toggle.click();
  const options = page.locator("#note-filter-options");
  await expect(options).toBeVisible();

  const [toggleBox, menuBox, windowBox] = await Promise.all([
    toggle.boundingBox(),
    options.boundingBox(),
    page.locator(".notes-window").boundingBox()
  ]);

  // Right-aligned with the trigger, not floating over the note list.
  expect(Math.abs((menuBox.x + menuBox.width) - (toggleBox.x + toggleBox.width))).toBeLessThan(2);
  const adjacentAbove = Math.abs((menuBox.y + menuBox.height) - toggleBox.y) <= 8;
  const adjacentBelow = Math.abs(menuBox.y - (toggleBox.y + toggleBox.height)) <= 8;
  expect(adjacentAbove || adjacentBelow).toBe(true);

  // All four options are inside the clipping window.
  expect(menuBox.y).toBeGreaterThanOrEqual(windowBox.y);
  expect(menuBox.y + menuBox.height).toBeLessThanOrEqual(windowBox.y + windowBox.height);

  const monthBox = await page.getByRole("menuitemradio", { name: "Month" }).boundingBox();
  const topElement = await page.evaluate(({ x, y }) => {
    const element = document.elementFromPoint(x, y);
    return element ? element.textContent.trim() : "";
  }, { x: monthBox.x + monthBox.width / 2, y: monthBox.y + monthBox.height / 2 });
  expect(topElement).toBe("Month");
});

test("quick capture explains when a new task is not visible", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 4, 12, 0, 0));
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);

  await page.locator("#task-quick-input").fill("Future task");
  await page.locator("#task-quick-input").press("Control+Enter");
  await page.locator("#task-date").fill("2026-11-20");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator("#toast")).toContainText("will appear in Today");
  await expect(page.locator("#task-list").getByText("Future task")).toHaveCount(0);
});

test("calendar export folds non-ASCII lines at 75 octets", async ({ page }) => {
  const title = "日本語の字幕を全部確認して公開用の長いタイトルを作る🎬🎬🎬 and keep going";
  await page.evaluate(({ today, title }) => {
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { id: "wide", type: "task", title, body: "", dueDate: today, done: false, createdAt: Date.now(), updatedAt: Date.now() }
    ]));
  }, { today: todayValue(), title });
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);

  page.once("dialog", dialog => dialog.accept());
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export today's tasks and events to calendar" }).click();
  const download = await downloadPromise;
  const content = require("fs").readFileSync(await download.path(), "utf8");
  const encoder = new TextEncoder();
  const lines = content.split("\r\n").filter(Boolean);

  for (const line of lines) {
    expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
  }
  expect(lines.some(line => line.startsWith(" "))).toBe(true);
  expect(content.replace(/\r\n[ \t]/g, "")).toContain(title);
  expect(content).toContain("END:VCALENDAR");
});

test("the app shell reloads while offline", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "WebKit throws on reload with emulated offline mode");
  await page.evaluate(async () => {
    if ("serviceWorker" in navigator) await navigator.serviceWorker.ready;
  });
  // If the worker activates while this document is still loading,
  // clients.claim() runs before the document exists and it stays uncontrolled.
  // One navigation with an active worker picks it up.
  if (!(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)))) {
    await page.reload({ waitUntil: "domcontentloaded" });
  }
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));

  await page.context().setOffline(true);
  try {
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByRole("button", { name: "Open Planner" })).toBeVisible();
  } finally {
    await page.context().setOffline(false);
  }
});

test("forced colors keeps window controls and focus visible", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await openPlannerSurface(page);

  const closeControl = page.locator(".planner-window .close-control");
  await expect(closeControl).toBeVisible();
  const outline = await closeControl.evaluate(element => {
    const style = getComputedStyle(element);
    return { style: style.outlineStyle, width: parseFloat(style.outlineWidth) };
  });
  expect(outline.style).not.toBe("none");
  expect(outline.width).toBeGreaterThan(0);
});

test("planner stays usable at a 200% zoom equivalent", async ({ page }) => {
  await page.setViewportSize({ width: 720, height: 450 });
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);

  await expect(page.locator("#task-quick-input")).toBeVisible();
  const horizontalOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  expect(horizontalOverflow).toBe(false);

  await openPlannerView(page, "month");
  await expect(page.locator("#calendar-view")).toBeVisible();
  await expect(page.locator("#task-quick-input")).toBeVisible();
});

test("document language follows the browser and full-form Enter is IME-safe", async ({ page }) => {
  const language = await page.evaluate(() => navigator.language);
  await expect.poll(() => page.evaluate(() => document.documentElement.lang)).toBe(language);

  await openPlannerSurface(page);
  await page.locator("#task-quick-input").press("Control+Enter");
  await expect(page.locator("#task-title")).toBeVisible();
  await page.locator("#task-title").fill("Full form task");
  await page.locator("#task-title").press("Enter");
  await expect(page.locator("#task-list").getByText("Full form task")).toBeVisible();

  await page.locator("#task-quick-input").press("Control+Enter");
  await page.locator("#task-title").fill("にほん");
  const prevented = await page.locator("#task-title").evaluate(element => {
    const event = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    Object.defineProperty(event, "isComposing", { get: () => true });
    element.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(prevented).toBe(true);
  await expect(page.locator("#task-list").getByText("にほん")).toHaveCount(0);
});

test("traffic lights keep desktop hits small and grow to 44px on touch", async ({ page }) => {
  await openPlannerSurface(page);
  const controls = page.locator(".planner-window .window-controls .window-control");
  await expect(controls).toHaveCount(3);
  const coarse = await page.evaluate(() => matchMedia("(hover: none) and (pointer: coarse)").matches);
  const boxes = await controls.evaluateAll(elements => elements.map(element => {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    const borderX = parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth);
    const borderY = parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth);
    return {
      width: rect.width,
      height: rect.height,
      visibleWidth: rect.width - borderX,
      visibleHeight: rect.height - borderY,
      clip: style.backgroundClip
    };
  }));
  for (const box of boxes) {
    // The painted dot stays 12x12 in both layouts; only the transparent hit
    // box changes size.
    expect(box.visibleWidth).toBeCloseTo(12, 0);
    expect(box.visibleHeight).toBeCloseTo(12, 0);
    expect(box.clip).toBe("padding-box");
    if (coarse) {
      expect(box.width).toBeCloseTo(44, 0);
      expect(box.height).toBeCloseTo(44, 0);
    } else {
      expect(box.width).toBeCloseTo(20, 0);
      expect(box.height).toBeCloseTo(20, 0);
    }
  }

  await page.locator(".planner-window .close-control").click();
  await expect(page.getByLabel("Planner app")).toBeHidden();
});

async function installFakeFirebase(page, initialCloud) {
  await page.addInitScript(cloud => {
    const STORAGE = "__fake_cloud_state_v1";
    let state = null;
    try {
      state = JSON.parse(sessionStorage.getItem(STORAGE) || "null");
    } catch (error) {
      state = null;
    }
    if (!state) {
      state = {
        exists: Boolean(cloud && cloud.exists),
        data: cloud && cloud.data ? cloud.data : {}
      };
    }
    const persist = () => {
      try { sessionStorage.setItem(STORAGE, JSON.stringify(state)); } catch (error) {}
    };
    const clone = value => JSON.parse(JSON.stringify(value));
    const snapshot = () => ({
      exists: state.exists,
      data: () => clone(state.exists ? state.data : {})
    });
    const applyWrite = (data, options) => {
      const incoming = clone(data);
      state.data = options && options.merge
        ? { ...(state.exists ? state.data : {}), ...incoming }
        : incoming;
      state.exists = true;
      persist();
    };
    const makeRef = () => ({
      get: async () => snapshot(),
      set: async (data, options) => applyWrite(data, options)
    });
    const db = {
      collection() {
        return {
          doc() {
            return {
              collection() {
                return { doc() { return makeRef(); } };
              }
            };
          }
        };
      },
      async runTransaction(update) {
        let pending = null;
        const transaction = {
          get: async () => snapshot(),
          set: (ref, data, options) => { pending = { data, options }; }
        };
        const result = await update(transaction);
        if (pending) applyWrite(pending.data, pending.options);
        return result;
      }
    };

    let listener = null;
    let currentUser = null;
    const authApi = {
      onAuthStateChanged(callback) { listener = callback; },
      async signInWithPopup() {
        currentUser = { uid: "test-uid", email: "tester@example.com" };
        if (listener) listener(currentUser);
        return { user: currentUser };
      },
      async signOut() {
        currentUser = null;
        if (listener) listener(null);
      }
    };
    authApi.GoogleAuthProvider = function GoogleAuthProvider() {
      this.setCustomParameters = () => {};
    };

    const firebase = {
      apps: [],
      initializeApp() {},
      auth() { return authApi; },
      firestore() { return db; }
    };
    firebase.auth.GoogleAuthProvider = authApi.GoogleAuthProvider;
    firebase.firestore.FieldValue = {
      serverTimestamp: () => ({ __serverTimestamp: true })
    };

    window.firebase = firebase;
    window.__fakeCloud = {
      get: () => clone({ exists: state.exists, data: state.data }),
      set: next => {
        state.exists = true;
        state.data = clone(next);
        persist();
      }
    };
  }, initialCloud);
}

test("sync commits with a server version and shows a conflict picker when both sides change", async ({ page }) => {
  const today = todayValue();
  const baseItem = {
    id: "shared-task",
    type: "task",
    title: "Original title",
    body: "",
    dueDate: today,
    startTime: "",
    durationMin: 0,
    planView: "today",
    done: false,
    focusedMin: 0,
    createdAt: 1000,
    updatedAt: 2000,
    deletedAt: 0
  };
  await page.evaluate(({ today, baseItem }) => {
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { ...baseItem, dueDate: today }
    ]));
  }, { today, baseItem });
  await installFakeFirebase(page, {
    exists: true,
    data: { items: [baseItem], version: 1 }
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await openNotesSurface(page);

  await page.locator("#sync-toggle").click();
  await page.locator("#sync-signin").click();
  await expect(page.locator("#sync-debug-account")).toHaveText("tester@example.com");
  await expect(page.locator("#sync-debug-version")).toHaveText("v1");

  // Another device edits the cloud copy, while this device edits its local
  // copy before syncing again.
  await page.evaluate(({ baseItem, today }) => {
    window.__fakeCloud.set({
      items: [{ ...baseItem, dueDate: today, title: "Cloud title", updatedAt: 4000 }],
      version: 2
    });
  }, { baseItem, today });

  await openPlannerSurface(page);
  await page.getByRole("button", { name: "Edit task" }).click();
  await page.getByRole("textbox", { name: "Task", exact: true }).fill("Local title");
  await page.getByRole("button", { name: "Update Task" }).click();
  await expect(page.getByLabel("Saved tasks").getByText("Local title")).toBeVisible();

  await expect.poll(() => page.locator("#sync-conflicts").getAttribute("hidden")).toBeNull();
  await openNotesSurface(page);
  if (await page.locator("#sync-panel").isHidden()) await page.locator("#sync-toggle").click();
  await expect(page.locator("#sync-conflicts")).toBeVisible();
  await expect(page.locator("#sync-conflict-list")).toContainText("Local title");
  await expect(page.locator("#sync-conflict-list")).toContainText("Cloud title");
  await expect(page.locator("#sync-conflicts-apply")).toBeDisabled();

  await page.locator('#sync-conflict-list input[type="radio"][value="cloud"]').check();
  await expect(page.locator("#sync-conflicts-apply")).toBeEnabled();
  await page.locator("#sync-conflicts-apply").click();

  await expect(page.locator("#sync-conflicts")).toBeHidden();
  await expect(page.locator("#sync-debug-version")).toHaveText("v3");
  await openPlannerSurface(page);
  await expect(page.getByLabel("Saved tasks").getByText("Cloud title")).toBeVisible();
  const cloud = await page.evaluate(() => window.__fakeCloud.get());
  expect(cloud.data.version).toBe(3);
  expect(cloud.data.items.find(item => item.id === "shared-task").title).toBe("Cloud title");
});

test("sync bumps the cloud version on local saves and pulls remote additions", async ({ page }) => {
  const today = todayValue();
  await installFakeFirebase(page, {
    exists: true,
    data: { items: [], version: 0 }
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await openNotesSurface(page);

  await page.locator("#sync-toggle").click();
  await page.locator("#sync-signin").click();
  await expect(page.locator("#sync-debug-version")).toHaveText("v0");

  await openPlannerSurface(page);
  await page.locator("#task-quick-input").fill("Phone task");
  await page.locator("#task-quick-input").press("Enter");
  await expect.poll(async () => {
    const cloud = await page.evaluate(() => window.__fakeCloud.get());
    return cloud.data.version;
  }).toBe(1);
  const afterAdd = await page.evaluate(() => window.__fakeCloud.get());
  expect(afterAdd.data.items.some(item => item.title === "Phone task")).toBe(true);

  await page.evaluate(({ today }) => {
    const cloud = window.__fakeCloud.get();
    window.__fakeCloud.set({
      items: [
        ...cloud.data.items,
        {
          id: "remote-task",
          type: "task",
          title: "Laptop task",
          body: "",
          dueDate: today,
          startTime: "",
          durationMin: 0,
          planView: "today",
          done: false,
          focusedMin: 0,
          createdAt: 5000,
          updatedAt: 5000,
          deletedAt: 0
        }
      ],
      version: 2
    });
  }, { today });

  await openNotesSurface(page);
  if (await page.locator("#sync-panel").isHidden()) await page.locator("#sync-toggle").click();
  await page.locator("#sync-pull").click();
  await expect(page.locator("#sync-debug-version")).toHaveText("v2");
  await expect(page.locator("#sync-debug-cloud")).toHaveText("2 items");

  await openPlannerSurface(page);
  await expect(page.getByLabel("Saved tasks").getByText("Laptop task")).toBeVisible();
  const cloud = await page.evaluate(() => window.__fakeCloud.get());
  expect(cloud.data.version).toBe(2);
});

test("editing a conflicting item refreshes the picker and resolving with this device commits it", async ({ page }) => {
  const today = todayValue();
  const baseItem = {
    id: "shared-task",
    type: "task",
    title: "Original title",
    body: "",
    dueDate: today,
    startTime: "",
    durationMin: 0,
    planView: "today",
    done: false,
    focusedMin: 0,
    createdAt: 1000,
    updatedAt: 2000,
    deletedAt: 0
  };
  await page.evaluate(({ baseItem }) => {
    localStorage.setItem("random_notes_v1", JSON.stringify([baseItem]));
  }, { baseItem });
  await installFakeFirebase(page, {
    exists: true,
    data: { items: [baseItem], version: 1 }
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await openNotesSurface(page);
  await page.locator("#sync-toggle").click();
  await page.locator("#sync-signin").click();
  await expect(page.locator("#sync-debug-version")).toHaveText("v1");

  await page.evaluate(({ baseItem }) => {
    window.__fakeCloud.set({
      items: [{ ...baseItem, title: "Cloud title", updatedAt: 4000 }],
      version: 2
    });
  }, { baseItem });
  await openPlannerSurface(page);
  await page.getByRole("button", { name: "Edit task" }).click();
  await page.getByRole("textbox", { name: "Task", exact: true }).fill("Local title");
  await page.getByRole("button", { name: "Update Task" }).click();
  await expect.poll(() => page.locator("#sync-conflicts").getAttribute("hidden")).toBeNull();
  await expect(page.locator("#sync-conflict-list")).toContainText("Local title");

  // Editing the local copy while the conflict is open refreshes the copy the
  // picker offers for This device instead of leaving the old snapshot there.
  await page.getByRole("button", { name: "Edit task" }).click();
  await page.getByRole("textbox", { name: "Task", exact: true }).fill("Edited local title");
  await page.getByRole("button", { name: "Update Task" }).click();
  await expect.poll(() => page.locator("#sync-conflicts").getAttribute("hidden")).toBeNull();
  await openNotesSurface(page);
  if (await page.locator("#sync-panel").isHidden()) await page.locator("#sync-toggle").click();
  await expect(page.locator("#sync-conflicts")).toBeVisible();
  await expect(page.locator("#sync-conflict-list")).toContainText("Edited local title");
  await expect(page.locator("#sync-conflicts-apply")).toBeDisabled();

  await page.locator('#sync-conflict-list input[type="radio"][value="local"]').check();
  await expect(page.locator("#sync-conflicts-apply")).toBeEnabled();
  await page.locator("#sync-conflicts-apply").click();
  await expect(page.locator("#sync-conflicts")).toBeHidden();
  await expect(page.locator("#sync-toggle")).toHaveText("Synced");

  const cloud = await page.evaluate(() => window.__fakeCloud.get());
  expect(cloud.data.version).toBe(3);
  expect(cloud.data.items.find(item => item.id === "shared-task").title).toBe("Edited local title");
  await openPlannerSurface(page);
  await expect(page.getByLabel("Saved tasks").getByText("Edited local title")).toBeVisible();
});

test("the focus pill lives in the Planner title bar with a countdown ring and task name", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 12, 10, 0, 0) });
  await page.evaluate(() => {
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { id: "focus-a", type: "task", title: "Draft Q4 report", body: "", dueDate: "2026-11-12", done: false, focusedMin: 0, createdAt: Date.now(), updatedAt: Date.now() }
    ]));
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);

  const pill = page.locator("#focus-pill");
  const desk = page.locator("#focus-desk");

  // Idle: the pill sits top-right of the Planner title bar, named "Focus", and
  // opens the setup desk; Escape puts focus back on it.
  await expect(pill).toBeVisible();
  await expect(pill).toHaveClass(/is-idle/);
  await expect(pill.locator("#focus-pill-label")).toHaveText("Focus");
  await expect(pill.locator("#focus-pill-time")).toBeHidden();
  await expect(pill).toHaveAttribute("aria-label", "Start a focus sprint");
  await expect(pill.locator("xpath=ancestor::*[contains(@class,'window-titlebar')]")).toHaveCount(1);
  await expect(pill.locator("xpath=ancestor::header[contains(@class,'menu-bar')]")).toHaveCount(0);
  await pill.click();
  await expect(desk).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(desk).toBeHidden();
  await expect(pill).toBeFocused();

  await page.getByRole("button", { name: "Start focus on Draft Q4 report" }).click();

  // Running: the same pill shows the countdown and the task name.
  await expect(pill).toBeVisible();
  await expect(pill).not.toHaveClass(/is-idle/);
  await expect(pill).toHaveAttribute("aria-haspopup", "menu");
  await expect(pill.locator("#focus-pill-time")).toHaveText("25:00");
  await expect(pill.locator("#focus-pill-label")).toHaveText("Draft Q4 report");
  if (page.viewportSize().width <= 400) {
    // Phones drop the task name to keep the pill compact; the full name still
    // lives in the tooltip and accessible label.
    await expect(pill.locator(".focus-pill-sep")).toBeHidden();
    await expect(pill.locator("#focus-pill-label")).toBeHidden();
    await expect(pill.locator(".focus-pill-ring")).toBeVisible();
    await expect(pill.locator("#focus-pill-time")).toBeVisible();
    await expect(pill).toHaveAttribute("aria-label", /Draft Q4 report/);
  } else {
    await expect(pill.locator(".focus-pill-sep")).toBeVisible();
    await expect(pill.locator("#focus-pill-label")).toBeVisible();
  }

  // The pill stays inside the title bar at the right edge without shifting the
  // centred Planner title or overflowing the viewport.
  const layout = await page.evaluate(() => {
    const rect = el => el.getBoundingClientRect();
    const pillRect = rect(document.getElementById("focus-pill"));
    const titleBarRect = rect(document.querySelector("#planner-window .window-titlebar"));
    const titleRect = rect(document.querySelector("#planner-window .window-title"));
    return {
      inTitleBar: pillRect.left >= titleBarRect.left - 0.5 && pillRect.right <= titleBarRect.right + 0.5
        && pillRect.top >= titleBarRect.top - 0.5 && pillRect.bottom <= titleBarRect.bottom + 0.5,
      onRightSide: pillRect.left > titleBarRect.left + titleBarRect.width / 2,
      clearOfTitle: pillRect.left >= titleRect.right - 0.5,
      titleCentered: Math.abs((titleRect.left + titleRect.width / 2) - (titleBarRect.left + titleBarRect.width / 2)) < 2,
      noOverflow: document.documentElement.scrollWidth <= window.innerWidth + 1
    };
  });
  expect(layout.inTitleBar).toBe(true);
  expect(layout.onRightSide).toBe(true);
  expect(layout.clearOfTitle).toBe(true);
  expect(layout.titleCentered).toBe(true);
  expect(layout.noOverflow).toBe(true);

  // The ring starts full and drains as the sprint runs; 10 minutes in, about
  // two fifths of the arc is gone.
  const circumference = 2 * Math.PI * 7.5;
  const startOffset = await page.locator("#focus-pill-ring-arc").evaluate(el => parseFloat(el.style.strokeDashoffset));
  expect(startOffset).toBeLessThan(circumference * 0.02);
  await page.clock.fastForward(10 * 60 * 1000);
  await expect(page.locator("#focus-pill-time")).toHaveText("15:00");
  const midOffset = await page.locator("#focus-pill-ring-arc").evaluate(el => parseFloat(el.style.strokeDashoffset));
  expect(midOffset).toBeGreaterThan(circumference * 0.35);
  expect(midOffset).toBeLessThan(circumference * 0.45);

  // Full screen in the sprint menu opens the focus room without stopping the
  // timer, and closing the room returns focus to the pill that opened it.
  await pill.click();
  await expect(page.locator("#focus-menu")).toBeVisible();
  await page.locator("#focus-menu-full").click();
  await expect(page.locator("#focus-menu")).toBeHidden();
  await expect(page.locator("#focus-mode")).toBeVisible();
  await expect(page.locator("#focus-mode-clock")).toHaveText("15:00");
  await page.keyboard.press("Escape");
  await expect(page.locator("#focus-mode")).toBeHidden();
  await expect(pill).toBeFocused();
});

test("the running focus pill opens a sprint menu with pause, mini timer and end", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 12, 10, 0, 0) });
  await page.evaluate(() => {
    localStorage.setItem("random_notes_v1", JSON.stringify([
      { id: "focus-a", type: "task", title: "Draft Q4 report", body: "", dueDate: "2026-11-12", done: false, focusedMin: 0, createdAt: Date.now(), updatedAt: Date.now() }
    ]));
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await openPlannerSurface(page);
  await page.getByRole("button", { name: "Start focus on Draft Q4 report" }).click();

  const pill = page.locator("#focus-pill");
  const menu = page.locator("#focus-menu");
  const mini = page.locator("#focus-mini");

  await expect(menu).toBeHidden();
  await pill.click();
  await expect(menu).toBeVisible();
  await expect(pill).toHaveAttribute("aria-expanded", "true");
  await expect(menu.locator("#focus-menu-phase")).toHaveText("Focus");
  await expect(menu.locator("#focus-menu-task")).toHaveText("Draft Q4 report");
  await expect(menu.getByRole("menuitem", { name: "Pause" })).toBeFocused();
  await expect(menu.locator("#focus-menu-goal")).toHaveText("Today’s goal: 0 of 60 min");
  for (const name of ["Pause", "Full screen", "Pop out mini timer", "End sprint"]) {
    await expect(menu.getByRole("menuitem", { name })).toBeVisible();
  }

  // Pause flips to Resume without closing the menu; the clock holds still.
  await menu.getByRole("menuitem", { name: "Pause" }).click();
  await expect(menu.getByRole("menuitem", { name: "Resume" })).toBeVisible();
  await page.clock.fastForward(60 * 1000);
  await expect(page.locator("#focus-pill-time")).toHaveText("25:00");
  await menu.getByRole("menuitem", { name: "Resume" }).click();
  await expect(menu.getByRole("menuitem", { name: "Pause" })).toBeVisible();
  await page.clock.fastForward(60 * 1000);
  await expect(page.locator("#focus-pill-time")).toHaveText("24:00");

  // Escape closes the menu and returns focus to the pill.
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(pill).toBeFocused();

  // Pop out mini timer: a floating view of the same countdown that keeps
  // ticking, pauses the one timer, and docks again.
  await pill.click();
  await menu.getByRole("menuitem", { name: "Pop out mini timer" }).click();
  await expect(mini).toBeVisible();
  await expect(menu).toBeHidden();
  await expect(mini.locator("#focus-mini-phase")).toHaveText("Focus");
  await expect(mini.locator("#focus-mini-clock")).toHaveText("24:00");
  await expect(mini.locator("#focus-mini-task")).toHaveText("Draft Q4 report");
  await page.clock.fastForward(30 * 1000);
  await expect(mini.locator("#focus-mini-clock")).toHaveText("23:30");
  await mini.getByRole("button", { name: "Pause" }).click();
  await expect(mini.getByRole("button", { name: "Resume" })).toBeVisible();
  await expect(mini.locator("#focus-mini-phase")).toHaveText("Focus · paused");
  await page.clock.fastForward(60 * 1000);
  await expect(mini.locator("#focus-mini-clock")).toHaveText("23:30");
  await mini.getByRole("button", { name: "Resume" }).click();
  await expect(pill.locator("#focus-pill-time")).toHaveText("23:30");
  // The menu now offers to dock it again.
  await pill.click();
  await expect(menu.getByRole("menuitem", { name: "Dock mini timer" })).toBeVisible();
  await page.keyboard.press("Escape");
  await mini.locator("#focus-mini-close").click();
  await expect(mini).toBeHidden();
  await expect(pill).toBeFocused();

  // Full screen opens the focus room; Escape returns to the pill.
  await pill.click();
  await menu.getByRole("menuitem", { name: "Full screen" }).click();
  await expect(page.locator("#focus-mode")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#focus-mode")).toBeHidden();
  await expect(pill).toBeFocused();

  // End sprint closes the session and returns the pill to its idle state.
  await pill.click();
  await menu.getByRole("menuitem", { name: "End sprint" }).click();
  await expect(page.locator("#focus-phase")).toHaveText("Ready");
  await expect(menu).toBeHidden();
  await expect(pill).toHaveClass(/is-idle/);
  await expect(pill.locator("#focus-pill-label")).toHaveText("Focus");
  await expect(pill).toBeFocused();
});
