Let me survey the routes and pages to build an accurate, ordered list.

Here's the ordered list, based on what's actually in the code (all data today is mock/static, so "fix" mostly means "make it real or remove the fake part"). I've ordered by impact and by flow dependencies.

## 1. Home — `/home` (`src/pages/home.tsx`)
**Why first:** it's where every signed-in user lands, and it currently renders `<SupabaseTodos />` at the bottom, which queries a `todos` table that 404s against this project. The handoff notes this error halts reactivity for the page.
**Fix:** remove the demo card, or point it at a real table with RLS + an error boundary. Removing it is the cleanest until there's real data.

## 2. Create bot / Create lorebook — `/create_bot`, `/create_lorebook` (`src/pages/create.tsx`)
**Why second:** it's a dead-end flow. On submit it does `navigate(\`${config.base}/${slugify(name())}\`)` — but nothing is persisted, so the detail page can't find the item.
**Fix:** persist the new item (local store or Supabase), then either land on its real detail page or redirect to the owning library page with a success toast.

## 3. Detail pages — `/bots/:id`, `/lorebooks/:id`, `/presets/:id`, `/users/:username`, `/tags/:name` (`src/pages/detail.tsx`)
**Why paired with #2:** these are the destination of create + catalog cards, and they only resolve against the static `CATALOG`. Once create persists, detail must read from the same source.
**Fix:** read from the real data source; keep the existing `NotFoundPanel` fallback for genuine 404s.

## 4. Library pages — `/my_bots`, `/my_lorebooks`, `/my_presets`, `/my_favorites`, `/my_sessions` (`src/pages/library.tsx`)
**Why next:** every one of these renders `getCatalog(props.kind)` — i.e. the whole public catalog — as if the user owned/saved it. There's no per-user filtering and no empty state.
**Fix:** filter by the current user (author/saved), add real empty states ("You haven't created a bot yet → Create bot"). `/my_sessions` in particular has no session data model at all.

## 5. Profile — `/profile` (`src/pages/profile.tsx`)
**Why here:** the save button only flips a local `saved` flag; nothing persists or updates the auth user.
**Fix:** write display name/bio to the auth store (and later Supabase), and reflect it in the header avatar/sidebar.

## 6. Auth / Login — `/login` (`src/pages/login.tsx`, `src/lib/auth.tsx`)
**Why it underpins 2–5:** login is a `localStorage` mock (`charia-auth`), not real OAuth. Everything above depends on a real user identity.
**Fix (when you're ready to go live):** wire `supabase.auth.signInWithOAuth`, an auth-state subscription, and route guards to the real session. Also carry the attempted page through sign-in (`/login?next=…`) from the current `LoginRequiredDialog`.

## 7. Subscription — `/subscription` (`src/pages/subscription.tsx`)
**Why later:** `choose(plan.id)` only sets `pending`; there's no persistence or billing.
**Fix:** persist the chosen plan on the user (or mark as "coming soon" UI if billing isn't in scope).

## 8. Notifications — `/notifications` (`src/pages/notifications.tsx`)
**Why lower:** local `INITIAL` list, but the `[UNSTABLE_LIST_IDENTITY]` warning is already fixed (keyed). No errors right now.
**Fix:** source from real notifications when the backend exists; the UI is fine.

## 9. Search — `/search` (`src/pages/search.tsx`)
**Why low:** it works over the static catalog; nothing is broken. Just note it's mock.
**Fix:** only worth touching once catalog data becomes real (it should query the same source as the catalog/detail pages).

## 10. Polish / low priority
- **Settings** (`/settings`): theme works; add real preference persistence later.
- **Leaderboard** (`/leaderboard`): static data, no errors.
- **Landing** (`/landing.tsx`, used as `IndexPage` when signed out) and **NotFound**: fine; just verify copy/links as features settle.

### Recommended order to actually work in
**1 → 2 → 3 → (4) → 5 → 6** — i.e. remove the Home error, make create + detail + library a real owned-content loop, then wire real auth. Items 7–10 are cosmetic/backlog.

Want me to start with #1 (remove/fix the broken `SupabaseTodos` on Home) and then tackle the create → detail persistence loop?
