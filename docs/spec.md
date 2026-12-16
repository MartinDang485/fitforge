# FitForge Auth Spec: Authentication and Authorization

**Owner:** Martin Dang
**Branch:** `add-auth` (feature branch, merged through PR + CI)
**Sprint goal:** A logged-in user can use FitForge and can only ever see or change their own data, enforced in both the API layer and the database.

---

## 1. Background

FitForge is a Next.js 16 (App Router) + Supabase app. The browser calls Next route handlers, which call Postgres through a server-side Supabase client. Today there is no login, `user_id` is nullable, and RLS is off, so anyone who can reach the app can read and modify everything. This sprint closes that gap and unblocks the Vercel deployment.

## 2. Scope

**In scope**
- Email + password sign-up, sign-in, sign-out (Supabase Auth, `@supabase/ssr`)
- Session refresh via `proxy.ts`
- Server-side page protection
- `401` on every API route without a verified user
- `user_id` attached on create, reads/writes scoped to the current user
- Email confirmation flow (PKCE, `/auth/confirm`)
- Database hardening: `NOT NULL user_id`, RLS, policies
- Verification with two accounts

**Out of scope (for this sprint)**
- OAuth / social login, magic links, MFA
- Password reset UI
- Roles or sharing (admin, shared workouts)
- Tests (Vitest/Playwright) and Docker, tracked separately
- Vercel deployment itself (follows this sprint)

## 3. Terms

- **Authentication:** who is this user? (login, session, `getUser()`)
- **Authorization:** what may this user touch? (`user_id` scoping in the API, RLS in the database)

## 4. Design decisions

| # | Decision | Reason |
|---|----------|--------|
| D1 | The browser never talks to the database directly. Auth state reaches data only through route handlers. | Keeps the existing architecture. |
| D2 | `proxy.ts` refreshes the session (cookies written to both request and response) and may redirect. It is **not** the security boundary. | Server Components cannot write cookies, so refresh must happen before them. |
| D3 | Route handlers call `supabase.auth.getUser()` and return `401` when there is no user. | `getUser()` verifies the token with Supabase; `getSession()` only reads the cookie. |
| D4 | `user_id` always comes from the verified user, never from the request body or URL. | Clients can send anything. |
| D5 | Rows that belong to someone else look like they do not exist (empty list, or `404` on update/delete), not `403`. | Avoids confirming that another user's ids exist. |
| D6 | RLS is defence in depth: policies mirror the API rules (`user_id = auth.uid()`). | A route bug must not leak data. |
| D7 | Client-side session checks (`onAuthStateChange`, conditional UI) are cosmetic only. | Anything in the browser can be altered. |
| D8 | Email confirmation is off in early development and **on** before deploy. | Faster iteration, correct production behavior. |

## 5. Request flow (target)

```
Browser (cookies) -> proxy (refresh session, write cookies)
  -> page or route handler -> getUser(): 401 if none
  -> query filtered by user_id = verified user
  -> Postgres RLS re-checks with auth.uid()
```

## 6. Status codes

| Code | Meaning in FitForge |
|------|---------------------|
| 200 / 201 | Success / created |
| 400 | Invalid input (validation) |
| 401 | No verified user |
| 404 | Row not found **or not owned by the user** |
| 500 | Unexpected / database error |

## 7. Work breakdown

Each story has acceptance criteria (AC). A story is done when every AC is checked.

### Epic A: Authentication

**A1. Session-refresh proxy**
Add `proxy.ts` (exports `proxy` and `config.matcher`) and `lib/supabase/proxy.ts` (`updateSession`), following the Supabase docs.
- AC: dev server starts with no errors; existing pages load.
- AC: the returned response is the one carrying the refreshed cookies (no replacement `NextResponse`).
- AC: `/login` and `/api/*` are not redirected by the proxy.
- AC: env var names match `.env.local`.

**A2. Login / sign-up page**
`app/login/page.tsx` with email + password, a sign-up/sign-in toggle, and Supabase error messages shown.
- AC: signing up creates a user in Supabase Authentication -> Users.
- AC: signing in redirects to `/workouts` (`router.push` then `router.refresh()`).
- AC: wrong password shows an error and does not redirect.

**A3. Sign out**
Sign out button on `/workouts` calls `signOut()` and returns to `/login`.
- AC: `sb-` cookies are cleared after signing out.

**A4. Protect pages on the server**
`/workouts` checks `getUser()` on the server and `redirect('/login')` when absent.
- AC: logged out, `/workouts` redirects to `/login`.
- AC: logged in, `/login` can send the user on to `/workouts` (optional).

### Epic B: Authorization in the API layer

**B1. Shared auth helper + 401 on every route**
A helper that creates the server client, calls `getUser()`, and returns `{ supabase, user }` or a `401` response. Apply it to all handlers in `exerciseapi` and `workoutapi` (GET, POST, PUT, DELETE).
- AC: with no session, every route returns `401` and no data.
- AC: no handler touches the database before the auth check.

**B2. Attach `user_id` on create**
Exercise and workout inserts set `user_id` from the verified user.
- AC: new rows show the correct `user_id` in the table editor.
- AC: a `user_id` sent in the request body is ignored.

**B3. Scope reads and writes**
GET lists only the current user's rows; PUT/DELETE filter by `id` **and** `user_id`.
- AC: account B sees none of account A's data.
- AC: account B calling DELETE/PUT on account A's id gets `404` and the row is unchanged.
- AC: `POST /api/workoutapi` rejects `exerciseIds` the user does not own.

**B4. Frontend handles auth failures**
Any `fetch` that returns `401` sends the user to `/login`. Optionally show the user's email next to Sign out.
- AC: expiring/deleting the session while on the page leads to `/login`, not a silent failure.

### Epic C: Email confirmation

**C1. Confirm route and email template**
`app/auth/confirm/route.ts` (PKCE + `verifyOtp`), updated Supabase email template, redirect URLs include `http://localhost:3000`.
- AC: with "Confirm email" turned on, a real sign-up email link signs the user in and lands on `/workouts`.
- AC: an invalid or expired link shows a clear error.

### Epic D: Database hardening (RLS)

**D1. Clean existing data and require `user_id`**
Delete old test rows with a null `user_id` (or assign them to your account), then `alter column user_id set not null` on `exercises` and `workouts`.
- AC: no null `user_id` rows remain; inserts without `user_id` fail.

**D2. Enable RLS and write policies**
RLS on `exercises`, `workouts`, `workout_exercises`. Select/insert/update/delete only where `user_id = auth.uid()`. The join table checks ownership through its parent workout (and the exercise).
- AC: RLS shows as enabled on all three tables.
- AC: policies exist for select, insert, update, delete.

**D3. Verify with two accounts**
Manual test matrix, run once with API scoping and once querying through the Supabase client to confirm RLS holds.
- AC: neither account sees the other's data in the UI or the API.
- AC: logged-out API calls fail (`401`).
- AC: a deliberately unscoped query (temporarily removing the `user_id` filter) still returns only the user's own rows.

### Epic E: Wrap-up

**E1. Quality gate and docs**
- AC: `npm run lint`, `npx tsc --noEmit`, `npm run build` pass; CI green.
- AC: no `console.log` prints user data.
- AC: README updated (auth status, new routes, 401 behavior, setup steps for the Auth URL config).
- AC: PR reviewed by CI, merged, branch deleted.

## 8. Suggested order

A1 -> A2 -> A3 -> A4 -> B1 -> B2 -> B3 -> B4 -> D1 -> D2 -> D3 -> C1 -> E1

C1 can come earlier if you prefer to test with real confirmation sooner. D1 needs B2 and B3 done first so new rows always have a `user_id`.

## 9. Manual test matrix (used in D3)

| Scenario | Expected |
|----------|----------|
| Logged out, open `/workouts` | Redirect to `/login` |
| Logged out, `GET /api/exerciseapi` | `401` |
| User A creates an exercise | Row has A's `user_id` |
| User B lists exercises | Does not include A's |
| User B `DELETE /api/exerciseapi/{A's id}` | `404`, row still exists |
| User B creates a workout with A's exercise id | Rejected |
| Token expires while the page is open | Next request refreshes via proxy, or sends to `/login` |
| Sign out | `sb-` cookies cleared, `/workouts` redirects |

## 10. Risks and notes

- **Cookie loss in the proxy:** returning a new response instead of the one with the cookies silently logs users out. See D2.
- **Orphaned data:** existing null-`user_id` rows disappear from the UI once reads are scoped. Delete or reassign them in D1.
- **Join table policy:** `workout_exercises` has no `user_id` of its own, so its policy must reference the parent workout.
- **Redirect loops:** the proxy must not redirect `/login` or `/auth/*`.
- **Env vars:** `.env.local` names must match what `proxy`, `client.ts`, and `server.ts` read; restart the dev server after changes.
- **Deploy dependency:** Vercel needs the Supabase Site URL and redirect URLs updated for the production domain (done during deployment, not this sprint).

## 11. Definition of done (sprint)

- Every story's AC is checked.
- Two-account test passes at both the API and the database layer.
- CI is green on the merge PR.
- README reflects the current auth behavior.
