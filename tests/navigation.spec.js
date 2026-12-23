import { test, expect } from "@playwright/test";
async function login(page, role) {
  await page.locator("[name=email]").fill(role + "@locallink.example");
  await page.locator("[name=password]").fill("fictional-browser-" + role);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}
const visit = (page, path) =>
  page.goto(path, { waitUntil: "domcontentloaded" });

async function checkTheme(page) {
  await expect(page.locator("body")).toHaveCSS("color", "rgb(29, 27, 36)");
  await expect(page.locator("html")).toHaveCSS(
    "background-color",
    "rgb(247, 247, 249)",
  );
  await expect(page.locator(".appbar")).toHaveCSS(
    "font-family",
    /Inter Variable/,
  );
  await expect(page.locator(".appbar h1")).toHaveCSS(
    "font-family",
    /Inter Variable/,
  );
  await expect(page.locator(".rail nav a.active")).toHaveCSS(
    "color",
    "rgb(101, 64, 215)",
  );
}
test.beforeEach(async ({ context }) => {
  await context.route("https://fonts.googleapis.com/**", (r) => r.abort());
});
test("Discovery, history, responsive navigation and offline assets", async ({
  page,
  context,
}) => {
  await visit(page, "/customer/");
  await expect(page.locator(".provider").first()).toBeVisible();
  await checkTheme(page);
  for (const width of [320, 375, 390, 430, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 860 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    if (width === 390 || width === 1440)
      await page.screenshot({
        animations: "disabled",
        path: ".local/home" + width + ".png",
      });
  }
  await page.setViewportSize({ width: 375, height: 800 });
  await page.getByRole("link", { name: "Search", exact: true }).click();
  await page.getByRole("searchbox").fill("maths");
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await page.getByRole("button", { name: /Show .* results/ }).click();
  await page.getByText("View profile").first().click();
  await expect(page.getByText(/Demo Professional · Reviews/)).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("searchbox")).toHaveValue("maths");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  const urls = await page.evaluate(async () =>
    (
      await Promise.all(
        (await caches.keys()).map(async (k) =>
          (await (await caches.open(k)).keys()).map((r) => r.url),
        ),
      )
    ).flat(),
  );
  expect(urls.length).toBeGreaterThan(2);
  expect(urls.some((url) => url.includes("/api/"))).toBe(false);
  await context.setOffline(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByText(/You’re offline/)).toBeVisible();
});
test("Navigation and filter sheets respect reduced motion", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await visit(page, "/customer/");
  await expect(page.locator(".service-art").first()).toBeVisible();
  expect(
    await page.evaluate(
      async () =>
        (await document.fonts.load('600 16px "Inter Variable"')).length,
    ),
  ).toBeGreaterThan(0);
  for (const reducedMotion of ["no-preference", "reduce"]) {
    await page.emulateMedia({ reducedMotion });
    await page.getByRole("link", { name: "Search", exact: true }).click();
    await page.getByRole("button", { name: "Filters", exact: true }).click();
    await expect(page.locator(".sheet")).toHaveCSS(
      "animation-name",
      reducedMotion === "reduce" ? "none" : "sheet-in",
    );
    await expect
      .poll(() =>
        page
          .locator(".sheet")
          .evaluate((sheet) =>
            Math.round(sheet.getBoundingClientRect().bottom),
          ),
      )
      .toBe(844);
    await expect(page.locator(".rail nav")).toBeVisible();
    const duration = await page
      .locator(".rail nav")
      .evaluate((nav) => getComputedStyle(nav, "::before").transitionDuration);
    expect(duration === "0s").toBe(reducedMotion === "reduce");
    if (reducedMotion === "reduce") await page.keyboard.press("Escape");
    else await page.getByRole("button", { name: "Close filters" }).click();
    await page.getByRole("link", { name: "Home", exact: true }).click();
    await expect(page.locator(".service-art").first()).toBeVisible();
  }
});
test("Mobile location suggests a mapped locality and allows correction", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({
    latitude: 18.0104,
    longitude: 79.568,
    accuracy: 25,
  });
  await visit(page, "/customer/book/appointment");
  await login(page, "customer");
  const locate = page.getByRole("button", { name: "Use my current location" });
  await locate.click();
  await expect(page.locator("[name=area_id] option:checked")).toHaveText(
    "Hanamkonda",
  );
  await visit(page, "/customer/search");
  await locate.click();
  await expect(page.getByText(/Serving Hanamkonda/)).toBeVisible();
  await expect(page.getByText(/Same work locality/)).toBeVisible();
  await page.getByText("View profile").click();
  await page.getByText(/Check availability.*Tutoring/).click();
  await expect(page.locator("[name=area_id] option:checked")).toHaveText(
    "Hanamkonda",
  );
  await page.locator("[name=job_description]").fill("Fictional tutoring");
  await page.getByText("Continue to scheduling").click();
  await page
    .locator("[name=date]")
    .fill(new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10));
  await page.locator("[name=clock]").fill("10:00");
  await page.getByText("Find available professionals").click();
  await expect(page.getByText(/Same work locality/)).toBeVisible();
  await visit(page, "/customer/book/appointment");
  await context.setGeolocation({
    latitude: 12.97,
    longitude: 77.59,
    accuracy: 10,
  });
  await locate.click();
  await expect(
    page.getByText(/No mapped service locality nearby/),
  ).toBeVisible();
  await page
    .locator("[name=area_id]")
    .selectOption({ label: "Demo North (fictional)" });
  await expect(page.locator("[name=area_id] option:checked")).toHaveText(
    "Demo North (fictional)",
  );
});
test("Two site sessions and a real request through acceptance", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 840 });
  await visit(page, "/customer/book/appointment");
  await login(page, "customer");
  await page.getByLabel("Tutoring", { exact: true }).check();
  await page
    .locator("[name=area_id]")
    .selectOption({ label: "Demo North (fictional)" });
  await page.locator("[name=job_description]").fill("Help with school maths");
  await page.getByText("Continue to scheduling").click();
  await page.locator("[name=quantity]").fill("2");
  await page.goBack();
  await expect(page.locator("[name=job_description]")).toHaveValue(
    "Help with school maths",
  );
  await page.goForward();
  await expect(page.locator("[name=quantity]")).toHaveValue("2");
  await page.locator("[name=quantity]").fill("1");
  await page
    .locator("[name=date]")
    .fill(new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10));
  await page.locator("[name=clock]").fill("10:00");
  await page.getByText("Find available professionals").click();
  await page.getByText("Review appointment").first().click();
  await page.goBack();
  await page.getByText("Review appointment").first().click();
  await page.getByLabel("Visit address").fill("12 Fictional Lane");
  await page.getByText("Send booking request").click();
  await expect(
    page.locator(".visit-overview").getByText("requested", { exact: true }),
  ).toBeVisible();
  await checkTheme(page);
  await expect(page.getByText(/12 Fictional Lane/)).toBeVisible();
  expect(page.url()).not.toContain("Fictional");
  await expect(page.getByText("Help with school maths")).toBeVisible();
  await expect(page.getByText(/Waiting for the professional/)).toBeVisible();
  await expect(page.locator(".toast")).toBeHidden();
  for (const width of [320, 468, 768, 1440]) {
    await page.setViewportSize({ width, height: width === 468 ? 686 : 840 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    if (width === 468 || width === 1440)
      await page.screenshot({
        path: ".local/booking-" + width + ".png",
        animations: "disabled",
        fullPage: false,
      });
  }
  await page.getByText("Price breakdown", { exact: true }).click();
  await expect(page.locator(".terms .quote-summary")).toBeVisible();
  await page.getByText("Booking history", { exact: true }).click();
  await expect(page.locator(".event-list li").first()).toBeVisible();
  const id = page.url().split("/").pop();
  const pro = await context.newPage();
  await visit(pro, "/workspace/professional/jobs/" + id);
  await login(pro, "professional");
  await expect(pro.getByText("Accept at submitted price")).toBeVisible();
  await checkTheme(pro);
  await expect(pro.getByText(/12 Fictional Lane/)).toHaveCount(0);
  await pro.getByText("Accept at submitted price").click();
  await expect(pro.getByText(/12 Fictional Lane/)).toBeVisible();
  await expect(
    pro.locator(".visit-overview").getByText("confirmed", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.locator(".visit-overview").getByText("confirmed", { exact: true }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("link", { name: "Bookings", exact: true }).click();
  const booking = page
    .locator(".booking-row")
    .filter({ hasText: "#" + id })
    .first();
  await expect(booking).toContainText("confirmed");
  await expect(booking.locator("time")).toHaveAttribute("datetime", /T/);
  await page.screenshot({
    path: ".local/bookings-list.png",
    animations: "disabled",
  });
  await page.setViewportSize({ width: 320, height: 680 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await page.getByRole("button", { name: /^upcoming$/i }).click();
  await expect(page).toHaveURL(/group=upcoming/);
  await expect(booking).toBeVisible();
  await page.screenshot({
    path: ".local/bookings-320.png",
    animations: "disabled",
  });
  await booking.click();
  await expect(page.locator(".visit-overview")).toContainText("confirmed");
  await page.getByRole("link", { name: "Profile", exact: true }).click();
  await page.getByText("Sign out of this site").click();
  await pro.reload();
  await expect(
    pro.locator(".visit-overview").getByText("confirmed", { exact: true }),
  ).toBeVisible();
  await pro.getByRole("link", { name: "Calendar", exact: true }).click();
  await pro.getByText("Add opening").click();
  await expect(pro.getByText("Publish opening", { exact: true })).toBeVisible();
  await pro.getByRole("link", { name: "Skills", exact: true }).click();
  await pro.getByText("Edit and resubmit").first().click();
  await expect(pro.locator("[name=title]")).not.toHaveValue("");
});
test("Admin listing review and catalog", async ({ page }) => {
  await visit(page, "/workspace/");
  await login(page, "admin");
  await expect(page.getByText("Listing review", { exact: true })).toBeVisible();
  await checkTheme(page);
  await page.getByText("Listing review", { exact: true }).click();
  await page.locator("main .choice").first().click();
  await page.getByText("Save decision").click();
  await expect(page.getByText("Review saved")).toBeVisible();
  await page.getByRole("link", { name: "Catalog", exact: true }).click();
  await page.getByText(/Category suggestions/).click();
  await expect(
    page.getByRole("heading", { name: "Category suggestions" }).last(),
  ).toBeVisible();
  await page.getByRole("link", { name: "Localities", exact: true }).click();
  await expect(page.getByText("Add locality")).toBeVisible();
});

test("Auto-match, professional estimate and customer approval", async ({
  page,
  context,
}) => {
  await visit(page, "/customer/book");
  await login(page, "customer");
  await page.getByText("Auto-match", { exact: true }).click();
  await page.getByLabel("Tutoring", { exact: true }).check();
  await page
    .locator("[name=area_id]")
    .selectOption({ label: "Demo North (fictional)" });
  await page.locator("[name=job_description]").fill("School maths revision");
  await page.getByText("Continue to scheduling").click();
  await page
    .locator("[name=date]")
    .fill(new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10));
  await page.locator("[name=clock]").fill("11:00");
  await page.getByText("Find available professionals").click();
  await page.getByLabel("Visit address").fill("12 Fictional Lane");
  await page.getByText("Auto-match and request").click();
  await expect(
    page.locator(".visit-overview").getByText("requested", { exact: true }),
  ).toBeVisible();
  const id = page.url().split("/").pop();
  const pro = await context.newPage();
  await visit(pro, "/workspace/professional/jobs/" + id);
  await login(pro, "professional");
  await pro.getByText("Prepare quote").click();
  await pro.locator("[name=description-0]").fill("Maths lesson");
  await pro.locator("[name=price-0]").fill("510");
  await pro.locator("[name=includes]").fill("One hour of maths");
  await pro.getByText("Send estimate for approval").click();
  await expect(
    pro.getByText("Awaiting customer approval", { exact: true }).first(),
  ).toBeVisible();
  await page.reload();
  await expect(page.locator(".booking-detail > .quote-summary")).toContainText(
    "₹510",
  );
  await page.screenshot({
    path: ".local/booking-quote.png",
    animations: "disabled",
    fullPage: true,
  });
  await page.getByText("Approve quote").click();
  await expect(
    page.locator(".visit-overview").getByText("confirmed", { exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: /Notifications,/ }).click();
  await page.getByText("View booking").first().click();
  await expect(
    page.locator(".visit-overview").getByText("confirmed", { exact: true }),
  ).toBeVisible();
});
test("Chat asks for missing criteria before sending a request", async ({
  page,
}) => {
  await visit(page, "/customer/book/chat");
  await login(page, "customer");
  const input = page.getByLabel("Message the booking assistant");
  await input.fill("I need tutoring ASAP");
  await page.getByLabel("Send message").click();
  await expect(page.getByText(/Which Warangal locality/)).toBeVisible();
  await page.getByRole("button", { name: "Demo North (fictional)" }).click();
  await expect(page.getByText("My recommendation")).toBeVisible();
  await page.getByLabel("Visit address").fill("12 Fictional Lane");
  await page.getByText("Send booking request").click();
  await expect(
    page.locator(".visit-overview").getByText("requested", { exact: true }),
  ).toBeVisible();
});
test("Workspace role restrictions, publishing and calendar", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 820 });
  await visit(page, "/workspace/admin/reviews");
  await login(page, "professional");
  await expect(
    page.getByText("Pending requests", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Listing review")).toHaveCount(0);
  await page.getByRole("link", { name: "Skills", exact: true }).click();
  await page.getByText("+ Add skill").click();
  await page.locator("[name=title]").fill("Evening science lessons");
  await page
    .locator("#listing-form select")
    .first()
    .selectOption({ label: "education" });
  await page.getByLabel("Tutoring", { exact: true }).check();
  await page
    .locator("[name=description]")
    .fill("Fictional science tutoring for secondary students");
  await page.locator("[name=experience]").fill("4");
  await page.getByLabel("Demo North (fictional)", { exact: true }).check();
  await page.getByText(/Submit for review/).click();
  await expect(page.getByText("Evening science lessons")).toBeVisible();
  await page.getByRole("link", { name: "Calendar", exact: true }).click();
  await page.getByText("Add opening").click();
  const date = new Date(Date.now() + 34 * 86400000).toISOString().slice(0, 10);
  await page.locator("[name=start]").fill(date + "T09:00");
  await page.locator("[name=end]").fill(date + "T11:00");
  await page.getByLabel("School maths tutoring (fictional)").check();
  await page.getByText("Publish opening", { exact: true }).click();
  await expect(page.getByText("Availability updated")).toBeVisible();
  const selectedDay = page.getByRole("button", {
    name: date + ", Available",
    pressed: true,
  });
  await expect(selectedDay).toHaveCSS("background-color", "rgb(101, 64, 215)");
  await expect(selectedDay.locator("i").first()).toHaveCSS(
    "background-color",
    "rgb(255, 255, 255)",
  );
  await page.screenshot({
    path: ".local/calendar-375.png",
    animations: "disabled",
  });
  await page.getByText("Edit opening", { exact: true }).first().click();
  await expect(page.locator("[name=start]")).toHaveValue(date + "T09:00");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    375,
  );
});
test("Chrome can install each site with a separate scope", async ({
  playwright,
  baseURL,
}) => {
  // Chrome disables installation in the default incognito test context.
  const context = await playwright.chromium.launchPersistentContext("", {
    channel: "chrome",
    baseURL,
  });
  try {
    await context.route("https://fonts.googleapis.com/**", (r) => r.abort());
    const page = await context.newPage();
    const chrome = await context.newCDPSession(page);
    await chrome.send("Page.enable");
    for (const site of ["customer", "workspace"]) {
      await visit(page, "/" + site + "/");
      await page.waitForLoadState("load");
      const scope = await page.evaluate(
        async () => (await navigator.serviceWorker.ready).scope,
      );
      expect(new URL(scope).pathname).toBe("/" + site + "/");
      const manifest = await chrome.send("Page.getAppManifest");
      expect(manifest.errors).toEqual([]);
      expect(JSON.parse(manifest.data).display).toBe("standalone");
      expect(
        (await chrome.send("Page.getInstallabilityErrors"))
          .installabilityErrors,
      ).toEqual([]);
    }
  } finally {
    await context.close();
  }
});
test("Chat visit settings automatically show the latest offer inside the conversation", async ({
  page,
}) => {
  await page.setViewportSize({ width: 468, height: 686 });
  await visit(page, "/customer/book/chat");
  await login(page, "customer");
  await expect(page.getByRole("log")).toBeVisible();
  const requests = [];
  page.on("request", (r) => {
    if (r.method() === "POST") requests.push(r.url().split("/").pop());
  });
  const log = page.getByRole("log");
  await checkTheme(page);
  const settings = page.getByRole("button", { name: /Visit settings/ });
  await expect(settings).toHaveAttribute("aria-expanded", "false");
  await log.getByRole("button", { name: "Tutoring" }).click();
  await log.getByRole("button", { name: "Demo North (fictional)" }).click();
  await log.getByText("Choose date & time").click();
  await page
    .locator("[name=date]")
    .fill(new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10));
  await page.locator("[name=clock]").fill("09:00");
  await page.locator("[name=minutes]").fill("120");
  await settings.click();
  await settings.click();
  await expect(page.locator("[name=minutes]")).toHaveValue("120");
  await page.locator("[name=preference]").selectOption("price");
  await expect(log.getByText("My recommendation")).toBeVisible();
  await expect(log.getByText("₹960.00")).toBeVisible();
  await expect(settings).toHaveAttribute("aria-expanded", "false");
  await expect(log.getByText("Send booking request")).toBeInViewport({
    ratio: 1,
  });
  expect(requests).toEqual(["matches"]);
  await page.screenshot({
    path: ".local/chat-recommendation.png",
    animations: "disabled",
  });
  await settings.click();
  await page.locator("[name=minutes]").fill("60");
  await expect(log.getByText("₹480.00", { exact: true })).toBeVisible();
  await expect(log.getByText("₹960.00")).toHaveCount(0);
  expect(requests).toEqual(["matches", "matches"]);
  await page.getByLabel("Start over").click();
  await expect(log.getByText("My recommendation")).toHaveCount(0);
  await page.screenshot({
    path: ".local/chat-start.png",
    animations: "disabled",
  });
});

// These tests simulate Chrome event ordering. Real language accuracy and
// speaker availability need separate checks on the two target devices.
async function voiceChat(page, telugu = true) {
  await page.addInitScript((te) => {
    const state = (window.voiceTest = { spoken: [], active: null });
    window.SpeechRecognition = class {
      start() {
        state.active = this;
      }
      abort() {
        this.aborted = true;
      }
    };
    const synth = new EventTarget();
    synth.getVoices = () =>
      (te ? ["en-IN", "te-IN"] : ["en-IN"]).map((lang) => ({ lang }));
    synth.speak = (u) => {
      state.spoken.push({ text: u.text, lang: u.lang });
      state.reading = u;
    };
    synth.cancel = () => {
      state.reading = null;
    };
    Object.defineProperty(window, "speechSynthesis", { value: synth });
    window.SpeechSynthesisUtterance = class {
      constructor(text) {
        this.text = text;
      }
    };
    state.result = (transcript, isFinal = true) => {
      const segment = [{ transcript }];
      segment.isFinal = isFinal;
      state.active.onresult({ results: [segment] });
      if (isFinal) state.active.onend();
    };
    state.finish = () => {
      state.reading?.onend();
      state.reading = null;
    };
  }, telugu);
  await visit(page, "/customer/book/chat");
  await login(page, "customer");
  await expect(page.getByRole("log")).toBeVisible();
}
async function speak(page, text) {
  await page.evaluate(() => window.voiceTest.finish());
  await page.getByLabel("Speak a message").click();
  await expect(page.getByLabel("Stop listening")).toBeVisible();
  await page.evaluate((s) => window.voiceTest.result(s), text);
}
test("Voice corrects the time and submits only the latest reviewed offer once", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 820 });
  await voiceChat(page);
  const bookings = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().endsWith("/bookings"))
      bookings.push(r.postDataJSON());
  });
  await speak(
    page,
    "Repu morning maths tutor kavali gantaku five hundred lopu",
  );
  await expect(page.getByText(/Which Warangal locality/)).toBeVisible();
  await expect(page.getByLabel("Stop playback")).toBeVisible();
  await speak(page, "Demo North");
  await expect(page.getByText(/When should/)).toBeVisible();
  await speak(page, "nine am to noon cheapest");
  await expect(page.getByText("₹1440.00", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Stop playback")).toBeVisible();
  expect(
    await page.evaluate(() => window.voiceTest.spoken.at(-1).text),
  ).toContain("1440");
  await speak(page, "Actually start at 10 am, still finish at noon");
  await expect(page.getByText("₹960.00", { exact: true })).toBeVisible();
  await expect(page.getByText("₹1440.00", { exact: true })).toHaveCount(0);
  expect(bookings).toEqual([]);
  await page.evaluate(() => window.voiceTest.finish());
  await page.getByLabel("Speak a message").click();
  await page.evaluate(() => window.voiceTest.result("book it", false));
  await expect(page.getByLabel("Stop listening")).toBeVisible();
  expect(bookings).toEqual([]);
  await page.getByLabel("Stop listening").click();
  await page.evaluate(() => window.voiceTest.result("book it"));
  expect(bookings).toEqual([]);
  await page.getByLabel("Speak a message").click();
  await page.getByLabel("Visit address").fill("12 Fictional Lane");
  await page.evaluate(() => {
    const button = document.querySelector(".chat-match button");
    window.voiceTest.result("Book cheyyi");
    window.voiceTest.active.onend();
    button.click();
  });
  await expect(
    page.locator(".visit-overview").getByText("requested", { exact: true }),
  ).toBeVisible();
  expect(bookings).toHaveLength(1);
  expect(bookings[0]).toMatchObject({
    budget: "500",
    budget_unit: "hour",
    method: "chat",
  });
  expect(bookings[0].starts_at).toContain("T04:30:");
  expect(bookings[0].ends_at).toContain("T06:30:");
  expect(bookings[0]).not.toHaveProperty("explain");
});
test("Telugu voice, mute, playback and negative consent", async ({ page }) => {
  await voiceChat(page);
  await page.getByLabel("Speech language").selectOption("te-IN");
  await speak(page, "ఇప్పుడే ట్యూటర్ కావాలి");
  await expect(page.getByText(/ఏ ప్రాంతంలో/)).toBeVisible();
  expect(await page.evaluate(() => window.voiceTest.spoken.at(-1).lang)).toBe(
    "te-IN",
  );
  await page.getByLabel("Mute replies").click();
  await speak(page, "డెమో నార్త్");
  await expect(page.getByText("My recommendation")).toBeVisible();
  expect(await page.evaluate(() => window.voiceTest.spoken.length)).toBe(1);
  await page.getByLabel("Replay reply").click();
  await expect(page.getByLabel("Stop playback")).toBeVisible();
  expect(
    await page.evaluate(() => window.voiceTest.spoken.at(-1).text),
  ).toContain("రూపాయలు");
  await speak(page, "బుక్ చేయొద్దు");
  await expect(page.getByText("Send booking request")).toHaveCount(0);
  await expect(page.getByRole("alert")).toContainText("వివరాలు");
  await page.getByLabel("Start over").click();
  await expect(page.getByText("డెమో నార్త్", { exact: true })).toHaveCount(0);
});
test("Missing Telugu voice and microphone denial preserve the text path", async ({
  page,
}) => {
  await voiceChat(page, false);
  await page.getByLabel("Speech language").selectOption("te-IN");
  await speak(page, "ఇప్పుడే ట్యూటర్ కావాలి");
  await expect(page.getByText(/ఏ ప్రాంతంలో/)).toBeVisible();
  await page.getByLabel("Play in English").click();
  expect(await page.evaluate(() => window.voiceTest.spoken.at(-1).lang)).toBe(
    "en-IN",
  );
  await page.getByLabel("Stop playback").click();
  await page.getByLabel("Speak a message").click();
  await page.evaluate(() =>
    window.voiceTest.active.onerror({ error: "not-allowed" }),
  );
  await expect(page.getByText(/permission was denied/)).toBeVisible();
  await page.getByLabel("Message the booking assistant").fill("Demo North");
  await page.getByLabel("Send message").click();
  await expect(page.getByText("My recommendation")).toBeVisible();
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 810 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    await expect(page.getByLabel("Speak a message")).toBeInViewport();
  }
});

test("Voice resets safely, explains no match and requires fresh approval after an expired offer", async ({
  page,
}) => {
  await voiceChat(page);
  const sent = [];
  await page.route("**/api/customer/bookings", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    sent.push(route.request().postDataJSON());
    return route.fulfill({
      status: sent.length === 1 ? 409 : 503,
      json: { detail: "test failure" },
    });
  });
  await page.getByLabel("Speak a message").click();
  await page.getByLabel("Start over").click();
  await page.evaluate(() => window.voiceTest.result("tutor Demo North ASAP"));
  await expect(page.getByText("tutor Demo North ASAP")).toHaveCount(0);
  await speak(page, "tutor Demo North ASAP 80 years");
  await expect(page.getByRole("alert")).toContainText("experience minimum");
  await speak(page, "two years");
  await expect(page.getByText("My recommendation")).toBeVisible();
  await page.getByLabel("Visit address").fill("12 Fictional Lane");
  await speak(page, "బుక్ చేయండి");
  await expect(page.getByRole("alert")).toContainText("మారింది");
  await expect(page.getByText("Send booking request")).toHaveCount(0);
  await speak(page, "Book it");
  expect(sent).toHaveLength(1);
  await page.getByText("Check again").click();
  await expect(page.getByText("My recommendation")).toBeVisible();
  expect(sent).toHaveLength(1);
  await page.getByLabel("Visit address").fill("12 Fictional Lane");
  await page.getByText("Send booking request").click();
  await expect(page.getByRole("alert")).toContainText("చరిత్ర");
  await page.getByText("Send booking request").click();
  await expect.poll(() => sent.length).toBe(3);
  expect(sent[0].action_key).not.toBe(sent[1].action_key);
  expect(sent[2]).toEqual(sent[1]);
});
test("Chat works without voice support or speech services", async ({
  page,
}) => {
  await page.addInitScript(() => {
    for (const name of [
      "SpeechRecognition",
      "webkitSpeechRecognition",
      "speechSynthesis",
    ])
      Object.defineProperty(window, name, { value: undefined });
  });
  await visit(page, "/customer/book/chat");
  await login(page, "customer");
  await expect(page.getByLabel("Speak a message")).toBeDisabled();
  await page
    .getByLabel("Message the booking assistant")
    .fill("ట్యూటర్ డెమో నార్త్ వెంటనే బడ్జెట్ ఐదు వందలు");
  await page.getByLabel("Send message").click();
  await expect(page.getByText(/గంటకా/)).toBeVisible();
  await page.getByRole("log").getByText("Per hour", { exact: true }).click();
  await expect(page.getByText("My recommendation")).toBeVisible();
  await expect(page.getByText(/బడ్జెట్‌లో/)).toBeVisible();
});

test("Editing a voice transcript discards misheard constraints and stale offers", async ({
  page,
}) => {
  await voiceChat(page);
  await speak(page, "Tutor Demo North ASAP up to 500 per hour");
  const card = page.getByRole("article", { name: "My recommendation" });
  await expect(card).toContainText("Within budget");
  await page.getByText("Edit transcript").click();
  await expect(card).toHaveCount(0);
  const input = page.getByLabel("Message the booking assistant");
  await expect(input).toHaveValue("Tutor Demo North ASAP up to 500 per hour");
  await input.fill("Tutor Demo North ASAP");
  await page.getByLabel("Send message").click();
  await expect(card).toBeVisible();
  await expect(card).not.toContainText("Within budget");
  await card.getByText("Job and price details").click();
  await expect(card).toContainText("No budget limit");
  await expect(card).not.toContainText("500 per hour");
});

test("Direct payment requires separate customer and professional confirmations", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await visit(page, "/customer/bookings?group=completed");
  await login(page, "customer");
  await page
    .locator(".booking-row")
    .filter({ hasText: "completed" })
    .first()
    .click();
  const payment = page.getByRole("region", { name: "Direct payment" });
  await expect(payment).toContainText("Payment not reported");
  const id = page.url().split("/").pop();
  const pro = await context.newPage();
  await visit(pro, "/workspace/professional/jobs/" + id);
  await login(pro, "professional");
  const receipt = pro.getByRole("region", { name: "Direct payment" });
  await expect(receipt).toContainText("customer needs to report");
  await expect(receipt.getByRole("button")).toHaveCount(0);
  await payment.getByText("I have paid").click();
  await payment.getByText("Go back").click();
  await payment.getByText("I have paid").click();
  await payment.getByText(/Yes, I paid .*480.00/).click();
  await expect(payment).toContainText("Waiting for professional confirmation");
  await pro.reload();
  await receipt.getByText("Confirm receipt").click();
  await receipt.getByText(/Yes, I received .*480.00/).click();
  await expect(receipt).toContainText("Receipt confirmed");
  await page.reload();
  await expect(payment).toContainText("Receipt confirmed");
  await expect(payment.getByRole("button")).toHaveCount(0);
  await expect(page.locator(".visit-overview")).toContainText("completed");
  await expect(payment).not.toContainText("Pay the professional directly");
  await payment.evaluate((card) => card.scrollIntoView({ block: "center" }));
  await payment.screenshot({ path: ".local/direct-payment.png" });
});
