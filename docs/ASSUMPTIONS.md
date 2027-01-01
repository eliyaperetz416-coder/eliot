# Assumptions: verified vs. our own design

## Verified about Liftoff (official site / FAQ)
9 tiers and their floors (Wood 1 ... Olympian 900), rating scale 1-1000, Epley 1RM, rating depends on bodyweight and sex,
ranks awarded when a workout is posted, streak breaks after a 3-day gap, restore kinds Super / Mega / Revive, XP Shake,
seasons and leaderboards exist (server features, not built here), about 600 exercises with about 400 ranked.

## Our own design (labelled `OUR DESIGN` / `OUR CALIBRATION` in code)
**Visual identity (Stage 1):** name Demigod, currency Drachma, logo, colours, type, tab structure.

**Rank engine (Stage 2), all in `src/core/ranks.mjs` -> `CALIBRATION`:**
- 10 tiers: the 9 above plus Greek God from rating 1000 (open-ended, no divisions, no LP). Each tier below Greek God is split into 5 divisions V -> I.
  Wood (1-199) has divisions 39.8 points wide, Bronze to Olympian 20 points. LP is 0-100 inside a division.
- Bodyweight scaling `(80 / bw)^0.85`, sex factor female 0.62, curve exponent 1.4, `rating = round(900 * (scaled / R)^(1/1.4))`.
- Muscle rating and overall rating use `round(sum r^2 / sum r)`; overall appears after 3 ranked exercises.
- Ratings never decrease; each set keeps the bodyweight at the time it was logged.

**Exercise curves (Stage 2):** nobody publishes Liftoff's per-exercise numbers. We use anchors and families:
- `src/data/calibration.json` holds one `R` per family (the 1RM an 80 kg male needs for rating 900) and a `ratio` per exercise. `R = family R x ratio`.
- The seed anchors from the brief are used as given. Everything else is a rough estimate by ratio (dumbbell about 0.4 of the barbell lift per hand, cable and machine variants lean generous, isolation lifts much lower).
- Sanity check on an 80 kg male (tested in `tests/exercises.test.mjs`): beginner lifts land below Gold (mostly Silver), intermediate Gold-Platinum, advanced Diamond. Bodyweight pull-ups and dips rate a little generously (this follows from the brief's own test vectors).
- Cardio, timed holds, bodyweight-only abs and forearm / hip-machine exercises are tracked but not ranked.
- The free-exercise-db dataset has few glute- and hamstring-specific gym moves, so those two groups are below the brief's targets (15 and 19 instead of 24 and 22). Hip-dominant lunges and step-ups were assigned to Glutes to help balance.

**Hebrew:** all names and instructions were written by us (condensed, not literal translations). Items we are unsure about are listed in `docs/hebrew-review.md`.

**Muscle map:** exercise mode colours main muscles red, helpers orange. Rank and recovery modes are planned for Stage 4.

## Stage 3 (workouts)
**OUR DESIGN:**
- Onboarding asks for name, "which strength curve to use" (two options), bodyweight (required, 25-350 kg) and **age (optional)**. Age is stored on the profile and is **not used anywhere** in the calculations (Elia's request: collect it, ignore it).
- Set types: normal, warm-up, drop, failure. Warm-ups never count toward ratings, PRs, volume or (later) XP. Drop and failure count like normal sets. A superset is only a grouping of neighbouring exercises.
- Ratings and PR flags are recomputed from the stored sets in time order every time (live preview, posting, editing, deleting), so history is always consistent. Each set keeps the bodyweight of the day; each workout keeps the curve (sex) it was posted with.
- PR logic (our reading of "vs last week"): the metric is the estimated 1RM (Epley) for lifts, reps for unranked bodyweight moves (half of bodyweight plus added weight is the base load), seconds for holds and cardio. *First record* = first ever set of that exercise. *Weekly PR* = beats the best of the previous 7 days (needs at least one set in that window). *All-time PR* = beats the best ever. Ties are not PRs. Earlier sets of the same workout count as history.
- Rest defaults: compound 120 s, isolation 75 s, unranked 60 s; +/-15 s. The timer stores an end timestamp, so it is correct after the phone was locked. It beeps (WebAudio, unlocked by tapping V) and flashes when it ends; with reduced motion the flash becomes a static "rest is over" banner.
- Overall rank appears after 3 ranked exercises (not 3 muscle groups).
- Time-hold exercises store seconds and cardio stores minutes (kept as seconds) in the `reps` field.
- The app accent is one steady purple by default (since v1.7). In Settings it can follow the overall rank tier instead (purple while unranked).

**Not verified yet (needs a real iPhone):** Wake Lock in the installed home-screen app, audio after the screen was locked, vibration (iOS does not support it).

## Stage 4 (ranks, map, card, progress)
**OUR DESIGN:**
- **"What do I need?"**: uses the inverse of the rating formula for your current bodyweight and curve. Loads are rounded up to 0.5 kg. For a division I rating the next step is the next tier. For bodyweight moves the load is the weight added on top of bodyweight ("bodyweight is enough" when the target is already below it). Estimates only.
- **Rank map**: each muscle takes the colour of its muscle-group rating and glows in it. Forearms, neck, adductors and abductors are not ranked and stay dim.
- **Recovery map (rough guide, not medical advice):** freshness = hours since the last working set / recovery hours. Large groups (back, chest, quads, hamstrings, glutes) 72 h, medium (shoulders, biceps, triceps, abs) 48 h, small (calves, forearms) 36 h; neck and adductors / abductors count as medium. A set counts fully for the main muscles and half for helper muscles; a muscle that was only a helper recovers in half the time. A session with 10 or more effective sets on a muscle needs 1.25x the time. The most demanding session of the last 14 days decides; older sessions are ignored. Warm-ups never fatigue.
- **Charts:** estimated 1RM per workout (best set, Epley), weekly volume per local week (Monday start, last 12 weeks), bodyweight. In Hebrew, time runs right to left and the value axis sits on the right.
- **Player card:** level, streak, achievements and cosmetic slots are placeholders (a dash and empty dashed circles) until Stage 6.

## Stage 5 (train your way)
**OUR DESIGN, general guidance only (not medical or scientific claims):**
- **Saved workouts ("My workouts").** Prepared in advance (name, exercises, sets, rep range, rest, notes, folders, templates). Pressing "Start workout" asks **"Which workout today?"**: next day of the plan, your saved workouts, repeat last, or an empty workout. Starting from a saved workout prefills weights and reps from the last time you did each exercise.
- **Plan generator** (no AI, deterministic for a seed). Split by days: 2 = Full body A/B, 3 = Full body A/B/C, 4 = Upper/Lower x2, 5 = Push/Pull/Legs + Upper/Lower, 6 = Push/Pull/Legs x2. Compounds first, no duplicate pattern or exercise in a session, only exercises that fit the chosen equipment (if a pattern has none, another pattern of the same muscle group is tried, otherwise the day is shorter and the plan shows a note).
- **Reps and sets.** Strength: main lifts 3-6 reps (4 sets by default), accessories 6-10. Hypertrophy: compounds 6-12, isolation 10-15 (3 sets). General fitness: 8-12 (3 sets). Sets per exercise stay between 2 and 5.
- **Weekly sets per muscle group.** Major groups (chest, back, shoulders, quads, hamstrings): beginner 8-10, intermediate 10-16, advanced 14-20. Minor groups (biceps, triceps, glutes, calves, abs) get half of that range (beginner 4-5, intermediate 5-8, advanced 7-10). The generator raises sets, adds an exercise, lowers sets or drops an exercise until each trained group is inside its range. A session length (45/60/75 min) caps a day at 5/6/8 exercises; advanced lifters on 2 days may exceed that cap because the volume target wins.
- **Variety.** The main lifts of a day stay the same all plan (so loads can progress); accessories rotate every 3 weeks (seeded). **Last week = deload**: sets are cut to about 60%.
- **Automatic progression (double progression).** If all planned working sets reach the top of the rep range at the same weight, the next session suggests the smallest sensible jump (barbell and EZ bar +2.5 kg, dumbbell +2 kg per hand, machine and cable +5 kg) and goes back to the bottom of the range. If the bottom of the range was missed two sessions in a row, it suggests about 7.5% less (rounded down to a load step). Otherwise it holds the weight and aims one rep higher. Deload weeks use about 90% of the suggested weight.
- **Starting loads.** With history: estimated 1RM x a goal percentage (strength 80%, hypertrophy 70%, general fitness 60%), rounded to the load step. With no data: "find your working weight"; the first working set you log fills the weight of the remaining sets.
- **Custom exercises** behave like library exercises (search, history, PRs, muscle map). They are unranked unless you pick "count like [exercise]" (weight or bodyweight types only), which borrows that curve, family and ranking group. Photos stay on the phone, scaled to at most 800 px. An exercise that is already used in a workout, saved workout or plan cannot be deleted.

## Stage 6 (gamification), all numbers OUR DESIGN
- **Valid workout:** at least 3 done working sets (warm-ups and unfinished sets do not count). Only valid workouts pay rewards, extend the streak and count for quests. Only the first 2 valid workouts of a calendar day are rewarded; a 3rd is valid but pays nothing (its sets, PRs and ratings still count).
- **XP:** 10 per working set (the first 40 sets of a workout), +25 per PR set (weekly or all-time, a "first record" is not a PR), +50 for finishing. Level n to n+1 costs 100 + 25(n-1) XP.
- **Drachmas:** 20 per rewarded workout + 3 per working set (that part capped at 60) + 15 per PR set. Daily quest 15, weekly quest 60, achievements 20-500, streak milestones 7 days = 50, 30 days = 200, 100 days = 500 (each paid once per streak).
- **Quests:** 3 daily + 1 weekly, picked from `src/data/quests.json` with a seed made from the local date (the Monday of the week for the weekly one), so there are no rerolls. They reset at local midnight and Monday 00:00. Progress is derived from valid workouts, so it stays consistent when a workout is edited or deleted. Rewards are claimed with a tap.
- **Streak:** counts workout days. It breaks when 3 full calendar days pass without a valid workout (a distance of 3 days or less between workout days keeps it, `STREAK_MAX_GAP_DAYS = 3`). Day maths uses UTC day numbers of local date keys, so time zones and daylight-saving changes cannot move a day.
- **Restores** (Super up to 30 days for 150 drachmas, Mega up to 60 for 300, Revive any length for 500): usable within 7 days after the break, one per break, from the "streak broken" card. A restore reinstates the lost streak as if there had been no gap; workouts done since the break are added on top. Milestones that were already paid are not paid again.
- **XP Shake** (100 drachmas): doubles the XP of the next rewarded workout; one active at a time; it waits (is not used up) if the next workout is not valid.
- **Shop:** 15 cosmetics (6 backgrounds, 5 frames, 4 effects, 100-1000 drachmas) drawn with canvas code, no external assets. Cosmetics only; they never change a rank. Equipped items appear on the player card, and Golden Dust also falls on the rank-up screen.
- **Achievements:** 27 in `src/data/achievements.json`, each with a small drachma reward, unlocked once (workouts, streaks, PRs, overall tiers Bronze to Greek God, total volume, exercises tried, first custom exercise, first generated plan). The highest overall rank ever reached is remembered, so an achievement is never lost.
- **Not rolled back:** deleting or editing a past workout does not take away XP, drachmas, streak days or achievements it already paid (there is no server to cheat against, and it keeps things predictable).

## Stage 7 (backup, settings, polish)
**OUR DESIGN:**
- **Backup:** one JSON file (`demigod-backup-YYYY-MM-DD.json`) with a schema version, app version, export time and checksum. It holds profile, bodyweight, workouts, saved workouts, folders, plans, custom exercises (with their photos), game state and preferences. It does not hold a workout in progress. The checksum detects a damaged or hand-edited file; it is not protection against forgery.
- **Import:** the file is validated before anything is touched. **Replace** wipes everything on the phone and restores the backup. **Merge** keeps what you have and adds what is missing (matched by id). In a merge the profile and game progress (XP, drachmas, streak) stay as on this phone, except achievements (union) and the best rank reached; if the phone has no workouts yet, the backup's profile and game are taken as they are. The import is one database transaction: everything goes in or nothing changes.
- **Backup reminder:** after 28 days without a backup (or 28 days after the first workout if you never backed up) a card appears on the workout screen. "Later" hides it for 3 days.
- **Reset:** deletes all data on the device and needs a typed confirmation word.
- **Storage:** the app asks the browser for persistent storage. iOS may clear sites that were not opened for seven days when the app is not on the home screen, so a backup is the safety net.

## After Stage 7 (feedback round)
**OUR DESIGN:**
- **Finishing a workout:** if sets have weight and reps but were never ticked with the V, the finish sheet offers "Mark N filled sets as done and finish" (a set is usable when it has reps, and a weight too unless it is a bodyweight, hold or cardio exercise). The other option finishes with only the ticked sets. Nothing typed is lost.
- **Renaming exercises:** the name is changed per language, everywhere (lists, workouts, history, search). The original name is kept so it can be restored, and history and ranks do not change.
- **Missing exercises:** "Create it myself" makes a custom exercise right away. "Ask Claude to add it" saves a request (name, video links, notes) on the phone and builds a message to paste into the chat. There is no AI inside the app (no server, no AI APIs): Claude researches the exercise in the chat and adds it to the library in an update. Renames and requests are part of the backup.
- **Shop art:** frames, the lightning effect and the helm were redrawn (gold metal gradients, symmetric laurel, Greek key border, lightning ring, feathered wings).
- **Planned weight in saved workouts (optional):** each exercise in a saved workout can have a weight in kg. When you start the workout every set begins with that weight; left empty it uses the weight from the last time (as before). Change it any time in the saved workout. It is not updated automatically after a workout.
- **Zoom:** two-finger pinch zoom is on (an accessibility requirement, IS 5568 / WCAG); double-tap zoom stays off, because an accidental double tap was what left the screen zoomed in.
- **Library additions** live in `src/data/extra-exercises.json` (hand-written, no photo yet) together with search aliases, for example the gym word for the adductor machine. First addition from a request: Hollow Body Crunch (bodyweight, abs, unranked). We could not watch the TikTok videos from the request, so the steps are the standard version of the exercise.
- **Which weight you type (OUR DESIGN, since v1.16):** you always type the TOTAL weight (bar, sled or machine included) and the set stores exactly that, so ranks, PRs and volume use one convention. Dumbbells: one dumbbell (per hand). Bodyweight exercises: only the weight you add. For barbells and machines a per-exercise empty weight (bar 20 kg by default, EZ bar 10 kg, plate-loaded machines set by you) is used only to show the plates for each side: fewest plates from 25/20/15/10/5/2.5/1.25 kg, the more even set on a tie (35 = 20 + 15). Until v1.15 the empty weight was added to what you typed; stored sets were totals then too, so history is unchanged.
- **Training calendar** (Profile): one month at a time, a day is filled when at least one workout was posted on it, a dot marks a day with a personal record, tap a day to open its workouts. Sunday first in Hebrew, Monday first in English. Days use the workout's own local date, so time zones cannot move a day. You cannot go forward past this month or back before your first workout.
- **Planned weight goes up by itself:** when you finish a workout that was started from a saved workout, every exercise that HAS a planned weight is raised to the heaviest working set you did, if that is more than the plan. Warm-ups and unfinished sets are ignored, a lighter day never lowers the plan, and an empty planned weight is left alone (it already follows your last session). The result screen lists what changed. It can be switched off in Settings.

## Crew (friends group): the first feature that uses a server
**OUR DESIGN. This changes an early rule of the project** ("no server, no accounts, no leaderboards"). Elia asked for it, for 4 to 6 friends.
- **What it is:** a group of up to 20 people with a code. A leaderboard (overall rank, level, weekly volume, streak), a feed for chat and short statuses ("going to train"), WhatsApp invite, optional notifications.
- **Where it runs:** a free Supabase project named `demigod` (Europe, Frankfurt). It also holds the tables of two other apps (`hc_`, `agenda_`), each behind its own functions and secrets. Source of the database in `supabase/migrations/001_crew.sql`, the notification function in `supabase/functions/notify/`.
- **No accounts.** On the phone the app makes a random secret token. The server keeps only its hash. Every call needs the token. The tables are closed to the public (row level security with no policies); the app can only call the listed functions.
- **What is shared:** nickname, overall rank (tier, division, rating), level, streak, weekly volume, workouts this month and total, and the messages you write. **Never** bodyweight, workouts, sets, exercises or photos. Numbers are sent when you finish a workout and when you open the crew.
- **Trust:** numbers come from each phone, so a friend could fake them. It is a group of friends; there is no anti-cheat.
- **Limits:** 8 people per crew, nicknames unique per crew, messages up to 280 characters, one message per 1.5 seconds, the last 500 messages per crew are kept. Leaving frees your seat and nickname. Anyone with the code can join, so the code goes only to friends.
- **Notifications:** Web Push. On iPhone it works only when the app is added to the home screen (iOS 16.4 or newer) and you allow it. The server sends the sender's nickname and message to the other members. A free-plan Supabase project pauses after a week without activity; the first use afterwards wakes it up.
- **Offline:** everything else in the app works as before without internet. The crew shows a "no connection" message.
- **Not verified from the sandbox:** the sandbox cannot reach Supabase or a push service, so the screens were tested against an in-memory copy of the database rules, and the real database was tested with SQL. Real notifications are untested until a phone with the app on the home screen tries them.

## Simpler home screen (after seeing a friend's app)
**OUR DESIGN:** the Workout tab opens on "Today": the date, one big card with the next workout and one big Start button (the next day of your plan, else the saved workout you used last, else a free workout), a row of this week's days (tap for the calendar), one line with level, coins and streak, then the rest. Quests and streak are folded into one row that opens by itself when there is something to collect or a streak to restore. The big rank card moved to the Ranks tab. "Another workout" opens the "Which workout today?" sheet. We took the idea (one clear next step), not the look of any other app.

## Consistency bonus on the overall rank (OUR DESIGN)
- The overall rank is strength plus a small consistency bonus, at most 20 points (one division).
- 1 point per training day in the last 4 weeks (up to 12), plus 2 points per full week of streak (up to 8). The streak breaks after a gap of more than 3 days.
- It is worked out from your workouts, so it fades by itself if you stop. Exercise and muscle ranks stay strength only.

## Make-up workout (OUR DESIGN)
- If you finish a workout and some exercises have no ticked working set, the Today screen offers them for up to 4 days as a one-time "Make up" workout.
- The make-up workout is not linked to a saved workout or plan, so it never changes planned weights or plan progress. "No thanks" removes the offer.

## My role model (OUR DESIGN)
- Profile → My role model: you type a name, an optional motivation line, optional YouTube / Instagram / TikTok links and an optional goal photo from your own gallery. A card shows on Today.
- Links are checked to be https on the right site, and tracking parameters are removed. Nothing is fetched from those channels; the photo stays on the phone (and in your backup).
- The app never ships anyone's photos, videos, logo or paid programs. A workout "inspired by" someone is built only from exercises the user sends.

## Weekly schedule (OUR DESIGN)
- Today → Plan my week: a day can hold up to 4 items (for example basketball and a strength workout; rest is alone on its day). For each weekday you choose a strength workout (a saved workout, the next day of your plan, or a free workout), rest, or another activity (basketball, football, running, swimming, cycling, walking, martial arts, yoga, other, with an optional name of your own).
- A scheduled saved workout leads the big card on Today. Rest and activity days show a card; an activity can be marked done and then fills that day in the week row. Rest days are dashed circles, activity days have an accent ring.
- Activities do not count as strength workouts: they do not affect ranks, the consistency bonus or the streak. The schedule is stored on the phone and included in the backup.

## Friend profile and optional plan sharing (OUR DESIGN)
- Tapping a member on the crew leaderboard opens their profile: rank, level, streak, this week's volume, workouts this month and their week plan.
- The week plan is **private by default**. In the crew details you can switch on "Share my week plan". Then the crew sees, for each weekday, rest / activity / workout (with the name of a saved workout or the activity name you typed) and which days you trained this week. Never exercises, sets, weights or bodyweight.
- Switching it off clears the plan on the server. Server side: `supabase/migrations/002_crew_plan.sql` (one nullable column, `update_plan`, and `my_group` returning it). The function keeps only the 7 weekdays, a kind from a fixed list, names cut to 30 characters and up to 7 valid dates.

## Shop: more things to buy (OUR DESIGN)
- The shop now has 40 cosmetics and comforts plus 5 consumables. None of it changes a rank or what a workout is worth.
- **App colours** (6): an equipped colour becomes the accent of the whole app while the Settings accent is "fixed colour". Text on the accent is dark or white automatically.
- **Titles** (8): shown under your name on the profile and on the player card.
- **Rest sounds** (4): bell, gong, whistle, pulse, all synthesised with WebAudio (no sound files). You can play each one before buying.
- **Drachma Boost** (120): doubles the workout drachmas (not the streak milestone bonus) of the next rewarded workout. One at a time, like the XP Shake.
- More drawn cosmetics: 3 backgrounds, 2 frames, 2 effects.

## My role model, more (OUR DESIGN)
- Beyond name, links and photo: **tips** you type from their videos (one per line, a different one shows on Today each day), a **weekly target** with a progress bar on the card, a line from them on the result screen after a workout, and "training the way of <name>" on the player card.
- **Workout from my model:** paste the exercises from a video (one per line, like "Bench press 4 x 6-8"); known exercises become a saved workout, unknown ones are listed so you can request them. Nothing is fetched from their channels and no content of theirs is shipped with the app.

## Result screen: what you lifted, in animals and cars (OUR DESIGN)
- After a workout the result screen shows the total volume as the weight of something: the biggest of 15 comparisons you matched or passed (house cat 4 kg up to blue whale 150,000 kg, typical adult weights), how many of it from 1.5 up, and how many kg to the next one. The picture is an emoji. Under 4 kg nothing is shown.

## Dumbbells: type both together (OUR DESIGN)
- Weight sheet of a dumbbell exercise: "One dumbbell" (default) or "Both together". With "both together" you type the total of the two dumbbells (28) and the app shows "each hand 14 kg". The stored weight is always per hand, so ranks and history never change.

## Crew notifications card
- The crew screen is the chat. The group code, invite, notifications (turn on / off, and why they might be unavailable), plan sharing and leaving are in a small settings sheet behind the gear button in the header (v1.24).

## Workouts tab instead of the Exercises tab (OUR DESIGN, v1.25)
- The tab bar is Today, Workouts, Progress, Profile. The Workouts tab leads with a big "New workout" button and your saved workouts (with photos and folders), then "Plan my week", Plans and the exercise library (a row that opens the full library, which is still used when building a workout).
- Today no longer repeats the list of saved workouts; it has one "All my workouts" button under the week row and quests.

## Crew leader (OUR DESIGN, v1.26)
- The person who creates a crew is its leader (the first member of every existing crew was made leader when this shipped). The leader has a "Leader" chip on the leaderboard and in the chat.
- Only the leader can: rename the crew, make a new invite code (the old code stops working, people already in stay), remove a member, and hand leadership to someone else. Tools are in the group settings sheet (rename, new code) and in a member's profile (make leader, remove).
- If the leader leaves, the longest-standing member becomes leader. A removed member sees "You were removed from the crew" and can only come back with the code.
- The server checks the role in each function (`kick_member`, `make_leader`, `rename_group`, `new_code` in `supabase/migrations/004_crew_leader.sql`), so hiding the buttons is not what protects it. A kick rewrites the member's token, like leaving does.

## Next workout, rank path, friends' workouts (OUR DESIGN, v1.27-1.29)
- **Next workout on Today** is the nearest strength workout planned in "Plan my week" within the next 7 days (today counts, unless you already trained today). Only if nothing is planned does it fall back to the next day of your plan, then the saved workout you used last.
- **Rank path:** the Progress tab has a strip with all 10 tiers and where you are; tapping it opens the full path: every tier with its rating range, the 5 divisions (done / current / locked), a progress bar for your current tier, and the points to the next division and the next tier. The rating includes the small consistency bonus.
- **Friends' workouts:** when a friend shares their plan, their strength workouts in it are tappable. You see the exercises with sets and reps and can add a copy to your own workouts (it is saved on your phone and is yours to change). **No weights** are ever shared, and your own custom exercises are left out. The exercise lists are stored apart from the plan on the server (`plan_x`, `supabase/migrations/005_crew_plan_detail.sql`) and fetched only when you open one, only for members of your own crew, and only while that member shares their plan.

## Leader powers and shop returns (OUR DESIGN, v1.30)
- **Shop return:** any cosmetic you own can be returned for its full price in drachmas (it is unequipped first). So a colour bought by mistake, or on your phone by someone else, is refundable by you.
- **Leader tools** (in a member's profile, leader only, checked on the server in `supabase/migrations/006_crew_leader_powers.sql`): suspend from the chat for 1 hour to 30 days or lift it (the member can still see the chat and the board); lower the member's rating on the crew leaderboard by 50 to 500 (or reset); gift drachmas (50 to 1000). Each action is announced in the chat.
- **Limits:** the data of each person lives on their phone. The leader cannot change a member's own XP, rank or drachmas directly. The rating change shows only on the crew board; the member's own rank is unchanged. Gifts are added when the member next opens the app (`claim_gifts`).

## Owner-only crews, return limit, no-limit punishments, gift review (OUR DESIGN, v1.31)
- **Only the owner opens crews.** The server makes a secret owner key (`owner_key` in `app_config`, never shown in chat or in the repo) and hands it only to the owner's member (Eliya) when his app reads the crew. His phone keeps it; `create_group` refuses without it. Everyone else sees only "join with a code". If the owner phone is wiped, ask for the key to be re-linked to a new member in the database. Dropping the old 3-argument `create_group` hangs on this server, so it stays but only raises `not_owner`.
- **Returns:** 2 per calendar month (Israel time). Crew members are counted on the server (`record_return`), so wiping the phone does not reset it; others are counted on the phone.
- **Punishments have no limits:** suspend from the chat for any time (1 hour up to permanent), take off any number of rating points (crew board only), no cooldown between actions, and they take effect at once.
- **Gifts have no limit on size.** Before a gift the leader sees the member's progress: rating, weekly volume and workouts over time (one history row per day, `member_history`), a short summary, and the heaviest working set of each exercise from their last 5 workouts (up to 8, in `members.recent`). **This is readable only by the leader** (`get_member_review`); it is not part of the leaderboard data and the app tells members about it in the crew settings.
- **Announce switch:** every leader action (suspend, rating, gift, make leader, remove) has its own "announce in the chat" switch, on by default.
- **Rating prizes (v1.32):** the leader's rating adjustment can also be positive, and the gift screen has a "rating prize" part next to the drachmas. Crew leaderboard only; the member's own rank is unchanged.
- Server file: `supabase/migrations/007_owner_returns_review.sql`.

## All exercises ranked, ban lock screen (OUR DESIGN, v1.33)
- **Every exercise in the library now has a rating** (the 41 that were only tracked before). Three kinds:
  - *Bodyweight abs, glute bridges, hamstring slides:* rated like other lifts from reps and added weight, with a share of your bodyweight as the base load (crunches 30%, leg raises 45%, ab wheel 50%, bridges and slides 50%). Families `abs-floor`, `abs-leg`, `abs-roll`, `glute-bw`, `ham-slide` in `calibration.json`.
  - *Wrist curls and the hip abductor / adductor machines:* ordinary weight curves (`wrist-*`, `hip-machine`).
  - *Holds (plank, side bridge) and cardio:* rated by **duration** only, no bodyweight or sex scaling. `reps` holds seconds and `R` is the seconds that give rating 900 (plank 6 min, running 75 min; walking counts about half as much per minute as running, jump rope and battle ropes more per minute). Cardio cannot know your pace or distance, so this is a duration score, not a fitness test.
- They belong to the group `other` ("Cardio & other"), which is now a rank group, so they count toward the overall rank like the other groups.
- **The ban covers the whole app.** While the leader has suspended you, a lock screen covers everything until the time ends or the leader lifts it. The end time is saved on your phone so it holds offline; the app asks the server again when opened and every 20 seconds while locked. A suspended member cannot leave the crew to escape it. Clearing the app's data on the phone or using another phone would get around it; a kicked member is simply out of the crew.
- **Prizes stay** (rating prize and drachmas) until the leader lowers them.

## More ways to rise besides lifting heavier (OUR DESIGN, v1.34)
Strength (your best sets) is still the base of the overall rank. On top of it come bonus points, each part with its own maximum (`src/core/bonus.mjs`, constants in `PARTS` and `src/core/consistency.mjs`):
- **Consistency, now up to 40** (was 20): 1 point per training day in the last 4 weeks (up to 20) and 2 points per full week of streak (up to 20).
- **Weekly volume, up to 15:** this week's total volume against your average week over the 4 weeks before; 1 point per 2% more (up to +30%). Needs at least 2 workouts in the earlier weeks.
- **Muscle balance, up to 15:** 1 point per main group trained in the last 7 days (up to 10), and up to 5 for how close your weakest group is to your strongest (only once all 10 main groups have a rating).
- **Weekly goal, up to 10:** you choose 2 to 6 training days in Settings (default 3). Each of the last 5 Monday-to-Sunday weeks in which you reached it gives 2 points.
- **Milestones, up to 15, permanent:** 25 workouts +3, 50 +6, 100 +10, 200 +15. The only part that does not fade.
Maximum bonus in total: 95 points (a bit under one tier). Everything is worked out from your workouts each time, so the parts that depend on recent weeks fade by themselves when you stop. The crew leaderboard still shows the total rating.

## Bonuses x2.5, rating preview for the leader, adjustment shown to the member (OUR DESIGN, v1.35)
- **All bonus parts are 2.5 times bigger than in v1.34**: consistency up to 100 (2.5 per training day up to 50, 5 per streak week up to 50), weekly volume up to 38 (1.25 per 1% more), muscle groups trained this week up to 25 (2.5 each), balance up to 13, weekly goal up to 25 (5 per week reached), milestones 8 / 15 / 25 / 38 at 25 / 50 / 100 / 200 workouts. Maximum bonus 239 points (about two and a half tiers). Strength is still the base and the only part that needs heavier lifting.
- **Leader's rating tool shows the member's level** (tier, division, rating, level) and a **before / after preview** with emblems for each choice (-500 to +500, any number, or reset) before you press Apply. The gift screen shows the same preview for a rating prize.
- **The member sees the adjustment too:** the rank card, the rank path and the share card in his own app use the adjusted rating, with a line that says how much came from the crew leader and what his real rating is. The leaderboard still gets his real rating and applies the adjustment itself, so it is never counted twice. If he leaves the crew or is removed the adjustment is gone from his app.

## Quests give rank LP, "where am I weakest" screen (OUR DESIGN, v1.36)
- **Quests no longer give drachmas.** Claiming a daily quest gives **5 rank LP** and the weekly quest **20 LP** (`reward` in `src/data/quests.json`, the same numbers as `PARTS.QUEST_*` in `src/core/bonus.mjs`, a test keeps them equal). The LP counts for 28 days after you claim, up to 100 in total, and shows as the "Quests" row in the bonus card. Old claims from the last 28 days count too. Achievements and streak milestones still give drachmas.
- **"Where am I weakest and what do I need?"** on the rank path now opens its own screen (`#/weakest`): the ten main muscle groups from the weakest (not rated yet first), each with its tier and rating, the exercise to push and the load or time for its next step; tap one for the full "what do I need" sheet. Below it, the bonus parts you are not full on, biggest gap first, with a hint for each (days, streak, volume, groups skipped this week, balance, weekly goal, quests).

## Zip the mascot (v1.37)
Zip is a small pixel-alien mascot made by Elia in the Quill repo (`packages/zip`). The two files are copied unchanged into `src/vendor/zip/`; `src/ui/mascot.js` mounts him. He floats at the start-side bottom corner (right in Hebrew) above the tab bar, **only on the Profile screen**, with the jetpack, and is hidden on every other screen. Display only: he is not wired to app events. His speech lines are the built-in Hebrew and English ones. `--zip-z: 30` keeps him under sheets and toasts. To change corner, accessory or colours edit `src/ui/mascot.js` (`position.side`, `accessory`, `palette: { G: '#ff7a00' }`).

**v1.38:** Zip now carries dumbbells as well as the jetpack (`accessory: 'jetpack+dumbbells'` in `src/ui/mascot.js`). The new accessory was added to Zip in the Quill repo (branch `zip-dumbbells`, jetpack stays the default there) and `src/vendor/zip/zip.js` was copied from it. Other accessories: `'jetpack'`, `'pen'`, `'dumbbells'`, `'none'`.

**v1.39:** Zip no longer hops or spins. In the `'fit'` style he curls one dumbbell at a time, squats with a barbell across his shoulders and drops for push-ups, every so often and when tapped. The weight plates are big and bright red so they read on the dark background. This lives in Zip itself (Quill repo, branch `zip-dumbbells`: style `'fit'`, new moods and moves; `'classic'` stays the default there) and the app copy in `src/vendor/zip/` was updated from it.

**v1.39.1:** Zip has no jetpack any more (`accessory: 'dumbbells'`), so the tanks do not get in the way of the gym moves.

## v1.40.1: huge typed numbers no longer freeze the app
- A weight like 9,999,999 kg made the plate calculator build a table of millions of entries; the open workout is saved, so the app froze on every start.
- Fix (OUR DESIGN): typed weight is limited to 0-1500 kg and reps to 0-20000 (inputs also stop at 7 / 5 characters); out-of-range values are stored as empty. Saved drafts and history are healed on load (absurd numbers become empty). The plate calculator returns nothing above 2000 kg.
**v1.40:** Habit Coach link (Settings > Habit Coach). OUR DESIGN: after every posted workout (and when the app opens) a short summary goes to the `link_snapshots` table in the crew's Supabase project, where Habit Coach (Elia's habit app) reads it with a code you paste once. Shared: level, XP, rank, streak, workout counts, last workout, recent all-time records (60 days, up to 10), weekly volume (12 weeks), workouts per week (8 weeks), muscle-group ratings, and the best-per-workout series of your 3 most trained exercises (last 20 points). Never bodyweight, photos, notes, the crew or the list of sets. Limits on the server: 24 KB, 60 updates an hour, 500 links. Disconnect empties it. The code lives only on the phone (not in the backup); the server keeps its sha256. Built in `src/core/link.mjs` (pure, tested) and `src/ui/link-state.js`; SQL in `supabase/migrations/008_link.sql`.

## v1.40.2: the fix takes over by itself (one-time)
- The v1.40.1 fix could not reach a phone whose old version froze at start: the new service worker waited for the "new version ready" toast, which never appeared. For this one release the worker activates immediately (`RESCUE` in `sw.js`); remove it next release so updates ask first again (OUR DESIGN).

## v1.40.3: faster takeover
- The rescue worker (`RESCUE` in `sw.js`) now takes over at once and fills its cache afterwards, so a frozen old app cannot be killed halfway through a long install. Until the cache is full, files come from the network. Remove `RESCUE` in the next release (OUR DESIGN).

## v1.40.4: back to asking before an update; a crashing screen no longer leaves a black page
- `RESCUE` in `sw.js` is off again: a new version waits and the "new version ready" toast asks first.
- If a screen throws while it is drawn, the app shows a short message with "Back to Profile" and "Export backup" instead of a black page (OUR DESIGN). Strings: `crash.*`.

## v1.40.5: security headers
- `vercel.json` sends a Content-Security-Policy (scripts only from this site, connections only to this site and the Supabase project, no framing), X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy, HSTS and COOP. The offline page's inline script moved to `offline.js` (added to the precache list) so inline scripts can stay forbidden. If the app ever talks to a new outside host, add it to `connect-src` (OUR DESIGN).
- Server side (Supabase, applied separately): `save_push` only accepts endpoints of real push services (Apple, Google, Mozilla, Microsoft), so the `notify` function can never be pointed at another address.

## v1.41.0: bigger crews, safer invite codes, calmer server load, Apple-style craft
- **Crew size:** up to 20 people (was 8). Joining takes a per-crew lock on the server, so two people joining at once cannot both pass the size check (`supabase/migrations/010_bigger_crews_longer_codes.sql`).
- **Invite codes:** new crews and regenerated codes have 8 characters (about 10^12 combinations instead of 10^9), so guessing a code is much harder. Old 6-character codes keep working until the leader presses "new code".
- **Server load:** the crew watcher asks the server every 50-70 s with a random spread instead of exactly every 60 s, so many phones never hit the server in the same second.
- **Security review (whole app):** the content-security-policy only allows this site and the crew server; no user text is put into the page as HTML (the one `innerHTML` with a label now escapes it); push notifications can only open in-app routes (`#/...`); the database tables are closed and every function checks the member's token; backups are checked (format, size, checksum) and absurd numbers are healed on load. Supabase's own advisor lists only intended items (token-gated functions are meant to be public, closed tables have no policy on purpose); the `agenda_*`, `hc_*` and `pg_net` items belong to other apps on the same project and were left alone.
- **Apple-style craft (from the apple-design guide):** chips, segmented buttons and tabs dim the moment they are pressed (no shrinking: a smaller button can drop a tap at its edge, and it made the UI tests flaky); the translucent tab bar becomes solid for "reduce transparency" and "increase contrast".
- Not done on purpose: swipe-to-dismiss sheets with springs (a bigger rebuild of every sheet).
- **Header removed:** `Cross-Origin-Opener-Policy: same-origin` is no longer sent. With it the UI tests failed at random (screens did not draw, 5-8 checks per run on an unchanged v1.40.5; without it every run passed). This app opens no pop-ups it needs to control, and `frame-ancestors 'none'` plus `X-Frame-Options` already stop other sites from embedding it, so the header added little.
- **Start-up never ends on a black page:** if a first request fails (bad network, a busy server) the app tries again up to 4 times; if it still fails it shows a short message and a "Try again" button. Before, one failed request during start-up left the page empty with no way out (OUR DESIGN, `start()` in `src/main.js`).
- **Start-up guard (`boot-guard.js`):** a UI test run sometimes ended on an empty page because the app's own script had not loaded at all (the retry above cannot help then). A tiny separate script now reloads the page once after 8 s without a start, and after 16 s shows a message with a "Try again" button (OUR DESIGN).

## v1.42.0: Apple-style floating island, rounder controls, fluid sheets, accessibility modes
Following the apple-design guide (OUR DESIGN, after Apple's WWDC talks; no Apple code or assets).
- **Floating island:** the tab bar is a glass capsule that hovers above the bottom edge (`--island-gap`), content scrolls under it; a bright top edge and a soft shadow make it read as a layer. The active tab sits on a pill. Everything that floats (toasts, rest timer, Zip, page bottom padding) clears it through `--tabbar-space`.
- **Rounder:** radii grew (10 / 16 / 22 / 30). Buttons, chips, segmented controls, search boxes, the rest timer and +/- buttons are capsules or circles.
- **Sheets:** come up from the bottom edge and leave the same way (iOS curve, no bounce). Drag the grabber or title row down to close: it follows the finger 1:1, resists when pulled up (rubber band), and on release uses the finger's speed over the last 100 ms (Apple's projection, rate 0.99) to decide and to continue the motion. A slow drag that stops snaps back. A closing sheet drops its ids and its dialog role at once.
- **Modal for real:** while a sheet is open, the page, the tab bar and the rest timer are inert (they were reachable before); a lock screen keeps them locked.
- **Accessibility modes:** "Increase contrast" gives stronger lines, brighter secondary text, a solid island and a filled active tab; "Reduce transparency" gives solid chrome; "Reduce motion" (system or in-app) closes sheets without a slide; the focus ring is thicker.
- Not done: text that grows with the iPhone text-size setting (most sizes are fixed pixels; switching them all is a large change).

## v1.43.0: stronger glass (Liquid-Glass-like)
- Every floating layer (island, sheets, toasts, rest timer) uses one glass recipe: a very translucent tint, strong blur and saturation, a bright rim on top and a faint one below, a sheen across the upper half and a deep shadow. Sheets are thicker glass (more opaque) because they are bigger and carry text. The active tab is a small lens. Content cards stay solid (glass is for the floating layer, not content).
- Soft colour fields sit behind the app (a fixed layer), because glass only reads as glass when colour moves under it. The dim behind a sheet is lighter so the glass shows what is behind.
- "Reduce transparency" and "Increase contrast" turn all of it solid (and drop the colour fields for contrast). OUR DESIGN, after Apple's WWDC 2025 material; no Apple code or assets.

## v1.44.0: Bayesian cable curl; the exercise-request inbox
- **New exercise:** Bayesian cable curl (extra library, no photo yet): cable from a low pulley behind you, one arm, curl from the stretch. Ranked on the cable-curl family with R 45 for one arm (about 0.43 of a two-handed cable curl; our estimate, tunable). You type the stack weight of one arm. Search finds it as "בייסיאן" / "bayesian" too.
- **Request inbox:** a request typed in the app is sent to a closed table on the server (`exercise_requests`, migration 011) instead of only waiting for WhatsApp. Claude goes through it when Elia asks (steps in `docs/REQUESTS.md`), adds the exercises and marks each one; the app shows "sent", "added to the library ✓" or "not added" with a short reason. A request that cannot be sent stays on the phone and goes out next time. Limits: 10 a day per phone, 300 a day overall, https links only (at most 5). The phone is known only by a random code (its sha256 on the server). WhatsApp/copy stays as another way. OUR DESIGN.
- **Start-up guard fixed:** it allowed one automatic reload per minute and never reset, so a second empty start within a minute got no retry. Now it reloads after 9 s (the app's own retries take about 3 s, so the two never collide), up to 3 times in a row, and resets as soon as the app starts; the message with "Try again" comes after 20 s.

## v1.45.0: benchmark workouts (WODs): the Girls and Hero workouts
- **29 workouts** (`src/data/wods.json`): 21 "Girls" (Angie, Barbara, Chelsea, Cindy, Diane, Elizabeth, Fran, Grace, Helen, Isabel, Jackie, Karen, Linda, Mary, Nancy, Annie, Eva, Kelly, Lynne, Nicole, Amanda) and 8 Hero workouts (Murph, DT, JT, Michael, Nate, Randy, The Seven, Ryan). These are well-known public workouts; the loads are converted to kg (e.g. Fran 43/29 kg) and all text is our own. Hero workouts carry a short note of remembrance.
- **Info button** on every workout: what you do (format explained), the movements with reps and loads for men/women (links to the exercise), the scaled version (about 65 % of the loads, rounded to 2.5 kg, plus swaps for hard movements), and how to score.
- **WOD mode** (`#/wod/<id>`): RX or scaled, a 3-second count-in, AMRAP count-down, for-time stopwatch, EMOM minute counter with a beep each minute, a round counter, pause/resume. The clock lives on timestamps, so it is right after the phone locks or the app reloads (a broken or 2-day-old saved clock is dropped). The screen stays awake. Score: time, rounds + reps, or total reps, checked for sane values (`src/core/wods.mjs`).
- **Results** are saved as a workout with no sets and a `wod` field: they count for training days, streaks, weekly goal and milestones, show in the history (with delete), and keep a personal best per workout and level. They never change strength ratings (reps for time are not sets near failure).
- **Rank:** a new bonus part: 5 LP for each WOD in the last 28 days and 5 more for a personal best, at most 40 (`MAX_BONUS` 339 -> 379).
- **18 new exercises** in the extra library (no photos yet, unranked): air squat, thruster, wall ball, kettlebell swing, box jump, burpee, double-under, run, handstand push-up, pistol, ring dip, squat clean, clean and jerk, squat snatch, power snatch, muscle-up, knees-to-elbows, push jerk.
- **Checks:** an accessibility sweep of 30 screens in both languages (names for every control, labels for every input, alt text, one h1, a main landmark, lang/dir, unique ids) found one problem, fixed: rank emblems reused the gradient id "GG"; each emblem now has its own. Security: workout text is static and shown as text only; notes are cut to 500 characters; scores are range-checked.

## v1.46.0: benchmark workouts in "plan my week"
- A day in the weekly plan can hold a benchmark workout (WOD): the day sheet has a "Benchmark workout" section with the 29 workouts (folded, so the sheet stays short). It sits next to strength workouts and activities (up to 4 items a day; rest still replaces everything).
- On the Today screen a planned WOD shows with a Start button that opens its timer; once you saved a result for it that day it says "done today" (you can still do it again).
- Friends in the crew see it like an activity: only the workout's name. Schedule entries are checked: a WOD entry must have a valid id (`[a-z0-9-]`, at most 30) or it is dropped.
- WOD results now carry the same day key as other workouts (`dateKey`), so calendars and "done today" read them the same way.

## v1.47.0: zoom, privacy page, faster first visit, server hardening
- **Zoom:** two-finger pinch zoom is back on (an accessibility requirement); double-tap zoom stays off. See "Zoom" above.
- **Privacy page** (`#/privacy`, from Settings and the crew screen): what stays on the phone, what reaches the server and when, who can see it, how long it is kept and how to have it deleted. It follows what the database really stores; update it when the server starts keeping something new.
- **Faster first visit:** `index.html` preloads every start-up module and the start-up data files, so they download together instead of one after another (slow 4G, compressed like Vercel: first screen 5.3 s -> 4.6 s). `npm run stamp` rebuilds the list; a test fails when it is stale.
- **Link previews:** a shared link shows a title, a description and a preview image (`assets/og/og-image.png`, made by `scripts/make-og.mjs`).
- Server side (Supabase, migration `012_hardening.sql`):
  - per-member limits per minute on the calls a phone repeats: feed 60, crew view 60, plan details 60, stats 20, plan 20 (normal use is about 9 feed calls a minute and stats at most every 30 s); above the limit the server answers `too_fast`;
  - shared numbers must be believable: rating 0-3000 (the rating has no maximum by design, so this cap is generous), level up to 1000, streak up to 3660 days, weekly volume up to 500,000 kg, monthly workouts up to 93, workouts up to 50,000; a number outside its range is dropped;
  - invite codes come from a cryptographic random source;
  - the old versions of the leader functions, which the app no longer calls, are closed.
- The Supabase project `demigod` also holds the tables of two other apps (prefixes `hc_` and `agenda_`); their functions were reviewed and are protected by their own secrets.

## v1.47.1: privacy contact
- The privacy page shows where to send privacy requests (see, correct or delete your data): an email link under "Your rights".

## v1.48 (in progress, branch only): accounts
Plan: `docs/superpowers/plans/2026-11-22-accounts.md`; spec: `docs/superpowers/specs/2026-11-22-redesign-accounts-design.md`. Not released: it ships on launch day together with the redesign.
- **Sign-in:** Google only (Supabase Auth, PKCE over plain fetch, no SDK: `src/core/pkce.mjs`, `src/ui/auth.js`). Email login is left out: Supabase's built-in mail only reaches the project's team. The session lives in IndexedDB (kv `session`); offline the stored session is used as it is.
- **Consent:** an unticked box under the Google button; ticking it records the time and `PRIVACY_VERSION` ('2026-12'), sent with the first upload (`user_data.consent_at/consent_version`).
- **Sync:** one row per user (`public.user_data`, RLS: only your own row) holding the same snapshot as the old backup file plus the crew spot and the person's settings. After the branch review (migration 014): the server counts every write (`version`, its own clock); the app writes "only if the version is still N", so a lost race reruns; when this phone and another both changed, the two are **merged** (never one overwriting the other); "changed" means the snapshot hashes differently (keys sorted, as jsonb re-sorts them); a pull or merge is applied only if nothing changed meanwhile and never during a workout; the app keeps the snapshot under 7 MB (the server allows 8 MB of jsonb text). A lost session never locks the app: it keeps working and shows a "sign in again" banner. Signing out saves first and signs out this phone only.
- **First run:** one question per screen (`src/core/onboarding-flow.mjs`). On an iPhone in Safari the install screen comes first (an installed iPhone app does not share storage with Safari). A phone that already has data moves it to the account first; a new phone pulls the account.
- **Rest alarm:** the in-app alert is a full-screen flash with the next set, the sound twice and a long vibration. When the phone is locked, the server sends a push: the phone writes `public.rest_alarms`, `pg_cron` runs `app_private.fire_rest_alarms()` every 5 s, and the edge function `rest-push` sends it (secret header, like `notify`). Sound, vibration and push each have a switch.
- **Removed:** backup export/import/reminder, the storage section, the reset (replaced by "Delete account and all data": `public.delete_my_account()`, which deletes only the caller and cascades to the account tables; then the phone is wiped). "Download all my data" keeps the file export.
- **Server (migration 013, additive):** dry-run in a rolled-back transaction (own row only, B sees 0 of A's rows and updates 0, far alarm rejected, delete removes only the caller, anon has no access), then applied. Nothing v1.47.1 uses was changed.
- **Launch-day checklist:** Supabase Auth Site URL `https://eliot-three.vercel.app` and redirect URLs (production, preview, localhost); Google provider on; cron job `demigod-rest-alarms` running; order: lock screen → deploy → check → unlock.

## v1.48 (in progress, branch only): the redesign
Plan: `docs/superpowers/plans/2026-11-23-redesign.md`; spec: `docs/superpowers/specs/2026-11-22-redesign-accounts-design.md` (artboards E5 dark, E6 marble). Ships on launch day with accounts.
- **Two colour themes** from one palette module (`src/core/themes.mjs`): dark (black, gold, silver) and marble (light stone, bronze accent). Settings → "Colour theme". A colour bought in the shop still replaces the accent. Every text pair is checked for WCAG AA contrast in the unit tests, and the UI tests read every screen in both themes. The old accent switch (`accentMode`) is gone; settings move to version 3.
- **The crest:** a laurel wreath of 36 leaves, an enamel shield whose rim is the tier colour, a two-tone bolt, and the division as diamonds above it (III = three). Greek God has a crown of three bolts; unranked has a grey dashed rim.
- **Tab bar:** a floating glass bar with five icon tabs: Today, Workouts, Progress, Crew, Profile.
- **Today:** level ring, streak, drachmas and a bell (crew messages, a make-up workout, today's planned activities); the crest with its tier and a thin bar; the seven days of the week; the next workout (name, exercises, about how long); "Start workout" and the quests trophy.
- **Workouts:** four tiles (WODs, the week plan, plans, exercises), one line per saved workout, and a "+" for new / from a template / new folder.
- **Progress:** three tabs. Rank: a pyramid of the ten tiers with you on your step, and your exercises (five, then "+N more"). Body: the muscle map and the groups. Numbers: this week's tiles and the chart. The consistency bonus moved to the rank path screen.
- **Crew:** chat first. The top three are a strip under the name; tap it for a podium and the whole board. Statuses are behind the ⚡ next to the message box.
- **Profile:** your initial in an XP ring, three tiles (achievements, shop, calendar) and "Edit profile" (with the body-weight history). The language switch is in Settings.
- **Live workout (focus mode):** one exercise is open at a time; finished ones fold to one row and the next opens. Three columns (set, weight, reps): the last time's numbers are the placeholders. The feedback line shows for a moment after ✓, then a small trophy stays on a record. On top: a big clock, a 3 px progress bar, "Finish" and ⋯ (name and notes).
- **Result:** the change in your rating, big, then the records.
- **Removed:** "My role model" (the screen, its card on Today, its line on the player card and the quote on the result screen; a model saved on an old phone stays in its data, unused) and Zip the mascot.
- **After the review (small fixes):** data that comes down from the account is checked before it replaces the phone's; an older app never writes over data a newer app saved last (it says so and waits); one token refresh at a time (refresh tokens are single-use); leaving the crew comes before deleting the account; the rest reminder goes to the phone you train on, is withdrawn when the app is on screen at the end, and is never set in the past; iPads are recognised; the reminder function compares its secret in constant time; the signed-in role keeps only the rights it uses (migration 015). A role model saved by the old app is cleared from the phone and no longer synced.
- **Crews for everyone (migration 016):** anyone can open a crew (limits: 30 new crews an hour, 2000 in all). The leader keeps rename, new code, remove a member and hand over the lead; changing a member's rating, prizes, suspension (which locked the whole app) and reading a member's history (018) are gone, in the app and on the server. Existing adjustments and suspensions were cleared.
- **Morning reminder (migration 017):** every morning at the time you choose (Settings, 08:00 by default) a notification with what you planned for today, e.g. "Today: Legs. Let's go!"; a rest day says rest, an unplanned day nudges you to plan. The phone writes the seven messages (one per weekday, in the app's language) with the time and its time zone next to its push address; the server sends today's once, within the hour after the chosen time.
- **Settings:** one line per row; credits behind a row; Habit Coach removed (a linked phone empties its summary on the server once).
- **Safety after the three simulations (migrations 020-022):** every save keeps the version it replaced (the last 3 plus one per day for 7 days); one account may hold up to 1 MB and save up to 600 times an hour; deleting the account needs a Google sign-in from the last 15 minutes (the app asks and comes back to the delete sheet) and keeps one copy for 24 hours; a security log of important actions (time, IP, browser type, never content) is kept for 30 days; a crew of one with nothing happening for 7 days is removed, and one address opens at most 3 crews a day; a push that fails is sent again (at most twice, within 3 minutes); the owner gets a morning report; a nightly backup is kept for 30 days in a private repository. What to do when something goes wrong: docs/EMERGENCY.md.
- **Rank crest made solid (26.11):** a solid metal shield (frame, bevel, enamel, soft sheen) and a glowing bolt instead of a thin outline and a hard highlight line; a wreath of full leaves on a stem. The wreath's metal follows the tier (bronze for Wood and Bronze, silver for Silver, gold from Gold to Olympian, white-gold to cyan for Greek God); no rays or wings.
- **A symbol per tier in the crest (26.11):** instead of the same bolt for every tier, each tier has its own symbol (chosen by Elia from game-icons.net, CC BY 3.0, credited in Settings and docs/LICENSES.md): Wood our target, Bronze a Spartan helmet, Silver a winged sword, Gold a laurel crown, Platinum an eagle, Diamond a winged shield, Champion a crown, Titan a crowned skull, Olympian a hydra (its cut-off left edge rounded), Greek God a temple under three bolts. Unranked keeps a dim bolt.
- **Launch day lock (v1.49.0, 26.11):** every phone shows only "Updating." and "back tomorrow morning around 09:45" (Elia: lock overnight to be safe). Nothing to tap; only the next release removes it (`LOCKED` in src/core/maintenance.mjs) and the lock screen takes that release in by itself. This release takes over at once (`ACTIVATE_NOW` in sw.js), so apps open on the old version reload into the lock. The unlock release sets both back to false. Tests serve the app unlocked unless a test asks for the lock; users always get the file as it is.
- **Unlock (v1.49.1):** `LOCKED` and `ACTIVATE_NOW` are false again; the lock screen takes this release in by itself and every phone opens on the sign-in screen (an old phone then moves its data to the account).
- **Lock text in the morning (v1.49.2, 27.11):** still locked; the screen says "back today around 09:45" instead of "tomorrow" (Elia). The unlock follows as the next release.
- **Unlock (v1.49.3):** `LOCKED` and `ACTIVATE_NOW` false again (v1.49.1 was prepared the same way but never shipped: v1.49.2 changed the lock text first).
- **Lock with a language switch (v1.49.4, 27.11):** still locked; one button switches the lock screen between Hebrew and English (Elia: someone who reads only one of them must understand it). v1.49.3 (an unlock) was never shipped.
- **Unlock (v1.49.5):** `LOCKED` and `ACTIVATE_NOW` false again; the lock screen takes it in by itself.
- **Lock until 10:30 (v1.49.6, 27.11):** still locked while the "what's new" notice and the catch-up questions are added (Elia).
- **What's new and catch-up questions (v1.50.0, the unlock, 27.11):** a "Demigod was updated" card behind the bell on Today for everyone, with a "Details" button listing what is new; the bell has a dot until the details were seen once. A phone that moved its data to the account (or got it from the account) is asked only what it never was: notifications (now also the morning reminder), then what is new; never the profile, goal or tour again. `LOCKED` and `ACTIVATE_NOW` are false again.
- **Rescue on (v1.50.1, 27.11):** a phone still on v1.47.1 did not show the "new version" toast after the launch, so `RESCUE` in sw.js is on again: the new version takes over at once (install is instant, the cache fills afterwards) and the old page reloads into it. Turn it off again in about a week.
- **Bar and passed ranks (v1.50.2, 27.11):** (1) on the iPhone home-screen app the floating bar could sit mid-screen and ride up with the scroll after the screen changed size (seen during a phone call). `core/viewport.mjs` measures how far the page frame slipped above the visible screen and moves the bar, toasts and rest bar back down by that much (`--vv-drift`); only a slip up counts, so the keyboard case is unchanged. Not reproducible off a real iPhone: confirm on Elia's phone. (2) On marble the ranks already passed had a fill the colour of the stone and no border, so they vanished; they now get a light fill and a thin frame (dark theme: the frame only).
- **Passed ranks in colour (v1.50.3, 27.11):** Elia meant the ranks already reached should carry their own tier colour like the current step (not a quiet fill). Each passed step is now filled with its tier colour and readable ink (`inkFor`), without the glow or the rating. The floating-bar fix of v1.50.2 holds on Elia's phone; he had seen the bug also without a phone call.
- **Pass after launch (v1.50.3, 27.11, Elia):** (1) passed ranks and the current one are metal bars in their tier colour (light top, darker bottom, soft shadow); passed ones carry their crest symbol (`tierGlyph` in emblem.js). (2) A WOD result stores no sets, so it never showed on the recovery map: `wodSets()` counts its movements from the workout (total reps / 10 = sets, 1..10) and recovery uses it. (3) The two inner-thigh areas (`abductors` in front, `adductor` behind) now light together for both hip machines (ALIASES), and on the rank map an area outside the rank groups is coloured by the exercises that train it (`polygonRating`; the overall rating is unchanged). (4) Shop: with an XP Shake or Drachma Boost already on there was no button and nothing said so, and Elia bought 18 shakes; a clear "Active" mark and a one-at-a-time line now stand where the button was. Open: a WOD result earns no XP/drachmas, so an active shake waits for the next workout with sets.
- **WODs earn (v1.50.4, 27.11, Elia: yes):** a WOD result is now a valid workout: 50 + 100 XP and 20 + 30 drachmas (+25 XP / +15 drachmas for a PR), the same daily limit of 2 rewarded workouts, it counts for the streak, quests and achievements, and it uses an active XP Shake / Drachma Boost. The result sheet shows what it earned. Results saved before this version keep no rewards.

## v1.51.0: WOD time cap and a progress chart per workout
- **Time cap** (for-time workouts such as Murph, Fran, Helen): before starting you may pick none, 10, 15, 20, 30, 45 or 60 minutes. The clock still counts up and shows what is left of the cap; at the cap it beeps and stops by itself, and you log the reps you finished (full rounds included). The score reads like "20 min cap · 250 reps"; a finished time always beats a capped result (`scoreValue`). The cap is kept with the saved clock (only those choices are accepted).
- **Your progress** on every workout screen: a chart per level (RX and scaled) once there are two scores (time in minutes, lower is better; rounds as a decimal, e.g. 12 rounds + 15 of a 30-rep round = 12.5; or reps), and the last 10 scores with the best marked; each row opens the result. Capped results are listed but not drawn (they are not a time). `progressSeries` in `src/core/wods.mjs` (tested).
- Charts: the value axis shows one decimal when whole numbers would repeat (a small range like 6.1 to 7 minutes).

## v1.51.1: a WOD keeps the streak
- **Elia 28.11: "after a WOD the streak still resets".** Before v1.50.4 a WOD result did not count for the streak at all, so a WOD day was a day without training for it, and a streak could break on it and stay broken. A WOD now extends the streak exactly like a regular workout (since v1.50.4, tested again here), and on every start the app repairs streaks hurt by such old results (a WOD with no rewards stored): when the live run of training days (valid workouts, WODs included, gaps of at most 3 days) contains one and is longer than the game's streak, the streak takes the run; a break is forgotten only when the run spans it (otherwise the restore offer stays). It never lowers a streak (a bought restore stays) and milestones already paid are not paid again. No XP is paid back for old WODs. OUR DESIGN. `healStreak` / `historyStreak` in `src/core/gamestate.mjs` (tested in `tests/wod-streak.test.mjs`).
- After saving a WOD the crew gets your new streak and level right away, like after a regular workout.

## v1.51.2: fixes from the security audit (28.11)
- **The audit:** the Cloudflare security-audit skill, quick profile (4 mapping agents, 5 hunters, a coverage critic, a fresh verifier per lead; every local check in a sandbox with no network; nothing sent to the live site). No critical, high or medium finding. Report kept outside the repo.
- **A made-up tier no longer breaks the crew board.** A member could send `constructor` as their tier; the colour lookup hit a built-in name and the board and profile sheets (with the leader's kick button) failed for the whole crew. Now only our ten tier ids get a colour (`tierHex` in `src/ui/crew.js`, `tierInk` accepts only `#rrggbb`), and the server keeps a tier only when it is one of them (migration 023; a stored bad tier was dropped).
- **Nobody can block new crews for everyone.** The per-address limit runs first, the shared hourly limit is 60 (was 30), and the 2000 total counts only crews in use (2+ members) or new (under 14 days). A crew of one with no chat for 14 days is removed even if its phone keeps opening it (opening is not activity; before, a script could keep empty crews forever). OUR DESIGN.
- **Nicknames lose invisible and direction characters**, so a member cannot look like another.
- **Built-in names are not ids:** the exercise lookup has no prototype, the router only opens real screens (`#/constructor` goes to Today), a backup or sync with a custom exercise id like `__proto__` or a crew seat without a proper token is refused.
- **Restoring custom-exercise photos from a backup** decodes the stored image directly (the site's security policy blocks `fetch` of `data:` addresses, so photos could fail to come back).
- **The site serves only the app:** `docs/`, `scripts/`, `tests/`, `supabase/` and `video-knowledge/` stay in the repo (`.vercelignore`).
- **Left for Elia to check** (they depend on settings outside the code): the exercise-request inbox read by Claude with full database access, push messages after sign-out, and invite-code guessing with old 6-character codes.

## v1.52.0: a friend's list (warm-ups in plans, shop, morning text, updates)
- **Warm-up sets in a saved workout.** Each exercise has "warm-up sets" (0-4). Empty weight = automatic share of the working weight (1 set: 50 %; 2: 40/70 %; 3: 40/60/80 %; 4: 30/50/70/85 %), rounded to 2.5 kg; reps 10/6/3 by share; both can be edited. They come first when the workout starts and never count for ranks. Working sets now follow last time's working sets only (a warm-up done last time no longer sets the first working weight). OUR DESIGN. `setWarmupCount` / `updateWarmup` / `warmupWeight` in `src/core/routines.mjs` (tested).
- **Two rest sounds, 300 drachmas each:** Apollo's Lyre (a plucked arpeggio) and Spartan Horn (a deep double call), synthesised like the others.
- **Two new shop kinds** (Elia chose them): **rank-up celebration** (confetti 100, sparkles 150, fireworks 200, thunder of Zeus 300, rare Ascent to Olympus 1000) and **streak flame** (blue 100, Greek fire 150, violet 200, ice 300, rare phoenix 1000, a living flame that shifts colour). CSS only; reduced motion turns the movement off. Each celebration has a preview on your current rank. OUR DESIGN.
- **Your own morning reminder.** Settings > Morning reminder > Edit the message: a title and a text for a training day, a rest day and a day with nothing planned; `{workout}` / `{אימון}` becomes today's plan; empty keeps the app's text; a live preview and a "back to the app's text" button. Synced with the account (`morningCustom`). OUR DESIGN.
- **"A new update is available".** The app looks for a new version every 30 minutes while it is open, when the internet comes back and when you return to it; the new version is downloaded whole in the background, then a notice and a card behind the bell say so, and "update now" installs it at once, even with no internet. Installing needs the download first: there is no way to get new code with no connection at all. Old pages (before v1.52) never answer the new worker's "which version are you?", so for them it takes over by itself, as before (replaces the blanket RESCUE of v1.50.1). OUR DESIGN.

## v1.53.0: "How do you identify?"
- **The strength-curve question became "How do you identify?"** (a friend's request, Elia chose the details): man, woman or prefer not to say, in onboarding and in Edit profile. Man and woman pick the men's or women's rank calibration as before; "prefer not to say" is calculated like a man. The profile keeps `sex` ('m'/'f', what the calculation reads) and a new `identity` ('m'/'f'/'x'); older profiles without it read their `sex`.
- **Woman: the Hebrew speaks in the feminine.** `src/data/i18n/he-f.json` holds the feminine form of every Hebrew text that addresses you (96 texts: buttons such as "התחילי אימון", "את כאן", errors, hints, the privacy policy's "you"). Texts with no override are shared. English does not change.
- **Prefer not to say: a fixed, balanced mix.** Half of those texts are shown in the feminine and half in the masculine. Which half is fixed by a hash of each text's key, so the same button always reads the same way (Elia chose "alternating, fixed"). OUR DESIGN. `setGender` in `src/core/i18n.mjs` (tested in `tests/gender.test.mjs`).

## v1.54.0: the rank is strength + activity points + a small bonus
- **Elia chose "a mix of everything" (01.12).** Strength (your best sets) stays the base of the overall rank. On top of it come two kinds of points (`src/core/bonus.mjs`, `src/core/consistency.mjs`). OUR DESIGN.
- **Activity points, up to 100, permanent:** 2 points for each day with a valid workout (a WOD counts; a second workout the same day adds nothing) and 1 more for each all-time personal record set that day, at most 2 a day. They never fade. They replace the workout milestones (25 / 50 / 100 / 200 workouts).
- **The parts that fade, at most 50 together (they were 379 in v1.53, almost four tiers):** training days in the last 4 weeks 0.5 each up to 7; streak 1 per full week up to 7; weekly volume 0.2 per 1% more up to 6; muscle groups trained this week 0.4 each up to 4; balance up to 2; weekly goal 1 per week reached up to 5; quests 1 LP per daily quest and 4 per weekly quest up to 13 (`reward` in `src/data/quests.json`); WODs 2 each and 1 more for a personal best up to 6.
- **Maximum on top of strength: 150 points, about one and a half tiers.** Example (the app's own code, made-up lifters): one month at 3 workouts a week used to add about 231 points and now adds about 60 (24 of them activity points that stay); half a year at 4 a week adds about 140 instead of 287. Activity points fill up after about 50 training days with no records, sooner with records.
- **Your rank can drop when you update.** Whoever had a large bonus will see a lower overall rating after the update. Nothing else is lost: drachmas, XP, levels, items and achievements stay. The highest rank ever reached (for achievements) stays.
- **Users are told** (Elia 02.12: "without too many details"): the "What's new" card behind the bell (`NEWS_ID` 1.54) says the bonus on the rank is counted differently and the rank may be a little lower; its details list three short lines (strength is the main thing again, permanent activity points, the rest of the bonus is smaller and fades) on top of the earlier news. No numbers or formulas.

## Server: the job log keeps 3 days (migration 024)
- **The server's scheduled jobs write one log line per run, and nothing deleted them.** The rest-alert job runs every 5 seconds, so by 01.12 the log was 33 MB of the 51 MB database and would have filled the free 500 MB in about 5 months. A nightly job (`demigod-cron-log-cleanup`, 02:53 UTC) now keeps only the last 3 days of that log. Only log lines go; no user, crew or app data is touched. OUR DESIGN.

## v1.54.4: the rank bonus goes up to 400
- **Elia dropped about 8 divisions after v1.54.0** while his crew stayed where they were (a member's leaderboard rating only changes when that member opens the app, so the others would have dropped later). Elia chose (02.12) **at most 400 on top of strength**: the permanent activity points stay at up to 100, and the parts that fade are now **at most 300** (they were 50 in v1.54.0 and 379 before). OUR DESIGN.
- Parts: training days 3 each up to 42; streak 6 per full week up to 42; weekly volume 1.2 per 1% more up to 36; groups trained this week 2.4 each up to 24; balance up to 12; weekly goal 6 per week up to 30; quests 6 LP daily and 24 weekly up to 78; WODs 12 each and 6 more for a personal best up to 36.
- Example (made-up lifters): 2 weeks at 3 a week gives about 194 (191 before v1.54, 52 in v1.54.0); a month at 3 a week about 260 (226 before). So ranks are back about where they were, a little higher for those who train often.
- The "What's new" card was rewritten (`NEWS_ID` 1.54.4): ranks are back about where they were, and the activity points stay for good.

## Share a workout, and a truer workout length (Elia, 03.12)
- **Share (OUR DESIGN):** a saved workout and every plan day have a "Share workout" button. It makes a picture in the player-card style (workout name, length, each exercise with sets × reps and its weight, your rank colour, your name) and the same list as plain text. The phone's share sheet gets both; on a phone without one the text is copied and the picture saved.
- **Workout length (OUR DESIGN, `src/core/estimate.mjs`):** for each exercise 90 s to get to it and set it up, plus waiting for shared kit by how busy your gym is (Settings: quiet 0, normal 60 s, busy 180 s for machines, cables and bars; half for dumbbells; none for bodyweight), plus each warm-up set 45 s and 60 s rest, plus each working set about 3 s a rep (at least 20 s; timed exercises their own time), plus the rest between sets. Rounded to 5 minutes, never under 10. Before, it was a flat 2.5 minutes a set.
- **It learns from you:** after 3 finished workouts the estimate is multiplied by how long your own workouts really took compared to it (median of the last 8, kept between ×0.7 and ×1.6). WODs and workouts under 10 minutes or over 4 hours (a forgotten "finish") are left out.

## Accent colour by rank (design thread, 01.12)
- **OUR DESIGN.** Settings → Look → "Accent colour": **Fixed** (default, as before: the theme's gold or bronze, or a colour bought in the shop) or **By rank** (the colour of your current overall tier, the same one Today's crest shows).
- **Order:** "By rank" wins over a shop colour while it is on; before your first overall rank it falls back to the shop colour or the theme's. Greek God uses the cyan end of its gradient.
- The colour is made readable in each theme (dark / marble) the same way as every other accent, and the choice syncs between devices like the theme.

## What's new shows the latest update (Elia, 06.12)
- **OUR DESIGN.** Every release has its own entry in `src/data/news.json` (newest first, `v` = the app version, the same number of Hebrew and English lines). The card behind the bell shows the newest entry; "All updates" lists every entry under its version. The bell has a dot until the newest entry was seen (opening the bell counts). A unit test fails when the newest entry is not the app's own version, so no release ships without its notes.
- **An update that is downloaded but not installed shows what is in it.** The page asks the waiting new version (`NEWS?` message to its service worker), which answers from its own cache, so it works offline too. A waiting version older than v1.56 does not answer; then the card only says that an update is ready, as before.
## Feel: smooth and solid (design thread, 07.12)
- **OUR DESIGN.** Elia: the app felt held up by "a few paper pages"; he wants the smooth, warm feel of Apple's apps.
- **Back keeps your place:** every screen remembers how far you scrolled. Going back (the back link or the phone's back) lands on the same spot; a new screen opens at the top; a screen drawn again in place (an update, a sync) does not jump.
- **Screens move:** going deeper slides the new screen in from the reading side, going back from the other side, another tab fades in (about a quarter of a second, only movement and fade). "Reduce motion" stops all of it.
- **Every tap answers:** iPhone shows a pressed look only when the page listens for touches, so the app now does; anything pressable without its own pressed look dims for a moment.
- **Small Apple-like touches (part 2):** the big title of a screen folds into a small glass bar at the top once you scroll past it; a swipe from the edge you read from pulls the screen across and goes back past a third of the width (a shorter swipe springs back); the streak and drachmas on Today count to their new value instead of jumping; finishing a set gives the phone a light tap (a double one for a record and on rank-up). The tap works on Android and on iPhone with iOS 18 or newer; elsewhere nothing happens. Pull-to-refresh was left out: the app has nothing that needs a manual refresh.

## A third colour theme: Midnight (design thread, 07.12)
- **OUR DESIGN.** Settings → Look → Colour theme: Dark, **Midnight**, Marble. Midnight is a deep night-blue instead of black (softer on the eyes), with a sky-blue accent, a blue light from the top, and cards that shade gently from top to bottom with rounder corners.
- Elia asked for a theme in the spirit of an app he likes. Only general inspiration was taken (colour, how airy it is, the feel of the cards); no name, logo, icons, pictures, fonts or screen layouts.
- Every text colour reads on it (WCAG AA, the same unit test as the other themes); a shop colour or "accent by rank" replaces the blue like in the other themes.

## Security round 2026-12-08: an unknown saved language
- **A saved language the app does not have is ignored** (`migrateSettings` in `src/core/settings.mjs`, start-up in `src/main.js`): the app uses the phone's language instead. Before this, a value such as "fr" (for example from an edited backup) stopped the app from opening on every start, and "Try again" could not help. OUR DESIGN.

## Security round 2026-12-08: a limit on joining a crew
- **Joining a crew is limited** (migration `026_join_limit.sql`): at most 10 joins an hour from one internet address, and at most 30 joins of one crew an hour from everyone together. Before this, someone who knew a crew's code could join, post, leave and join again with a new key without end, which reset every per-member limit (200 chat messages, each a push to the crew, in under a second on the test copy). A real crew holds at most 20, so normal use never reaches it; the app shows "Slow down a little." OUR DESIGN.

## Shared phone: a new account starts clean (security, 09.12)
- **OUR DESIGN.** When a different Google account signs in on a phone, the app wipes the previous account's data from the phone (it is already saved in that account) and then reloads at once. Before, the wipe happened but the open screens kept the previous person's name, history and crew in memory, so the new person saw them and the app skipped the first-time questions.

## A crew always has one leader (security, 09.12)
- **OUR DESIGN.** Handing the lead to someone else now locks the leader's place for that moment and checks again that the caller is still the leader. Before, two handovers sent at the same instant to two different members both went through and the crew had two leaders. Nothing changes for normal use (migration 027).

## No look-alike names in a crew (security, 09.12)
- **OUR DESIGN.** A new member can no longer take a name that only looks like a crew-mate's: a Cyrillic or Greek letter in place of a Latin one, an invisible mark, accents or Hebrew points, or I/1/0 in place of l/o. Such a name gets "name taken", like an exact copy. Before, "Yоssi" (Cyrillic о) could join next to the real Yossi and post under his name. Names already in a crew are not changed (migration 028).

## Security round 2026-12-07: attacker team findings
- **A broken workout in a backup file or an account snapshot is refused** (`validData` in `src/core/backup.mjs`): a workout's `entries` and each entry's `sets` must be lists of objects. Before this, a crafted file could save a workout that stopped the app from opening on every start. OUR DESIGN.
- **A broken workout already saved still opens** (`migrateWorkout` in `src/core/draft.mjs`): entries or sets that are not lists become empty lists, and items that are not objects are dropped. OUR DESIGN.
- **Limits by internet address** (migration `025_limits_by_address.sql`): exercise requests are limited to 10 a day per address as well as per device (the device id is chosen by the phone, so a script could use a new one each time and fill the server-wide 300 a day). Creating a crew without an address shares one bucket of 20 a day instead of skipping the limit. OUR DESIGN.

## The monthly return limit holds (security, 10.12)
- **OUR DESIGN.** "2 returns a month" is now checked one call at a time for each member. Before, several calls sent at the same instant all passed the check and one member could save up to 6 returns in a month. Normal use does not change (migration 029).

## One chat message cannot break the chat (security, 10.12)
- **OUR DESIGN.** A crew message that cannot wrap (for example a long chain of joined emoji) now stays inside its own bubble. Before, it stretched the chat to about eight screens wide, so every other member's messages were pushed off the screen for everyone in the crew.

## A broken day in the cloud cannot lock the app (security, 10.12)
- **OUR DESIGN.** A saved copy from the cloud (or a backup file) is now refused when a workout's or weight entry's day is not plain "YYYY-MM-DD" text. Before, a copy whose day was a list passed the check, the streak math then failed at every start and the app showed "Couldn't open the app" for good on every phone that pulled it. The app itself always writes days as "YYYY-MM-DD", so real data is not affected.

## Workout screen and motion, from the design round (design thread, 10.12)
- **OUR DESIGN.** After trying the demo design round, Elia chose to bring only the workout screen and the motion to the app first; he then picked the items below from the rest of the round, one by one.
- **Workout screen:** during a workout the rest timer takes the tab bar's place instead of stacking on it; under each open set a "Last time 100 × 5" chip fills the set with one tap; finishing a set makes the tick spring in and the row glow once; a record makes the trophy bounce with a gold light over the row; tapping the rest bar opens a full-screen ring timer like the iPhone Clock (−15, skip, +15; it closes by itself when the rest ends).
- **Motion:** an iPhone-like push between screens (View Transitions on iOS 18 and newer, a short slide before that); the parts of a screen arrive one after another; rings and bars fill; a bubble glides behind the tab bar to the tab you open. Going back shows the very screen you left, at the same place, without drawing it again (only when nothing changed since, at most 5 minutes, never Today or screens with live parts). iOS "reduce motion" and the app's own setting turn all of it off.
- **Elia's picks from the rest of the round (OUR DESIGN):** dark espresso background (#100B08) with slow drifting gold, amber and bronze lights behind solid cards (no blur, so scrolling stays smooth; the lights stop during a screen change and with reduce motion); a gold workout summary whose numbers count up, with the records of the workout; a small trend line on each exercise page (up, down or flat over the recent workouts); a gold hero on Profile (no "My records" card, he said no) and a gold wallet on the Shop, whose previews paint only when they scroll into view; a solid rank-up screen; a gold opening screen while the app loads, and grey shimmering bars (skeletons) where photos, previews and crew lists are still loading instead of empty frames; one type scale and spacing (brand font for ranks and titles, 34 px screen titles, tabular numbers); rounded corners on the rank pyramid steps.
- **Left out on purpose (Elia said no):** the new Today screen, the ready beginner workout, the glowing Workouts tiles, crew card and gold halos on empty screens, the coloured pyramid look and the new tab names.
- **What's new as one paragraph (Elia 10.12, OUR DESIGN):** each update in the bell and the updates screen reads as one short paragraph instead of a numbered list.

## A crew never loses its leader (security, 11.12)
- **OUR DESIGN.** Handing over the lead, removing a member and leaving the crew now run one at a time in each crew, and each one reads the current state before it acts. Before, "make X leader" and "remove X" sent at the same instant could both go through and leave the crew with nobody who could manage it. Normal use does not change (migration 030).

## A broken game state cannot lock the app (security, 11.12)
- **OUR DESIGN.** When the saved game state (points, drachmas, streak) has the wrong shape, for example from a damaged copy in the cloud, the app now cleans it on load: numbers that are not numbers become 0, a day that is not "YYYY-MM-DD" is dropped, a list that is not a list becomes empty. The streak repair at start can no longer stop the app from opening. Before, such a copy showed "Couldn't open the app" at every start. Normal data is kept exactly as it is.

## Blank-looking characters do not make a new name (security, 11.12)
- **OUR DESIGN.** The crew's look-alike name check now also ignores characters that show as empty space (braille blank, Hangul fillers and other special spaces). Before, "יוסי" plus one such character could join next to the real יוסי and look exactly like him. Names already in a crew are not changed (migration 031).

## English is the default language (Elia, 11.12)
- **OUR DESIGN.** A new phone opens Demigod in English, whatever language the phone itself is set to. The sign-in screen (and the "Updating." screen) has the switch to Hebrew, and the choice is kept. Before, a phone set to Hebrew opened in Hebrew. People who already use the app keep the language they have: it is saved in their settings or profile.

## A new invite code or crew name only from the current leader (security, 12.12)
- **OUR DESIGN.** Changing the invite code and renaming the crew now wait their turn with handing over the lead, removing and leaving, and check the caller is still the leader. Before, a leader who left the crew and at the same instant asked for a new code could still change it after leaving. Normal use does not change (migration 032).

## A crew name is one plain line (security, 12.12)
- **OUR DESIGN.** Line breaks, invisible characters and text-direction characters are removed from crew names, on the server and again in the invite text. Before, a leader could hide a fake link line inside the crew name, and another member who tapped "Invite" sent it out under their own name. Names already stored are cleaned the same way; normal names do not change (migration 033).

## A broken plan or saved workout cannot lock Today (security, 12.12)
- **OUR DESIGN.** A copy from the cloud is refused when a plan has no days or no "done" list, or a saved workout has no exercise list. A phone that already holds such a plan or saved workout drops it when the app opens. Before, one broken plan from the cloud crashed the Today and Plans screens at every start, on every phone of the account. Normal plans and saved workouts are kept as they are.

## Two phones on one account keep everything (security, 11.12)
- **OUR DESIGN.** Elia approved the full fix on 11.12. When two phones of one account each log a workout before they sync, the merge now keeps both phones' xp and drachmas: it adds the rewards stored on each workout that only the other phone had, once. Quests claimed on either phone stay claimed.
- The app now remembers the ids of the newest 500 deleted workouts and sends them with the account data. A workout deleted on one phone is removed on the other too, it never comes back from the other phone, and it is never paid again.
- The limit of rewarded workouts a day still holds across phones: a workout past the limit adds nothing. An achievement already unlocked on this phone is not paid again.
- Accepted: shop purchases are still taken from one phone.
- Only the base reward of the other phone's workout is added, never more than the workout itself is worth (security, 12.12): an XP Shake or Drachma Boost that was active on both phones is not paid twice, a streak milestone is paid only once, and the same workout listed twice is counted once.

## Opening a link never creates a saved workout (security, 13.12)
- **OUR DESIGN.** A link to a saved workout that does not exist now shows "Workout not found" instead of creating an empty one. Only the app's own "New workout" buttons create one. Before, every tap on a link like ".../#/routine/x" added an "Untitled" workout to the list and to the account.

## A custom exercise cannot replace a library exercise (security, 13.12)
- **OUR DESIGN.** A copy from the cloud is refused when a custom exercise does not have the shape the app makes (an id starting with "custom-", text names, lists of muscles). A custom exercise never takes the place of a library exercise, and its rank curve always comes from the library exercise it "counts like". Before, a crafted copy could replace, for example, the bench press with a fake curve and give a huge rank. Custom exercises made in the app do not change.

- A streak milestone from the other phone is paid here only if this phone's own streak has reached it; otherwise this phone pays it when it gets there (gamification, 13.12).

## Room for years of workouts in the account (Elia, 13.12)
- **OUR DESIGN.** Elia approved this on 13.12. The account copy is now sent compressed, about 9 times smaller. Before, a regular workout took about 6 KB and the account stopped saving after about 140 workouts (100 with long workouts); now there is room for about 1,000. Only the copy sent to the account is compressed: the data on the phone, merging two phones and the account's limit do not change.
- Settings shows how much of the account's room is in use, and from 70% it warns that the account is almost full. When it is full, new workouts are saved only on the phone, and Settings says so (it used to blame photos).
- A phone with an older version of the app does not open a compressed copy and never replaces its own data with it; it saves again after it updates. A phone that cannot compress (iPhone before iOS 16.4) keeps sending the copy as before.

## A folder without a name cannot lock My workouts (security, 14.12)
- **OUR DESIGN.** A copy from the cloud is refused when a folder has no text name, and a phone that already holds such a folder gives it an empty name when the app opens. Sorting folders no longer fails on a missing name. Before, two such folders showed "Something went wrong" on the Workouts tab at every start, on every phone of the account. Normal folders do not change.

## A huge XP number cannot freeze the app (security, 14.12)
- **OUR DESIGN.** The level is now computed with a formula instead of one step per level, and saved XP and drachmas are kept between 0 and 1,000,000,000. Achievement drachmas brought over from the other phone are paid once per achievement and never more than the biggest achievement reward. Before, a damaged copy with a giant XP number froze the app at every start, on every phone of the account. Levels and points of normal users do not change.

## A packed account copy cannot freeze a new phone (security, 15.12)
- **OUR DESIGN.** Unpacking an account copy stops as soon as the result is more than 10% above the size the copy claims (at least 1 MB of room, never above 40 MB) and the copy is treated as unreadable. Before, a copy that claimed a tiny size but unpacked to gigabytes froze the phone at sign-in.

## A friend's workout name cannot break your plan sharing (security, 15.12)
- **OUR DESIGN.** Names are cut by whole characters (never half an emoji) and broken halves are removed, in the "add to my workouts" copy and in the plan sent to the crew. Before, a cut in the middle of an emoji made every plan save fail until the workout was renamed.

## A saved copy cannot break the Shop (security, 15.12)
- **OUR DESIGN.** Inventory from the cloud is cleaned on load: counters are whole numbers 0 to 9,999, active flags are true/false, `owned` is a list of up to 300 short unique texts and `equipped` holds a text or nothing per slot. Before, a copy with `owned: 5` made the Shop fail at every open.

## Decoys that give attackers away (security, 14.12)
- **OUR DESIGN.** Elia asked for more than one trap (after a video about decoys for AI attackers). The server now has 5 decoy functions with attractive names (admin_export_users, get_service_key, list_all_groups, admin_reset, debug_dump) that no real user or app version ever calls. Anyone who calls one is written to the security log with time, address and device, and shows up in the morning report ("מלכודות"). A fake admin key in the public file supabase/.env.example works as a second trap: if anyone uses it, that is logged as an alarm of its own. The decoys return only empty answers after a short pause and never expose anything. One address can write at most 10 lines per 10 minutes. The Supabase security advisor will now list these 5 functions as open to everyone; that is intended (migration 035).

## The morning report shows how full the biggest account is (releases thread, 14.12)
- **OUR DESIGN.** The 07:31 owner report now has one more figure: "מקום", the biggest account copy as a % of the app's sync limit (800,000 bytes, the same limit the app uses). From 70% it counts as one of the things to check, like the warning in Settings. Report only: nothing in the app or in anyone's data changes (migration 036).

## Weekly recap (ideas thread, 15.12)
- **OUR DESIGN.** Elia chose it (15.12). Profile > "Weekly recap" shows this week or last week: workouts, days trained, working sets, volume, records and time, each with the change against the week before, plus a picture to share. A week is Sunday to Saturday in Hebrew and Monday to Sunday in English (like the calendar). It only adds up what saved workouts already hold, so it never changes ranks, points, drachmas or anyone's data. While the week is still going, it is set against the SAME POINT of the week before (Sunday to today against Sunday to the same weekday), not a whole finished week, and a drop is shown in a quiet grey, not red (Elia, 15.12: a whole week made every number look "down").

## Simple mode: hide the game parts you do not want (ideas thread, 15.12)
- **OUR DESIGN.** Elia chose it (15.12) and asked that each person can pick. Settings > "Keep it simple" has a quick choice (Show all / Simple) and four switches: drachmas and the shop, daily quests, the streak, level and achievements. Hiding only changes what is drawn (Today, Profile, the workout summary): points, drachmas, quests and the streak keep counting underneath, and the rank and the workout screen always stay. Default is everything shown. The four switches are saved on this phone only and a backup can only set them to true or false.

## Seasons: a medal every 3 months (ideas thread, 15.12)
- **OUR DESIGN.** Elia chose it (15.12). Seasons are calendar quarters: Winter (Jan-Mar), Spring (Apr-Jun), Summer (Jul-Sep), Autumn (Oct-Dec). The medal depends on the days you trained in the season (a day counts once, however many workouts): Bronze 10 days, Silver 25, Gold 40 (about 1, 2 and 3 days a week). It is worked out from saved workouts each time you open Profile > Seasons (up to 12 seasons back), so nothing new is saved and nothing is paid. It is a keepsake only: it never changes rank, points or drachmas. The first idea was a medal by the highest rank reached; that needs the rank after each workout to be saved, which the app does not do today, so days trained were used instead.

## Optional stretches after a workout (ideas thread, 15.12)
- **OUR DESIGN.** Elia chose it (15.12): "whoever chooses it". Settings > "Stretching" > "Stretches after a workout", off by default. When on, the result screen after a workout shows a card with up to 3 muscle groups (the ones with the most working sets) x 2 stretches, about 3 to 6 minutes, and a guided sheet: one stretch at a time with a countdown (30 to 60 seconds; "each side" stretches split the time) that moves on by itself. The ten main muscle groups have two stretches each, with our own short texts in Hebrew and English and no photos. It is a general suggestion, not medical advice, and it never affects points, drachmas or rank.

## Progress photos and body measurements (ideas thread, 15.12)
- **OUR DESIGN.** Elia chose it (15.12). Profile > "Photos and measurements": add today's photo and/or chest, waist, hips, arm and thigh in centimetres (20 to 250), see each entry with the change against your previous entry, and a "first vs latest" photo comparison. Everything stays on THIS phone only (IndexedDB `kv` keys `body` and `bodyphoto:<id>`): it is not in the backup file, not in the account copy, and not sent anywhere, so it also does not use up the account space. "Reset" and "Delete account" clear it with everything else. Photos are shrunk to at most 1080 px (JPEG) when saved. Up to 60 entries; adding more removes the oldest. A photo of someone else or any image works; the app never reads what is in it.

## Crew weekly challenge, first version without the server (ideas thread, 15.12)
- **OUR DESIGN.** Elia chose "a weekly challenge in the crew" (15.12). This first version needs no server change: the crew leaderboard sheet gets a "Weekly challenge" card showing who lifted the most volume since Monday (the week the crew already uses), with the days left until Sunday. Only people who shared their numbers THIS week count (an old number from last week cannot win), suspended members do not, and it shows only with at least two people in the race. The measure is volume, because the crew numbers do not include training days. No prize and no winner history yet: both need the server to keep each week's result (a new table and a weekly job), which is a separate, bigger step that waits for Elia.

## An impossible bodyweight cannot freeze the Progress chart (security, 16.12)
- **OUR DESIGN.** A copy from the cloud is refused when a bodyweight entry has a weight that is not a number between 0 and 1,000 kg (or a time that is not a number), and the chart's axis never loops on a huge or odd range. Before, a weight of 1e17 made the Progress screen spin for ever.

## Crew chat has no invisible or direction characters (security, 16.12)
- **OUR DESIGN.** Chat messages lose zero-width, control and right-to-left override characters before the empty check (migration 037), like nicknames and crew names before. A message of only invisible characters is now refused as empty. Line breaks stay.

## Finished quests are collected for you (improvements thread, 16.12)
- **OUR DESIGN.** Before, a quest you finished but did not tap "collect" on disappeared at midnight with its rank points. Now, when the app opens (and when you come back to it), every quest of the last 7 days that you finished, and whose day is over (the weekly quest: whose week is over), is collected for you. The claim is stamped with the END of that day (or week), never later, so it earns no more than a tap on that day would have, and it counts for 28 days from then like any claim. A quest you already tapped keeps its own time. Today's quests still wait for your tap. This changes rank points, so it waits for Elia's approval on the demo. Quests older than 7 days are not collected backwards.

## Pause mode (improvements thread, 16.12)
- **OUR DESIGN.** Settings > "Pause mode": for sickness, a trip or exams you can pause for up to 14 days, two times in a calendar year, one at a time. While paused, the parts of your rank bonus that fade (this week's volume, muscle cover, weekly goal, quests and WODs of the last 28 days) do not fade: the paused days are cut out of the timeline those parts are worked out on, so 14 paused days leave them exactly where they were. Your strength rank and the permanent activity points never change. A workout done during a pause still counts for its day, but days inside a pause count as one day. You can end a pause early, and the days already paused stay paused. The pause days travel with your settings in the backup and the account copy, and a changed file cannot add days (at most 14 per pause and 2 per year are kept). It changes rank points, so it waits for Elia's approval on the demo.

## A note that belongs to an exercise (improvements thread, 16.12)
- **OUR DESIGN.** Each exercise can hold one short note ("seat at 4", "narrow grip"): write it on the exercise's page or from the exercise menu in a workout. It shows on the exercise card in every workout, from any saved workout or plan. It is plain text, one line, at most 200 characters, at most 200 notes; hidden, control and direction characters are removed. It is kept on this phone like the plate weights and travels in the backup file and the account copy (a few kilobytes at most). A phone on an older version ignores notes in a copy, and its next upload would not carry them, so update all your phones. It never changes points or ranks.

## Import a history from Strong or Hevy (improvements thread, 16.12)
- **OUR DESIGN.** Settings > "Import history": you choose a CSV file exported from Strong or Hevy. The file is read on this phone only (never sent anywhere), treated as untrusted text: it must be under 8 MB and 200,000 rows; dates, weights (up to the app's sane limits) and reps are checked; names are cleaned of hidden and direction characters and are only used to look up an exercise in our library, never run or shown as page code. A preview shows how many workouts and sets, the dates, which names were matched to which exercise and which were skipped. Nothing is added until you press the button.
- **Matching.** A short table of the lifts both apps name the same way, then a word match on the library name (with the equipment in brackets, like "(Barbell)", used to choose). An exercise we cannot match (kettlebell, band, plate...) is skipped and listed, never guessed. Strong files do not say kg or lb: you choose; pounds are converted (1 lb = 0.45359237 kg). Hevy files are kg. Warm-up sets stay warm-up (they do not count for ranks). Bodyweight lifts get your body weight of that date from your weight log (the nearest earlier entry).
- **Limits.** Each imported workout gets a fixed id from its date and name, so importing the same file twice adds nothing, and a workout you deleted is not brought back. At most 1,500 workouts are kept in total (the newest first), because the account copy has a size limit.
- **What it changes.** Ranks, records (PR marks) and the permanent activity points are worked out again from the whole history in time order, so a rank can go up. XP, drachmas, streak, quests and the crew feed are not touched. It is undone by deleting the imported workouts in History (they show the "imported" mark in the data). It changes rank points, so it waits for Elia's approval on the demo.

## The simplification round (improvements thread, 17.12, Elia's yes/no answers)
- **OUR DESIGN.** The app had grown wordy, so these screens show less. Nothing here changes points, ranks, quests or any saved data; it is display only.
- **Settings.** Grouped as Account, Training, Look, Privacy, More. Rest alerts, the morning reminder (with its message), pause mode, "Keep it simple", stretches and the less-used options (gym busyness, accent colour, reduce motion) are one row each that opens a small sheet; the row shows the current choice on its right. The weekly goal, automatic weights, language and theme stay on the page.
- **Two notes.** The note in the workout menu is called "Note for this workout only"; the note on the exercise page is called "Note for this exercise (every workout)". The explaining paragraphs are removed.
- **Profile and Progress.** The profile keeps who you are (and the body and photos row); History opens from the Workouts tab (clock icon), the weekly recap and the seasons open from Progress > Numbers. The row that opened the charts in Progress > Numbers is called "Charts" (it was a second "Progress").
- **Intro paragraphs** on Plans, the week plan, weak muscle groups, Benchmark workouts, Ladder and Crew are one to one and a half lines.
- **Result screen.** The XP breakdown (sets, records, finishing) is folded behind "How it adds up"; the card shows what you got: XP, drachmas, level bar, streak, new achievements and quests.
- **Exercise page.** The first two steps of "how to" are shown, with a "Show all steps" button for the rest (Elia's own idea; with three steps or fewer all are shown).
- **Rank bonus box.** The total (for example +298/400) and a line, then the three parts with the most room to grow; all the rest is behind "All details". The numbers are the same.
- **Store.** Three tabs: Boosts, Look (colours, flames, backgrounds, frames, effects), Titles and sounds.
- **Benchmark list.** One Start button per workout; tapping the row opens its info (the separate Info button is gone).
- **Achievements.** The six nearest to unlocking come first; "All" shows the full list.
- **Names.** "About the numbers" is now "How points work".
- **First entry.** An old phone that updates no longer sees the list of every update that happened; the tour screen is unchanged.
- **Kept as it was (Elia said no):** the finish dialog with its four tiles, the picture that shows how much you lifted (same size), the "last time" line under each set, the rank line in history details, the weak groups page.

## More invisible characters are removed from chat and nicknames (security, 17.12)
- **OUR DESIGN.** After 16.12 the attacker team found more characters that show as nothing (Unicode tag characters, braille blank, variation selectors and a few others). Migration 038 removes them from chat messages and nicknames, so a message of only such characters is refused as empty.

## A saved copy has a limit on how many items it holds (security, 17.12)
- **OUR DESIGN.** A copy from the cloud or a backup file is refused when it holds more than 10,000 workouts, 1,000 routines, 500 folders or plans, 1,000 custom exercises, 10,000 weight entries, 500 requests, more than 100 exercises in a workout or 200 sets in an exercise, or more than 600 deleted-workout ids. A real account has about 1,000 workouts. Before, only the byte size was limited and about 100,000 tiny workouts froze the History screen.

## The size a packed account copy claims must be believable (security, 17.12)
- **OUR DESIGN.** Migration 039: the size a packed copy claims counts only up to 60 times what is really stored and never above 800,000 bytes. Before, one signed-in user could claim 100 MB in a tiny copy and make the morning report show a false full-storage alert (or forge the data-shrank alarm).

## History import has size limits per workout (security, 17.12)
- **OUR DESIGN.** A Strong/Hevy file keeps at most 300 sets in one workout and at most 600 different exercise names; the rest of those rows is skipped and counted as unreadable. Before, a 6 MB file could make one workout with 100,000 sets and freeze the app.

## A saved copy has a limit on its total sets, and records are worked out in linear time (security, 18.12)
- **OUR DESIGN.** A copy is refused when all its workouts together hold more than 60,000 sets (a real account has about 25,000). The record check (first / weekly / all-time PR) no longer looks over the whole history of an exercise for every set; it keeps a running best and a time-ordered tree that answers "best of the previous 7 days" in logarithmic time for any order of set times, with the same answers (a doneAt written as a number in text is read as that number, as before). A history import also stops adding workouts once the account would pass 60,000 sets (the newest are kept; the existing "only the newest are added" note shows). Before, 40,000 sets of one exercise froze the app for minutes and over about 120,000 it crashed.
## The app version stored with an account has a size cap (security, 18.12)
- **OUR DESIGN.** Migration 041: the app version saved with an account may be at most 20 characters (real ones look like 1.61.5), and the audit log and history copy at most 20. The consent version saved with an account has the same 20-character cap (the app writes values like 2026-12). Before, one free account could save 20 MB of text there on every change and fill the shared database. The check applies to new writes only; every app version already out writes a short value.
## Names, notes and warm-ups of saved workouts must be text of a sane size (security, 18.12)
- **OUR DESIGN.** A saved workout's name must be text up to 100 characters, notes up to 2,000, warm-ups a list of at most 4 items; plan, plan-day and folder names also up to 100. Backup import and the account copy refuse anything else; data already on the phone is repaired on start (a number becomes its text, other junk becomes empty, the workout is kept). Before, a name like `123` made leaving the editor throw and froze every later screen until reload. A screen's clean-up that fails can no longer block navigation.

## Security nightly 2026-12-18: profile name and planned entry numbers (OUR DESIGN)

- A saved copy is accepted only if `profile.name` is text of at most 40 characters (the same limit as the input). A name that is not text is healed on load; the Profile screen no longer throws on one.
- Saved workouts and plans: sets must be a whole number 1 to 20, reps 0 to 1000, rest 0 to 3600 seconds, planned weight empty or 0 to 2000 kg. Up to 100 entries per saved workout or plan day, 200 plan days, 200 done days. Starting a workout also clamps sets to 1 to 20.
- Round 2: a planned entry built from any source (a friend's shared plan, a template, the editor) is clamped on creation (sets 1 to 10, reps 1 to 60, rest and weight in range), so a copy of a friend's plan with 0 sets stays valid. On load, a saved workout or plan with only out-of-range numbers is repaired (numbers clamped) and kept, not deleted; only a broken id or shape is dropped.
## A nickname or chat message needs one visible character (security, 18.12)
- **OUR DESIGN.** Migration 042: a few more invisible characters are removed (U+180F, U+070F, the Arabic number signs, shorthand and hieroglyph format controls). And a lasting rule: after cleaning, the text must hold at least one visible character (a letter, number, punctuation, symbol or emoji); otherwise it counts as empty, so a name or message made of characters nobody listed yet is refused. A single emoji is still a valid nickname. Before, such a nickname showed as blank or looked the same as another one, and blank messages could push real chat history out. Round 2: U+1680 no longer counts as visible, a few more invisible characters are removed (hieroglyph format controls U+13439-1343F, U+0890-0891, U+110BD, U+110CD), and crew names follow the same rule (an invisible-only crew name is refused as an empty name).
## An account copy cannot unpack to a bomb (security, 18.12)
- **OUR DESIGN.** A 50 KB packed copy claiming 36 MB unpacked to 13 million tiny arrays and ran the phone out of memory at every sign-in. The app now refuses a packed copy that claims more than 16 MB or unpacks to more than 16 MB (real accounts: 1000 workouts = 2.5 MB, 1500 = 3.7 MB; the real limit is the 800 KB packed row), and refuses unpacked text with more than 200,000 `[` and `{` characters (the biggest realistic account, 1500 workouts x 6 exercises x 4 sets, has 58,500; the bomb has 13 million) before JSON.parse runs. A refused copy counts as unreadable, so the app uses the local data and does not retry in a loop. Migration 043 (a trigger): the server refuses a new or changed packed copy whose "bytes" is missing, not a number, above 16,000,000 or above 60 times the stored text (real copies pack 5 to 20 times, so old apps are not affected). Only a change of the data is checked, so a row stored earlier that is over the limits still takes unrelated updates (app version, consent).

## A name or message of only combining marks is refused (security, 18.12 round 2)
- **OUR DESIGN.** Migration 044 (on top of 042): the "one visible character" rule now ignores combining marks (accents, Hebrew niqqud, Arabic tashkeel, Thai and Devanagari signs), so text made only of marks counts as empty and is refused. Letters with marks still work (Hebrew with niqqud, "e" with an accent, emoji sequences). Creating or joining a crew with a nickname whose look-alike key is empty is refused with the existing "bad nickname" message. Before, such a name showed as blank.
## Joining and the only leader leaving cannot leave a crew without a leader (security, 18.12)
- **OUR DESIGN.** Migration 045: joining a crew takes the same per-crew lock as leave, kick, promote, rename and new code, so they wait for each other. If a crew has no active leader when someone joins, the joiner becomes the leader. A one-time guarded update also promotes the oldest active member of any crew that has active members and no leader. Before, a join and the only leader's leave at the same moment left a crew nobody could manage.
## Bad times and achievement dates no longer blank screens (security, 19.12)
- **OUR DESIGN.** A time shown on a screen that is not a real moment (not a number, or beyond 8.64e15 ms) shows a dash instead of throwing. A saved copy is refused when a workout start/end/created time, a bodyweight time, a set's done time or a saved workout/plan/request created time is not a number from 0 to 8.64e15, or when all workouts together hold more than 50,000 exercises. An unlocked achievement keeps only a real "YYYY-MM-DD" day; anything else is dropped (it unlocks again by itself). Before, one bad value made History, Calendar, Profile or the "All achievements" button throw on every open.

## A crew's member rows have a limit, and old left members are cleaned (security, 19.12)
- **OUR DESIGN.** Migration 046 (on top of 045): leaving a crew only marks the row inactive, so someone could join and leave again and again (inside the hourly limits) and fill the database with rows. Now a crew that holds 100 member rows in total (active + inactive) refuses new joins ("too many people joined and left"), after first deleting its own inactive members that were last seen and joined more than 30 days ago. The nightly cleanup also deletes inactive members older than 30 days in every crew. Active members are never deleted. Their stats history, gifts, returns and push settings go with them; an old chat message stays (with the saved nickname).
- A real crew of 4-20 people does not reach 100 rows; if an attacker who knows a code fills it with inactive rows, it frees itself after 30 days (a leader can also make a new code).
## Own exercise names must be text (security, 20.12)
- **OUR DESIGN.** A copy from the cloud or a backup file is refused when an own exercise name (rename) is not text, is longer than 60 characters, or sits under an id like `__proto__`; a saved base weight must be a number from 0 to 999 kg. Names already stored in a bad shape are cleaned when the app opens (bad ones are dropped, the original name shows). Before, a number as a name made Ranks "sort by name" fail at every redraw until restart. Real names (Hebrew, emoji, up to 60 characters) are unchanged.
## A merge that goes over the size caps is not written (security, 20.12)
- **OUR DESIGN.** Two valid copies (each under the caps) can add up above them when merged. Before, the merged copy was uploaded and applied, and every other phone then refused it as "rejected" for good. Now the app checks the copy it is about to upload (merge or push): if it fails the caps, nothing is written, the phone keeps its own data (nothing is deleted) and the status is "Account full" (`too-big`). Dropping the oldest workouts during a merge was deliberately not done: it would delete data.

## Round 2 of the merge fix (security, 20.12)
- **OUR DESIGN.** A copy that is refused locally only because it passes a count cap says "Account full"; any other invalid copy gets its own message ("some data on this phone is invalid, so it was not saved to the account") and is never uploaded. Notes of saved workouts are cut to 2,000 characters. A CSV import keeps at most 50,000 exercise entries in total (the newest workouts are kept). On opening the app, a bad profile name, own exercise names, folders, empty-bar weights (not a number, or 1000 kg and up) and invalid own exercises are repaired and saved, and export/sync read names and bar weights through the same cleaners.

## No workout the account would refuse (security, 21.12, fix 1)
- **OUR DESIGN.** The live workout and history edit had no cap, but a saved copy is refused above 200 sets in one exercise or 100 exercises in one workout, which silently stopped cloud backup for good. Now "Add set" and "Add exercise" stop at those numbers with a small toast; finishing a workout, saving a benchmark result and editing history cut anything above them; and the first time the account refuses this phone's data as invalid, oversized local workouts are cut back once and the save retried. Too many sets or exercises in one workout is no longer reported as "Account full"; the invalid-data message now says to open History and delete extra sets or workouts.
## Look-alike nicknames with invisible characters (security, 21.12)
- **OUR DESIGN.** A nickname that differs from an existing one only by characters that draw nothing is the same name. Migration 048: `clean_chat` (so nicknames, chat and crew names) removes private-use code points, U+FFF0-FFF8, non-characters and every code point unassigned in Unicode 15.1 (Unicode 16 emoji are kept); `nick_key` removes every combining mark (Mn/Mc/Me) and maps dotless i and IPA g. Stored names are not changed; only new joins compare with the stricter key. Open: look-alikes from other scripts beyond the small Cyrillic/Greek/IPA map, and punctuation look-alikes (U+00B7, U+2024), are not covered.

## Deeply nested account copy (security, 23.12)
- **OUR DESIGN.** A copy from the account may nest at most 32 levels while it is unpacked (real data is about 8), and `validData` refuses a copy deeper than 12 levels or holding anything but plain objects and lists. 20,000 levels fit in a few hundred packed bytes and made the phone's database throw for ever (sync showed "offline", a new phone never opened). If a copy that passed the checks still cannot be stored, the round ends as "refused" (not "offline"), the same copy is not downloaded again until it changes or the app restarts, and the first sign-in on a new phone opens the app with what the phone has instead of the "check your connection" screen. Also: a saved plan may have no `warnings` (the plan screen copes; repair fills an empty list). Open: a refused account copy stays on the server and this phone does not upload over it (as for any refused copy).

## More look-alike nicknames, rate-table cleanup, size caps (security, 23.12)
- **OUR DESIGN.** A nickname made with a letter from another alphabet that draws like a plain Latin letter ("ɑlex" with U+0251 next to "alex") is the same name. Migration 051 adds `nick_fold`, called by `nick_key` right after the NFKD step: IPA / small-capital letters (U+0250-02AF), phonetic extensions (U+1D00-1D7F, Latin Extended-D) by their Unicode names, plus Armenian, Greek, Cyrillic, Cherokee (capitals and small forms), negative circled / negative squared / regional-indicator letters, and "(a)" from a parenthesized letter. Fullwidth, mathematical and circled letters were already folded by NFKD. Any other character of U+0250-02AF and U+1D00-1D7F is dropped from the key, so a nickname made only of those is refused (`bad_nick`). Names already stored are not recomputed; only new joins and renames use the stricter key. Cost: a nickname that is really "(a)" in ASCII also matches "a"; letters such as ø, ł, đ stay distinct (real names).
- `daily_cleanup` now also deletes `rate_hits` windows older than 2 days (the table only grew). The 047 audit cap is unchanged.
- `update_stats` refuses an argument over 4,096 bytes (`bad_stats`) and `update_plan` over 100,000 bytes (`bad_plan`) before any loop runs. Measured largest real payloads: stats about 2 KB, plan about 64 KB (7 days x 4 workouts x 20 exercises). Open: a real unicode-confusables table (UTS #39) would be the lasting fix; this list covers the classes found so far.

## A bar or handle per exercise: added 22.12, the choice removed 27.12 (Elia)
- **OUR DESIGN.** Nothing on screen asks for or shows a bar or handle. Sets already logged with one (24.12 onwards, or by a phone on an older version) stay exactly as they are: the `bar` value is kept on the exercise entry and in the account copy, and those sets keep their rating and record marks. No data is rewritten and no rank moves.
- A workout logged from this version on is compared for records with every set of the exercise, whatever bar it was done with; "last time" and planned weights also follow the exercise only. Older workouts keep the comparison they were logged with.
- **The two thresholds still apply to sets logged with those bars.** Hex (trap) bar deadlift: threshold x1.07 (1RM 8% higher, 245 vs 265 kg, 19 male powerlifters, Swinton 2011 [pubmed.ncbi.nlm.nih.gov/21659894]; 6% higher, 183 vs 194 kg, 11 men, Lake 2017 [pmc.ncbi.nlm.nih.gov/articles/PMC5969032]; weighted mean 7.3%, rounded to 7). Safety squat bar, back squat: threshold x0.95 (at 85% of each bar's own 1RM the load was 117.2 vs 123.2 kg, 15 men, Johansson 2024 [pubmed.ncbi.nlm.nih.gov/38595263]).

## A short rest after a warm-up set (24.12)
- **OUR DESIGN.** After a warm-up set the rest timer runs 30 seconds instead of the full rest of the exercise; if you set the exercise's rest shorter than that, your shorter rest is used. Working, drop and failure sets keep the full rest. Points and ranks do not change.

## Security nightly 2026-12-25: workout texts, planned weight, sign-out reminders (OUR DESIGN)
- A finished workout's name (100 characters) and notes (2,000) that are not sane text are repaired on load and on import/sync, never refused.
- A planned weight raised after a workout never passes 1,000 kg. A bar text is checked in plan days too.
- Signing out switches the account's reminders off when its push address is this phone's; the next sign-in turns them on again from the settings.

## Security nightly 2026-12-25 (2): a bad value never stops the app (OUR DESIGN)
- Keys named "toString" / "valueOf" are removed from everything read from the phone's storage, a backup, the account copy or a crew answer (real data has none).
- A finished workout's numbers (totals, sets, rewards, WOD result) that are not numbers are zeroed or emptied, never refused.
- If the rank sums still fail, the workout that causes it is left out of them and the app opens.
- A phone switches a reminder on only for its own push address, so a signed-out phone does not get reminders again when another phone of the account opens the app. A morning reminder that is off moves to the phone that wants it and allows notifications.
## A change made offline right after a download (security, 25.12)
- **OUR DESIGN.** After the phone applies a copy from the account (pull or merge), it records right away what it now holds as "synced", before it restarts. Before, this was left for the next start; if that start had no network, a workout logged offline was taken as already synced, never uploaded, and deleted by the next download. If the start repairs something in the data, the phone uploads once. A phone updated while still waiting for that step counts as changed: it uploads, or merges if another phone saved meanwhile, so nothing on it is lost. Open: in that one merge this phone's version of a saved workout or plan wins, and one deleted on the other phone can come back (as in every merge).
## An import never fills the account copy (security, 25.12)
- **OUR DESIGN.** A Strong/Hevy file (someone else's, or a very large history) could be imported fine and then stop the account backup for good. Before the preview, the app now builds the copy as it would be saved and keeps only the newest imported workouts that leave it within 80% of each limit (packed size, unpacked size, packing ratio, number of values). The number left out is shown; if nothing fits, nothing is added and a message says so. The save itself also reports "Account full" when a copy is small when packed but too large unpacked, instead of being refused by the server. Open: a JSON backup file restored from someone else is not trimmed (it shows "Account full"), and there is no "undo import" button.
## Clean day names in a shared plan (25.12)
- **OUR DESIGN.** The day names of a shared weekly plan are cleaned like chat text: invisible and right-to-left override characters are removed (on the server and again when shown), and line breaks or runs of spaces become one space. Plans already stored were cleaned too. Emoji made of several joined parts stay whole: the invisible joiners (U+200D, U+FE0F) are kept only inside an emoji and removed anywhere else. Flags spelled with invisible tag letters (England, Scotland, Wales) show as a plain black flag, as in chat.
## Another account on the same phone (security, 25.12)
- **OUR DESIGN.** A sign-out that came right after a successful sync is remembered. If a different account then signs in, the phone is wiped (the chosen language stays) and loads its own data, even if the language or an automatic repair changed something in between. The check runs at start, before the app reads or shows any data, also offline.
- Without such a sign-out (an expired session), a different account wipes the phone only if nothing changed since the last sync. Otherwise nothing is shown: a screen offers to sign in with the previous account, or to erase the phone (with a confirmation). Signing back in with the same account works as before.
- A sign-out made before this update is not remembered, so such a phone may show that screen instead of wiping.
- **OUR DESIGN.** The wipe keeps only the language: all other settings go back to the defaults, the push address of the phone is given up, and nothing still held in memory (this window or another open one) can be written back before the reload. A sign-out with an open workout does not count as clean, so another account gets the blocking screen instead of losing that workout.

## A change typed while the sync is working is kept (OUR DESIGN, 2026-12-31)
The sync prepares a merged copy and then replaces the phone's data with it. It now writes only if nothing was saved in between; otherwise it starts the round again.

## Goal per exercise (Elia 21.12, saved in the account 31.12)
- **OUR DESIGN.** A goal for one exercise is a number (more than 0, at most 5000, one decimal) compared with the best number the exercise page already shows (estimated 1RM, or reps/seconds). It never changes ranks or points. It is saved on the phone and, with an account, in the account copy and the backup file (Elia 31.12); without an account it stays on the phone. Between two phones the latest change of each goal wins, by the phone's clock (a change is always stamped later than the value it replaces). A removed goal is remembered as removed, so an older copy does not bring it back. At most 300 goals and 300 removals. The first time the best reaches it a toast says so once.

## The bell and one notifications window (Elia, 31.12)
- **OUR DESIGN.** The bell is called "Waiting for you". A downloaded update shows one card with what is in it and "Update now". After installing, a "New in the app" card shows once, only when something was added; an update with security fixes only shows no card and no dot. There is no list of past updates.
- **OUR DESIGN.** Every phone notification has one row in Settings, Notifications: its name, one line, and a switch. The morning reminder's time and words open from its row. One button turns all of them off.

## Notification extras: the update notice, the icon number, the first-run question, the blocked phone (Elia, 1.1)
OUR DESIGN.
- The "new version" notice at the bottom of the screen can be closed, and it is hidden on the workout tab while a workout is running. It is still shown on the other tabs, so a workout that was never finished cannot hide updates for ever. The card behind the bell is unchanged.
- The app icon shows the number of unread crew messages, only while crew alerts are on. It needs the app on the home screen and notifications allowed (iPhone 16.4 or later). A message read on another phone stays counted here until the app is opened on this phone.
- The first-run question is titled "Turn on notifications?" and lists what the button turns on. The crew line appears only for someone who is already in a crew.
- When the phone blocks notifications, the notifications window says so and where to allow them.
- The morning reminder stays daily, also on days with nothing planned (Elia's choice).

## The set row on the workout screen (25.12)
- **OUR DESIGN.** On the workout screen "Previous" (the last time) sits inside each set's row; a tap on it fills a set that is not ticked yet. The plates per side are shown only under the set you are on, and follow the number in the box, typed or grey.

## Weekly challenge: crown and list of winners (Elia, 22.12)
- **OUR DESIGN (Elia 22.12: "crown + list of winners").** The winner of the crew's weekly challenge is remembered. Every Monday at 00:30 UTC the server (migration 052) picks, for each crew, the member who lifted the most volume in the week that just ended, with the same rule as the weekly card: at least two members in the race, only numbers sent during that week (UTC), most volume first, then level, then nickname. It keeps one row per crew per week for the last 8 weeks (crew, week, member, the nickname at that time, the week's volume, how many raced) and nothing else. The app shows a crown next to last week's winner for the whole following week and a list "All winners" with the last 8. There is no prize with a value (no drachmas, no points): the numbers come from each phone, so anything worth something could be faked. The server list is cleaned on the phone (at most 8 rows, a real Monday, a short name, a believable volume) and an old server or no connection simply shows no crown. Privacy: one new line in the crew section of the privacy policy (the policy version is unchanged, the data is derived from numbers the crew already sees).

## Records by reps (Elia 1.1.2027)
- **OUR DESIGN.** The exercise page shows a table with rows for 3, 5, 8, 10 and 12 reps: the heaviest weight lifted for at least that many reps, from the whole history, with the date. Done working sets only (no warm-ups), weights above 0 and up to 1000 kg. Bodyweight moves show the weight added. Exercises measured in time have no table, and it appears only once there is something in it. It changes no ranks or points.

## Stopwatch for holds (Elia 1.1.2027)
- **OUR DESIGN.** In exercises measured in time (plank, side bridge) every set that is not ticked has a stopwatch button. It opens full screen: 3 seconds to get ready, a sound, then it counts up. "Stop" writes the whole seconds into the set; ticking the set stays a separate tap. "Cancel" or leaving the screen records nothing. A rest that is still running ends when the hold starts. The sound follows the rest-sound setting.

## Monthly recap (Elia 27.12 and 1.1.2027)
- **OUR DESIGN.** Takes the place of the weekly recap. On days 1 to 3 of a month, if the month that ended has a workout: it opens by itself once on that phone (never over a workout or another window), a card waits behind the bell, and a row on Progress > Data opens it. From the 4th it is gone until next month.
- One sheet to scroll: workouts and time, the days trained, the biggest lift (an all-time record first, then the highest rating), the muscle group with the most working sets, the overall rank at the start and at the end of the month (worked out again from the saved workouts, bonus included, so it can go down), and workouts, time and total weight against the month before. A picture to share.
- Each part rises in when reached, numbers count up, trained days light one by one. With reduced motion nothing moves. It changes no ranks, points or drachmas.
- Off the real app (demo) `#/recap-preview` shows it on any day.
