# Decisions

## 2026-10-07: Stack

- **Installable web app (PWA), mobile-first.** No app stores, shareable by link. Car integration (Android Auto / CarPlay) is a possible later add-on; camera images are not expected to be allowed on car screens while driving.
- **TypeScript everywhere, SvelteKit.** One language for pages and server code. Chosen for small, fast pages on weak mountain signal.
- **Single Node server (SvelteKit adapter-node).** Target is about 1,000 users on one small server. Camera and weather files are read into memory, and upstream fetches (WSDOT, NWS) are cached so load on providers stays low.
- **Files in git remain the source of truth** for cameras and weather sources (see data-model.md).
- **Secrets stay in environment variables**, never in the repo.

## 2026-10-07: Trip mode is the differentiator

Windy.com already offers a map of cameras, so OS Cams focuses on the drive: enter From and To, get the cameras (and conditions) along the road in the order you will pass them, stopping at the destination. "Follow my trip" uses the phone's location to hide cameras already passed and show the next one ahead.

- Routes and place search use Azure Maps when `AZURE_MAPS_KEY` is set (live traffic, business names), within a monthly limit per kind that keeps it inside the free monthly amounts (see 2026-10-12, Azure Maps costs). Past the allowance, or when Azure finds no route (it knows about seasonal closures, and won't start from a point far from a road), the free services take over: the OSRM demo server for routes, Photon then Nominatim then Open-Meteo for places. As-you-type suggestions stay on Photon, with Azure only as its backup, so typing doesn't spend the allowance.
- Corridor 1.5 mi either side of the road, 2 mi buffer past the destination, 2.5 mi radius around the destination for places like resorts that sit off the road.
- Follow mode needs the page open and the screen on (it asks for a screen wake lock). It is meant for passengers and pre-trip checks, not for a driver to study.

## 2026-10-07: Home page order and "Places"

Home order: Plan a drive, Ferries & border, Places, search, install help. The three Places shown are: places this device viewed recently first (kept in the phone's localStorage, no accounts), then the places most viewed by everyone (anonymous in-memory counters that reset when the server restarts). Remaining places are under "All places". Recent free-text searches show as small chips under the search box.

## 2026-10-07: Forecasts are for when you arrive

On a trip, each forecast source shows the hourly forecast for the time you will be there: the time you leave (Now, +1 h, +2 h, +3 h; `?in=` minutes) plus the driving time to that point along the route. Live station readings (temperature, wind, border waits, ferry space) stay "now". Search by place still shows the current forecast.

Other camera sources were investigated for US 2 (USGS HIVIS river cameras, AlertWest, third-party lists). Only the cameras already added are confirmed; USGS HIVIS (for example the Bolt Creek camera near Skykomish) is a lead but its data API was not worked out yet.

## 2026-10-07: One start card, and filling in drives

The home page opens with one card with two modes: "One place" (search, recent searches, use my location) and "A drive" (From/To plus popular drives). The chosen mode is remembered on the device.

Long drives (I-5 has a camera every half mile) show spaced-out key cameras by default, up to 40, always keeping cameras from other sources; "Show all" lists every one. Trip weather shows forecasts at both ends plus a few roadside stations, and ferry, border and airport reports only when the drive ends there.

Drives are filled in with `scripts/import-wsdot-route.mjs`, which adds every working WSDOT camera and reporting weather station within about 0.6 miles of the route (it downloads each picture first and skips dead ones). Current drives: Everett to Stevens Pass, Seattle, Bellevue; Seattle to Bellevue, Tacoma, Snoqualmie Pass.

## 2026-10-07: No walls of text before the cameras

A zip search used to show 22 weather blocks (about 2,400 px) and 308 cameras. Now: a place search defaults to 10 miles; the weather strip shows at most 3 reports (the nearest forecast plus the nearest others; on trips, the forecasts at both ends plus one report on the way) and folds the rest under "N more reports"; each report is one or two lines (river level and forecast high, next sailing only, with the detail behind a small toggle); and the camera list shows the nearest 24 with "Show all". Featured places keep their own radius.

## 2026-10-07: Ferry, airport and border reports only when you're going there

Sailings, flight delays and border waits are shown only when the place (or the drive's destination) is a ferry terminal, airport or crossing (its collection), or the place's data opts in with `include_kinds` (Mukilteo shows sailings). Ordinary places and zip searches never show them, and drives only show them at the destination, where they are listed first.

## 2026-10-07: Home page polish pass 1

Slim header (about a quarter of its old height): camera mark, "OS Cams" and the slogan "Live views along your way." ("Know before you go" is what DOT sites say.) Browse became two-across tiles with an icon, name and place count; each collection sets its `icon` in its data file. The start card now sits right under the header so search and the tiles are visible without scrolling.

## 2026-10-07: Discovery and ski areas

Browse now ends with two utility tiles: "All places" (a filterable directory grouped by list) and "Near me" (the places we cover closest to you, using the phone's location). A state level was skipped since everything is Washington for now.

"Ski areas" lists the biggest Washington ski areas by skiable acres (Crystal Mountain about 2,600, 49 Degrees North about 2,300, Mission Ridge about 2,000, The Summit at Snoqualmie about 2,000, and Stevens Pass tied with Mt. Baker at about 1,125; sources disagree, so check before quoting). Only Stevens Pass (Windy cameras plus WSDOT) and Snoqualmie (WSDOT) have cameras we can reuse. Crystal, 49 Degrees North and Mission Ridge show a forecast plus a note and a link to the resort's own cameras. Places can carry a `note` and `link`, and a collection can list places from other lists with `also`. A place page shows only its nearest forecast.

Windy was searched widely around all seven ski areas (2026-10-07). A first pass skipped Windy's three "Mt. Baker" entries because they did not look like the ski area; on 2026-10-08, after a wider search, they were added with honest descriptions (an AlertWest lookout whose view can change, a distant view of Mt. Baker from the west, and a view from Acme toward the Twin Sisters and Baker), and the duplicate of the North Cascades park camera was left out. White Pass has WSDOT's summit camera. Each resort road has a seasonal WSDOT road-conditions report (Crystal also has Chinook Pass).

## 2026-10-07: Reliability pass and statewide cameras

- The cache now merges identical in-flight lookups, so many visitors asking for the same thing cause one outside request.
- Washington town and ZIP searches use an offline list built from the US Census Bureau Gazetteer (public domain; `node scripts/build-gazetteer.mjs`, data in `data/gazetteer/wa.json`). Other states and street addresses still go to the online search, with Open-Meteo as a backup.
- Home page counts are computed once every 10 minutes, and all data is read when the server starts.
- A camera picture that fails to load is retried once, then shows "Camera unavailable right now" until its next refresh.
- All working WSDOT cameras and reporting weather stations in the state were imported (`node --env-file=.env scripts/import-wsdot-route.mjs all`), so a trip between any two Washington places finds cameras along the way. Re-run it to pick up new WSDOT cameras; it skips ones we already have and ones that do not serve a real picture.

## 2026-10-07: Mountain passes and camera replay

Added a Mountain passes page (live status for every WSDOT pass) and a replay of the last 2 hours of pass-camera pictures so people can see snow building up. The status wording rules were written from WSDOT's usual phrasing and tested with sample text, but real winter wording was not available in October, so check chain-required and closure cases once WSDOT starts reporting around November 1 and adjust `classifyRestriction` if the wording differs. WSDOT has no public camera on the North Cascades Highway pass itself. Snow depth sources (for example NWAC weather stations) are a possible later addition.

## 2026-10-08: Pages are never empty

If a place has no live cameras inside its radius, the page shows the nearest working cameras (up to 6, within 75 miles) with their distance and a line saying so, instead of an empty message. This applies to every place and search. Eight places had been empty (Mt. Baker, Crystal Mountain, 49 Degrees North, Mission Ridge, three passes, and Sunrise); Mt. Baker now has its own cameras and the others show the nearest ones.

## 2026-10-08: New name, new look, own domain

The app is now "What's Up Ahead" (the question you ask before every trip), replacing "OS Cams", which could be misread as "O-scams". Tagline: "Cameras, weather and waits along your way." Chosen because it fits commutes, mountain passes and wait times, is not tied to Washington, and the .com was free. The free hosting address (`*.onrender.com`) looked suspicious to Reddit and to people, so the app moves to its own domain, and the old address forwards to it (`CANONICAL_HOST`). Also added: an About page and a footer on every page (what it is, sources, privacy, "not affiliated with WSDOT"), a link-preview image, and standard security headers. The look moved to a dusk mountain scene with an orange road and sun.

## 2026-10-09: More than one state

Regions come from `data/regions.json` (bounds, an outline where the border is a river, time zone, ZIP pattern), with each region's data in its own folder. Oregon came first, with ODOT's cameras through its official API. Place search, local times and automatic forecasts follow from the regions file.

## 2026-10-11: California, and pass reports in every state

California added about 3,380 Caltrans cameras (open data, no key) and the towns and ZIP codes from the Census. Oregon and California don't publish one report per pass the way WSDOT does, so a pass's report is built from what the state does publish on that highway near the summit: ODOT's crew road reports and closures, and Caltrans chain controls and full closures. Roads that close for the winter are never shown as open in deep winter just because nothing is listed. Ski areas link to the resorts' own cameras, which are not published for reuse.

## 2026-10-11: Host-neutral repository

The repository describes how to run the app on any Node host (docs/deploy.md) rather than one provider's steps. Optional integrations (a paid routing service, a cloud store for visit counts) are switched on by settings and the app works without them.

## 2026-10-11: Weather on the way

A trip shows the forecast at the start, at each pass the road crosses (within 2 miles of it), about every hour on long stretches, and at the destination, each for the time you will reach it: when you leave plus the driving time to that point. One Azure Maps Weather Along Route request covers the whole drive when its key is set (inside the same daily allowance as routes and searches); otherwise Open-Meteo's free hourly forecast. A line at the top names the worst point ("Heavy snow expected at Snoqualmie Pass when you get there").

## 2026-10-12: Sharing

Every camera now has its own page (`/cameras/<id>`), and cameras, places, lists and drives have a Share button: the phone's share menu where there is one, otherwise Copy link, Facebook (a plain link to Facebook's share page, so no Facebook code on our pages), Text and Email. A shared drive drops personal choices (leaving time, "show all").

Shared links show a picture made for that page (1200 by 630): the camera's latest picture, up to three of a place's cameras, one picture from each of a list's first places, or the drive drawn on a map with its passes, a camera at the first pass and one at the destination. Only sources whose owners allow reuse go in (docs/sources.md, Link previews); the rest get a card with the name. Text is drawn from a font that ships with the app (Inter, SIL Open Font License), so the pictures look the same on any server whether or not it has fonts installed.

## 2026-10-12: Before and after

The pass-camera replay keeps every picture from the last two hours, plus one every half hour back to six hours, so "6 AM bare, 9 AM snow" can be shown. "Share before and after" puts the newest picture next to one from 30 minutes to 6 hours earlier and gives it a link (`/moments/<id>`). The replay is in memory, so the two pictures are saved to disk (`MOMENTS_DIR`, next to the visit counts by default) and kept 30 days; the same two pictures always get the same link. Its link preview is the two pictures side by side with their times.

## 2026-10-12: Azure Maps costs

Azure Maps cost about 50 cents a day with very few visitors. Causes: the daily allowance (150 routes a day) allowed far more than the 1,000 free routes a month; the count lived in memory, so every deploy started it again; local testing used the real key; and search engines could load drive pages, each a new route. Now each kind has a monthly limit inside the free amount (90%), at most three days' share in one day, saved to a file so restarts keep it, and shown on `/stats`. `robots.txt` keeps search engines off `/trip` (link-preview readers may still load it). Test locally without `AZURE_MAPS_KEY`; the free services cover everything.

## 2026-10-12: Road ahead: closures, chains for your vehicle, weather warnings

App reviews of the state apps and road-weather apps, and news of drivers stranded by phone-map detours, showed three gaps: weather apps showing "10% snow" in a blizzard, no plain answer to "do I need chains with my AWD?", and phone maps sending drivers around closed highways onto unplowed back roads (Ruckle Road and Dead Indian Memorial Road in Oregon, County Road 511 at Tahoe).

Neither routing service knows when a state closes a pass (Azure Maps' traffic data has some closures, OSRM has none), so the router only draws the road and every drive is checked against the states' own reports. A drive over a closed pass, or over a road that closes for the winter when nothing says it is open, goes over the nearest open pass instead (up to four tried, shortest first) and says so; when no open way exists the page says that and does not pretend. Azure Maps routes avoid unpaved roads; OSRM routes report miles on very slow roads (dirt and forest roads) with a warning. Full road closures from WSDOT, ODOT and Caltrans that touch the route are listed, but not routed around: their locations are points, and a point can be on a bridge over the road. National Weather Service warnings that matter on the road (winter storms, floods, high wind, dense fog, avalanche) are matched to the drive by forecast zone and drawn area, for the time you reach each point. A source that can't be reached is named on the page, so silence never reads as an all-clear.

"What are you driving?" (car, AWD or 4WD, towing or over 10,000 lb) turns each pass's report into one answer, read from WSDOT's wording, ODOT's levels A to D and Caltrans R-1 to R-3, for the direction you are driving when the report gives one. The choice stays on the device. The state's own words stay under each answer.

## 2026-10-12: A page for every pass, made to be found

Every mountain pass has its own page at `/passes/<id>`, so that "Snoqualmie Pass conditions" finds us before the first snow. Old place links for passes (`/search?place=snoqualmie-pass`) forward there. The page opens with what a driver needs first: the state's report and, once reports run, today's chains rule for a car, an AWD or 4WD, and a vehicle towing or over 10,000 lb. Then snow on the ground at the nearest SNOTEL station, the avalanche danger for the zone (marked as backcountry: the state closes the highway itself), the forecast and the cameras, the other ways across with their status, and a few plain questions and answers built from the live data. Our audience is the occasional driver crossing to see family, not truckers, so the words stay plain.

Every page now has its own description for search results and link previews (the layout used to give every page the same one), place and pass pages name one address for search engines (`rel=canonical`), `/sitemap.xml` lists the passes, places and lists, and `robots.txt` is served by the app so it can point to the sitemap on whatever address the app runs at. Drive pages stay out of search, and single camera pages are left out of the sitemap for now.

## 2026-10-12: What's a traction tire?

Drivers who rarely cross a pass don't know what "traction tires required" asks of them, and the three states mean different things by it (in Oregon M+S alone is not a traction tire; in Washington it is, with 1/8 inch of tread). `/tires` explains how to check your own tires, what each state's signs mean for a car, an AWD and a trailer, and how to use chains, written from WSDOT, ODOT and Caltrans rules and linked from every pass page, the drive page and the footer.

## 2026-10-12: Pass history

The states publish today's pass report but no history anyone can read, and people ask how often a pass needs chains. Every 10 minutes the server notes each pass's report, keeps the worst of each day, and saves the days to `pass-history.json` next to the visit counts (`PASS_HISTORY_FILE`), merged with any copy another server saved during a deploy and kept for 400 days. A pass page shows this season's count of chain, closed and traction-tire days, the last of each, and the last 30 days as coloured squares. A day a state's feed was down is left out, never counted as open.

## 2026-10-12: Chain checkpoints (California only)

California pass pages list Caltrans's chain-control checkpoints on the pass's highway within about 25 miles, with the level at each now (the full list folds away; the ones in effect show first). A drive in California shows any chain control in effect on its road, for its direction, with the answer for the driver's vehicle. Caltrans lists some checkpoints up to four times; we keep one, the strictest. Washington and Oregon chain-up areas are not shown: neither WSDOT nor ODOT publishes their locations as data, OpenStreetMap has one, and a wrong chain-up location is worse than none, so we wait for an official source rather than typing them in by hand.

## 2026-10-12: Drive pages stay fresh while they are open

A drive page is often opened before leaving and left on the dash, and mountain weather changes by the hour: sunny in Seattle at 5, ice forming in the shade at Snoqualmie by 6:30. Before, only the camera pictures updated; the pass reports, warnings and weather stayed as they were when the page loaded. Now the page asks `/api/trip/live` every 5 minutes (and when the screen comes back on) for fresh pass reports, chains, closures, Caltrans chain controls, National Weather Service warnings, weather on the way, the snow line and roadside readings. It sends the route it already has, so it never asks a routing service again, and the weather for these refreshes always comes from Open-Meteo, so Azure Maps' monthly allowance is not touched.

New: WSDOT's road weather stations measure the pavement itself, so the page says when the road surface beside the route is at or near freezing ("Road surface at freezing at Denny Creek: 31°F. Ice can form"), and forecasts now flag "Ice possible" when the road was wet in the last three hours and it is 33°F or colder when you get there.

Each update is compared with the last, and what got worse on the road still ahead is shown at the top ("Changed at 6:31 PM"), with a buzz for the worst news and, while following, read aloud (it can be turned off). Two forecast services can disagree, so the first update after the page loads only sets the baseline for weather.

While following, every time counts from where you are, not from when you set out. Leaving the planned route for a minute plans the drive again from where you are (as a navigation app would), keeping the destination and the stops still ahead, which covers every way out of a city without guessing them. The original start stays in the link (`of`), so sharing a re-planned drive never shares your position, and it is not added to recent drives again. A lost GPS signal (tunnels, snow sheds) no longer stops following; only a refusal does.

## 2026-10-12: Telling search engines

Google reads `/sitemap.xml` once the site is verified in Google Search Console (the owner's Google account; verify the domain through Cloudflare, then submit the sitemap). Bing, Yandex, Seznam and Naver take IndexNow, which needs no account: `static/<key>.txt` proves the site is ours (the key is public by design) and `node scripts/indexnow.mjs` sends every page in the sitemap. Run it after a deploy that adds or renames pages. Bing's index is also what several AI answer services search.

## 2026-10-12: One visitor can't use up what everyone shares

Azure Maps can't cost money past its free amounts (the monthly and daily limits stop it), but one bot could use up a day's share in minutes and leave everyone else on the free services. Each visitor (by address, known to everything a request starts through `src/lib/server/visitor.ts`) may now cause at most 10 routes, 30 searches and 10 weather requests an hour; past that, the free services answer for them. The free services get overall limits too, so we stay welcome there: Open-Meteo forecasts at most 120 a minute and 8,000 a day (its free allowance is about 10,000), Weather Service point lookups 240 a minute. A drive page refreshing on the dash may ask for an update 12 times a minute at most.

## 2026-10-12: The answer at a glance

People don't want to read before a drive; they want to know if they're OK to go. Every drive and pass page now opens with one coloured card: green "Looks good", amber "Go prepared", red "Not now" (or "Closed"), grey "Check before you go"; one sentence with the main reason; and up to four small facts with an icon each ("Stevens Pass: no chains needed for AWD", "38°F cloudy at Stevens Pass 7:10 PM", "Road 31°F"). It is built from what the page already has (pass reports for the chosen vehicle, closures, chain controls, warnings, road surface, weather when you get there) and follows the page's 5-minute updates. A pass with no report is shown as such, never counted as clear, and when sources couldn't be checked the card is grey. The vehicle choice sits in the card because it changes the answer. On a drive, the road, chains and weather details fold behind one tap; the cameras stay in view. Sharing a drive sends the card's sentence, and the first update after "Follow my trip" reads it aloud.

## 2026-10-12: Cameras on the first screen

A first-time visitor (an airport-to-Snohomish drive) had to scroll a screen and a half past controls, notes and weather before the first camera, on an app that is meant to be looked at. Measured at phone size (412 by 915), the first camera now starts at about 420 to 500 px on drives and pass pages (it was 730 on a drive and 1,530 on a pass page). On drives: a smaller title with short place names, the answer card (with "As of 4:24 PM" and the vehicle buttons inside it, short labels: Car, AWD/4WD, Towing), one row of tools (Follow, a share icon, reverse, a "Leave now" picker), and the details folded behind "More: road, chains, weather"; "Show all cameras" moved below the list. On pass pages: the answer card (with snow on the ground once it loads), chains today as one line when every vehicle gets the same answer, then the cameras; snow, avalanche, the season, checkpoints, the other passes, the forecast and the questions follow the cameras.

## 2026-10-12: Drives this season

The home page's "Popular drives" were the Everett and Seattle commutes the app started with, which meant little to someone in Portland or Los Angeles, and nobody can say which drives are popular across three states. They are replaced by "Drives this season": each drive file has a season (Leavenworth from mid-September through December, the airports from mid-November to early January, the ski roads December to March, the North Cascades Highway and Mount Rainier in summer, the Columbia Gorge in fall) and a few words on why now. The home page shows up to six in season, taking turns between Washington, Oregon and California, by the calendar in Pacific time. Your own recent drives still show above them.

## 2026-10-12: Checked against real winter reports

The pass rules were written before any winter wording was available. The Internet Archive keeps copies of the feed behind WSDOT's own pass pages (`wsdot.com/Travel/Real-time/Service/api/MountainPass`); 67 copies from the winters of 2022 to 2026 gave every restriction wording WSDOT used (only eight) and 336 road reports. Running them through our code found three faults, now fixed with tests made from that wording: the North Cascades Highway "closed for the winter … reopening date announced" read as no report (the word "reopening" cancelled the closure), so a winter drive to Winthrop could have gone over it; Mt. Baker Highway read as closed whenever the note said the last 2.7 miles to Artist Point were closed for the season; and a closure in the notes of an open pass ("Road closed from 6 p.m. to 6 a.m.", "US 2 is still closed at milepost 85") was lost. Now the notes are read sentence by sentence from WSDOT's own text (its line breaks separate notes): a closure of a lane, ramp or section, or one that has reopened, is not the road; a seasonal closure, or any closure where the lines give no live status, closes the pass; any other closure is passed on as a notice, which turns the card amber and is said out loud if it appears while driving. The North Cascades Highway, Chinook and Cayuse also have `winter_closure` now, so in deep winter they are gone around even if WSDOT's report is missing. And at "chains required on all vehicles except all-wheel drive", AWD needs traction tires (WSDOT: exempt "when all wheels are in gear and equipped with approved traction tires"), which the AWD answer now says.

## 2026-10-12: Ready for a storm day

The first snow is when traffic jumps and the state sites slow down. A local copy (production build, every background job on, cameras and reports live) was loaded with 150 visitors, each with their own address, for a minute across the home page, passes, pass pages, places, drives and share pictures. Every request answered, but even the plain tires page took 0.8 s at the median: drive pages used about 0.3 s of processor each, mostly checking every road sensor, closure and chain checkpoint against every point of the route, and building a time-zone formatter for each WSDOT sensor reading. Now those checks look only at the stretches of road near each item (`projectNear`, one grid per route), and the formatter is made once: drive pages take 0.07 to 0.12 s, and the same test answers 6,000 requests a minute (from 3,700) at 0.13 s median, 0.4 to 0.8 s at the 95th percentile, memory steady near 600 MB. WSDOT's pass reports now refresh in the background like Oregon's and California's, so a slow WSDOT never holds a page up; each report shows its age.

## 2026-10-12: Other ways over the mountains

Phone maps choose by time alone; a holiday driver would rather know that Stevens has chains on everyone while Snoqualmie only needs traction tires. A drive that crosses a pass now has one line under the answer card ("Other ways: Snoqualmie Pass and Blewett Pass, about the same time, no report yet") that opens to a small map drawn from the routes themselves (no map tiles, which cost money or come with strict use limits) and a list: each way over another pass of the same range near the one crossed, its extra time, its strictest pass for your vehicle, and "Drive this way", which makes it the drive (the pass becomes a stop). The other ways and the comparison time all come from the free routing service, so Azure Maps' allowance is untouched and the times compare like with like (without traffic); they stream in after the page. Ways that only repeat a faster one, or add a detour to it, are dropped, and so are ways more than an hour (or half the drive) longer, and roads closed for the winter in deep winter. Drives with more than one stop don't get options.

## 2026-10-12: Save picture

Posting a link to your own project gets you flagged for self-promotion; a picture someone else posts doesn't. A before-and-after page now has "Save picture": the two pictures stacked in Instagram's portrait size (1080 by 1350), each with its time, the camera, the day, the credit and whatsupahead.com printed on it, so the address travels with the picture to a feed, a story or a Facebook group (`/og/moment/<id>?tall&save`). Counted on /stats as "Saved a before-and-after picture".

## 2026-10-13: Cloudflare in front, for pictures

A link that goes viral should not mean our one small server makes the same picture for every visitor. The outside services were already safe (a shared drive reuses one route, one forecast and one set of reports for ten minutes), but every request still reached the app. With Cloudflare's proxy on, Cloudflare keeps anything the app marks `public` for as long as it says: link-preview pictures, before-and-after pictures, replay frames, our copies of camera pictures and the app's own scripts. Pages are never kept there (`cdn-cache-control: no-store` on every page and page-data response), because each page view must reach the app to be counted, and pages are cheap. Through Cloudflare the address the app sees is Cloudflare's, so rate limits read the visitor from `CF-Connecting-IP`, trusted only when the request came from one of Cloudflare's published addresses. `/healthz` says `"cloudflare": true` when the request came through it.

## 2026-10-13: Idaho

People drive from Seattle and Spokane to the ski areas of North Idaho (Silver Mountain, Schweitzer, Lookout Pass), and WSDOT and Idaho's transportation department (ITD) don't share information, so no one page shows the whole drive. Idaho is now a region: about 590 road and road-weather cameras from Idaho 511's developer API (ITD's own, and the Ada County Highway District's Boise cameras credited "via Idaho 511"; the other states' and private cameras Idaho 511 also lists are left out), 15 passes, 10 ski areas, six towns (Boise, Coeur d'Alene, Sun Valley and Ketchum, McCall, Idaho Falls, Sandpoint) and the Census town list for search. Montana is not covered, so the passes on the Montana line are there for their reports, and there are no seasonal Idaho drives yet.

Idaho 511 has a list of passes but no pass report. A pass's report is put together from the crews' road-condition reports for the highway within about 8 km of the summit, Idaho 511's events (a full closure in effect closes the pass; "chains required" in an event is passed on), and the summit weather station for the temperature. Idaho has no traction-tire signs like Washington's and Oregon's, so snow or ice on the road reads "Snow or ice: carry chains" (the amber card), not a requirement. Idaho 511 publishes no list of its condition words and the Internet Archive had only one old report, so the words are matched by meaning (snow, ice, slush, packed); check them against real reports when winter starts. Drives in Idaho also get ITD's full highway closures and its road weather stations' pavement temperatures.

Idaho runs on two clocks: Mountain time, and Pacific time north of the Salmon River (Coeur d'Alene, Sandpoint, Lewiston, Kellogg). Times follow the place, so the Seattle to Silver Mountain drive stays in Pacific time and Boise to McCall in Mountain time. Oregon's region now has the Snake River as its east edge, so Payette and Weiser are Idaho and Ontario and Nyssa stay Oregon.

Idaho 511 publishes no terms for reusing its pictures, so they are shown live from Idaho 511 with credit, as WSDOT's are, and kept out of the replay, before-and-afters and link previews. Its API allows ten calls a minute; the server makes three every five minutes for everyone, and after a failure waits five minutes before asking again.

## 2026-10-13: What WSDOT asked

WSDOT answered our question about link previews: yes, on four conditions. Every WSDOT picture is now credited "Camera courtesy of WSDOT" (on the cards, the camera pages, the previews and the before-and-afters), and no picture is called live anywhere: "12 cameras", "Cameras and weather", "See the latest picture". Only YouTube streams, which are live, still say so. To go easy on WSDOT's servers (every visitor's phone loads the pictures from them), an open page now asks for a camera's picture only when the camera has a new one (our server checks the picture's time, at most twice a minute per camera, and Cloudflare keeps that answer), and nothing refreshes while the page is out of sight. Before, every open page downloaded every picture on screen every two minutes whether it had changed or not. WSDOT can't give permission for the cameras it passes on for other owners. Whidbey Telecom's four Clinton ferry cameras are removed (and the importer skips them); the other four (City of Seattle at Fauntleroy, Sun Mountain Lodge, Lewis County at Morton, a customs broker at Blaine) stay, credited to their owners, until an owner asks us to take theirs down.

## 2026-10-13: Nevada

Much of California's mountain driving ends in Nevada: the Mount Rose Highway from Reno to Lake Tahoe, Spooner Summit and Kingsbury Grade down to the east shore and Heavenly, and Las Vegas's ski road up Mount Charleston. Nevada is now a region: about 580 NDOT cameras from Nevada 511's developer API (the same system as Idaho 511, so `scripts/import-511.mjs` and the server code serve both), six passes (Mount Rose, Spooner, Kingsbury, Geiger, and Lee and Kyle canyons on Mount Charleston), three ski areas (Mt. Rose, Diamond Peak, Lee Canyon; Heavenly was already listed under California), five towns (Reno, Carson City, Incline Village, Las Vegas, Elko) and the Census town list for search. The Tahoe passes share California's "Lake Tahoe and I-80" group, so a Reno to South Lake Tahoe drive over Mount Rose is offered Spooner as the other way.

Unlike Idaho, NDOT puts its chain controls in its road reports, in words its definitions page lists in full: "Chains or Snow Tires Required" (a car or AWD with snow tires is fine; towing needs chains, as with Caltrans R-1), "Chains Required, All Vehicles except 4-wheel drive with Snow tires" (Caltrans R-2), "Holding Traffic" and "Road Closed" (the card says Not now), and "Adverse Driving Conditions" and the wind warnings (passed on as notices). The state line follows California's (California comes first in the list) and the Colorado River, so Laughlin is Nevada and Bullhead City is not covered; West Wendover keeps Mountain time. Nevada 511's pictures get the same treatment as Idaho's: shown straight from the state with credit, left out of the replay and previews, no terms published either way.

## 2026-10-13: A replay that survives deploys, and a video to share

The replay lived in memory, so every deploy and restart emptied it, sometimes several times a day and exactly when a storm makes it worth watching. Now each picture is written to the server's lasting disk as it is taken (`HISTORY_DIR`, by default a `replay` folder next to the visit counts: one file per picture, `<camera>/<time>-<hash>.jpg`) and read back when the app starts, and again four minutes later, to pick up what the copy being replaced saved during a deploy. Pictures past their six hours, and folders of cameras no longer recorded, are deleted as it goes. With the pictures on disk rather than in memory, they are now 720 pixels wide instead of 480 (about 1 MB a camera, 240 cameras), sharp enough for a phone-sized video. Without a disk (local runs) the replay stays in memory at the smaller size.

The replay now says how much snow fell while it plays ("+4 in of new snow since 6:10 AM at the Stevens Pass snow gauge"), from the hourly readings of the SNOTEL gauge at the nearest pass (now including Idaho's). A camera can't measure snow; a gauge can, and saying which gauge keeps it honest.

"Make a video" turns the last hour, two hours or six hours of a camera's pictures into a short video (about eight seconds, 720 by 900 for Instagram and Facebook) with the camera, the day, the time on each picture, the new snow adding up, the owner's credit and whatsupahead.com. It is made on the phone (canvas and MediaRecorder: MP4 on iPhones and recent Android phones, WebM on older ones), so it costs the server nothing, and it goes straight to Instagram, Facebook or a text through the phone's share sheet where the phone allows sharing files, or is saved. Only cameras whose pictures may be shared at all (`previewCredit`) offer it; for WSDOT that means "Camera courtesy of WSDOT" on every frame and never the word "live". The page's security policy now lets the page play the video it just made (`media-src blob:`).

## 2026-10-13: Small fixes from the code review

"Other ways" is no longer offered on a drive with any stop (it went straight from start to finish, so it dropped the stop). The limit of 30 a minute on before-and-afters now counts only saving one, not looking at one. Share pictures print the site's main address (`CANONICAL_HOST`) rather than whatever address a request came in on, since a picture is kept for ten minutes and copied by Facebook. The services that fetch link previews (Facebook, X, Slack and others) get ten times the picture limit, as each asks for everyone sharing at once. Two place descriptions still said "live cameras"; they now say "cameras", as WSDOT asked.

## 2026-10-13: Pass cameras in road order, one way at a time

A pass page listed its cameras nearest first, so flipping through them jumped from one side of the summit to the
other (13 miles east, then 17 miles west). Now each pass with at least three cameras on its highway has the
highway's line saved (`road`, from the free routing service between the farthest cameras on each side, checked
that it stays on the highway and passes the summit), and its page lists cameras in the order you'd pass them, with
where each one is ("3.1 mi west of the summit", in road miles). Eastbound and Westbound (Northbound and Southbound
for odd-numbered interstates and US highways, as the signs say) run them that way and leave out cameras whose names
say they look back the way you came; the choice is remembered for that pass on that phone. Most states don't say
which way a camera looks (WSDOT marks about a third of its cameras with a direction, and Caltrans and NDOT put EB
or WB in some names), so most cameras stay in either way.

WSDOT notes that a road is "closed … due to a collision" stay a notice, not Closed: a collision closure is often
one direction or a few lanes for a short time, and the note says so in WSDOT's own words.

## 2026-10-13: More cameras outside Washington

The project started in Seattle, and the sweeps for river and Windy cameras had only been run there, in Oregon and in
California. USGS river cameras now cover all five states (58 more: the Boise, Salmon, Clearwater, Truckee, Walker and
Sacramento rivers among them), Windy was searched around Idaho's and Nevada's towns, lakes and ski areas (34 more,
including Mt. Rose, Diamond Peak, Heavenly, Galena Lodge and Redfish Lake), and the Park Service's Point Reyes air
camera was added. The Windy importer now skips the state cameras Windy relays from Idaho 511, Nevada 511 and
Arizona's 511 (we take state cameras from the states), and fire-lookout cameras, which still need asking first.
The Park Service has no published camera pictures for Craters of the Moon, Great Basin, Death Valley or Lake Mead.
City and county cameras in all five states are a research task for contributors (issue #6).

## 2026-10-13: Right now, jump to the pass, and one look throughout

The home page now opens with "Right now" when any pass is closed or needs chains or traction tires (each pass
linked; roads shut for the winter left out; nothing at all when every pass is clear), so a storm shows before anyone
searches. A drive's first cameras are often city streets (Seattle to Stevens Pass starts in the SR 99 tunnel), so
drives that cross or end at a pass get "Jump to: Stevens Pass ↓", which scrolls to the cameras from five miles before
the summit.

One look across the app: a missing page now has the usual top bar and a way on (it was a bare "404"); on phones the
top bar of place and pass pages names the page, like every other page, instead of a search box squeezed to a few
letters (wider screens keep the box); Share and Follow are pills like the other buttons in a row; and place cover
pictures no longer carry a "Live" badge (only YouTube streams are live).

## 2026-10-13: Easier to find in search

Google now reads the sitemap. Pages tell search engines a little more: the home page names the site (schema.org
`WebSite`), and pass, place, list and camera pages give their place in the site (`BreadcrumbList`, "Home ›
Mountain passes › Stevens Pass"), which Google shows instead of an address like `/search?place=mukilteo`. The passes
page has its own description. Typed searches, unknown places and shared before-and-afters are marked `noindex`: they
are one-off pages that would only crowd the real ones out of results.

## 2026-10-14: One visitor can't use up the free services, and suggestions show exactly as typed

From the security part of the user-testing list. Drive pages, preview pictures and the replay already had limits per
address, and place searches and routes were already kept for a while, so a script asking for random drives could
not reach Azure Maps' allowance (it has its own hourly limit per visitor). It could still use up the free routing
and place-search services everyone shares (the routing server takes 30 new routes a minute from the whole app). Now
each visitor may start at most 20 new routes, 20 new place lookups and 40 new place searches a minute; answers
already kept don't count, so going back to a drive costs nothing. The "Other ways" over the mountains get their own
smaller share of routing (15 of the 30 a minute), so on a storm morning they can't crowd out drive pages' own routes.
Someone over a limit who opened a page gets a short page saying to wait a minute, with a way back, instead of a line
of plain text; pictures and data the app fetches still get plain text.

The Add a camera form files a GitHub issue, and GitHub shows issue text as formatted text: a suggestion could
@mention people, add pictures or links, hide text in HTML, or start a new line that looks like our own YouTube
check. Everything the visitor typed (and the title and channel YouTube gives back) now goes in as code, shown
exactly as typed, and every field but the owner's terms is kept to one line. The link must be an http or https
address with a real host and no name or password in it. The form only suggests a camera to a person who checks it,
so it is not checked against the camera schema; nothing it sends is added to the data or shown on the site.

## 2026-10-14: Driver safety fixes from user testing

A test drive from Yakima to Bellevue for Thanksgiving turned up answers that were wrong or more reassuring than the
facts. Each is fixed:

- **The summit.** Snow and weather on the way sampled the road every few miles and asked Open-Meteo for each point
  at the height of its terrain map, which can land beside a road summit rather than on it: the drive said its highest
  point was 2,680 ft, not Snoqualmie's 3,022. Every pass on a drive is now one of the points, forecast at its own
  known height (Open-Meteo takes heights for all points in a request or none, so passes go in a second request). On
  a calm day the answer card shows the highest pass, not the first one on the way.
- **No report is not good news.** From November through March, or when snow or freezing is forecast at the pass, a
  pass with no report makes the drive "Check before you go", not "Looks good". "No report" pills are grey
  everywhere (they had a green outline).
- **Roads closed for the winter.** These passes now give their usual closing and opening days (`seasonal_closure`,
  a little wide on purpose). Inside those days a drive goes around them unless their report says they are open, and
  Other ways leave them out. The old rule only counted December to April, so on Thanksgiving Other ways offered
  Chinook and Cayuse.
- **"Chains for: Car AWD/4WD Towing"** read as if all three needed chains. It is now "I'm driving:", with Car
  picked until someone chooses (remembered on the phone), and a tick on the choice.
- **Old pictures.** A picture more than 30 minutes old says "Old picture · 2 h ago" in a stronger colour, a camera
  whose owner gives no time says "Time unknown", and a drive's key cameras leave out pictures that won't load or are
  more than six hours old (Show all still shows them).
- **Leave time.** For the few seconds a new leave time takes to load, the picker showed the new choice while the
  weather still showed the old one. The page now fades and says "Updating…" until the new times arrive.
- **Follow mode is for the passenger.** Following shows only the answer, the next pass (how far, when you'll get
  there, its report for your vehicle and its forecast) and the camera nearest its summit, in large text with a large
  Stop button, and says once "For the passenger. Driver, eyes on the road." Rule for any future sponsorship: nothing
  promotional ever goes on this screen.

## 2026-10-14: Stats by day and by hour, and not counting our own phones

The stats page showed the last week as one lump, which can't answer "did yesterday's 9 AM Facebook post bring
anyone?". It now shows today, yesterday, the last 7 or 30 days, or any single day (from a date picker, or by
tapping a day in the list), and for the days shown, when people came: how many visitors first arrived in each
Pacific hour, with the pages in that hour a tap away (and as a table). Hours are counted from today on; days kept
from before have no hours. "Came from other sites" comes first, since that's what a post is compared with.

Testing the site on our own phones and in Chrome's device mode added to the counts. "Don't count this device" on
`/stats` sets a cookie on that one browser (`wua_nocount`, holding only "1", kept 400 days, sent only to us), and
page views and taps from it are skipped. Visitors who never tap it never get a cookie, so the counter stays
cookieless for them, as the About page says. Each browser needs its own tap: the Pixel's Chrome, and the desktop
Chrome used for device mode.

## 2026-10-14: Snow at ski areas, and when to leave

From the second test: a snowboarder in San Francisco at 5 AM wanting the most new snow, and the family driving
over Snoqualmie wanting to miss it.

- **Ski areas show their snow.** Each ski area's page and card shows snow on the ground, new snow in 24 hours and
  since 6 AM, from the nearest USDA SNOTEL gauge (within 10 miles; all gauges in one request to USDA), and the snow
  Open-Meteo forecasts for the rest of the day there. The page names the gauge, its height and distance, and says
  the resort's own report may differ. A gauge wobbles by an inch or so, so changes under 2 inches aren't shown or
  ranked as new snow. The Ski areas list sorts by most new snow (the default November to April) and filters by
  state. Not done: a "From" box adding the drive to every resort, which would ask the free routing service for
  dozens of routes at once.
- **The drive at a glance.** Under the answer, a strip shows the start, each pass and the end with when you'll be
  there, the temperature and snow or freezing. The full list stays under "More".
- **Best time to cross.** The highest pass's summit forecast (at its own height) for leaving now and in each of the
  next 12 hours, marked snow, freezing or above freezing, so a storm shows as before, while or after you'd cross.
  Tapping a time plans the drive for it. The two fill colours were checked for colour-blind separation in light and
  dark, and every slot also shows its temperature or ❄, so colour is never the only sign.
- **Leave times** come every half hour up to 12 hours, each with its clock time ("Leave 12:51 PM (in 1 h)").
- **Cameras on a drive** say when you'll get there first ("About 12:56 PM · in 1 h 5 min · 4 mi"), from the leave
  time, or from where you are while following.

## 2026-10-14: Smaller fixes from user testing

- **Ski area cameras, mountain first.** The cameras near ski areas now carry their ground height (`elevation_m`,
  from Open-Meteo's terrain map by `scripts/add-camera-heights.mjs`; rerun it after importing cameras near ski
  areas), and a ski area's page lists them highest first, with the height on each card, so the summit cameras
  aren't lost among valley highway ones.
- **Camera names.** Windy titles lead with what the camera looks at ("Mt. Rose - Ski Tahoe (Incline Village,
  looking north-west)"); the ids keep Windy's wording so links never change, and the importer uses the same rule
  (`src/lib/windyName.js`). Cameras named only by road and milepost name the nearest town when the app loads them.
- **Places on a state line** can list `also_states`: Heavenly is under California and Nevada.
- **Snow report links.** Ski areas can carry `snow_report_url`, the resort's own snow report. 23 resorts have one,
  each page checked to be a real snow or mountain report, not the home page. Resorts whose sites gave only a
  generic page (or blocked the check) have none for now.
- **Smaller things.** "Change trip" beside a drive's title; a place with no weather reports says so; the drive's
  footnote names only the road departments it used; the picture age badge sits top right, off the agencies' name
  and time; map labels near the right edge go left of their point; the replay shows its times under the slider,
  says how much earlier the "before" picture is, and shows "Make a video" on every camera (greyed out with the
  reason until there's an hour of pictures).

## 2026-10-14: Why a road is closed, independent snow, and Powder day

Looking at what people dislike in the ski apps (OpenSnow's paywall and storm hype, OnTheSnow's ads and stale
numbers) and in the small road apps (iPhone-only, Tahoe-only, or paid), the gap is the drive to the snow, told
plainly. Three changes:

- **Why a road is closed.** Closures, closed passes and the answer card add a short reason read from the state's
  own words: avalanche control, a crash, stuck or spun-out vehicles, closed for the winter, a slide, flooding, a
  fire, trees down, road work, snow and weather (`closureCause`). Only what the text says; nothing when it gives no
  reason. A crash clears in an hour, avalanche control in a morning, a winter closure in May.
- **Independent snow.** A ski area's snow card marks the gauge numbers "Independent" (measured by the USDA, not
  reported by the resort; resorts' own new-snow figures have been shown to run high on weekends) and puts the
  resort's own report beside them to compare.
- **Powder day** (`/powder`): the ski areas within 2 to 5 hours' drive of a place, most new snow first. Drive times
  follow real roads: one request to the free OSRM "table" service gives the drive to every ski area at once (a ski
  area 10 miles away over a ridge is the drive it is); straight-line distance only rules out what no drive could
  reach. For the top five, the drive is planned as the drive page plans it, around closed passes (free routing
  only), and shows its passes with the chain rules for your vehicle. Linked from the Ski areas list.

Wording: the site says it is free and has no accounts, but no longer says "no ads". It may need ads or sponsors to
pay for servers one day, and it should never promise otherwise.

## 2026-10-14: Snow at the road for drivers, snow on the mountain for skiers

Two kinds of people read our snow numbers. The family driving Yakima to Bellevue for Thanksgiving needs the snow
on I-90: a gauge 1,000 feet up the hill can show a foot of new snow while the highway only got rain, which could
scare them off an easy drive. The snowboarder needs the opposite: the slopes can be buried while the drive up is
dry. Measured: pass pages had been using the nearest gauge within 2,000 feet of the road's height, so Snoqualmie
Pass (I-90 at 3,022 ft) read Olallie Meadows at 4,010 ft, and three passes used gauges more than 1,000 feet above
the road.

- **For the road** (pass pages, and the snow line on pass-camera replays): the gauge closest to the road's height
  within 10 miles, and never more than 1,000 feet off (`roadStation`). Snoqualmie now reads Tinkham Creek at
  3,000 ft. Where no gauge is that close, the page shows none rather than a misleading one. Each line says the
  gauge's height and how it compares with the road ("about road height", "700 ft above the road"). Drive pages
  were already at road height: their snow and weather points and "best time to cross" are forecast at each pass's
  road summit.
- **For skiing** (ski area cards, Powder day): the highest gauge within 10 miles (`mountainStation`), with the
  snowfall forecast asked for at that gauge's height, and the card says it is measured on the mountain and that
  the road below can be quite different.

## 2026-10-14: Plan a day ahead: when to leave to miss the snow

People rarely plan ahead, but the one who does looks it up the night before: at 10 PM, 90 minutes from Snoqualmie,
with snow reaching the summit at 7 AM, the answer is "leave before 5:30 AM". Drive pages now plan up to 24 hours
ahead (they stopped at 12). "Best time to cross" shows the summit for leaving now and on each hour of the next day,
and says when to leave in words: when the first stretch of snow a crossing would meet starts and ends at the
summit (an hour without snow inside a storm doesn't end it), minus the drive to the summit, rounded to the quarter
hour ("Leave before 5:30 AM tomorrow to cross ahead of it, or leave after 12:30 PM once it has passed"). When it
is already snowing by the time you could get there, it says only when it passes; when it snows all day, it says
so. Leave times run on the clock's half hours for 6 hours, then on the hour, and say "tomorrow".

Alerts for a saved drive ("tell me if this changes before I leave") are left for a possible paid, signed-in
version later; the free site keeps no accounts and nothing per device on the server.

## 2026-10-14: A closed road: is it the road, is it closed when you get there, and the way round

A Reno to Seattle drive said "Not now" for two ramps in Reno closed at night for road work. Nevada and Idaho 511
mark ramp closures as full closures, and Nevada's schedules say "all day" for night work, giving the real hours
only in the text ("Off-ramp closed from 7:30 PM to 5 AM"). Now, as for the other states, a ramp is not the road;
hours written in the text count when the schedule has none of its own; and every closure is checked for the time
you reach it, not the time you look. A closure with a detour posted says "go prepared" rather than "not now",
and the answer quotes the closure's first sentence, not the whole notice. With a road closed on the drive, the
answer names the quickest other way across that misses it ("Going over Stevens Pass and Blewett Pass gets around
it, 1 h 54 min longer") with a link to drive it; that way may be longer than the hour the "Other ways" list
allows, since on a closed day the long way is the way. With none, it links to the state's map for the detour.

## 2026-10-19: Popular drives Google can find, and every pass on a drive

Drive pages are kept out of search results (each pair of places is a page, and each costs a route), so the features
only they had (when to leave, chains for your car, the way around a closure) could not be found by search. The
featured drives now have their own pages (`/drives/seattle-leavenworth`), named the way people search ("Seattle to
Leavenworth Road Conditions"), with the passes on the way, the best time to cross and a link to the live drive. They
route with the free service only and keep the last route for when it is busy.

A drive over two passes (Bellevue to Wenatchee: Snoqualmie, then Blewett) showed the weather for one, and the best
time to cross only for the highest. Now the answer has one line per pass in road order, with when you get there,
its report and its forecast for then, in place of the separate pass and weather lines; four passes or more show the
worst two and "2 more passes look fine". The best time to cross checks every pass: leave before the snow reaches
the first summit it reaches, or after it has passed the last, and each hour shows the worst summit.

## 2026-10-19: Utah, and every source's rules in one place

Utah is the sixth state: UDOT Traffic runs on the same system as Idaho 511 and Nevada 511, so it uses the same
importer and feed reader (three calls every five minutes, under its ten a minute). About 1,245 highway and canyon
cameras (UDOT's city intersection cameras, with no highway named, are left out), 19 passes from UDOT's own list
(Parleys, both Cottonwood canyons, Provo Canyon, the I-15 and I-70 summits, the ski roads), 15 ski areas, nine
towns, SNOTEL gauges, closures and pavement temperatures on drives. UDOT's road reports carry its restriction in its
own words; some quiet stretches haven't been updated in a year, so a report more than three days old counts as no
report. Utah's traction rule (four- or all-wheel drive with snow tires, or chains) reads as "AWD with snow tires: no
chains" for an AWD and "chains" for the rest. UDOT publishes no picture terms, so its pictures stay out of previews
and the replay, as Idaho's and Nevada's do. Winter wording is untested: check real reports at the first storm.

`docs/source-rules.md` now gives every outside service's own rules (limits, keys, credit, what may be copied) and
what we do to keep to them. Writing it turned up two things: OSRM's demo server asks for a "fix the map" link (now
on the About page), and Open-Meteo's free plan is for non-commercial sites only, which it defines as no ads and no
subscriptions; the site needs an Open-Meteo paid plan before it ever shows ads or sells anything.

## 2026-10-19: One host

The site started on Render's free plan and moved to Azure App Service on 2026-10-10. After a week on Azure, Render is
gone from the code and docs: the commit id now comes only from git, `onrender.com` is no longer one of our own
addresses, and the rate limits assume one proxy in front of the app (Azure's) unless `TRUSTED_PROXIES` says
otherwise. Old `*.onrender.com` links stop working once the Render app is deleted.

## 2026-10-21: One area of a list, to share

When it snows in one place (the Sierra this weekend, all of Utah), the owner wants to post just that place. The
passes and ski areas pages take `?in=` with a state or a mountain area from `data/areas.json`, show only that, and
give the link its own preview picture (camera pictures from there, only from sources allowed in previews). Mountain
areas are boxes, not polygons: simple to check and edit, and close enough for the handful we need (the Sierra box
takes in Geiger Summit above Reno, which is fine for a storm post). Both pages now share one Sort and Show control:
two sort buttons (ski areas: Most new snow or By state; passes: Worst first or By state, worst first being the default
November to April) and a Show menu that puts the area in the address, so the list on screen is the list shared. Each
area's address is its own canonical page.

## 2026-10-21: Count a page once it has run

On 2026-10-21 a scraper fetched every pass and place page once each from a new address every time, between 4 and 8 AM,
with a browser's name and our home page as the referrer: 585 "people", one page each, no taps. The counter skipped
anything that calls itself a bot, so it counted them. Page views are now sent by the page itself once it has run in a
browser (`/api/view`, a beacon like the tap counter), not counted when the server sends a page; programs that only
download pages no longer count. The same rules apply as before (no cookies, nothing kept about who anyone is, the
page's short name and where it came from). Searches are still counted on the server, where the answer is known.

## 2026-10-22: The 511 states' cameras in the replay and previews

It snowed at Mount Rose, and the owner wanted to post a time-lapse of it, but Nevada's cameras had no replay. Idaho
511, Nevada 511 and UDOT Traffic publish no terms for their pictures, and until now that meant no copies. Checked
again today: the developer pages give only a key and a rate limit, and the disclaimer and privacy pages say nothing
about pictures. The owner's rule from now on: a public agency that doesn't say no gets its own cameras used,
credited, until it asks us to stop, and then we stop and write it down. So ITD's, NDOT's and UDOT's cameras near
passes (about 155) are recorded every five minutes like WSDOT's and Caltrans's, and can go in videos,
before-and-afters and link previews. Cameras an agency passes on for others (Boise's ACHD) and private owners
still need a yes. The replay's limit went from 240 to 300 cameras so no Washington or California pass loses one.

## 2026-10-25: Where it's snowing (/snowing)

The first snow of the season is when people post pictures and ask about the passes, and a comment with the link to
the right cameras gets clicks. The owner can't watch the mountains all day, so `/snowing` lists the passes, ski areas
and parks with new snow, snowing now first, each with a comment ready to copy. It uses only the USDA gauges (one
batch for all of them) and the pass reports we already keep, so it costs no forecast calls. "Snowing now" means the
gauge rose an inch in 3 hours and is up 2 inches on the day (a gauge wobbles by an inch), or the state's report says
snow. Passes use the gauge at the road's height, ski areas and parks the highest gauge near (two snow heights).
Places with no working cameras of ours (Crystal Mountain, Sunrise in winter) are left out: the link would show nothing.
Not linked from the menu or the sitemap yet. Passes get the same rule (Chinook and Cayuse have no cameras of ours).

## 2026-10-25: The Facebook Page posts the snow by itself

The owner wants promotion to run itself and can't watch the mountains all day. Every half hour the server checks
`/snowing`; when a spot is snowing now with 3 inches or more today and its preview picture shows its own cameras (only sources allowed in
previews, credits printed on it), the site's Facebook Page posts that picture with a line about the snow and the link
(`?ref=fb`, so visits show on /stats). At most 3 posts a day, 2 hours apart, 6 AM to 8 PM Pacific, the same spot
once in 3 days. Until `FACEBOOK_PAGE_ID` and `FACEBOOK_PAGE_TOKEN` are set it is a dry run: it notes what it would
have posted, on /stats. Comments under other people's posts stay by hand: Facebook doesn't let an app do that.

The first real post would have been "Snowing at Mount St. Helens" over a foggy crater and a wet parking lot: 2 inches at
a gauge 10 miles away and higher up. So a spot needs 3 inches today before the Page posts it; in a storm, passes
get 6 or more and the cameras show it. (Camera heights are known for too few cameras to match them to the gauge.)

Changed the same day, on the owner's word: posts start at 4 AM Pacific (5 in Idaho and Utah), for skiers up early to
drive a couple of hours; and different states no longer wait for each other. If Washington, Oregon and Utah are
snowing, all three go out at once; within one state posts stay 2 hours apart and 3 a day, with 10 a day in all.

## 2026-10-27: The Facebook Page posts day and night, chain changes, and snow on the way

The first storm of the season (a winter weather advisory for the Cascades from 5 PM) showed what the snow posts miss.
On the owner's word:

- **Day and night.** No posting hours: a storm at 2 AM is news by 5.
- **Chain changes.** When a pass's report changes to chains required, traction tires advised or no restrictions, and
  holds half an hour (two checks, so a report fixed a minute later isn't posted), the Page posts it: one post a state
  an hour, with every pass that changed in it. Closures and "no report" are left to the pass pages. Each pass's last
  posted rule is kept on disk (`autopost-passes.json`), so a deploy posts nothing; a pass with no rule for 3 days
  starts over, so next winter's first report isn't a change from last spring.
- **Snow on the way.** Cameras often don't show the snow: Mt. Bachelor's own resort camera did, TripCheck's wet road
  didn't; at Mt. Hood the Windy and YouTube cameras did, which can't go in our pictures. The forecast does, and
  "Best time to cross" says what to do about it. Under a Washington Weather Chasers storm post, dozens asked about
  their own pass and day ("How's Stevens tomorrow afternoon?") and one person answered each by hand; that's one
  post, in one corner of six states. So every pass page now has Best time to cross (at the summit: cross before the
  snow, or after it), and every 3 hours the summit forecasts are read for every pass: a state with passes getting 2
  inches or more in the next day gets one post a day naming up to 4, snowiest first, each with when to cross and its
  link. First tried with the featured drives; the owner pointed out people cross passes, not Seattle to Spokane.

Also on the passes page, Worst first puts roads shut for the winter (Tioga, the North Cascades Highway) last, and a
state's "closed" count leaves them out, as the home page's Right now line already did: closed all season isn't news.

Same day: Mt. Baker Highway ends at the ski area (and is closed past it for the winter), so "cross before" makes no
sense there. Passes now have `dead_end` for roads that end at a ski area (Mt. Baker Highway, Crystal Mountain, Big and
Little Cottonwood, Powder Mountain, Snowbasin, Lee Canyon): their pages and posts say "drive up before" and "the top
of the road", and their pages don't offer other ways across. Ski areas that aren't passes (Schweitzer) only get the
snow posts, which never say cross.


## 2026-10-29: The Facebook Page reads like people, updates old posts, and posts the most new snow by area

Reading two days of posts with the owner:

- **Wording.** "Crystal to Greenwater (SR 410): chains required now, was no restrictions. ... Cameras, chains for your
  car and the pass report" read like a machine. Posts now lead with a sign to see in a feed and say it the way a person
  would: "⛓️❄️ Chains required on Snoqualmie Pass (I-90).", "⚠️ Traction tires required on White Pass (US 12).",
  "✅ No more restrictions on Stevens Pass (US 2): the traction tire advisory is lifted.", "⚠️ Easing on ...: chains
  are off, traction tires advised now." The two directions' rules print once when they match ("Both ways: ...").
  Times read "9 PM tonight", "midnight tonight", "10 AM tomorrow". Snow posts start with ❄️, snow on the way with 🌨️.
- **Traction tires required isn't chains.** WSDOT's "Traction Tires Required, Chains required on Vehicles over 10,000
  gross vehicle weight" was posted, and shown on pass pages, as "Chains required". For a car it's traction tires
  required: pass pages now say so (still the chains colour, as it is a requirement), and posts treat it as its own
  rule, so a change from it to real chains is posted.
- **Snow settles.** Tombstone Pass at night said "2 in in the last 3 hours, 1 in since 6 AM": the depth had settled
  during the day. A post gives the larger of "since 6 AM" and "in 24 hours", and none when it is no more than the
  last 3 hours.
- **Old posts.** Facebook shows posts out of order and days late: someone can see Tuesday's "chains required" on
  Friday, when the road is bare, and never see the post that lifted it. The Page key can edit our own posts (not
  comment), so when a pass changes again within a week, its earlier post gets "🔄 Update Thu 4:32 AM: No more
  restrictions on ..." at its top. A failed edit shows on /stats; the new post still stands.
- **Most new snow by area.** Like the weather people's "top snowfall by resort", but by mountain area, since people
  care about their own mountains and we cover only six states (we never say "most in the West": Colorado, BC or
  Alaska may have had more). Each morning, 6 AM to noon there, an area whose snowiest ski area got 3 inches or more
  in 24 hours gets one post: up to 5 ski areas, each with its new snow, snow on the ground and gauge height
  (skiers' snow: the highest gauge near each), and a picture of their cameras labelled "+4 in". An area with no
  snow gets nothing. Ski areas sharing a gauge share a line. New areas so every ski area is in one: Spokane and
  North Idaho, Blue Mountains, Mt. Shasta and Southern Oregon, Southern and Eastern Idaho, Mt. Charleston (Las
  Vegas); a test keeps it so. The link opens the area's ski areas sorted by most new snow (`&sort=snow`).

Same day: pictures on the Page's snow posts and most-new-snow posts use only cameras up on the mountain (within 3
miles); a ski area whose cameras are down in the valley (Schweitzer's are in Sandpoint; Mount St. Helens's are miles
off) gets the card with its name instead of a road in fall colours under "Snowing". Shared links keep their usual
pictures.

## 2026-10-29: Helping search engines find the pass pages

Search Console showed about 3,000 pages known and almost none indexed: 1,471 "crawled, not indexed" (mostly the
8,950 one-picture camera pages), 1,193 addresses with `?ref=` or `?in=` pointing to their main page (fine), and 226
drive pages kept out by robots.txt (on purpose). Google sent 22 visitors in a month; the pass pages, which answer what
people search before a storm ("Snoqualmie Pass conditions"), are what we want found. So: camera pages say noindex
(their links are still followed, and link previews still work); the sitemap gives each pass page the time its state
last updated the report; and IndexNow tells Bing and others weekly about every page and daily about the passes that
changed. Links from other sites (a meteorologist or a news story sharing a page) would do more than any of this.

## 2026-10-29: /stats counts only people

Until the morning of 2026-10-21 a visit counted when the server sent a page, so robots that only download pages
counted too: 120 to 590 "visitors" a day, against 3 to 68 a day once only pages that run in a browser count. The
days are kept as totals, so the robots can't be picked out afterwards. /stats leaves out every day before 2026-10-22
(still in the store, not deleted), so its numbers are people and nobody mistakes the early days for use.

## 2026-11-02: Chain wording checked after November 1, and old posts kept true

The first look at live reports since the November 1 winter rules (wording checked against WSDOT, ODOT, Caltrans,
NDOT and UDOT phrasing):

- WSDOT's "Vehicles over 10,000 GVW must carry chains" (trucks' law from November 1 to April 1) would have read as
  "Chains required". It is nothing for a car, so the pass stays open; a towing or heavy vehicle is told to carry chains.
- "Traction Tires Required" on its own was labelled "advised"; it is required, like the usual line with trucks' chains.
- Chains for towing and over 10,000 lb only (WSDOT, and ODOT's level B) are amber, "Chains required for towing and
  over 10,000 lb", not red "Chains required": a car only carries chains or traction tires. ODOT C (traction tires
  instead of chains for cars) is "Traction tires required".
- Caltrans R-1 and NDOT's "Chains or Snow Tires Required" are "Chains or snow tires required" (a car with snow tires
  goes on). R-2 names all-wheel drive too.
- UDOT's traction law lets a two-wheel drive car with snowflake-mark tires on all four wheels through (Cottonwood
  canyons and R920-6), and is labelled "Traction tires required"; "Traction Devices Recommended" is advice.

Facebook shows posts days late and out of order, and only a pass's last post was updated: Saturday morning's "no more
restrictions on Donner" still stood on Sunday under chains again, and Friday's Carson post said "Update: chains
required" after they came off. Now every post of the week about the pass gets the newest rule, one update line a
pass, and that pass's earlier update line goes. A post that went from an advisory to nothing says only "No more
restrictions".

Nevada (NDOT's reports say "No Report") and Utah (UDOT's road reports last changed in May 2026) aren't reporting
yet; their pass pages say "No report", which is true. Check both at the first real storm.

## 2026-11-03: Instagram stories, and a month to see what people watch

The site's Instagram account (whas.up.ahead) posts a story with each snow, chain and most-new-snow post the
Facebook Page makes. Stories, not feed posts: a story is gone after a day, like the snow and chain news in it. A
Facebook post about heavy snow can still be shown to someone a week later, after the snow has gone.

- A story has no caption and no link the API can add, so the picture says it all: `shape=story`, with the news big.
  `&news=snow` prints the snow at its gauge ("+9 in", "in 24 hours at the USDA snow gauge at 3,950 ft", the height
  always given). `&news=chains` prints the pass's rule from its report ("Traction tires required", "WSDOT report,
  3:32 AM"). Both come from our own data at the time the picture is made, never from words in the address, so
  nobody can make our picture say something that isn't so.
- Snow on the way isn't a story: stories are for what is happening now. Rules coming off ("no more restrictions")
  aren't either; a chain post about several passes makes up to three stories.
- The key comes from Instagram login (Meta's legacy Instagram setup), which needs no business verification for our
  own account. It lasts 60 days. The web app can't write to the Key Vault, so it is renewed by hand: a reminder
  issue opens on the first Sunday of each month, and the daily health check emails if the key stops working or a
  story fails.
- Instagram counts what people did with a story only while it is up, so the app reads each story's views, replies,
  shares and profile visits every half hour until it ends, and keeps them two months. /stats shows each kind's
  average over 30 days. After a month, kinds nobody watches stop and the rest get more.

## 2026-11-03: Threads, where old news comes down

Threads gets every kind of Facebook post, with a picture (4:5, the news printed big) and a link that can be tapped
(`?ref=th`). Unlike a story, a Threads post stays up, and a post about heavy snow or chains can be shown to someone
days later. So:

- News comes down once it's over. Chain alerts and snowing now go 48 hours after their last update, unless still
  true (the pass's rule unchanged, still snowing there), and at most a week on. Snow on the way goes after 36 hours,
  once its times have passed.
- A pass's next chain change is a reply under its earlier post, and snow still falling adds the new numbers as a
  reply at most every 6 hours (four to a thread): one thread a storm, not a new post each time. "No more
  restrictions" goes only under a post that said there were some.
- The morning's most new snow stays up, dated ("Most new snow in the last 24 hours, Washington Cascades, Tue,
  Nov 3"), so the profile has a history and nobody lands on an empty page.
- Each post's views, likes, replies, reposts and shares are read every 6 hours for a week, and once more before it
  comes down, for the same 30-day look as Instagram. The Threads key lasts 60 days and is renewed with the
  Instagram key, from the same monthly reminder.

## 2026-11-04: Stories with something to look at, a feed that stays

The first real stories showed three problems: a pass with no camera got a small logo on a plain background, night
cameras went up nearly black, and the profile's photo section was empty.

- A picture with almost nothing lit (under 10% of it) is left out of posted cards; a night road with its lights
  stays. Link previews keep their pictures: there the page says what they are.
- With no picture to show, the news goes over drawn mountains, worked out from the place's name, so each place has
  its own and keeps them. We draw them rather than use stock photos: a photo of some other mountain under "Chains
  required" could pass for the road, and a drawing can't, and it says so ("Drawing, not a camera picture").
- A story is a 6-second video only where snow is really falling: the snow gauge says so, or for the most-new-snow
  list, which is what fell. A chain rule on a dry road stays still, so falling snow never tells someone it is snowing
  when it isn't. The app makes it with ffmpeg at the lowest priority; if that fails the still picture goes up,
  because a story about chains matters more than how it looks. /stats says which happened.
- Most new snow is now a ranked list, big, like a resort's opening dates post, dated, each number with its gauge's
  height (the snow heights rule).
- The morning's most new snow also goes to the Instagram feed, because the feed stays. That reverses "stories, not
  feed posts" only for the one post that stays true: it is dated and says "last 24 hours". Snow and chain news stay
  stories. Posts that stay up (the feed, Threads' morning post) show only cameras whose past pictures we may keep, the
  same list as the replay, so never ODOT's.
- A story's link can't be added from the API (nothing in Meta's publishing documents offers it), and a story's printed
  address can't be tapped. So stories say "Link in our profile", and the profile's link is `?ref=ig`, to count them.

## 2026-11-05: A winter gate past the ski area is not a closed road; pictures are drawn before Instagram asks

WSDOT reports the whole of Mt. Baker Highway as "Pass Closed" once SR 542 is gated for the season at milepost 54,
past the ski area. It topped Worst first and the home page's closed list all winter, and drives to the ski area
treated it as blocked, though the road up to the ski area was fine.

- On a road that ends at a ski area (`dead_end`), a closure that says "milepost N ... for the season" is now a line
  of its own ("Closed past the ski area for the winter, at milepost 54"), not the road's status. We don't then call
  the road open: with WSDOT's lines still saying "Pass Closed" it is "No report yet", so it says only what we know.
  Fresh "No restrictions" lines read as open, and live chain or traction rules stand. Any other closure, such as a
  slide at milepost 46, stays closed.
- Instagram refused 4 of the first 7 stories with "Only photo or video can be accepted as media type". The words are
  misleading: a test with unpublished drafts showed it refuses a picture that takes about 8 seconds to arrive, and
  ours can take 12 to draw the first time, while the same picture a moment later went through every time. So the app
  now fetches each picture itself just before posting (it then stays ready for its ten minutes), and tries twice
  more 20 seconds apart. Only the getting ready repeats, never the last step, so a story can't go up twice. Threads
  gets the same first fetch.

## 2026-11-05: Snow on the way goes on Instagram; the site asks people to follow

This reverses "stories are for what is happening now". With only that rule, Instagram stood empty on the quiet days
before a storm, which is when someone deciding about a trip wants to know.

- Each "snow on the way" post on the Page now makes stories, up to three, snowiest pass first. It prints the amount,
  when it starts, its height, and when to cross (`news=forecast`, from our own forecast when the picture is made). The
  words get room over the size of the picture: without when to go, the story isn't worth posting. It stays a still
  picture unless snow is already falling there, and stories end in a day, so it never outlives its forecast.
- The site had no link to its own Page, so nobody could follow it from a page they liked. The footer now links
  Facebook and Instagram, and pass pages have a line under Best time to cross (tap counts are on /stats). Never in
  Follow mode.
- "Follow this Page" goes only on Facebook's snow-on-the-way posts, the ones people share, not on every post.

## 2026-11-07: Threads goes live; a storm's busy run can't post twice

The Threads key from the dashboard's User Token Generator has a fixed list of permissions without `threads_delete`, so
ours is made by asking for each permission by name. Taking news down is what lets those posts carry pictures we may not
keep, so a key that can't delete isn't good enough.

- One autopost run at a time. The log is saved when a run ends, and in a storm the stories and Threads posts can take
  longer than the half hour between runs, so a second run on top would have posted the same news again.
- Threads tries a slow first drawing twice. A post that fails is not tried again, so one slow picture would lose it.
- A post that won't come down now reaches the health check, not just the server's log.

## 2026-11-11: Videos read each picture once; Meta's "not available" means not yet

- Snow videos never got made on the server: ffmpeg read the five full-size pictures again for every one of the 144
  frames and ran past its five minutes on the one core. Each picture is now read once, repeated, and laid over in
  video colours (yuv), which took a real story from over 30 seconds to about 4 on one core here.
- Instagram's "Media ID is not available" and Threads' "The requested resource does not exist" came on posts that
  never went up. Both mean the post isn't ready yet, sometimes even after it says "finished". Only on those words is
  the publish step asked again, 10 seconds later, up to 4 times: any other failure, a timeout above all, may have
  posted, so it is never repeated.

## 2026-11-11: Drawn mountains carry no "Drawing" label

Cards with no camera picture said "Drawing, not a camera picture" so nobody would take the drawing for the road. The
owner dropped it: the drawing is flat shapes (pines are three triangles) and can't pass for a photo, and on a holiday
post the line was only noise. The footer keeps our address.

## 2026-11-17: The morning snow list waits for missing gauges

The Sierra list on Nov 17 left out Palisades Tahoe (7 in at its gauge, it should have been second), Sugar Bowl and
Mt Rose: a reader asked about Mt Rose. USDA was slow that morning and those three gauges came back with no
readings and no error. A gauge USDA answers empty is no longer kept for 30 minutes, and an area with a gauge that
gave nothing waits for the next half hour and asks again, for up to an hour, then posts with what there is (a gauge
broken for days mustn't stop the post). Gauges that answer with gaps don't hold it: some are patchy for days.

## 2026-12-21: 80/20, from 30 days of real numbers

From Nov 22 to Dec 21: 2,980 people, 4,505 page views (1,064 people the last week). Pass pages are 69% of views, the
drive answer is what most people pick from the home page, and Facebook (63%) and Threads (21%) bring nearly every
visit from outside. Idaho's passes (Lookout, Pine Creek, Sweetzer, Fourth of July, Lolo, Malad) drew more views than
Washington's big four. What the numbers said to stop or move:

- Instagram stories stopped: 716 in 30 days, about one view each, no follows, no profile visits, two visits to the
  site, and the videos took the server's one core in a storm. The morning most-new-snow feed post stays, so the
  account isn't empty.
- Every Facebook and Threads link names its kind (`ref=fb-chains`, `fb-forecast`, `fb-snow`, `fb-top`, and `th-` the
  same), so /stats shows which kind brings people. Chain changes are over half of Facebook's 26 posts a day and the
  weakest on Threads (2.9 views a post, against 8.7 for snow on the way), but Idaho's chain round-ups may be what
  fills Idaho's pass pages: cut them on visits, not guesses.
- Home: the start box opens on "A drive" (154 went to a drive from home in 30 days, 36 to a place); only Mountain
  passes and Ski areas show, the other seven lists (about 14 visits together) fold under "More lists". Near me
  and All places (2 each), the install help (no installs) and the Powder day link (no visits) are off the home and
  ski pages; their addresses still work.
- A drive below freezing anywhere on the way is "Go prepared: watch for ice", not "Looks good" (Snohomish to Lake
  Stevens on an icy morning).

## 2026-12-21: Snow on the way at Sea-Tac and Portland airports

Sea-Tac was a mess in the holiday rush, and the owner's comment with a link on a post about it was the kind of help
people look for. Every three hours the poster reads the forecast at Sea-Tac and Portland (the summit forecast the
passes use, at the airport): an inch or more in the next day makes one Facebook and Threads post an airport a day,
how much and when, with the cameras on the roads to the terminal (`ref=fb-airport`). An inch, not less: Open-Meteo
counts wet snow that melts on landing, and an inch is what shuts these roads. Only city airports where snow is rare;
Spokane, Boise, Reno and Salt Lake City get snow all winter and their drivers are ready for it. Threads takes these
down after 36 hours, like snow on the way at a pass.

## 2026-12-21: Nevada's I-80 summits; distance links not followed

- Five I-80 summits across Nevada (Golconda, Emigrant, Moor, Pequop, Silver Zone), for Reno to Salt Lake City and
  Elko. Each summit is the highest point of NDOT's own road line for that stretch (heights from the summit signs;
  Moor from the elevation model). Reports come from Nevada 511 like the other Nevada passes, but only the stretches
  touching the summit (`radius_km: 3`): its stretches run 10 to 25 miles, and a wider reach would show the next
  valley's report. Pequop has no road line (the routing wandered at every reach), so its cameras sort by distance.
- Google listed about 1,480 pass and place pages "crawled, not indexed": all `?r=` distance and `&all=1` copies,
  which already name the plain page as canonical. The distance and "Show all" links are now `nofollow`, so
  Google's visits go to real pages.

## 2026-12-21: A coffee after a big storm; a weekly look when it's quiet

The owner's rule for the tip jar: salt and pepper, not the main course.

- The Page thanks people once a big storm calms, with the coffee link: "What a storm: 111 snow and chain updates
  across 5 states in the last 4 days". Winter never goes quiet across six states (15 to 36 posts a day), so a big
  storm is 75 news posts in three days, ended in the last two, and calm is 8 or fewer in the last 12 hours. Only
  from 9 AM to 8 PM Pacific, at most once in 14 days. On December's real log it would have gone up once, the Sunday
  morning after the Dec 12 and 13 storm. No coffee link (COFFEE_URL empty), no thank-you.
- Spring to fall, the Page would go silent and people would forget it. In a week with fewer than 3 news posts, a
  Friday late-morning post (10 AM to 1 PM Pacific, before weekend drives) nudges a weekend trip, a different one each
  week: the coast, a hike in a national park, a road trip (the drive planner), a scenic drive, with that list's
  cameras (`ref=fb-weekly`). No road rules, chains or closures (the owner's call: it's the light post), and it
  never asks for anything. Its picture stays up, so only cameras whose past pictures we may keep (`keep=1`, no ODOT).
- Cards and posts leave out a picture more than six hours old (when the camera says when it was taken): the coast
  card showed Crescent City's camera stuck on October 20.
- Neither goes to Threads.
- One Page for every region, for now. Splitting by region (Idaho passes for Idaho followers) waits for more
  followers; 100 is too few to split.

## 2026-12-21: Instagram off /stats

With stories stopped, the Instagram section on `/stats` (the log and the averages by kind) came off the page. The
morning most-new-snow feed post still goes up, and the daily health check still reports a failed one or a key that
stopped working.

## 2026-12-24: Oregon's temperatures are Celsius; Idaho and Nevada block our server's picture requests

- ODOT's crew reports give air temperature in °C without saying so (Rice Hill's "10" on a mild day; Siskiyou's
  "-1" beside a 36°F forecast). Oregon passes had shown it as °F since they were added, so a pass at 34°F read 1°F.
  Its snow depths are inches (they match the USDA gauges at Mount Hood and Santiam Junction), and -1 means none given.
- A Threads post that no longer exists counts as taken down; it had failed the health check every day.
- Since about 2026-12-06 Idaho 511's and Nevada 511's firewall answers our server's address "Request blocked" for
  pictures. Visitors' browsers still load them straight from the state; only previews, posts and the replay go
  without. We don't go around the block: the way back is to ask the states.

## 2026-12-24: The time is on the picture; a Christmas drive-home post

- Idaho 511, Nevada 511 and UDOT Traffic say a picture changed the moment you ask, every time, so Utah's cameras read
  "just now" even when offline (and Idaho's "Time unknown", as our server is blocked). We stopped asking. Idaho, Boise
  and Utah print the time on the picture, so the label is "Time is on the picture"; Nevada prints none and stays "Time
  unknown". Idaho's top line is the camera's own clock: Pacific in the north, beside a Mountain time at the bottom.
- Christmas morning at 6 AM Pacific the Page and Threads get one post about the drive home: eight big passes, and
  whether today or Saturday has less snow at each summit (`src/lib/driveHome.ts`, `/og/drive-home`, `ref=fb-christmas`).
  The server writes it from that morning's forecasts and reports. No post without a full Saturday forecast or with more
  than one pass missing; it tries again each half hour until noon. Other holidays: add the day to `DRIVE_HOME_DAYS`
  and change the greeting.

## 2026-12-26: Azure Maps is for people driving here, not crawlers

- December's 900 routes and 900 weather calls ran out on the 26th, the first time. One crawler in Singapore made about
  900 of the month's 1,440 drive page loads, nearly all since the 21st: about 20 an hour, day and night, ignoring
  robots.txt. "Best time to cross" links carried the exact minutes until you leave, so there was a new address every
  minute and it never ran out. It sent almost no page views, so the visitor counts on `/stats` were right.
- Only the US and Canada (Cloudflare's CF-IPCountry) use Azure Maps now; everyone else gets the free services. A
  request with no country isn't turned away, so the site keeps working the same if Cloudflare's proxy is ever off.
- Each visitor also has a daily share (20 routes, 100 searches, 20 weather): the hourly one never stops a slow bot.
- "Best time to cross" links are to the quarter hour and nofollow; the drive page puts the time back on the half hour.
- Azure's Weather Along Route looks 120 minutes ahead; we had read it as hours, so 513 of the 900 calls were refused
  and still counted. Drives that end later than that go straight to Open-Meteo.

## 2026-12-26: No Facebook post when chain rules ease

- On December 26 Facebook refused an edit: "We limit how often you can post, comment or do other things". The Page had
  made 236 posts in seven days, 123 of them chain changes, which brought about 2 visits each against 5 for snow on the
  way. 51 of the 123 only said that rules had eased or been lifted.
- Now only a rule going on or getting stricter gets a post. When it eases, the earlier posts about the pass from the
  last week get the update at their top, as before, and on Threads a reply under its post, never a new one.
- That update is now the only place the Page says chains are off, so a refused one is tried again every half hour for
  a day (it used to be dropped), and a "too often" answer stops the run's other edits until the next one.
- With fewer posts, a storm for the thank-you is 60 news posts in three days (was 75) and calm is 6 in 12 hours (was
  8): the same December storms on the replayed log.

## 2026-12-26: The Page leaves out the passes few people open

- The owner's call: fewer posts, about the places people follow. Facebook gives our key no likes, comments or views for
  a post, and only countries for followers, so this goes by visits: how often each pass page was opened from
  December 13 to 26, against the posts naming it. A post about several passes links the state's list, so a pass mostly
  in those is counted low.
- Best: Fourth of July (17 visits a post), Lookout (15), Pine Creek (15), Siskiyou (13), then Stevens (5). By state:
  Idaho 5 visits a post, Washington 3, Oregon and Utah 2, California 1.
- 15 passes had 2 posts or more, fewer than 10 visits and less than one a post, and get no more snow, chain or
  snow-on-the-way posts (`QUIET_PASSES`): Bennett, Big Bear, Big and Little Cottonwood, Brockway, Carson, Conway,
  Horseshoe Bend, Luther, Manastash Ridge, Mores Creek, Sherwin, Targee, Willow Creek and Yuba. In a snow-on-the-way
  post their place goes to the state's next pass. Blewett stayed: under one a post, but 25 visits.
- Their pages, the passes list and the morning's most new snow don't change, and posts already up about them still get
  their updates.
