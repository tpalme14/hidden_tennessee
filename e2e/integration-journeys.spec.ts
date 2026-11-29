import type { APIRequestContext, Browser, Page } from "@playwright/test";
import {
  expectServerView,
  FIXTURE_REGION_BBOX,
  type FixtureLandmark,
} from "./helpers/favoritesFixtures";
import { readOfflineState } from "./helpers/offlineState";
import { ORIGIN, TRIP_PASSWORD, expect, newTripEmail, test } from "./helpers/tripFixtures";

/**
 * M07-T01 — cross-module integration journeys (approved plan, D1 Option A).
 *
 * REAL: the production build and production-mode server on `landmarks_test`;
 * guarded synthetic fixtures (e2e/helpers/tripFixtures.ts), including their
 * guarded make-sensitive and retire operations; every application request.
 * Only OpenStreetMap tiles and the attribution page are answered locally.
 * "chromium" project (service workers blocked), like the other offline-copy
 * specs that run online.
 *
 * - J1: one signed-in journey across registration, sign-in, discovery,
 *   favorites, reviews, trip planning, reordering, sharing, and offline saves;
 *   then sign-out and sign-in again: server-side data persists, local offline
 *   copies are intentionally gone.
 * - J2a / J2b: one landmark referenced by every module at once (favorite,
 *   review, owned trip, shared trip, offline landmark and trip copies) is made
 *   SENSITIVE / retired once; every surface and API response is then checked
 *   for exclusion of prohibited data AND for the functionality that must remain.
 *
 * These journeys verify enforcement of the EXISTING disclosure policy. They do
 * not resolve the sensitive-location classification release blocker.
 *
 * Token hygiene (as in trip-sharing.spec.ts): share URLs are compared as
 * booleans and never printed.
 */

const TRANSPARENT_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);
const NOT_FOUND = '{"error":{"code":"NOT_FOUND","message":"Resource not found."}}';
const SHARE_URL_SYNTAX = /^http:\/\/localhost:3000\/shared\/trips\/[A-Za-z0-9_-]{43}$/;

/**
 * The fixture coordinates (ROLE_SPEC in e2e/helpers/favoritesFixtures.ts).
 * Each J2 test first proves the detector finds them in a real response while
 * the landmark is still PUBLIC, so the later "absent" checks are not vacuous.
 */
const HIDDEN_POINT = { latitude: 0.52, longitude: -160.48 };
const RETIRED_POINT = { latitude: 0.54, longitude: -160.46 };

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function stubExternal(page: Page) {
  await page.route(/tile\.openstreetmap\.org|basemap\.nationalmap\.gov/, (route) =>
    route.fulfill({ status: 200, contentType: "image/png", body: TRANSPARENT_PNG }),
  );
  await page.route(/www\.openstreetmap\.org/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<!doctype html><title>stub</title>",
    }),
  );
}

async function anonymousPage(browser: Browser) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await stubExternal(page);
  return { context, page };
}

const json = { headers: { Origin: ORIGIN } };

async function createTrip(request: APIRequestContext, name: string, stops: FixtureLandmark[]) {
  const created = await request.post("/api/v1/trips", { ...json, data: { name } });
  expect(created.status()).toBe(201);
  const tripId = ((await created.json()) as { trip: { id: string } }).trip.id;
  for (const landmark of stops) {
    const added = await request.post(`/api/v1/trips/${tripId}/stops`, {
      ...json,
      data: { landmark_id: landmark.id },
    });
    expect(added.status()).toBe(201);
  }
  return tripId;
}

interface ServerStop {
  is_available: boolean;
  landmark: Record<string, unknown> & { id: string };
}

async function serverTrip(request: APIRequestContext, tripId: string) {
  const response = await request.get(`/api/v1/trips/${tripId}`);
  expect(response.status()).toBe(200);
  return ((await response.json()) as { trip: { name: string; stops: ServerStop[] } }).trip;
}

async function favoriteEntries(request: APIRequestContext) {
  const response = await request.get("/api/v1/favorites?page=1&limit=100");
  expect(response.status()).toBe(200);
  return (
    (await response.json()) as {
      favorites: {
        landmark_id: string;
        availability: string;
        landmark?: Record<string, unknown>;
      }[];
    }
  ).favorites;
}

/**
 * Every `/api/` response a page receives from now on, with its EXACT body,
 * captured at the network boundary: a pass-through route fetches the real
 * response (`route.fetch()`), records it, and fulfils the page with that same
 * response unchanged.
 *
 * Why not read bodies from page responses (the M07-T01 version): a response
 * the page abandons after its headers arrived (a superseded session check)
 * never finishes loading, so reading its body waited forever, and a finished
 * body can be evicted by Chromium after a navigation. Both were observed in
 * M07-T02 full runs. Here every body is inspected, abandoned or not; a
 * fulfil that the page no longer wants is ignored. Service workers are
 * blocked in this project, so every API request reaches the route.
 */
async function captureApi(page: Page) {
  const captured: { method: string; path: string; status: number; body: string }[] = [];
  await page.route(
    (url) => url.origin === ORIGIN && url.pathname.startsWith("/api/"),
    async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const response = await route.fetch();
      captured.push({
        method: request.method(),
        path: url.pathname + url.search,
        status: response.status(),
        body: await response.text(),
      });
      await route.fulfill({ response }).catch(() => undefined);
    },
  );
  return { all: () => [...captured] };
}

/**
 * Where a response discloses the fixture's location: any location field
 * (`latitude`, `longitude`, `distance_miles`) on an object carrying the
 * fixture's ID, or the fixture's coordinate pair on an object WITHOUT another
 * landmark's ID. (Other tests' fixtures legitimately share these coordinates
 * while PUBLIC, so a bare text match would be a false positive.) A body that
 * is not JSON but contains the longitude text also counts. Returns the
 * findings (empty when nothing is disclosed).
 */
function disclosures(
  body: string,
  fixtureId: string,
  point: { latitude: number; longitude: number },
): string[] {
  const found: string[] = [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    if (body.includes(String(point.longitude))) found.push("longitude text in a non-JSON body");
    return found;
  }
  const walk = (node: unknown) => {
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (node === null || typeof node !== "object") return;
    const record = node as Record<string, unknown>;
    if (
      record.latitude === point.latitude &&
      record.longitude === point.longitude &&
      (record.id === undefined || record.id === fixtureId)
    ) {
      found.push("coordinate pair");
    }
    if (
      record.id === fixtureId &&
      ("latitude" in record || "longitude" in record || "distance_miles" in record)
    ) {
      found.push("location field on the fixture");
    }
    Object.values(record).forEach(walk);
  };
  walk(parsed);
  return found;
}

/** Fails with one named entry per disclosing response. */
function expectNoDisclosure(
  responses: { label: string; body: string }[],
  fixtureId: string,
  point: { latitude: number; longitude: number },
) {
  const leaks = responses
    .map((r) => ({ label: r.label, found: disclosures(r.body, fixtureId, point) }))
    .filter((r) => r.found.length > 0)
    .map((r) => `${r.label}: ${r.found.join(", ")}`);
  expect(leaks, "coordinate disclosure in API responses").toEqual([]);
}

/** Every captured response succeeded, except those `expected` allows (exact status). */
function expectNoUnexpectedFailure(
  responses: { method: string; path: string; status: number }[],
  expected: (r: { method: string; path: string; status: number }) => boolean,
) {
  const unexpected = responses
    .filter((r) => r.status >= 400 && !expected(r))
    .map((r) => `${r.method} ${r.path} → ${r.status}`);
  expect(unexpected, "unexpected API failures").toEqual([]);
}

/** The direct API reads of every module's view of `fixture`, as owner and anonymously. */
async function readEverySurface(
  owner: APIRequestContext,
  anonymous: APIRequestContext,
  fixture: FixtureLandmark,
  tripId: string,
  shareToken: string,
  nameQuery: string,
) {
  const read = async (label: string, request: APIRequestContext, path: string) => {
    const response = await request.get(path);
    return { label, path, status: response.status(), body: await response.text() };
  };
  return [
    await read("detail", anonymous, `/api/v1/landmarks/${fixture.id}`),
    await read("name search", anonymous, `/api/v1/landmarks?q=${encodeURIComponent(nameQuery)}`),
    await read("geographic", anonymous, `/api/v1/landmarks?bbox=${FIXTURE_REGION_BBOX}`),
    await read("reviews list", anonymous, `/api/v1/landmarks/${fixture.id}/reviews`),
    await read("own review", owner, `/api/v1/reviews?landmark_id=${fixture.id}`),
    await read("favorites", owner, "/api/v1/favorites?page=1&limit=100"),
    await read("owner trip", owner, `/api/v1/trips/${tripId}`),
    await read("shared trip", anonymous, `/api/v1/shared/trips/${shareToken}`),
  ];
}

const offlineControl = (page: Page, name: string) =>
  page.getByRole("group", { name: `Offline copy of ${name}` });
const anyOfflineControl = (page: Page) => page.getByRole("group", { name: /^Offline copy of / });
const library = (page: Page) => page.getByRole("region", { name: "Saved for offline" });
const stopItems = (page: Page) => page.getByRole("list", { name: "Stops" }).getByRole("listitem");
const sharing = (page: Page) => page.getByRole("region", { name: "Sharing", exact: true });
const geoResults = (page: Page) => page.locator("section[aria-labelledby='geo-results-heading']");
const nameResults = (page: Page) => page.locator("section[aria-labelledby='search-heading']");
const favoritesList = (page: Page) => page.getByRole("list", { name: "My Favorites" });

async function waitForVerifiedMarker(page: Page) {
  await expect.poll(async () => (await readOfflineState(page)).marker).not.toBeNull();
}

async function signInThroughForm(page: Page, email: string) {
  await page.goto("/sign-in");
  const form = page.getByRole("region", { name: "Sign in" });
  await form.getByLabel("Email address").fill(email);
  await form.getByLabel("Password").fill(TRIP_PASSWORD);
  await form.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText(`Signed in as ${email}`)).toBeVisible();
}

async function saveOffline(page: Page, path: string, name: string) {
  await page.goto(path);
  const group = offlineControl(page, name);
  await group.getByRole("button", { name: "Save for offline" }).click();
  await expect(group.getByRole("status")).toContainText("Saved for offline.");
}

test.beforeEach(async ({ page }) => {
  await stubExternal(page);
});

// ---------------------------------------------------------------------------
// J1 — the signed-in journey across modules
// ---------------------------------------------------------------------------

test("(J1) [real] register, sign in, discover, favorite, review, plan, reorder, share, save offline; after sign-out and sign-in the server data persists and the offline copies are gone", async ({
  page,
  browser,
  trips,
  fixtureStore,
}) => {
  test.setTimeout(180_000);
  const landmark = trips.public;
  const [stop1] = trips.stops;
  const tripName = "Integration journey";
  const reviewText = "Integration journey review.";
  const email = newTripEmail();
  try {
    // 1. Register through the interface (lands on sign-in, not signed in), then sign in.
    await page.goto("/");
    await page
      .getByRole("navigation", { name: "Account" })
      .getByRole("link", { name: "Register" })
      .click();
    await expect(page.getByRole("heading", { name: "Create an account" })).toBeVisible();
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(TRIP_PASSWORD);
    await page.getByLabel("Confirm password").fill(TRIP_PASSWORD);
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL(/\/sign-in/);
    expect(await (await page.request.get("/api/auth/get-session")).json()).toBeNull();
    await signInThroughForm(page, email);
    await waitForVerifiedMarker(page);

    // 2. Discover: name search plus a category filter, in the fixture region.
    await page.goto(`/?bbox=${FIXTURE_REGION_BBOX}&lat=0.5&lng=-160.5&zoom=11`);
    // Every name-search request made with the category filter (M07-T01 defect D-1).
    const filteredSearches: URLSearchParams[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.pathname === "/api/v1/landmarks" && url.searchParams.has("categories")) {
        filteredSearches.push(url.searchParams);
      }
    });
    await page
      .getByRole("textbox", { name: "Search landmarks by name" })
      .fill(`${trips.owner.runTag} ${trips.owner.testTag}`);
    // Categories are URL state; BrowserRouter applies location updates in a React
    // transition, so the controlled box shows its new state one commit later —
    // click, then wait for it (locator.check() reads the state synchronously).
    const waterfall = page.getByRole("checkbox", { name: "Waterfall" });
    await waterfall.click();
    await expect(waterfall).toBeChecked();
    await expect(page).toHaveURL(/[?&]categories=falls(&|$)/);
    await expect(page).toHaveURL(
      new RegExp(`[?&]q=${trips.owner.runTag}(\\+|%20)${trips.owner.testTag}(&|$)`),
    );
    const waterfalls = [landmark, trips.stops[0], trips.stops[2], trips.stops[3]];
    await expect(nameResults(page).getByRole("link")).toHaveText(
      waterfalls.map((l) => l.displayName),
    );
    await expect(nameResults(page)).not.toContainText(trips.hidden.displayName); // an arch
    await expect(nameResults(page)).not.toContainText(trips.stops[1].displayName); // an arch
    // The category toggle arrived while the typed name was still debouncing: no search
    // (list or map) may run with the category but WITHOUT that name (defect D-1).
    expect(filteredSearches.length).toBeGreaterThan(0);
    expect(
      filteredSearches.filter((p) => p.get("q") !== `${trips.owner.runTag} ${trips.owner.testTag}`)
        .length,
      "category-filtered searches sent without the typed name",
    ).toBe(0);

    // 3. Profile from the results list: favorite, review, create a trip with it.
    await nameResults(page).getByRole("link", { name: landmark.displayName }).click();
    await expect(page).toHaveURL(new RegExp(`/landmarks/${landmark.id}$`));
    const favorite = page.getByRole("button", { name: `Favorite ${landmark.displayName}` });
    await expect(favorite).toHaveAttribute("aria-pressed", "false");
    await favorite.click();
    await expect(favorite).toHaveAttribute("aria-pressed", "true");

    const reviews = page.getByRole("region", { name: "Reviews" });
    await page.getByRole("radio", { name: "4 stars" }).check();
    await page.getByRole("textbox", { name: "Review (optional)" }).fill(reviewText);
    await reviews.getByRole("button", { name: "Post review" }).click();
    await expect(
      reviews.getByRole("status").filter({ hasText: "Your review was posted." }),
    ).toBeVisible();

    await page.getByRole("button", { name: `Add to trip: ${landmark.displayName}` }).click();
    const picker = page.getByRole("region", { name: `Add ${landmark.displayName} to a trip` });
    await picker.getByRole("radio", { name: "New trip" }).check();
    await picker.getByRole("textbox", { name: "New trip name" }).fill(tripName);
    await picker
      .getByRole("button", { name: `Create trip and add ${landmark.displayName}` })
      .click();
    await expect(page.locator("p[role='status']").filter({ hasText: /Added/ })).toHaveText(
      `Added ${landmark.displayName} to ${tripName} — View trip`,
    );

    // 4. A second stop from the geographic results, into the same trip.
    await page.goto(`/?bbox=${FIXTURE_REGION_BBOX}&lat=0.5&lng=-160.5&zoom=11`);
    const row = geoResults(page).getByRole("listitem").filter({ hasText: stop1.displayName });
    await row.getByRole("button", { name: `Add to trip: ${stop1.displayName}` }).click();
    const rowPicker = row.getByRole("region", { name: `Add ${stop1.displayName} to a trip` });
    await rowPicker.getByRole("radio", { name: new RegExp(`${tripName} \\(1 stop\\)`) }).check();
    await rowPicker
      .getByRole("button", { name: `Add to the selected trip: ${stop1.displayName}` })
      .click();
    await expect(page.locator("[aria-live='polite']").filter({ hasText: "Added" })).toHaveText(
      `Added ${stop1.displayName} to ${tripName} — View trip`,
    );

    // 5. Reorder on the trip page, then share it.
    const tripsResponse = await page.request.get("/api/v1/trips?limit=100");
    const mine = ((await tripsResponse.json()) as { trips: { id: string; name: string }[] }).trips;
    expect(mine.map((t) => t.name)).toEqual([tripName]);
    const tripId = mine[0]!.id;
    await page.goto(`/trips/${tripId}`);
    await expect(stopItems(page)).toHaveCount(2);
    await page.getByRole("button", { name: `Move up: ${stop1.displayName}` }).click();
    await expect(stopItems(page).nth(0)).toContainText(stop1.displayName);
    await expect(stopItems(page).nth(1)).toContainText(landmark.displayName);
    expect((await serverTrip(page.request, tripId)).stops.map((s) => s.landmark.id)).toEqual([
      stop1.id,
      landmark.id,
    ]);

    await sharing(page).getByRole("button", { name: "Create share link" }).click();
    const linkField = page.getByLabel("Share link");
    await expect(linkField).toBeVisible();
    const shareUrl = await linkField.inputValue();
    expect(SHARE_URL_SYNTAX.test(shareUrl), "a validated share URL").toBe(true);

    // The anonymous view is read-only, in the reordered order, with no owner data.
    const anon = await anonymousPage(browser);
    await anon.page.goto(shareUrl);
    await expect(anon.page.locator("#shared-trip-heading")).toHaveText(tripName);
    await expect(stopItems(anon.page).nth(0)).toContainText(stop1.displayName);
    await expect(stopItems(anon.page).nth(1)).toContainText(landmark.displayName);
    for (const control of [/rename/i, /delete/i, /remove/i, /move (up|down)/i, /share/i]) {
      await expect(anon.page.getByRole("button", { name: control })).toHaveCount(0);
    }
    await expect(anon.page.getByText(email)).toHaveCount(0);

    // 6. Save the landmark and the trip for offline use; the library lists both.
    await saveOffline(page, `/landmarks/${landmark.id}`, landmark.displayName);
    await saveOffline(page, `/trips/${tripId}`, tripName);
    await page.goto("/offline");
    await expect(library(page).getByRole("link", { name: landmark.displayName })).toBeVisible();
    await expect(library(page).getByRole("link", { name: tripName })).toBeVisible();
    expect((await readOfflineState(page)).landmarks).toBeGreaterThan(0);

    // 7. Sign out: local copies are removed; private pages ask to sign in.
    await page.goto("/");
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
    await expect.poll(async () => (await readOfflineState(page)).landmarks).toBe(0);
    await expect(
      page.getByRole("navigation").getByRole("link", { name: "Offline library", exact: true }),
    ).toHaveCount(0);
    await page.goto("/favorites");
    await expect(page.getByRole("link", { name: "Sign in to see your favorites" })).toBeVisible();
    await page.goto(`/trips/${tripId}`);
    await expect(page.getByRole("link", { name: "Sign in to see this trip" })).toBeVisible();
    await expect(page.getByText(tripName)).toHaveCount(0);

    // 8. Sign in again.
    await signInThroughForm(page, email);
    await waitForVerifiedMarker(page);

    // PERSISTENT SERVER-SIDE DATA — favorites:
    expect((await favoriteEntries(page.request)).map((f) => f.landmark_id)).toEqual([landmark.id]);
    await page.goto("/favorites");
    await expect(
      favoritesList(page).getByRole("link", { name: landmark.displayName }),
    ).toBeVisible();

    // — reviews:
    const ownReview = await page.request.get(`/api/v1/reviews?landmark_id=${landmark.id}`);
    expect(ownReview.status()).toBe(200);
    expect(
      ((await ownReview.json()) as { review: { rating: number; body: string } }).review,
    ).toMatchObject({ rating: 4, body: reviewText });
    await page.goto(`/landmarks/${landmark.id}`);
    await expect(
      reviews.getByRole("heading", { level: 4, name: "Your review", exact: true }),
    ).toBeVisible();
    await expect(reviews).toContainText(reviewText);
    await expect(favorite).toHaveAttribute("aria-pressed", "true");

    // — trip contents and stop order:
    const persisted = await serverTrip(page.request, tripId);
    expect(persisted.name).toBe(tripName);
    expect(persisted.stops.map((s) => s.landmark.id)).toEqual([stop1.id, landmark.id]);
    await page.goto(`/trips/${tripId}`);
    await expect(stopItems(page)).toHaveCount(2);
    await expect(stopItems(page).nth(0)).toContainText(stop1.displayName);
    await expect(stopItems(page).nth(1)).toContainText(landmark.displayName);

    // — sharing state: still shared (the link itself is never shown again) and still usable.
    await expect(sharing(page)).toContainText("can't be shown again");
    await expect(page.getByLabel("Share link")).toHaveCount(0);
    await page.goto("/trips");
    await expect(
      page.getByRole("list", { name: "Your trips" }).getByRole("listitem").first(),
    ).toContainText("Shared");
    await anon.page.goto(shareUrl);
    await expect(anon.page.locator("#shared-trip-heading")).toHaveText(tripName);
    await anon.context.close();

    // INTENTIONALLY REMOVED LOCAL DATA — the earlier offline copies are absent and not restored.
    await page.goto("/offline");
    await expect(library(page)).toContainText("No saved copies on this device.");
    await expect(library(page).getByRole("link", { name: landmark.displayName })).toHaveCount(0);
    await expect(library(page).getByRole("link", { name: tripName })).toHaveCount(0);
    expect((await readOfflineState(page)).landmarks).toBe(0);
    await page.goto(`/landmarks/${landmark.id}`);
    await expect(offlineControl(page, landmark.displayName)).toContainText(
      "Not saved for offline.",
    );
  } finally {
    // The UI-registered account's trips (stops first via cascade); the fixtures' own
    // teardown then removes its favorites, reviews, and the fixture landmarks.
    await fixtureStore.deleteTripData(trips.owner, [], [email]);
  }
});

// ---------------------------------------------------------------------------
// J2 — one landmark, every module, one change
// ---------------------------------------------------------------------------

/** Favorite, review, owned shared trip, and offline copies of `fixture` (still PUBLIC). */
async function referenceEverywhere(
  page: Page,
  email: string,
  fixture: FixtureLandmark,
  stops: [FixtureLandmark, FixtureLandmark],
  tripName: string,
) {
  const favorite = await page.request.put(`/api/v1/favorites/${fixture.id}`, json);
  expect(favorite.status()).toBe(201);
  const review = await page.request.post("/api/v1/reviews", {
    ...json,
    data: { landmark_id: fixture.id, rating: 5, body: "Cross-module review." },
  });
  expect(review.status()).toBe(201);
  const reviewId = ((await review.json()) as { id: string }).id;
  const tripId = await createTrip(page.request, tripName, [stops[0], fixture, stops[1]]);
  const shared = await page.request.post(`/api/v1/trips/${tripId}/share`, { ...json, data: {} });
  expect(shared.status()).toBe(200);
  const shareUrl = ((await shared.json()) as { share_url: string }).share_url;
  expect(SHARE_URL_SYNTAX.test(shareUrl)).toBe(true);

  await page.goto("/");
  await expect(page.getByText(`Signed in as ${email}`)).toBeVisible();
  await waitForVerifiedMarker(page);
  await saveOffline(page, `/landmarks/${fixture.id}`, fixture.displayName);
  await saveOffline(page, `/trips/${tripId}`, tripName);
  return { reviewId, tripId, shareUrl, shareToken: shareUrl.split("/").pop()! };
}

/** The stale (not yet refreshed) offline copies still show what was saved: no automatic sync. */
async function expectCopiesUnchangedUntilRefresh(
  page: Page,
  fixture: FixtureLandmark,
  tripId: string,
) {
  await page.goto(`/offline/landmarks/${fixture.id}`);
  await expect(page.getByRole("heading", { name: fixture.displayName })).toBeVisible();
  await expect(page.getByText(/^Latitude -?\d+\.\d+, longitude -?\d+\.\d+$/)).toBeVisible();
  await page.goto(`/offline/trips/${tripId}`);
  await expect(stopItems(page).nth(1)).toContainText(fixture.displayName);
}

test("(J2a) [real] a landmark made SENSITIVE is withheld by discovery, profile, favorites, reviews, trips, shared trips, and (on explicit refresh) offline copies — and everything else keeps working", async ({
  page,
  browser,
  trips,
}) => {
  test.setTimeout(150_000);
  const fixture = trips.hidden;
  const tripName = "Sensitive propagation";
  const email = await trips.signUpAndIn(page.request);
  const nameQuery = `${trips.owner.runTag} ${trips.owner.testTag}`;
  const ref = await referenceEverywhere(
    page,
    email,
    fixture,
    [trips.stops[0], trips.stops[1]],
    tripName,
  );
  const anon = await anonymousPage(browser);

  // Non-vacuous: while PUBLIC, the detector finds the location in real responses.
  const before = await readEverySurface(
    page.request,
    anon.page.request,
    fixture,
    ref.tripId,
    ref.shareToken,
    nameQuery,
  );
  for (const label of ["detail", "geographic", "owner trip", "shared trip"]) {
    const response = before.find((r) => r.label === label)!;
    expect(response.status, `${label} before the change`).toBe(200);
    expect(disclosures(response.body, fixture.id, HIDDEN_POINT).length, label).toBeGreaterThan(0);
  }

  // The one change (guarded, landmarks_test fixture only).
  await trips.makeHiddenSensitive();

  // FIRST assertion after the change: no API response discloses the location.
  const browserCapture = await captureApi(page);
  const anonCapture = await captureApi(anon.page);
  const after = await readEverySurface(
    page.request,
    anon.page.request,
    fixture,
    ref.tripId,
    ref.shareToken,
    nameQuery,
  );
  expectNoDisclosure(after, fixture.id, HIDDEN_POINT);

  // Exact outcomes per surface — none of them a failure standing in for protection.
  const byLabel = (label: string) => after.find((r) => r.label === label)!;
  for (const label of [
    "detail",
    "name search",
    "geographic",
    "favorites",
    "owner trip",
    "shared trip",
  ]) {
    expect(byLabel(label).status, `${label} is served`).toBe(200);
  }
  expect(JSON.parse(byLabel("detail").body)).toEqual({
    id: fixture.id,
    display_name: fixture.displayName,
    category: "arch",
    redacted: true,
  });
  await expectServerView(page.request, fixture, "minimal");
  // Name search still finds it — name and category only (permitted non-location fields).
  const named = (JSON.parse(byLabel("name search").body) as { items: Record<string, unknown>[] })
    .items;
  expect(named.find((i) => i.id === fixture.id)).toEqual({
    id: fixture.id,
    display_name: fixture.displayName,
    category: "arch",
  });
  expect(named.find((i) => i.id === trips.public.id)).toHaveProperty("latitude");
  // Geographic discovery excludes it and still serves the PUBLIC fixtures.
  const geographic = (JSON.parse(byLabel("geographic").body) as { items: { id: string }[] }).items;
  expect(geographic.map((i) => i.id)).not.toContain(fixture.id);
  expect(geographic.map((i) => i.id)).toEqual(
    expect.arrayContaining([trips.public.id, trips.stops[0].id]),
  );
  // Reviews: hidden exactly like a missing landmark (Specification 4).
  for (const label of ["reviews list", "own review"]) {
    expect(byLabel(label).status, label).toBe(404);
    expect(byLabel(label).body, label).toBe(NOT_FOUND);
  }
  // Favorites: a redacted entry, still listed.
  const favorites = JSON.parse(byLabel("favorites").body) as {
    favorites: { landmark_id: string; availability: string; landmark?: unknown }[];
  };
  expect(favorites.favorites).toEqual([
    {
      landmark_id: fixture.id,
      availability: "redacted",
      landmark: {
        id: fixture.id,
        display_name: fixture.displayName,
        category: "arch",
        redacted: true,
      },
    },
  ]);
  // Owner and shared trips: the stop is unavailable; the other stops are intact.
  for (const label of ["owner trip", "shared trip"]) {
    const stops = (JSON.parse(byLabel(label).body) as { trip: { stops: ServerStop[] } }).trip.stops;
    expect(
      stops.map((s) => s.is_available),
      label,
    ).toEqual([true, false, true]);
    expect(stops[1]!.landmark, label).toEqual({ id: fixture.id, is_available: false });
    expect(stops[0]!.landmark.id).toBe(trips.stops[0].id);
    expect(stops[2]!.landmark.id).toBe(trips.stops[1].id);
  }

  // Disconnected copies do NOT reflect the change by themselves.
  await expectCopiesUnchangedUntilRefresh(page, fixture, ref.tripId);

  // Discovery UI: excluded from the map area, named (only) in name search.
  await page.goto(`/?bbox=${FIXTURE_REGION_BBOX}&lat=0.5&lng=-160.5&zoom=11`);
  await expect(geoResults(page).getByText(trips.stops[0].displayName)).toBeVisible();
  await expect(geoResults(page)).not.toContainText(fixture.displayName);
  const markerLabels = await page
    .locator(".leaflet-marker-icon")
    .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label") ?? ""));
  expect(markerLabels.length).toBeGreaterThan(0);
  expect(markerLabels.some((l) => l.includes(fixture.displayName))).toBe(false);
  await page.getByRole("textbox", { name: "Search landmarks by name" }).fill(fixture.displayName);
  await expect(nameResults(page).getByRole("link", { name: fixture.displayName })).toBeVisible();

  // Profile UI: the minimal profile — no location, map, favorite, review, trip, or offline control.
  await page.goto(`/landmarks/${fixture.id}`);
  await expect(page.getByRole("heading", { level: 2, name: fixture.displayName })).toBeVisible();
  await expect(
    page.getByText("Full details for this landmark are not currently available."),
  ).toBeVisible();
  await expect(page.locator(".leaflet-container")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Reviews" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Favorite|to (a )?trip/ })).toHaveCount(0);
  await expect(anyOfflineControl(page)).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText(/latitude|longitude|160\.4/i);

  // Favorites UI: the redacted entry stays removable.
  await page.goto("/favorites");
  const entry = favoritesList(page).getByRole("listitem");
  await expect(entry).toHaveCount(1);
  await expect(entry).toContainText("Full details aren't currently available.");
  await expect(
    page.getByRole("button", { name: `Remove ${fixture.displayName} from favorites` }),
  ).toBeVisible();

  // Owner trip UI and the public shared page: placeholder only.
  await page.goto(`/trips/${ref.tripId}`);
  await expect(stopItems(page).nth(1)).toContainText("No longer available");
  await expect(stopItems(page).nth(0)).toContainText(trips.stops[0].displayName);
  expect(await page.content()).not.toContain(fixture.displayName);
  await anon.page.goto(ref.shareUrl);
  await expect(stopItems(anon.page)).toHaveCount(3);
  await expect(stopItems(anon.page).nth(1)).toHaveText("Stop 2No longer available");
  expect(await anon.page.content()).not.toContain(fixture.displayName);

  // Offline: an EXPLICIT, authoritative trip refresh applies the change to both copies.
  await page.goto(`/offline/trips/${ref.tripId}`);
  await offlineControl(page, tripName)
    .getByRole("button", { name: "Refresh offline copy" })
    .click();
  await expect(stopItems(page).nth(1)).toContainText("This stop is no longer available.");
  await expect(stopItems(page).nth(1)).not.toContainText(fixture.displayName);
  await expect(stopItems(page).nth(0)).toContainText(trips.stops[0].displayName);
  await page.goto(`/offline/landmarks/${fixture.id}`);
  await expect(page.getByText(/No longer available — recorded/).first()).toBeVisible();
  await expect(page.getByText(/Latitude/)).toHaveCount(0);

  // Everything the browsers received after the change: no disclosure, no unexpected failure.
  const received = [...browserCapture.all(), ...anonCapture.all()];
  expect(received.length).toBeGreaterThan(5);
  expectNoDisclosure(
    received.map((r) => ({ label: `${r.method} ${r.path}`, body: r.body })),
    fixture.id,
    HIDDEN_POINT,
  );
  expectNoUnexpectedFailure(received, () => false);

  // Remaining functionality: the author may still delete their own review (Specification 4).
  const deleted = await page.request.delete(`/api/v1/reviews/${ref.reviewId}`, json);
  expect(deleted.status()).toBe(200);
  await anon.context.close();
});

test("(J2b) [real] a retired landmark becomes unavailable in discovery, profile, favorites, reviews, trips, shared trips, and (on explicit refresh) offline copies — and everything else keeps working", async ({
  page,
  browser,
  trips,
}) => {
  test.setTimeout(150_000);
  const fixture = trips.retired;
  const tripName = "Retirement propagation";
  const email = await trips.signUpAndIn(page.request);
  const nameQuery = `${trips.owner.runTag} ${trips.owner.testTag}`;
  const ref = await referenceEverywhere(
    page,
    email,
    fixture,
    [trips.stops[0], trips.stops[1]],
    tripName,
  );
  const anon = await anonymousPage(browser);

  const before = await readEverySurface(
    page.request,
    anon.page.request,
    fixture,
    ref.tripId,
    ref.shareToken,
    nameQuery,
  );
  for (const label of ["detail", "geographic", "owner trip", "shared trip"]) {
    const response = before.find((r) => r.label === label)!;
    expect(response.status, `${label} before the change`).toBe(200);
    expect(disclosures(response.body, fixture.id, RETIRED_POINT).length, label).toBeGreaterThan(0);
  }
  expect(before.find((r) => r.label === "name search")!.body).toContain(fixture.displayName);

  // The one change (guarded, landmarks_test fixture only).
  await trips.retire();

  const browserCapture = await captureApi(page);
  const anonCapture = await captureApi(anon.page);
  const after = await readEverySurface(
    page.request,
    anon.page.request,
    fixture,
    ref.tripId,
    ref.shareToken,
    nameQuery,
  );
  expectNoDisclosure(after, fixture.id, RETIRED_POINT);
  // A retired landmark's name is also withheld from every response.
  expect(
    after.filter((r) => r.body.includes(fixture.displayName)).map((r) => r.label),
    "the retired name in API responses",
  ).toEqual([]);

  const byLabel = (label: string) => after.find((r) => r.label === label)!;
  for (const label of ["name search", "geographic", "favorites", "owner trip", "shared trip"]) {
    expect(byLabel(label).status, `${label} is served`).toBe(200);
  }
  for (const label of ["detail", "reviews list", "own review"]) {
    expect(byLabel(label).status, label).toBe(404);
    expect(byLabel(label).body, label).toBe(NOT_FOUND);
  }
  await expectServerView(page.request, fixture, "not_found");
  // Name search: gone, while the same query still returns the active fixtures.
  const named = (JSON.parse(byLabel("name search").body) as { items: { id: string }[] }).items;
  expect(named.map((i) => i.id)).not.toContain(fixture.id);
  expect(named.map((i) => i.id)).toEqual(
    expect.arrayContaining([trips.public.id, trips.hidden.id]),
  );
  const geographic = (JSON.parse(byLabel("geographic").body) as { items: { id: string }[] }).items;
  expect(geographic.map((i) => i.id)).not.toContain(fixture.id);
  expect(geographic.map((i) => i.id)).toEqual(expect.arrayContaining([trips.public.id]));
  // Favorites: an unavailable entry — the ID only — still listed.
  expect((JSON.parse(byLabel("favorites").body) as { favorites: unknown[] }).favorites).toEqual([
    { landmark_id: fixture.id, availability: "unavailable" },
  ]);
  for (const label of ["owner trip", "shared trip"]) {
    const stops = (JSON.parse(byLabel(label).body) as { trip: { stops: ServerStop[] } }).trip.stops;
    expect(
      stops.map((s) => s.is_available),
      label,
    ).toEqual([true, false, true]);
    expect(stops[1]!.landmark, label).toEqual({ id: fixture.id, is_available: false });
  }

  await expectCopiesUnchangedUntilRefresh(page, fixture, ref.tripId);

  // Discovery UI: absent from the map area and from name search.
  await page.goto(`/?bbox=${FIXTURE_REGION_BBOX}&lat=0.5&lng=-160.5&zoom=11`);
  await expect(geoResults(page).getByText(trips.stops[0].displayName)).toBeVisible();
  await expect(geoResults(page)).not.toContainText(fixture.displayName);
  await page.getByRole("textbox", { name: "Search landmarks by name" }).fill(nameQuery);
  await expect(
    nameResults(page).getByRole("link", { name: trips.public.displayName }),
  ).toBeVisible();
  await expect(nameResults(page)).not.toContainText(fixture.displayName);

  // Profile UI: the generic unavailable page.
  await page.goto(`/landmarks/${fixture.id}`);
  await expect(page.getByRole("heading", { level: 2, name: "Landmark unavailable" })).toBeVisible();
  expect(await page.content()).not.toContain(fixture.displayName);

  // Favorites UI: "No longer available" with Remove only.
  await page.goto("/favorites");
  const entry = favoritesList(page).getByRole("listitem");
  await expect(entry).toHaveCount(1);
  await expect(entry).toHaveText(/^\s*No longer available\s*Remove\s*$/);
  await expect(
    page.getByRole("button", { name: "Remove unavailable favorite, item 1 on this page" }),
  ).toBeVisible();

  await page.goto(`/trips/${ref.tripId}`);
  await expect(stopItems(page).nth(1)).toContainText("No longer available");
  await expect(stopItems(page).nth(2)).toContainText(trips.stops[1].displayName);
  expect(await page.content()).not.toContain(fixture.displayName);
  await anon.page.goto(ref.shareUrl);
  await expect(stopItems(anon.page).nth(1)).toHaveText("Stop 2No longer available");
  expect(await anon.page.content()).not.toContain(fixture.displayName);

  // Offline: an EXPLICIT landmark refresh reduces that copy; an explicit trip refresh the trip.
  await page.goto(`/offline/landmarks/${fixture.id}`);
  await offlineControl(page, fixture.displayName)
    .getByRole("button", { name: "Refresh offline copy" })
    .click();
  await expect(anyOfflineControl(page).getByRole("alert")).toContainText(
    "This landmark is no longer available. The saved copy now shows only that it's unavailable.",
  );
  await expect(page.getByText(/Latitude/)).toHaveCount(0);
  await page.goto(`/offline/trips/${ref.tripId}`);
  await offlineControl(page, tripName)
    .getByRole("button", { name: "Refresh offline copy" })
    .click();
  await expect(stopItems(page).nth(1)).toContainText("This stop is no longer available.");
  await expect(stopItems(page).nth(1)).not.toContainText(fixture.displayName);
  await expect(stopItems(page).nth(2)).toContainText(trips.stops[1].displayName);

  const received = [...browserCapture.all(), ...anonCapture.all()];
  expect(received.length).toBeGreaterThan(5);
  expectNoDisclosure(
    received.map((r) => ({ label: `${r.method} ${r.path}`, body: r.body })),
    fixture.id,
    RETIRED_POINT,
  );
  // The only expected failures: the retired landmark's own detail reads (profile, refresh).
  expectNoUnexpectedFailure(
    received,
    (r) => r.status === 404 && r.method === "GET" && r.path === `/api/v1/landmarks/${fixture.id}`,
  );
  expect(received.some((r) => r.body.includes(fixture.displayName))).toBe(false);

  const deleted = await page.request.delete(`/api/v1/reviews/${ref.reviewId}`, json);
  expect(deleted.status()).toBe(200);
  await anon.context.close();
});
