# Community: what to build so that racers compare and learn from each other

Read on 2026-12-24: `web/src/social/`, `contracts.ts`, `web/docs/social/README.md`, `BACKEND.md`. [S#] = source at the end.
Impact (on "compare and learn from each other") and effort are 1–5 and **my judgement**, not measured. Order = priority (P0, P1, P2): impact/effort, but moved up when it turns a comparison into something people can answer (2, 4, 5, 6), so the raw ratio is not strictly descending. 14 features survive; the rest is merged or dropped in §5.
## 1. What is there already (do not rebuild)
- Comments pinned to a place (`Comment.atM`), one level of replies, likes on comments, @mentions, edit, undo, report. Pins are drawn in `Study.tsx` (`Pins.tsx`), but they are only written on the lap's page and in Learn.
- Two laps compared: `#/lap/:a/vs/:b`, `…/analysis/vs/:b`, `SideBySide.tsx` (videos locked by place), `Versus.tsx` (`#/vs/:a/:b`, driver against driver on **past** bests), picture export of two laps.
- "Best of everyone" (`BestOf.tsx`, `segments.ts`): already finds who is quickest in each corner. Corner kings are mostly a new view of it.
- Goals, rivals (max 5), challenges (many drivers, one track, until a date), clubs, "whose lap to learn from", tried corners (`Lesson`), session page, progress.
- `reactions.ts` `trickle`: sample drivers like and comment on my lap over the following minutes and days, deterministically. **All new seeded activity should go through this pattern.**
**The gap:** a comparison is a URL, not an object. It cannot be published, sent, discussed, answered or won. Fixing that comes first; most features below are containers for a comparison.
## 2. What research says, and the design rule it gives
| Finding | Rule here |
|---|---|
| In a year of Strava club data, runners who got more kudos tended to run more, and friends' activity often mattered more than kudos. Observational, so no proof of cause [S1] | Show what the people I follow *did*; one-tap reactions on small things (a corner), not only on the lap |
| Full rankings can discourage the lower ranked; boards of nearby competitors may do so less. Evidence is tentative [S2] | Boards open on **me ± 2**, with the gap to the next place; the top three stay in view |
| Strava's Local Legend rewards most efforts in 90 days, whatever the pace [S3]; Track Titan began its social boards with achievements, not raw pace, to include all levels [S4] | One honour that a slow driver can win |
| Strava removed millions of e-bike and vehicle activities from its boards [S5] | Keep class + conditions split; ranks from public real laps only; "report" on every board row |
| Flyby exposed people to strangers and became opt-in in 2020 [S6] | Nothing social is made from someone's lap without their act: no "you were on track with X" |
| Chess.com's streak survives two skipped days [S7]; critics say streak loss causes anxiety and is an exit point [S8] | No daily streak. Count race weekends or months, never warn "you will lose it" |
| Chess.com's daily puzzle ends in a shareable result and a discussion [S9] | A weekly "Where is the time?" puzzle made from two real laps |
| Instagram's head names sends in DMs among the most important ranking signals [S10] | "Send to…" is next to Like, and what is sent is a live comparison, not a link |
| TikTok lets the author allow or refuse Duet/Stitch, and credits them [S11] | "Who may post comparisons with my laps", and an automatic credit |
| GitHub: a review is comments + a verdict; the author can apply suggestions [S12]. Figma: threads can be resolved, close pins cluster [S13] | A review is submitted once, as a whole; its points can be ticked off; pins cluster |
| In a karting forum critique the useful answers named places, a line and the cause [S14] | A review request asks one question; notes are tied to a corner and carry the measured figures by themselves |
| Strava put its 2025 Year in Sport behind a subscription; users objected [S15] | Recaps are complete and free, and the user owns the picture |
## 3. Build first: shared pieces (P0, one agent, before the rest)
```ts
/** A place or a stretch of a lap, metres from the line; toM absent: a point. toM < atM is 'invalid' (no stretch over the line). */
export interface Place { atM: number; toM?: number }
/** What can be put in a message, story, post or review. The server resolves it for each reader. */
export type Attach =
  | { kind: 'lap'; postId: string; at?: Place }
  | { kind: 'compare'; a: string; b: string; at?: Place }        // a, b: post ids; a is the learner
  | { kind: 'analysis' | 'duel' | 'challenge'; id: string }
/** gone: deleted, closed or blocked, the same answer for all three. */
export type Attached = { ref: Attach; gone: true } | { ref: Attach; gone?: false; laps: LapPost[]; title: string }
export const REACTIONS = ['fire', 'clean', 'late', 'how', 'ouch'] as const   // icon + word: Fire, Clean, Late braker, How?, Ouch
export type Reaction = (typeof REACTIONS)[number]
export interface Reacted { counts: Partial<Record<Reaction, number>>; mine?: Reaction }
```
- `CompareCard.tsx`: one component drawing an `Attached`: both avatars and times, mini map coloured by who is quicker, Δ line, top corner in words (`learn.ts` `takeaway`). Tap plays both laps on the map; a second tap opens the full comparison at that place. **Every feature below reuses it**; making it once removes the bottleneck.
- `SendSheet.tsx`: "Send to… / Add to story / Post analysis / Challenge / Ask for a review / Copy link". One entry, on every lap, comparison and corner.
- Storage: records in the existing `social` IndexedDB store with id prefixes (`an:`, `st:`, `du:`, `rv:`, `th:`, `ms:`), so no new database version. Each kind must join: block, mute, `removeAll`, `tellGone`, the backup (`inOut.ts`), report, `npm run contract`, and the BACKEND.md table. Heavy code goes in lazy chunks.
- `ActivityItem.kind` gains: `'analysis' | 'duel' | 'duel-turn' | 'duel-ended' | 'review-asked' | 'reviewed' | 'message' | 'corner-lost' | 'reaction' | 'badge'`, plus `open?: Attach` for where it leads. Unknown kinds must be skipped, not crash.
## 4. The features
### 1. Comments and reactions pinned to the lap, everywhere — P0 · impact 5 · effort 2
**Story.** Watching a lap, I hold at C4 and write "why no lift here?"; others see it when the kart gets there.
**Flow.** In Watch, the lap page, Side by side and Study: button "Comment here" (key `C`) pauses at the cursor and opens the composer with a chip `C4 · 0:21.4 · 78 km/h`; drag on the chart for a stretch. Reaction bar under the video: a tap drops an icon at the current place, with no typing. While playing, a pin's comment slides in for 3 s at its place (at most one at a time; toggle "Show comments"). Timeline shows ticks and a density strip. In a comparison the chip also shows Δ there. The lap's driver can tick a question "Answered".
```ts
interface Comment { toM?: number; vs?: string /* compared lap */; answered?: true; reacted?: Reacted }        // additive
interface PlaceReaction { atM: number; what: Reaction; user: Pick<User,'id'|'handle'|'name'>; mine?: true }
placeReactions(postId: string): Promise<PlaceReaction[]>
reactAt(postId: string, atM: number, what: Reaction | null): Promise<PlaceReaction[]>   // null takes mine back
```
**Seed.** 6–14 reactions per sample lap, clustered at slowest and fastest points (reuse `PINNED`); 2–3 pinned threads on ten laps, one answered; `trickle` adds pinned ones to mine.
**Edge.** One reaction per person per 25 m bin; pins closer than 12 px cluster with a number; reduced motion = static list; no corner found = metres; `commentsFor` also governs reactions; `vs` lap gone: the comment stays, the chip drops the Δ.
### 2. Analysis post: a comparison published with my notes — P0 · impact 5 · effort 3
**Story.** I found where Kerb Heron beats me and want to show it, with my explanation, so that others correct me.
**Flow.** In any comparison → "Post analysis". Three steps on one sheet: (1) title, prefilled by `takeaway` ("0.31 s in C4 and C7"); (2) notes: add up to 8 at the cursor, each with a place, words and optionally an arrow or circle on the map; the measured facts (Δ, brake point, minimum speed) are filled in and are **not editable**; (3) audience. Result `#/analysis/:id`: header with both drivers; "Play the story" runs both laps from note to note, slows and shows the note; below, corner table and comments. In the feed it is its own large card with a "Comparison" tag; Home gets the filter "Comparisons". Others can "Answer with my lap" (TikTok's duet idea): the same notes, with their lap as the learner, linked under the original.
```ts
interface NoteMark { shape: 'arrow' | 'ring'; x: number; y: number; x2?: number; y2?: number }   // lap's local metres
interface AnalysisNote extends Place { id: string; text: string; mark?: NoteMark }
interface Analysis { id: string; author: User; title: string; text: string; a: LapPost; b: LapPost; notes: AnalysisNote[];
  createdAt: number; visibility: Visibility; answers?: string /* analysis id */; answerCount: number;
  likeCount: number; likedByMe: boolean; commentCount: number; mine?: boolean; sample?: boolean; editedAt?: number }
interface AnalysisDraft { key?: string; a: string; b: string; title: string; text?: string; notes: Omit<AnalysisNote,'id'>[]; visibility: Visibility; answers?: string }
type FeedItem = { kind: 'lap'; post: LapPost } | { kind: 'analysis'; analysis: Analysis }
analysis(id): Promise<Analysis>; postAnalysis(d: AnalysisDraft): Promise<Analysis>; editAnalysis(id, change): Promise<Analysis>
removeAnalysis(id): Promise<void>; analyses(q: { lapId?: string; handle?: string; trackId?: string }, cursor?): Promise<Page<Analysis>>
interface Privacy { compare?: Commenters }   // who may publish comparisons with my laps; default everyone
```
Add `timeline()` that returns `FeedItem`s and leave `feed()` as it is, so that no caller breaks.
**Seed.** 8 analyses between sample laps of one track and class, notes generated from real `compareLaps` rows so that every number is true; two answers; 3–6 comments each. One of them compares with the user's lap after sharing.
**Edge.** Visibility is never wider than the narrower lap's; either lap deleted or closed → the post says "One of the laps is gone", keeps words, drops figures; two layouts → refused (`sameTrack.ts`); different class or conditions → stated in the header, not refused; a lap from a `.pacerlap` file may be compared privately, never published; empty notes allowed.
### 3. Corner kings — P0 · impact 4 · effort 2
**Story.** I am 14th overall but may be 3rd through C5, and I want to see how number 1 does it.
**Flow.** Track page tab "Corners": the map with each corner in its king's avatar, a list C1…Cn (king, time, my place, my gap). Tap a corner: board of me ± 2 and the top three, each row with "Watch both" (the corner looped side by side, `LearnLap`'s stretch). Class and conditions chips as on the lap board. Lap page and profile show "Quickest in C5 at Heron Park". Losing one makes a `corner-lost` item with a button to the comparison.
```ts
interface CornerEntry { rank: number; lap: LapRef; timeMs: number; gapMs: number }
interface CornerBoard { corner: number; drivers: number; top: CornerEntry[]; around: CornerEntry[] }
cornerBoards(trackId: string, f: LeaderboardFilters & { vehicleClass: VehicleClass }): Promise<CornerBoard[]>
```
Locally: `lapClocks` + `corners.worker.ts` `partsOf`; the worker already computes this for the best of everyone. A backend stores a row per lap and corner on share.
**Seed.** None extra; the sample laps give it. Check that at least three drivers hold corners per track, else vary the sample drivers' per-corner strength.
**Edge.** GPS timing is coarse: show hundredths and treat under 0.01 s as **shared** (my proposal; validate against the repo's accuracy page before claiming more). One entry per driver (their best). Corner borders are the track's, the same for all laps. Under two drivers: "Be the first to be compared". Entering slower to win one corner is normal: also show the time to the next corner.
### 4. Direct messages with a lap attached — P0 · impact 4 · effort 3
**Story.** I send a teammate our comparison at C7 with "you brake 8 m later, how?", and they answer on the same picture.
**Flow.** `#/messages`, `#/messages/:thread`; icon with a count in the navigation. Two panes at 1280 px, one on a phone. Composer: text + "Attach" (my laps, saved, last compared, current place). The attachment is a live `CompareCard`; "Reply at this place" keeps the place. Up to 8 people in a group. Reactions on messages. Requests from people I do not follow go to a separate "Requests" list, with accept / delete / block.
```ts
interface Message { id: string; threadId: string; from: User; at: number; text: string; attach?: Attached; reacted?: Reacted; replyTo?: string; deleted?: true; sample?: boolean }
interface Thread { id: string; people: User[]; name?: string; last: Message | null; unread: number; request?: true; muted?: boolean }
threads(cursor?): Promise<Page<Thread>>; thread(id, cursor?): Promise<Page<Message>>       // messages newest first
startThread(handles: string[], key?): Promise<Thread>; send(threadId, m: { key?: string; text: string; attach?: Attach; replyTo?: string }): Promise<Message>
readThread(id, at: number): Promise<void>; leaveThread(id): Promise<void>; answerRequest(id, accept: boolean): Promise<void>
interface Privacy { messages?: 'everyone' | 'following' | 'nobody' }                          // default 'following'
```
**Seed.** Five threads: a coach with a comparison and a pinned question, a rival teasing after a beaten lap, a team group of four planning a day, one request, one old. Sample drivers answer after 20–90 s from a small table chosen by attachment kind, quoting the real figure. **Label the page "Sample drivers answer by themselves in this version. Nothing is sent."**
**Edge.** Strava's options (following / mutuals / no one) are the model [S16]. Block = the thread is closed for both. An attached private lap is **not** opened by sending it: ask "Only you can see this lap. Let followers see it?", or resolve to `gone` for them. Text ≤ 1000, plain. No read receipts, no "online" dot: pressure without learning.
### 5. Duel: one against one, with a result card — P0 · impact 4 · effort 3
**Story.** I challenge my rival: our best laps at Heron Park by Sunday, and I start 0.4 s behind.
**Flow.** From a driver, a lap or a comparison → "Duel". Form: opponent, track, class, format, end (3, 7, 14, 30 days). Formats: **Best lap**; **Most improved** (gain over one's own best at the start: lets unequal drivers meet); **Corners won** (n of N). Opponent accepts, declines or proposes another time. `#/duel/:id`: two halves, times, a corner-by-corner strip, who leads, time left, both laps playing on one map, talk. End: a result card (win, by how much, corner score, the deciding corner), export as PNG by `cards/`, "Rematch", "Learn from the winner's lap". Profile: record against that driver.
```ts
type DuelFormat = 'best' | 'improved' | 'corners'
type DuelState = 'asked' | 'running' | 'finished' | 'declined' | 'lapsed'
interface DuelSide { user: User; startBestS: number | null; lap: LapRef | null; score: number | null }  // s, s gained, or corners
interface Duel { id: string; track: LapPost['track']; vehicleClass: VehicleClass; conditions?: Conditions; format: DuelFormat; from: DuelSide; to: DuelSide;
  askedAt: number; startsAt?: number; endsAt: number; state: DuelState; winner?: 'from' | 'to' | 'level'; decidedAt?: number; sample?: boolean }
interface DuelDraft { key?: string; handle: string; trackId: string; vehicleClass: VehicleClass; conditions?: Conditions; format: DuelFormat; days: 3 | 7 | 14 | 30 }
duels(handle?): Promise<Duel[]>; duel(id): Promise<Duel>; askDuel(d: DuelDraft): Promise<Duel>; answerDuel(id, accept: boolean): Promise<Duel>; dropDuel(id): Promise<void>
```
Reuse `groups.ts` ranking (a duel is a challenge of two). The result is **frozen** at the end.
**Seed.** One running where I am just behind, one asked of me, two finished (won, lost), several among sample drivers. A sample opponent accepts after about a minute and shares one lap midway, taken from the existing sample generator within ±1 % of their pace.
**Edge.** No lap from one side = "lapsed", never a win; both level to the ms = level; a leading lap deleted before the end → the next best; after the end the card stays, the lap reads "gone"; max 5 running; 'improved' needs a lap before the start; signed out → sign in, keep the form.
### 6. Review request: "what am I doing wrong here?" — P0 · impact 5 · effort 4
**Story.** I ask for help with one question; a quicker driver goes through my lap and gives me three things to try.
**Flow.** Own lap → "Ask for a review": question (required), up to 3 corners, whom (up to 3 drivers, my club, or anyone), against which lap (optional; default the best teacher from `learnFrom`). Board `#/reviews`: Open / Asked of me / Mine, with filters track and class. Reviewer's page = Study with a side panel: notes at places, each **Keep / Try / Question**; draft until "Send review", then one notification, not ten. Ends with "the first thing to work on" (one corner, required). The driver ticks "Tried", which writes the existing `tryCorner`; shares the next lap → "Show the reviewer": before/after at those corners. Driver marks "Helped"; profile shows "Helped 6 drivers".
```ts
type NoteKind = 'keep' | 'try' | 'question'
interface ReviewNote extends Place { id: string; kind: NoteKind; text: string; done?: true }
interface Review { id: string; by: User; at: number; notes: ReviewNote[]; first: number /* corner */; summary: string; helped?: true }
interface ReviewRequest { id: string; lap: LapPost; vs?: LapPost; ask: string; corners: number[]; to: { users?: User[]; club?: Pick<Club,'id'|'name'>; anyone?: true };
  at: number; state: 'open' | 'answered' | 'closed'; reviews: Review[]; after?: LapRef /* the lap that followed */; mine?: boolean }
askReview(d: { key?: string; postId: string; vs?: string; ask: string; corners?: number[]; to: { handles?: string[]; clubId?: string; anyone?: true } }): Promise<ReviewRequest>
reviews(box: 'open' | 'asked' | 'mine', cursor?): Promise<Page<ReviewRequest>>; reviewRequest(id): Promise<ReviewRequest>
sendReview(requestId, r: { key?: string; notes: Omit<ReviewNote,'id'|'done'>[]; first: number; summary: string }): Promise<Review>
noteDone(noteId, on?: boolean): Promise<void>; markHelped(reviewId, on?: boolean): Promise<void>
```
**Seed.** 5 open requests I can really answer, 3 answered with 2–4 notes made from `CornerRow` facts, one of them with an "after" lap. My request gets a sample review after 1–2 min at the corners where the comparison shows most loss, marked "Sample driver".
**Edge.** No verdict word ("approve") and no stars; a lap to followers only can be asked of followers only; a lap without video says so ("map and speed only"); a review by someone slower is allowed, labelled with their best there; drafts survive reload (`Rewrite.tsx` `useDraft`).
### 7. Session recap: the day told in five screens — P1 · impact 4 · effort 2
**Story.** After a day out I see what I gained and have one thing to post.
**Flow.** After opening or sharing a session: "Your recap". Swipe screens: (1) best lap and place; (2) lap times, first to best; (3) the corner with most gained within the day, first clean lap vs best, playing; (4) nearest quicker driver, side by side; (5) what to try next: the biggest remaining corner + Goal / Duel / Review buttons. "Share as post, story, or picture". Same frame gives a **month** and a **season** recap (laps, tracks, records, most compared-with driver, best duel).
```ts
interface Recap { of: { session: string } | { from: number; to: number }; laps: number; tracks: number; bestLap: LapRef | null; place?: LapPlace;
  gain?: { first: LapRef; best: LapRef; byS: number; corner?: { n: number; ms: number } }; near?: Teacher; next?: { corner: number; ms: number } }
recap(of: Recap['of']): Promise<Recap>
```
**Seed.** The four sample sessions + a season for the signed-in sample driver. **Edge.** Under 3 clean laps: screens 1, 4, 5 only; no gain = "Quickest on lap 2 of 12", never "worse"; facts of these laps only, no trend or forecast (refusals §10, §24, §38 in `studio/docs/refused-2026-09.md`). Works on an unshared recording, locally.
### 8. Stories with highlights — P1 · impact 3 · effort 3 (first thing that makes Home feel like Instagram)
**Story.** I post tonight's C3 without cluttering my page.
**Flow.** Ring row at the top of Home (me first with "+", then unseen first; `aria-label` says seen / new). Full screen 9:16: tap left / right, hold to pause, swipe up → the lap or comparison. Kinds: corner clip or map replay (`cards/reel.ts` exists), comparison, duel result, recap, **poll** ("Who is quicker through C5, A or B?": answer reveals both speeds). Reply = a message with the story attached; reactions from §3. Gone after 24 h; author may keep it in a **highlight** on the profile ("Heron Park", "Wet"), as on Instagram [S17].
```ts
type StoryBody = { kind: 'attach'; attach: Attached; words?: string } | { kind: 'poll'; ask: string; a: Attached; b: Attached; votes?: [number, number]; mine?: 0 | 1 }
interface Story { id: string; author: User; at: number; until: number; body: StoryBody; seen?: boolean; views?: number /* own only */; reacted?: Reacted; sample?: boolean }
interface StoryRing { author: User; stories: Story[]; unseen: number }
interface Highlight { id: string; title: string; stories: Story[] }
stories(): Promise<StoryRing[]>; addStory(d: { key?: string; attach?: Attach; words?: string; poll?: { ask: string; a: Attach; b: Attach } }): Promise<Story>
seenStory(id): Promise<void>; vote(id, side: 0 | 1): Promise<Story>; highlights(handle): Promise<Highlight[]>; putHighlight(d: { id?: string; title: string; storyIds: string[] }): Promise<Highlight>
```
**Seed.** 6 rings, 1–4 each; made relative to *now* so that the row is never empty. **Edge.** Expiry judged at read; open story that expires finishes; reduced motion = no auto-advance; keyboard arrows, Esc; votes are shown only after voting; muted authors have no ring.
### 9. "Where is the time?" weekly puzzle — P1 · impact 4 · effort 2
**Story.** Two minutes a week that train my eye for telemetry.
**Flow.** Home card + `#/puzzle`: two unnamed laps play on one map with speed traces but no Δ. Guess: which lap is quicker, and which corner gives most. Reveal Δ, the cause in figures, how others guessed, talk. Archive open; missing one costs nothing.
```ts
interface Puzzle { id: string; week: number; a: LapTrace; b: LapTrace; corners: number[]; guesses?: { right: number; of: number; byCorner: Record<number, number> }; mine?: PuzzleGuess; answer?: { quicker: 'a'|'b'; corner: number; ms: number; laps: [LapRef, LapRef] } }
interface PuzzleGuess { quicker: 'a' | 'b'; corner: number }
puzzle(week?: number): Promise<Puzzle>; guess(id, g: PuzzleGuess): Promise<Puzzle>
```
**Seed.** Picked from sample laps by week number; needs the top corner at least 0.05 s clear of the second, else the next pair. **Edge.** `answer` absent until guessed; only public laps whose author allows comparisons; time zone: UTC week.
### 10. Send, collections and "compare set" — P1 · impact 3 · effort 2
Saved becomes named **collections** ("Heron Park, wet lines"), public or private, with a note per lap (Letterboxd's lists [S18]). A collection of one track opens as a set: pick any two, or overlay up to 4 lines.
```ts
interface Collection { id: string; owner: User; title: string; about: string; visibility: Visibility; items: { post: LapPost; note?: string }[]; mine?: boolean }
```
**Seed.** 4 public ones. **Edge.** Deleted laps leave without a trace; the old shelf is the default collection, unchanged; max 100 laps.
### 11. Badges and months driven — P1 · impact 2 · effort 1
**Story.** A slow but regular driver gets something to be proud of.
**Flow.** Profile row of at most 6 chosen badges, page with all and how to get them. Mostly **learning and helping**: First comparison, Corner learned (tried, then quicker there), Quickest in a corner, Five drivers helped, Beat own best 3 sessions running, Rain driver, Regular (most sessions at a track in 90 days, after Local Legend). "Months driven: 5" instead of a streak; it only counts up.
```ts
interface Badge { kind: string; title: string; how: string; at?: number; lap?: LapRef; progress?: { n: number; of: number } }
badges(handle: string): Promise<Badge[]>
```
**Seed.** Derived from laps by pure functions, so always true. **Edge.** Lap deleted → derived badges recomputed; Regular counts distinct days, not uploads; one quiet notice each, no confetti over the video; can be hidden. No points, no levels.
### 12. Club: team board and telemetry day — P2 · impact 3 · effort 3
Extend clubs: a pinned comparison, "ask the club", members' last sessions, group duel (club A vs club B: sum of each side's best 3), roles owner / coach. Coach may be given all my laps at once ("Coach sees my laps": an explicit grant, revocable). Garage 61 also opens laps by team membership [S19].
```ts
interface Club { pinned?: Attached[]; roles?: Record<string, 'owner' | 'coach' | 'member'> }
interface Grant { to: User; since: number; what: 'all-laps' }   // checked in the one visibility function, nowhere else
```
**Seed.** One club with a coach and pins. **Edge.** Leaving ends grants; closed club → pins gone. P2 because it touches who sees what.
### 13. Joint post (collab) — P2 · impact 2 · effort 2
A duel result or an analysis with both drivers' agreement appears on both profiles: `coAuthor?: { user: User; accepted: boolean }`. Without acceptance it is an ordinary post by one. Seed: one accepted, one pending. Edge: either can leave; block ends it.
### 14. Quiet weekly digest inside the app — P2 · impact 2 · effort 1
Activity gets a "This week" top card: records near me, corners lost, answers waiting, duel ends; groups likes ("Otter and 4 others"). `interface Digest { from: number; to: number; items: ActivityItem[]; more: number }`. Seed: derived. Edge: nothing happened = no card. No push.
## 5. Merged or dropped
- **"Ask me" question on a lap**: a pinned comment with `answered` (1) does it. Merged.
- **Notes, broadcast channels**: a one-way feed for celebrities; at club size a story or a pinned item does it. Dropped.
- **Flyby / "on track with you"**: exposes people to strangers [S6]; also needs true clocks. Dropped; a shared session tag by consent could come later.
- **Daily streak**: punishes people who race monthly. Replaced by months driven (11).
- **Driver rating (Elo) or a "pace score"**: across karts, tracks and weather it would pretend to a precision nobody has, and the repo refuses scores. Dropped.
- **Stitch**: merged into "Answer with my lap" (2). **Year review**: same code as the recap (7). **Leagues with points**: weak until real people exist; challenges + duels cover it.
- **Paid coaches, tips**: no backend, no money. Dropped.
- **Infinite auto-scroll with ads-style ranking**: Watch exists; keep the order explainable.
## 6. Seeded activity: honest and alive
1. One `scenes.ts`: pure, seeded, given (`now`, my laps, my acts) → what sample people have done by now, as `trickle` does. Reload gives the same answers; nothing appears before its time.
2. Every figure in a sample text comes from the actual comparison, never typed by hand. Different voices: `coach` (Pit Lane Pixel), `rival`, `newcomer`, `joker`.
3. First visit, signed out: rings, two comparisons, a running duel between sample drivers and the puzzle are visible; a write asks for a local profile and then **finishes the act**.
4. Answers within 20–120 s while the tab is open, at most one notification per 10 s; a `sample` mark on the person's page and once per screen.
5. `?social-scale=0` must give useful empty states for all of it.
## 7. Work split for parallel agents
| Lane | Holds | Waits for |
|---|---|---|
| A foundation | §3 types, routes, `CompareCard`, `SendSheet`, storage, activity kinds | — (merge first, stubs in the first hour) |
| B | 1 pins and reactions, player overlay | A types |
| C | 2 analysis post, `timeline()`, feed card | A |
| D | 3 corner kings, 9 puzzle | nothing but types |
| E | 4 messages, 6 review | A |
| F | 5 duel, 7 recap, result pictures | A types |
| G | 8 stories, 11 badges, 10 collections | A, then F for result cards |
Conflict points: `contracts.ts`, `localApi.ts`, `routes.ts`, `nav.ts`, `SocialApp.tsx`. A adds every signature and route at once with `unavailable` stubs; each lane then writes its own files (`duels.ts`, `stories.ts` …, as `groups.ts` does).
## 8. Is it working? (counts kept in this browser only)
Comparisons opened per lap viewed; share of comments with a place; review requests answered; "tried" → quicker at that corner in the next lap. Not time spent.
## Sources
Mostly read through search extracts, not in full; S4, S7, S14 were opened. No source shows retention numbers for telemetry communities.
- S1 [Vox](https://www.voxweb.nl/en/what-kudos-can-do-for-your-motivation-and-sports-pleasure), [Running Magazine](https://runningmagazine.ca/?p=91520) · S2 [HKU](https://hub.hku.hk/bitstream/10722/368255/1/content.pdf), [LSE](https://researchonline.lse.ac.uk/id/eprint/115983)
- S3 [Strava Local Legends](https://support.strava.com/hc/en-us/articles/360043099552-Local-Legends) · S4 [Track Titan, Dec 2025](https://www.tracktitan.io/post/december-2025-track-titan-update-faster-coaching-flows-social-leaderboards-bigger-team)
- S5 [Cycling Weekly](https://www.cyclingweekly.com/news/strava-removes-2-3-million-rides-from-leaderboards-in-clampdown-on-cheats) · S6 [Cycling Weekly on Flyby](https://cyclingweekly.com/news/latest-news/strava-removes-automatic-flybys-after-safety-concerns-472797), [DC Rainmaker](https://dcrainmaker.com/2020/10/strava-flyby-feature.html)
- S7 [Chess.com streaks](https://www.chess.com/news/view/announcing-streaks) · S8 [UX Magazine](https://uxmag.com/articles/the-psychology-of-hot-streak-game-design), [UX Collective](https://uxdesign.cc/3-reframing-streaks-on-duolingo-5-ideas-for-a-more-healthy-and-flexible-approach-to-language-8fd89545771e) · S9 [Chess.com daily puzzle](https://support.chess.com/en/articles/8708990-how-does-the-daily-puzzle-work)
- S10 [Search Engine Journal](https://searchenginejournal.com/instagram-algorithm-shift-why-sends-matter-more-than-ever/521389) · S11 [TikTok Stitch settings](https://support.tiktok.com/en/account-and-privacy/account-privacy-settings/stitch), [Adobe on Duet](https://www.adobe.com/de/express/learn/blog/how-to-duet-on-tiktok)
- S12 [GitHub reviews](https://docs.github.com/enterprise-cloud@latest//pull-requests/collaborating-with-pull-requests/reviewing-changes-in-pull-requests/about-pull-request-reviews) · S13 [Figma comments](https://help.figma.com/hc/en-us/articles/360041547593)
- S14 [KartPulse critique thread](https://forums.kartpulse.com/t/can-i-get-a-critique-on-my-driving/1837) · S15 [road.cc](https://road.cc/content/news/strava-year-sport-now-only-subscribers-317425) · S16 [Strava messaging](https://support.strava.com/en-us/articles/15401651-messaging-on-strava)
- S17 [Instagram stories](https://help.instagram.com/1729008150678239) · S18 [Letterboxd](https://letterboxd.zendesk.com/hc/en-us/articles/15178651705231-What-is-Letterboxd) · S19 [VirtualCoach on Garage 61 teams](https://vc-docs.pages.dev/more/coachesandteams)
