# Random Notes local planner

A retro desktop-style local planner for dated tasks, timed events, and loose notes.

## What it does

Open the page in any modern browser and use it like a small Windows-95-style desktop. The Planner window handles dated tasks and timed events, the Notes window holds loose thoughts, and `README.txt` gives a daily status summary.

Everything is saved in `localStorage` first, so it still works in the same browser when you are offline. Optional Firebase sync can be enabled so the same Google account sees the same planner and notes on phone and laptop.

## Features

- Retro desktop UI with draggable desktop icons and movable windows
- Seven photographic wallpapers — Sky, Clouds, Alpine, Forest, Coast, Night, and Desert — picked from the center of the menu bar; Sky is the painted default, the choice is remembered locally, each photo sets the browser theme color, and phones/portrait tablets get their own portrait crops; wide and portrait copies are sized and encoded so the whole offline shell stays around 2 MB
- The wallpaper picker is a keyboard radio group: arrow keys preview a photo, Home/End jump to the ends, Escape closes, and **Reset to default** returns to Sky; the preview is saved and retints the browser when the picker closes, focused photos get a two-tone ring, short screens tighten into a compact grid or bottom sheet, and every photo is bundled so it still works offline
- Windows can be resized by dragging the left or right edge, the bottom edge, or the bottom corners; the bottom-right grip is always visible and sizes persist across reloads
- Keyboard window control: focus a title bar and use arrow keys to move, or Shift plus arrow keys to resize
- Three planner views — Today, Week, and Month — with no separate Calendar destination
- The active view survives a reload, and Week or Month keeps the last period you were looking at
- Today shows only what is still open: open tasks due today, open overdue tasks, undated tasks, and today's events; checked-off tasks leave Today, while Week, Month, and the day panel keep them on their day so they can still be reviewed or reopened
- Overdue, Today, and No date only earn a group heading when more than one group has items
- Focus lives in the Today dock and the **Focus** pill at the top-right of the Planner title bar: the dock's **Start** button (or the pill) opens a Start a focus sprint dialog where you pick the task and a 15, 25, or 50 minute sprint; there is no separate Focus row in the sidebar
- Today shows the dock at every width: an idle dock names the next open task and opens the desk, and while a sprint runs or is paused the dock becomes the live session controls
- Focus sprints stop at the end and offer a short break, keeping going, or stopping; nothing starts, advances, or checks off on its own
- A short chime marks the end of a sprint, a different one marks the end of a break, and a quiet tick confirms a finished task; all can be muted in Focus settings
- The end-of-timer chime is scheduled on the audio clock when the timer starts, so it still rings on time while the tab sits in the background or another app is in front; a quiet tone keeps Safari's audio graph awake so it does not suspend the pending chime
- A daily focus goal is the main progress bar, and a running session shows in the Planner title-bar Focus pill as an indigo capsule with a countdown ring, the remaining time, and `· task name` (a compact ring + time on phones); the ring drains as the sprint runs, a green capsule marks a break, and clicking the running pill opens a sprint menu with **Pause/Resume**, **Full screen**, **Pop out mini timer**, **End sprint**, and `Today’s goal: X of 60 min` — the mini timer is a small draggable floating card that shows and pauses the same countdown
- Focus sessions resume after a reload using an absolute end time; the session and daily minutes stay on this device
- Week shows day columns, Month shows a calendar grid with `+N more` expansion
- Week and Month put the previous/next arrows on either side of the period title; a **Back to Dec** (or **Back to this week**) shortcut sits beside the tools only while browsing a period other than the current one, and on desktop the tools share the title line (tightening in narrow windows before falling back to their own row)
- The Today sidebar count includes open undated tasks and today's events
- On mobile the sidebar is replaced by a compact Today / Week / Month switch, and the idle focus dock keeps Focus reachable
- Tab lists and the Notes filter menu support arrow keys, Home/End, and Escape
- Tasks without a date are allowed and collect in the No date tray
- Quick-capture task bar: one quiet rounded row; type a title, then press Enter or click the visible **Save** button (pointer devices also see a `↵ save` hint)
- Week and Month capture a plain task by default; a small **Task / Event** switch on the capture row opts into an event
- Events are real calendar items with a start time and duration; they do not have a Done checkbox or a focus sprint
- Choosing **Event** reveals clickable time and duration chips where the pane has room; on narrow panes the options button opens the full form, which always exposes both fields
- If a new task belongs to a future date, the toast explains where it went
- Quick capture in Week or Month defaults to the selected day
- Click a Month day (or press Enter on it) to open a day panel beside the planner window listing that day's tasks and events; the calendar stays visible and clickable behind it
- Week and Month support arrow-key day navigation, Home/End, and PageUp/PageDown
- On mobile, Month view collapses tasks to dots; tap a day to see its tasks
- Notes can be edited in place; Cancel keeps the original note untouched
- Press Cmd/Ctrl+Enter (or the `⋯` button) from the task bar to set a custom date, then Escape or Cancel to return
- Notes composer focuses automatically when the window opens; save with Cmd/Ctrl+Enter
- Keyboard shortcuts: `T` jumps to task capture, `N` jumps to a new note
- Overdue tasks are flagged in the task list instead of only in the README summary
- Week boundaries follow your browser locale (Sunday-first in the US, Monday-first in the UK/EU)
- IME-safe: Enter during Japanese/Chinese/Korean composition does not save a partial title
- Task creation with one task field and an optional due date
- Task completion, edit, and delete
- `.ics` export of today's plan with confirmation before download, including timed events with their start and end times
- UTF-8-safe `.ics` line folding for long non-ASCII titles
- Offline app shell (service worker) so the page itself reloads without a network; requires HTTPS or localhost
- Notes window for loose thoughts separate from tasks
- Note search and timeline filters
- Compact note previews with long notes opening in a retro popup
- Copy button for notes
- Generated `README.txt` daily summary with today's schedule, done, overdue, weekly, and note counts
- Persistent desktop icon and window positions and sizes
- Offscreen window recovery
- Responsive desktop, tablet, and mobile layout, including 200% zoom and forced-colors modes
- On touch screens, the traffic lights keep the same 12px glossy dots but grow to 44px hit targets in a 44px title bar; desktop pointer devices keep the compact 20px targets, and the day-panel and full-note close buttons use the same touch sizing
- Document language follows the browser locale used for dates
- Backward-compatible loading for older saved note/todo entries, with malformed dates repaired or treated as undated
- JSON backup export and non-destructive backup import
- Local-first storage with optional Firebase Google account sync
- Versioned Firebase sync: every cloud write runs in a transaction and commits only if the server's document version still matches the version this device last saw, so a stale device cannot overwrite newer changes
- Conflict picker when this device and the cloud both change the same item: **Resolve sync (N)** lists both copies as **This device** and **Cloud**, and the apply button (**Apply choice** / **Apply choices**) stays disabled until every conflict has a choice

## Optional phone/laptop sync

1. Create or open a Firebase project.
2. In Firebase Authentication, enable Google sign-in.
3. In Firestore Database, create a database.
4. In Firestore Rules, use:

```js
rules_version = '2';

service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{userId}/planner/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
    }
  }
}
```

5. In Firebase Authentication settings, make sure the hosted app domain is authorized.
6. In `index.html`, paste your project values:

```js
const FIREBASE_CONFIG = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT.firebaseapp.com",
  projectId: "YOUR_PROJECT",
  storageBucket: "YOUR_PROJECT.firebasestorage.app",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID"
};
```

7. Host this folder somewhere your phone can open it.
8. Open Notes, sign in with Google, then sign in with the same Google account on your phone.

The app stores each account separately at `users/{uid}/planner/state` as `{ items, version, updatedAt, ownerEmail }`. Task and note changes save locally first and then sync to Firestore.

Every cloud write runs in a Firestore transaction against the server's current document. `version` is a monotonic counter: a device commits only when the version it last saw is still current, and a successful commit writes `version + 1`. If another device committed first, the app reconciles against the latest snapshot and retries, so an out-of-date device cannot overwrite newer changes.

Each device keeps its last-synced item fingerprints in `localStorage` under `random_notes_sync_meta_v1`. On sign-in, **Sync now**, or after a local edit, local and cloud items are merged relative to that baseline:

- If only one side changed an item (including deleting it), that side wins.
- If both sides changed the same item and the copies differ, the item becomes a conflict in the **Sync** panel. Pick **This device** or **Cloud** for each conflict; the apply button (**Apply choice** for one conflict, **Apply choices** for several) stays disabled until every conflict has a choice, then applies all choices and commits one new cloud version.
- While conflicts are open, the menu-bar control reads **Resolve sync (N)**, and sync diagnostics show the cloud **Version**. Cloud documents created before versioning are treated as version 0 and upgraded on the next commit.
- Local edits while conflicts are open refresh the picker's **This device** copy (and settle it if the copies match); a pull that settles a conflict clears the picker.

Local-only use is unchanged when Firebase is not configured or the browser is offline.

## Preview

Run a local server from this folder with `npm start`:

```sh
npm start
```

Or run Python directly:

```sh
python3 -m http.server 5174 --bind 127.0.0.1
```

Then open:

```text
http://127.0.0.1:5174/
```

If the page is blank or stale after an interrupted session, hard-reload, or clear the site data for localhost.

## Tests

Run the Playwright test suite:

```sh
npm test
```
