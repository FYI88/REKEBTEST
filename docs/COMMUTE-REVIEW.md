# Commute and pickup review

## What this branch is for

Test the find → reserve → pickup flow with synthetic data. Do not invite real riders, apply migrations to the pilot database or publish an APK from this branch without a separate rollout decision.

- The app leads with date, direction and neighborhood and can save a commute as a search shortcut, not an automatic booking.
- Review the exact pickup and fee before reserving. The demo has explicitly simulated times; a live stop with no recorded time should say so.
- Signed-in results do not substitute demo inventory. The request form can retain the existing search details; demo responses are not evidence that a real driver was notified.
- The local ticket copy is read-only. Test device offline behavior separately; browser storage is not a promise that a cold browser tab loads offline.

## Acceptance checks

1. One selected pickup should remain the same in the reservation confirmation and ticket, including the time when known. Test the second pickup, not only the departure stop.
2. Test empty live results, an API failure, and demo mode separately. A live rider must not end up booking a seed/demo ride.
3. Sign out, then sign in as a different synthetic account. The second account must not see the first account’s saved ticket.
4. In a disposable database, test one-seat contention, repeated submissions, insufficient balance, a failed debit, cancellation and a repeated cancellation. Check that wallet, booking, and available seats agree and that a public display profile has no email, student ID or document references.
5. On a physical Android phone, check fullscreen after resume, airplane mode, readability of a previously saved ticket, and map recovery after reconnecting.

Do not run the database migration on live data until the isolated test passes and the existing-data/rollback plan has been reviewed. The demo.6 download remains unchanged.
