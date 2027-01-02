# Contest G: account lifecycle (server)

Tests: `server/tests/contest-g/account-lifecycle.contest.js`, run `node --test tests/contest-g/` on a test database (`TEST_PG_URL`). Open defects are marked `todo`: the test asserts the safe behaviour, fails today and becomes a normal pass after the fix. The `contest-g.yml` workflow is optional (`continue-on-error`). The round 4 defects (PR 621) are not repeated.

| Test | Area | Status | Risk | Summary |
|---|---|---|---|---|
| G-01, G-02 | Register with a taken e-mail | ok | low | Same answer for a new, a waiting and a taken address; a foreign try does not change the account. Residual risk: response timing (row insert and letter only for a new address), not tested |
| G-03 | E-mail case | ok | low | The address is lower-cased at registration and sign-in |
| G-04 | Unicode doubles | open | medium | No NFKC: a full-width `ａ` creates a second account |
| G-05 | Unicode doubles | open | medium | Invisible characters (U+200B) pass the address rule |
| G-06 | Unicode doubles | open | medium | Cyrillic `а` for Latin: a second account, spoofed invitation target |
| G-07..G-09 | E-mail confirmation | ok | low | One-time token, a newer link revokes the older, expiry is enforced |
| G-10 | E-mail confirmation | open | medium | After a password reset on an unconfirmed account the old confirmation link still returns a full session without the password (`confirm-email` does not check that the user row was updated) |
| G-11 | Password reset | ok | low | One-time token, a new request revokes the old one |
| G-12, G-15 | Session revocation | ok | low | A reset ends all refresh tokens including a just-rotated one; a replay after the grace window ends the family |
| G-13 | Session revocation | open | low | The `iat < passwordChangedAt` check is in seconds: an access token issued in the same second survives a reset (up to 10 minutes). Switching to `<=` would break sign-in right after confirmation; a session version counter is needed |
| G-14 | Session revocation | ok | low | An access token from before the reset is rejected |
| G-16 | Password change | gap | medium | No `POST /api/me/password`: a signed-in user cannot change the password and end other sessions without the mailbox |
| G-17 | E-mail change | gap | low | No address change (letter to the new address, password check) |
| G-18 | Sessions | gap | low | No list or revoke of own sessions |
| G-19 | Account deletion | ok | low | Tokens, projects, sign-in and waitlist entry go; the address can be registered again, the new account is empty |
| G-20, G-22 | Deletion: what stays | ok, with a caveat | medium | Owner projects, members and invitations go by cascade; members get no warning. Recommendation: block deleting the owner of a shared project without a hand-over |
| G-21 | Deletion: what stays | open | low | Invitations to the address of a deleted account stay (keyed by address text) and show to the next owner of the address |
| G-23 | Deletion | ok | low | Not deleted without the right password |
| G-24 | Data export | gap | medium | No `GET /api/me/export` (right of access and portability) |

The server has no comments table, so their fate on deletion was not tested.
