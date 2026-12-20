# Booking database release gate

Do not deploy the updated signed-in app against the old schema. It needs
`migration-booking-integrity.sql`. For a fresh disposable project, run `schema.sql`,
then `migration-booking-integrity.sql`. For an existing project, make sure the
auth migration is already applied first. The demo uses local data and does not require Supabase.

1. Back up and test using disposable Supabase staging. Use at least one driver and two funded
   riders. Apply the migration as a database owner, one transaction. It restores available
   seats from non-cancelled bookings for assigned rides, without cancelling overbooked tickets.
2. Run `psql -v ON_ERROR_STOP=1 -f supabase/tests/booking-integrity.sql` against disposable
   staging only. The fixture is rolled back. Then use the updated frontend against staging
   to check signup, ride publication, listing and review embeds, wallet history and balance,
   ticket details, booking/cancellation and plate visibility with distinct signed-in accounts.
3. With two independent connections, concurrently request the last seat, and on another pair
   of rides concurrently spend from a wallet that can afford only one. Exactly one booking
   and one debit should succeed in each test. Retry after a timeout, then cancel and retry
   cancellation. Archived or cancelled rides must not be reopened by cancellation.
4. Review open pre-migration wallet bookings and the existing ledger before enabling live
   writes. Historical entries are not proof of a debit for a particular ticket; an old
   ticket can be cancelled, but any manual refund must be reconciled from operator records.
   Do not bulk credit unlinked tickets. Allow the team to resolve any pre-existing overbooked rides.
5. Pause live booking during coordinated release, then deploy the matching web/mobile clients.
   Older versions use direct ledger writes and broad columns: force-update signed-in clients or
   briefly direct them to demo/maintenance mode. If rollback is needed after new bookings,
   disable live booking and repair forward or restore a reconciled point-in-time snapshot;
   do not re-grant insecure policies or revert to the old two-write client.

The live flow supports a fixed 5 DH wallet fare only; points and cotisation remain demo-only.
A cancelled booking cannot be rebooked automatically (avoids replay creating a new charge).
Operator-side wallet corrections should be append-only and obtain the passenger profile row
lock in the same transaction before any debit. Real driver cancellation/refund orchestration
is not provided by this migration.
