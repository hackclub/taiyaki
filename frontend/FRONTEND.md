# Frontend

The user-facing SvelteKit 5 application, inherited from Horizons. Students use it to create projects, link Hackatime time tracking, submit projects for review, and browse the reward shop. The logged-in platform is a hand-drawn scene where everything opens in framed windows (see [Dashboard](#dashboard)).

Every page lives in the `src/routes/(platform)/` route group, which keeps the old Horizons URLs and shares one layout.

## Directory Structure

```
frontend/src/
├── app.html                        # Page shell; Plausible analytics
├── hooks.server.ts                 # Preloads the Taiyaki fonts with every page
├── modules.d.ts                    # Types for `?…&enhanced` and `.yaml` imports
├── routes/
│   ├── +layout.svelte              # Bare root layout
│   └── (platform)/                 # Every page
│       ├── +layout.svelte          # Title, favicons; wraps every page but the landing in the themed shell (.tk)
│       ├── +page.svelte            # Landing at / (sign-up form, or "welcome back" when signed in)
│       ├── +page.server.ts         # Sends signed-in people straight to /app (see docs/auth-flow.md)
│       ├── faq/                    # FAQ list
│       ├── projects/[id]/          # Public project page
│       └── app/                    # Authenticated routes
│           ├── +layout.svelte      # Auth + onboarding redirect, loading screen, announcements
│           ├── +page.svelte        # Dashboard: the full-screen scene, drawn nav, name sign and every window
│           ├── onboarding/         # First-time flow, a window that can't be closed over the scene
│           │   └── tutorial/       # Walkthrough for first-timers (editor, Hackatime, idea, first project)
│           ├── projects/
│           │   ├── +page.ts        # Redirects to the dashboard's projects window (lib/components/ProjectsList.svelte)
│           │   ├── new/            # Redirects to the dashboard's new project window (lib/components/NewProjectForm.svelte)
│           │   └── [id]/
│           │       ├── +page.ts    # Redirects to the dashboard's project window (lib/components/ProjectDetail.svelte)
│           │       ├── edit/       # Edit project form
│           │       ├── hackatime/  # Link Hackatime projects
│           │       └── ship/       # Multi-step submission flow
│           │           ├── presubmit/  # Pre-check before submitting
│           │           ├── project/    # Project details step
│           │           ├── personal/   # Hack Club Auth fixes (address, ID), skipped when nothing's missing
│           │           ├── integrity/  # Old link; goes to finish
│           │           └── finish/     # Summary, integrity agreement and submit
│           ├── shop/
│           │   ├── +page.ts        # Redirects to the dashboard's shop window (lib/components/ShopList.svelte)
│           │   └── [itemId]/       # Redirects to the dashboard's shop-item window (lib/components/ShopItem.svelte: item detail; Purchase shows an inline confirm step with address and order notes)
│           ├── refer/              # Redirects to the dashboard's refer window (lib/components/ReferPanel.svelte)
│           └── community/          # Redirects to the dashboard's community window (lib/components/CommunityEvents.svelte)
│
├── lib/
│   ├── api/
│   │   ├── client.ts               # openapi-fetch client (credentials: 'include')
│   │   ├── index.ts                # Exports api client and types
│   │   └── schema.d.ts             # Auto-generated OpenAPI types
│   ├── auth.ts                     # requireAuth() - checks /api/user/auth/me
│   ├── perf.ts                     # pollWhileVisible()
│   ├── roles.ts                    # hasRole(), mirrors the backend helper
│   ├── markdown.ts                 # Inline markdown for FAQ answers and community events
│   ├── scene.ts                    # The full-screen scene art (enhanced-img) + loadPicture()
│   ├── assets/                     # Art, fonts and cursors, run through Vite (see Images and Fonts)
│   ├── theme/
│   │   └── theme.css               # Platform theme (scoped under .tk), see Design System
│   ├── rsvp/                       # Landing-only styles + parallax action
│   ├── fonts.css                   # Taiyaki + Judson fonts, cursors, lowercase text, scrollbars
│   ├── components/
│   │   ├── Window.svelte           # Framed modal window (optionally can't be closed)
│   │   ├── WelcomeTour.svelte      # Post-onboarding dialogue tour with a spotlight
│   │   ├── SceneBackdrop.svelte    # Sky + grass behind loading and onboarding
│   │   ├── LoadingScene.svelte     # Loading screen with the bouncing "loading..."
│   │   ├── ProjectsList.svelte, ProjectDetail.svelte, NewProjectForm.svelte, ShopList.svelte,
│   │   │   ReferPanel.svelte, CommunityEvents.svelte  # Window contents
│   │   ├── project/                # Edit, Hackatime and ship-step window contents
│   │   ├── ProjectTile.svelte      # Project card (cover, hours, status)
│   │   ├── jam/
│   │   │   ├── JamTag.svelte       # "psst click me" tag in the dashboard's bottom-right corner; opens the jam window
│   │   │   ├── JamWindow.svelte    # Game jam window: info, gallery and your entry tabs
│   │   │   ├── JamInfo.svelte, JamGallery.svelte, JamEntryTab.svelte, JamGamePage.svelte, JamFaq.svelte  # its tabs and parts
│   │   │   ├── JamTeamNotes.svelte # "wants to join your team" notes on the dashboard
│   │   │   ├── StarRating.svelte   # 1–5 taiyaki stars for one category
│   │   │   └── jam-demo.ts, JamDemoPanel.svelte  # ?jamdemo sample states (dev builds only)
│   │   ├── devlogs/
│   │   │   ├── DevlogComposer.svelte # Post form (markdown text + at least one screenshot or clip)
│   │   │   ├── DevlogMediaPicker.svelte # Up to 4 screenshots + one clip, uploaded on pick
│   │   │   └── DevlogTimeline.svelte # Newest-first timeline with "+Xh" between entries
│   │   ├── form/
│   │   │   ├── FileUpload.svelte   # Image upload
│   │   │   └── HackatimeSelect.svelte  # Hackatime project picker
│   │   ├── announcements/
│   │   │   ├── Announcements.svelte # Announcements list (<details> per item)
│   │   │   └── Markdown.svelte     # Markdown body (marked + DOMPurify, loaded on first use); also project descriptions
│   │   ├── FAQ.svelte              # FAQ list (GET /api/help/faq; also on the landing page)
│   │   ├── Guides.svelte           # Guides list (GET /api/help/guides); each opens a guide window
│   │   ├── GuideView.svelte        # One guide's markdown (GET /api/help/guides/:id); Slides/Figma/Canva links on their own line embed (lib/embeds.ts)
│   │   ├── crew/
│   │   │   ├── CrewTile.svelte     # Dashboard's crew tile, its speech bubble and the first-visit spotlight
│   │   │   ├── CrewWindow.svelte   # The crew window: picks the view, runs the actions, and has the shared styles and mode colours
│   │   │   ├── CrewStart.svelte    # No crew yet: pick a mode and start one, or enter a code; how past crews did; "you're going" with a ticket; "your crew made it" before one; the in-review message while a past crew waits on approvals
│   │   │   ├── CrewInvite.svelte   # What an invite link or code opens, before you join
│   │   │   ├── CrewHome.svelte     # Your crew: name, countdown, members, invites, flame, leaving
│   │   │   ├── CrewModeCard.svelte, CrewSteps.svelte, CrewEquation.svelte, CrewCountdown.svelte  # their parts
│   │   │   ├── HopText.svelte, CrewPhoto.svelte, CrewBackdrop.svelte, JapanArt.svelte  # the jam's look: hopping letters, photo frame, faint doodles, Mt. Fuji
│   │   │   ├── CrewArt.svelte      # The tile's drawing: three taiyaki, one per crewmate
│   │   │   ├── Flame.svelte        # The crew flame, lit or out, with or without a face
│   │   │   ├── crew.ts             # Types, the crew API calls, and how dates, hours and names are written
│   │   │   └── crew-demo.ts        # ?crewdemo sample states (dev builds only)
│   │   ├── HackatimeLinkButton.svelte  # Links the Hackatime account (OAuth popup)
│   │   └── LinkHackatimeStep.svelte    # Onboarding's last step: link the new project to Hackatime, skippable
│   ├── store/
│   │   ├── projectCache.ts         # Project list store (5 min TTL cache)
│   │   ├── projectDetailCache.ts   # Project detail + submission store (3 min TTL)
│   │   ├── userCache.ts            # userStore: name, Slack picture, roles, streaks
│   │   ├── crewCache.ts            # crewStore (GET /api/crew/me), whether it failed to load, and the invite code kept across sign-in
│   │   └── announcementsCache.ts   # Announcements + read state
│
└── static/                         # Files that need fixed URLs: favicons, robots.txt, hero/logo.webp
```

## Structural Patterns

### App Layout and Nav

`routes/(platform)/app/+layout.svelte` wraps every `/app` page. On mount it calls `requireAuth()`, sends users who haven't finished onboarding to `/app/onboarding` (when `PUBLIC_ENABLE_ONBOARDING=true`), then loads `userStore` and preloads the project list.

Until that's done, and until the fonts and the dashboard's art have loaded (or 8 seconds pass), it shows `LoadingScene`: the sky and grass with a cat and a bouncing "loading...". It stays up for at least 900 ms and fades out, so nothing flashes in a fallback font or pops in late. Fonts use `font-display: block` and are preloaded by `hooks.server.ts` for the same reason. The layout also preloads that art from its `<svelte:head>`, so it downloads alongside the page's code instead of after it runs. The dashboard's scene layers come from `lib/scene.ts`, and `loadPicture()` fetches the same AVIF the dashboard's `<picture>` will pick for the screen.

There's no nav bar. The dashboard and onboarding fill the screen with their own scene; other `/app` pages get a header with just the logo, which links back to the dashboard. The announcements list sits at the top of those pages. Focused flows (onboarding and the ship steps) hide the announcements.

### Dashboard

The dashboard (`/app`) is a full-screen scene with no header and no scrolling: `lib/assets/hero/scene/sky.webp` covers the screen, and a 16:9 scene (`grass.webp` with the cat and blanket, `sign.png`) sits on the bottom edge at full width. Each layer shifts a little with the mouse by its own depth (`--depth`) for parallax; touch screens and reduced motion skip it. Text on the scene is sized in container units (`cqw`) so it scales with the art.

- **Nav:** a drawn sidebar on the left (`lib/assets/hero/nav/outline.webp`, with `filled.webp` showing on hover and a name popping out to the right): projs, shop, explore, guides and faq. Its bottom-left corner sits a little right of and below where a vertically centred sidebar's would, and it's about a tenth taller than that, growing up and to the right but stopping 16px short of the top of the screen. The base size is capped by screen width too, so it stays small on phones.
- **The sign** shows your display name and bean balance (longer names shrink to fit, then get an ellipsis), grows a little on hover, and opens the profile window (your Slack profile picture and name, refer a friend, community, display name, log out). The picture is `avatarUrl` from `/me`, via Cachet; it's left off the sign itself, which keeps its drawn cat. The display name box (`lib/components/DisplayNameSetting.svelte`, `PUT /api/user/auth/display-name`) sets the name other players see on your projects and devlogs, up to 24 characters; clearing it goes back to your Slack name. It's only cosmetic: your real name for shipping stays the one from Hack Club Auth. Saving updates `userStore` so the sign and window title change right away.
- **Link Hackatime note:** while any of your projects (other than permanently rejected ones) has no Hackatime project linked, a card at the top centre of the scene (top-left on phones, clear of the CD) says your time isn't being tracked. Its "link Hackatime" button opens that project's Hackatime window, or the projects window when there are several. The project list is re-read whenever a window opens or closes, so the note goes away once linking clears the list cache. In the projects window, unlinked tiles say "not linked to Hackatime" (not just "no hours") and get their own "link Hackatime" button in place of the ship button.
- **Windows:** everything opens as a window over the scene: projects, new project, project, edit, Hackatime, ship steps, guides/faq, shop, shop item, explore, view project, jam, refer, community, crew and profile. Links use `/app?window=…&project=…&item=…&step=…`, which the dashboard swaps for page state. The old routes (`/app/projects`, `/app/shop`, `/app/shop/[itemId]`, `/app/refer`, …) redirect there. Opening an item from the shop pushes its window over the shop, so closing it (or back) returns to the shop.
- **Song of the day** (`lib/components/SongOfTheDay.svelte`, player code in `lib/songPlayer.ts`): a mini CD in the top-right corner with the song's cover art and title, from `GET /api/song-of-the-day`. Clicking the CD opens a panel to its left (under it on phones, where there's no room beside it) with the real YouTube or Spotify player (both services require their player to stay visible; YouTube's must be at least 200×200) and starts it; the CD spins while it plays, using each player's JavaScript API. Closing the panel stops the music. Hidden when there's no song.
- **Crew tile** (`lib/components/crew/CrewTile.svelte`): a square in the top-right corner under the song CD (both sit in the page's `.corner` column, so the tile moves down for a long song title or an open player), with a drawing of three taiyaki (blank ones for empty seats) and "crew" under it. A speech bubble beside it says where your crew is at: "start a crew!", "invite a crewmate!", the crew flame and its streak, "in review!", "you made it!", or "buy your ticket!" once you've made it and your shop balance covers it. Alone in a crew nobody can join any more, it says nothing. The first time you could start a crew (none yet or before, a mode open, no ticket), everything else dims and the tile sits big in the middle of the screen with a "get a discount on the ticket to Japan" callout under it (always one line: the callout and its type are sized together, in `--callout`); opening the crew window (from an invite link too), clicking the dimmed area, "not now" or Escape dismisses it for good (`localStorage` `crew.spotlightSeen`), and dismissing glides it back to the corner with a view transition (`view-transition-name: crew-tile`). On a short, wide screen the callout goes beside the tile. Polls `GET /api/crew/me` every 5 minutes while visible.
- **Crew window** (`lib/components/crew/CrewWindow.svelte`, `/app?window=crew`): drawn like the jam's window. Each mode has a colour (easy green, medium yellow, hard red), set with `data-mode` on an element, which gives everything inside it `--mode`, `--mode-edge`, `--mode-on` and `--mode-deep`. Hours, dates, discounts and sizes all come from the API. See [`docs/crew.md`](../docs/crew.md) for the rules. Messages ("you're in!", errors) sit on the window's bottom edge: they move themselves into the `<dialog>`, outside the part that scrolls, so they never cover or move anything, and go away by themselves. When an action doesn't work, the crew is loaded again, since what's on screen may be out of date. Changing view scrolls to the top and focuses the heading. It shows one of three views:
  - **No crew** (`CrewStart.svelte`): "you + your crew = japan", the three modes as radio cards, "start a crew" in the picked mode's colour, a box for an invite code (or a whole invite link), and how it works. Closed modes fade and can't be picked. If Hackatime isn't linked, `HackatimeLinkButton` takes the button's place, here and on an invite; it links in a new tab, so the window and its invite stay open. Any other reason you can't start one shows as text. The headline stays on one line, sized to its column, and the drawing goes away under 1100px to give it room. The fine and the 24 hours to leave are spelled out under the button. Past crews show at the top with how they did, and the fine if they owe it. With a ticket there's nothing to pick: it says "you're going to Japan!" instead. Nor is there once a past crew of yours made it: it says "your crew made it!", with "buy your ticket" when you can, or while one is in review, when it shows the in-review message.
  - **An invite** (`CrewInvite.svelte`): links are `/app?window=crew&code=…`. The app layout saves the code in `localStorage` (`crew.pendingInvite`) so it survives the sign-in and onboarding redirects. Shows who's in the crew and the deal before you join, or why you can't (full, signup closed, already made it, everyone left, no such code) with "start my own crew".
  - **Your crew** (`CrewHome.svelte`): the name (anyone can rename it), a countdown to the date, a card each with shipped hours out of the mode's (and approved hours), and dashed seats that copy the invite link. Then the discount it adds up to, the flame and who it's waiting on today (people who have shipped their hours don't count), and leaving. You can only leave in your first 24 hours (`canLeave` and `leaveBy` from the API), so it says until when; after that the button goes away and it says you're in it until the date. The crew is loaded again the moment the time is up. Someone on their own can always leave. Nobody can be removed from a crew. Leaving takes two clicks, and a double-click only counts as the first. Once everyone has shipped their hours, the countdown and flame go away and it says "yay! your hours are in-review, after they're approved - you'll get the discount :)" (`IN_REVIEW` in `crew.ts`, an organizer's exact words). Once they're all approved, invites and leaving go away too, and it says the discount is coming; then, with enough hours to spend, "buy your ticket" opens the ticket in the shop over this window. With the discount given but some hours already spent, it says how many more you need. Left alone after signup has closed, a crew can't win any more, so the countdown goes away too and the button is "leave and start another".

  In dev builds `?crewdemo` (on `/app` for the tile and spotlight, `/app?window=crew&crewdemo` for the window) adds the jam's side panel with sample states that never call the crew API.
- **Explore** (`lib/components/ExploreFeed.svelte`): what everyone else is making, from `GET /api/explore/devlogs` and `GET /api/explore/projects`. A devlogs tab (newest first, every devlog whether the project has shipped or not) and a projects tab (tiles, shipped projects only); each keeps its own list, and the next page loads as you scroll near the bottom (or with "load more"). Each entry shows its author's display name (the one they set, else Slack, else first name; "a Taiyaki maker" if there's none), and devlogs show their Slack profile picture beside it (`lib/components/Avatar.svelte`, which draws nothing when there's no picture or it fails to load). Each devlog card's header has the picture on the left, the project name as the card's heading (bigger, in caramel) and under it the author's name on its own cream chip, then the date. Project names (when the project has a public page, i.e. `project.hasPage`; drafts show as plain text) and tiles open a **view-project** window over explore (`lib/components/PublicProjectView.svelte`, the same view as the public `/projects/[id]` page); closing it returns to explore on the same tab with everything already loaded, since the feeds live in the component's module state.
- **Jam** (`lib/components/jam/JamWindow.svelte`, `/app?window=jam`): Taiyaki's Jam to Japan. The "psst click me" tag in the bottom-right corner (`JamTag.svelte`) opens it, as does `/app?window=jam`. Before kickoff it only has the **info** tab: the title (each letter hops on hover), "the team + you = <3", the steps joined by a dotted pencil line, and a countdown. Once the jam starts, the RSVP button becomes "create your project", hovering "the theme is released" shows the theme (`JAM_THEME` in `jam-game.ts`), and the steps link to the other tabs. **your entry** (`GET /api/jam/status`) shows the theme, how everyone sees your game, your team (accept or decline requests, leave), your jam projects with enter, withdraw or "ship it first", then the rules and an FAQ. One game per person; teams of up to 3, each teammate shipping their own copy with the same repo and playable link. **gallery** (`GET /api/jam/entries`) shows every entry (shuffled per person); once submissions close, people who entered rate each game 1–5 in fun, art and theme with taiyaki stars (`StarRating.svelte`). Nobody sees totals. Join requests also show as notes at the top of the dashboard (`JamTeamNotes.svelte`). In dev builds `?jamdemo` adds a side panel of sample states that never calls the server. Rules: [`docs/game-jam.md`](../docs/game-jam.md).
- **Devlog reactions and comments** (`lib/components/DevlogSocial.svelte` and `lib/components/DevlogComments.svelte`, inside the explore feed): the explore window is full width (the usual 1280px) with no scrollbar, and each devlog is a full-width white card with a row of actions under it: a heart (fills pink with a little pop), a comment bubble, the emoji people have used as chips (yours highlighted; tapping one takes it back), and an add-emoji button that pops up a small picker of the other reactions (`lib/devlog-reactions.ts`). Reactions flip straight away and settle on the server's counts. The comment bubble opens that devlog's comments in a **pane** on the right of the window: the feed narrows to make room (keeping the card you clicked where it was on screen), the card gets a darker shadow, and the pane stays pinned just under the window's x while the feed scrolls. The pane lines itself up using CSS variables `Window` sets (`--window-x-top`, `--window-x-size`, `--window-body-max`, `--window-pad-top`, `--window-pad-bottom`). It shows the comments oldest first like a chat, with each author's picture (or their first letter), name and how long ago; delete sits at the end of the name line on your own comments (or any, for admins and reviewers), shows on hover, and asks "delete it?" before it deletes. The box at the bottom grows as you type; Enter posts, Shift+Enter is a new line. Each devlog's comments are cached while the page is open, so switching between devlogs shows them straight away while a fresh copy loads, and the card's count is kept in step with the real list. Escape closes the pane first, then the window; clicking the bubble again or the pane's x closes it too, and switching to the projects tab closes it. At 960px wide and under there's no room for both, so the pane replaces the feed under the heading, and closing it scrolls the feed back to where you were. Cards fade and glide up the first time they scroll into view (not for people who turn motion off).

Windows use `lib/components/Window.svelte`, a modal `<dialog>` framed with `lib/assets/hero/window.webp` via `border-image`, so the frame stretches to any size without distorting its border. Opening one calls `pushState` with `page.state.window` (typed in `app.d.ts`), so the back button closes it, as do Escape, the x button and clicking outside. Inside a window, the color variables are retuned for the cream frame: a darker body brown (`--ink: #5a3a14`), deep sky blue (`#0a6fb8`) for headings, accents, buttons and the current step, the light sky blue for button shadows and finished steps, white fields with a tan edge, and flat blue-grey disabled buttons that stay readable. The outlined `h1` keeps the frame's tan. `narrow` halves the width and `width` sets any other. `noX` hides the x but keeps Escape, outside clicks and the back button working; the shop item window uses it because its own "back to shop" button sits where the x would. Without `onclose` the window can't be closed: no x, no backdrop, and Escape does nothing.

### Onboarding

`/app/onboarding` and `/app/onboarding/tutorial` show `SceneBackdrop` (the sky and grass) with a window that can't be closed. Returning builders ("yep!") link Hackatime and create a project; first-timers go through the tutorial (editor, Hackatime, brainstorm, first project). Hackatime is linked with `HackatimeLinkButton asButton` (a full button that turns into a green "linked" tag), and continue stays locked, with a hint beside it, until it's linked. The project form asks only for a project name and description. Both end by linking the new project to its Hackatime project(s) (`LinkHackatimeStep`: a `HackatimeSelect` over `GET /api/hackatime/projects/unlinked`, with nothing ticked to start). It can be skipped, since a brand-new Hackatime account has no projects until the editor sends a heartbeat; the dashboard's link note picks it up from there. Getting to that step replaces the project form's history entry, so back can't create a second project. Someone who already has a project just sees "let's go!", which completes onboarding. Each step is its own history entry (a shallow `goto` setting `page.state.onboardingStep`), so the browser's back button goes back a step instead of leaving onboarding. The layout's redirect into onboarding replaces the history entry, so going back can't land on a dashboard that skipped the check.

Onboarding ends at `/app?post-onboarding`. The dashboard drops the flag from the address (so a reload doesn't replay it) and shows `lib/components/WelcomeTour.svelte`: a few lines of typed-out dialogue in a box (start working on your newest project and ask in #taiyaki-help, how many weeks until Taiyaki, lock in for Osaka, beans and the shop, beans on your sign). Everything else dims and goes inert; the thing a line is about stays lit through a hole in the dim layer. Targets are marked with `data-tour="…"` (the sidebar's `projects` and `shop` icons and the `sign`), and the page lights them up as if hovered while they're pointed at. The week count comes from `TAIYAKI_START` in `lib/event.ts` (28 January 2027), rounded up; if it's `null` or has passed, the line says Taiyaki is coming up soon. The tour waits while a window is open (a crew invite opens one), and the crew spotlight waits for the tour to end.

### Project descriptions

Descriptions are markdown with single newlines kept, rendered by `announcements/Markdown.svelte` on the project window, the public project view and the project cards. Cards pass `card`, which drops links and media because the whole card is a link.

### Devlogs

The project detail page (`/app/projects/[id]`) loads `GET /api/projects/auth/:projectId/devlogs` and shows `DevlogComposer` above `DevlogTimeline`. A new post is prepended locally; delete asks for confirmation, then removes the entry. Permanently rejected projects hide the composer.

Each devlog stores the project's tracked hours when it was posted, and the timeline shows the difference from the previous devlog as "+Xh". Content is markdown, rendered with the same sanitized `announcements/Markdown.svelte` in its `devlog` mode: headings come out a level down (`#` is an `h2`, since the window and theme style every `h1` as a page title) and get card-sized styles, and because the Taiyaki font has one weight and no italic, bold is drawn with a thicker stroke and darker ink, italic in the softer brown, with quotes, code, lists and rules in the window's tans. Explore uses the same mode. The public project page (`/projects/[id]`) shows a read-only timeline from `GET /api/projects/:projectId/devlogs`.

Every new devlog needs at least one screenshot or a clip: the composer says so before posting and the backend rejects posts without one. `DevlogMediaPicker` takes up to 4 screenshots (`POST /api/uploads`) and one clip (`POST /api/uploads/video`; mp4/webm/mov, 60s and 50 MB, checked in the browser before upload). Files upload as soon as they're picked, one at a time since the upload route is throttled, and the post button waits until they're done. The timeline shows a single screenshot at its own size, 2+ in a two-column grid (each opens full size in a new tab), and the clip as a native `<video>` player.

### Announcements

Admin-authored announcements show at the top of every `/app` page via `lib/components/announcements/Announcements.svelte`, mounted once in the layout. State lives in `lib/store/announcementsCache.ts`, a module singleton loaded once and kept across client-side navigations.

- Each announcement is a `<details>` element. The summary shows the title, the date and "(new)" when unread; opening it shows the preview text and the markdown body, rendered by `announcements/Markdown.svelte` (`marked` + `DOMPurify`).
- Opening an unread announcement marks it read (`POST /api/announcements/auth/:id/read`).
- Unread `showOnOpen` announcements start open. The frontend doesn't use `showAsTag`.
- Announcements are global: every user sees all active ones.

### Data Caching & Preloading

The store layer (`lib/store/`) wraps API calls with time-based caching:

```
┌─────────────┐    ┌───────────────────┐    ┌──────────┐
│ Component   │───>│ Store (cache+TTL) │───>│ API call │
│ subscribes  │<───│ writable store    │<───│ openapi  │
└─────────────┘    └───────────────────┘    └──────────┘
```

- **Project list**: `projectsStore` with 5-minute TTL
- **Project detail**: `projectDetailStore` bundles project + submission + hackatime data with 3-minute TTL
- **Edit data**: `editDataStore` bundles project + linked/unlinked hackatime projects with 3-minute TTL
- **Preloading**: Uses `requestIdleCallback` to prefetch data before user navigates. Project details are staggered with 200ms delays.
- **Cache invalidation**: `invalidateCache()`, `invalidateProjectCaches()`, `invalidateAllCaches()` for post-mutation refreshes.

### Form Architecture

The submission wizard opens in the dashboard's ship window (`/app?window=ship&project=…&step=…`; the old `/app/projects/[id]/ship/…` routes redirect there). `ShipSteps` draws the progress bar above every step.

1. **presubmit** - The shipped-project checklist. It also calls `GET /api/projects/auth/:id/ship-check` (via `lib/shipCheck.ts`), which runs the backend's real submit gates. A hard stop (freeze, pending submission, not enough hours, …) shows here and the flow ends; anything to fix on Hack Club Auth gets a heads-up.
2. **project** - Project metadata in two columns (title/type, description, Hackatime projects | demo, code and README links, screenshot), saved on next. Links go through `UrlField`: a typo (no `https://`, not a link, a GitHub link that isn't the repo root) has to be fixed, but a link the backend couldn't load can be skipped with "skip the link check" next to the next button. The README link fills itself in from a GitHub or GitLab code link (`…/blob/HEAD/README.md`, see `lib/urlCheck.ts`) and keeps following it until the student edits it.
3. **personal** - Only what's missing on Hack Club Auth (address, name/birthday, ID verification), with one Hack Club Auth link under the list (the verification page when ID is all that's missing). Re-auth comes back to this step; a sessionStorage mark set before leaving lets it say so when Hack Club Auth still didn't have the stuff, instead of looking like nothing happened. ID verification is checked live, so there's a "check again" instead. Skipped straight to finish when nothing's missing.
4. **finish** - A summary of what's being sent, the Hackatime integrity agreement as a checkbox, and submit. Anything ship-check still flags shows here with submit disabled. On success it shows a "shipped!" screen. `step=integrity` (the old separate pledge step) opens this one.

`lib/shipCheck.ts` sorts ship-check issues by who can fix them: `account` (Hack Club Auth), `details` (the project step), `unavailable` (a check couldn't run; never blocks, submit checks again) and `blockers` (everything else).

Every step is laid out to fit the window without scrolling at 1366×768 and up: the step bar sits beside the close button, headings and fields are a size smaller inside `.ship-flow` (`app/+page.svelte`), and long lists scroll on their own. If ship-check says Hackatime isn't connected or refused the token, the step shows `HackatimeLinkButton` to (re-)link it and checks again once that goes through.

Each step is plain HTML (native `<form>`, inputs and buttons). The shared form components in `lib/components/form/` are `FileUpload` (`compact` puts a thumbnail beside the picker), `UrlField` and `HackatimeSelect`. `HackatimeSelect` shows how much time the ticked projects add up to, then each project as "19h ago · 29h 54m" (last heartbeat from Hackatime's `most_recent_heartbeat`, and time since the start date). Whatever was linked when it loaded stays on top, then most recently active first (hours if Hackatime gives no time). Ticked rows go green, projects with no time since the start date sit behind a toggle, there's a search past 5 projects, and the list scrolls inside `maxHeight`.

The project window leads with a "Link Hackatime" card while no Hackatime project is linked: connect (or re-link an expired token) first if the account needs it, then pick a project.

## Design System

Every page except the landing uses the landing's look, from `lib/theme/theme.css`: the Judson font, the sky-tile background pinned to the viewport, a grass strip at the bottom, and white blocks with hard offset blue shadows. The dashboard and onboarding draw their own scene, so the shell drops its clouds and grass there (`.tk--scene`) and doesn't download them. The landing keeps its own `lib/rsvp/rsvp.css`.

**Landing layout:** on landscape screens the landing is the 1920×1440 artwork frame, with everything placed in design pixels (`--u`). Portrait screens (`max-aspect-ratio: 1/1`: phones and portrait tablets) get a column instead: logo, sign-up, then the headline on the grass, over the same sky and ground art cropped to fit. The sky there is sized to the screen's height so its birds stay above the logo. The email box's text stays at least 16px so iOS doesn't zoom in on it.

- **Scoping:** `(platform)/+layout.svelte` wraps non-landing pages in `.tk`, and every theme rule is scoped under it. `rsvp.css` has global `html`/`body`/`main` rules that can stick around after client-side navigation from the landing, so `.tk` resets them.
- **Plain elements are styled** (headings, buttons, inputs, `dl`, `details`, `fieldset`), so a bare page inside `<div class="tk-paper">` already looks right.
- **Building blocks:** `tk-paper` (the main white panel), `tk-card` / `tk-card--grass`, `tk-grid`, `tk-split` (2:1 columns), `tk-stack`, `tk-stats` / `tk-stat`, `tk-tile` (cover card), `tk-list`, `tk-tag` (`--grass`, `--warn`, `--danger`), `tk-steps` (wizard progress), `tk-onSky` (white text straight on the sky), `tk-back`, and button variants `tk-button`, `tk-button--grass`, `--ghost` and `--danger`.
The Tailwind Vite plugin is still installed but nothing uses it.

## API Integration

The frontend communicates with the backend via a typed openapi-fetch client:

```typescript
import { api } from '#lib/api/index.ts';

// GET with params
const { data, error } = await api.GET('/api/projects/{id}', {
  params: { path: { id: projectId } }
});

// POST with body
const { data, error } = await api.POST('/api/projects', {
  body: { name, description, repoUrl }
});
```

The TypeScript types are auto-generated from the backend's OpenAPI schema. Regenerate with:
```bash
pnpm --filter frontend generate:api
```

## Authentication

`requireAuth()` in `lib/auth.ts` checks `/api/user/auth/me`:
- If authenticated, returns `true`
- If not, redirects to the landing page

The app layout (`routes/(platform)/app/+layout.svelte`) calls this on mount. It also redirects to `/app/onboarding` when onboarding is enabled and not completed.

## Performance

### Images

Art lives in `lib/assets/`, not `static/`, so Vite gives every file a hashed name and the server sends it with a one-year `immutable` cache header. Files under `static/` get no cache header and are re-checked on every visit, so only things that need a fixed URL stay there (favicons, `robots.txt`, and a copy of `hero/logo.webp` in case anything outside the site links to it).

- **`<img>` art goes through [`@sveltejs/enhanced-img`](https://svelte.dev/docs/kit/images)**: `<enhanced:img>` becomes a `<picture>` with AVIF and WebP at a few widths, so phones get phone-sized files. Give it `sizes` (and `?w=` widths) for anything drawn wider than about 400px. The full-screen scene art is imported once in `lib/scene.ts` and passed in as `src={…}`; the logos use a string `src`. In a component's `<style>`, match it as `enhanced\:img`.
- **CSS backgrounds** (the landing's sky and ground, the theme's clouds and grass, the window frame, the sidebar) use relative `url(../assets/…)`, which Vite also hashes. The landing and theme backgrounds have a committed `.avif` next to each `.webp`, used in an `@supports` block with `image-set(… type("image/avif"))`. The block has to stay separate: the CSS minifier merges a plain `url()` line into an `image-set()` one, which leaves Safari before 17 with no background. If you redraw one of those, export a new `.avif` too (AVIF quality around 50).
- **Size art for how it's shown.** The close button is 144px for a 72px button, and the sidebar files are just the sidebar (234×751), not the 1920×1080 canvas it was drawn on.

### Fonts

The Taiyaki fonts are in `lib/assets/fonts/` and preloaded from `hooks.server.ts`. Judson, the fallback for characters Taiyaki lacks, is self-hosted too (latin and latin-ext, with `unicode-range`), so no page waits on Google Fonts and most pages never download it.

### Code

- **Heavy libraries load on first use**: `Markdown.svelte` imports `marked` and `DOMPurify` (about 24KB gzipped) with `import()` the first time it renders something, so they aren't part of every `/app` page.
- **YAML is parsed at build time**: `import data from '…/file.yaml'` gives you the data (the `yamlData` plugin in `vite.config.ts`), so `js-yaml` never reaches the browser.

### Data

- **Idle preloading**: `requestIdleCallback` + `queueMicrotask` for non-blocking data fetches
- **Staggered preloading**: Project details prefetched with 200ms intervals to avoid request storms
- **TTL caching**: Avoids redundant API calls within 3-5 minute windows
- **Smart invalidation**: Caches cleared on mutations (create, edit, submit)
- **Polling**: `pollWhileVisible()` in `lib/perf.ts` stops its timer while the tab is hidden and runs the callback once when the tab comes back, so stale UI corrects straight away. It drives the huddle status on `/app` and the "live" clock on `/app/community`.

New pollers should use `pollWhileVisible()` instead of raw `setInterval`.
