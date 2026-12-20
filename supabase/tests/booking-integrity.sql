-- Run only against a fresh local or disposable staging Supabase database after the booking migration.
-- This validates SQL/role behavior. A multi-connection and PostgREST smoke test is still a release gate.
begin;

create function pg_temp.expect(ok boolean, description text) returns void
language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'Assertion failed: %', description; end if;
end
$$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('18100000-0000-4000-8000-000000000001', 'fixture-driver@etu.uae.ac.ma', '{"full_name":"Test Driver","cne":"driver-private","role":"conducteur","filiere":"Réseaux"}'),
  ('18100000-0000-4000-8000-000000000002', 'fixture-passenger@etu.uae.ac.ma', '{"full_name":"Test Passenger"}'),
  ('18100000-0000-4000-8000-000000000003', 'fixture-other@etu.uae.ac.ma', '{"full_name":"Test Other"}');

insert into public.trips (id, driver_id, driver_name, from_quarter, pickups, departure_date, departure_time,
  slot, vehicle, seats_total, seats_left, plate) values
  ('18100000-0000-4000-8000-000000000011', '18100000-0000-4000-8000-000000000001', 'Test Driver', 'Quartier A',
   '[" Place A ","Arrêt B",null,{"name":"Arrêt invalide"}]', current_date + 2, '07:30', 'Matin', 'Voiture', 1, 1, 'fixture-plate'),
  ('18100000-0000-4000-8000-000000000012', '18100000-0000-4000-8000-000000000001', 'Test Driver', 'Quartier A',
   '["Place A"]', current_date + 3, '07:30', 'Matin', 'Voiture', 2, 2, null),
  ('18100000-0000-4000-8000-000000000013', '18100000-0000-4000-8000-000000000001', 'Test Driver', 'Quartier A',
   '["Place A"]', current_date + 4, '07:30', 'Matin', 'Voiture', 1, 0, null),
  ('18100000-0000-4000-8000-000000000014', '18100000-0000-4000-8000-000000000001', 'Test Driver', 'Quartier A',
   '["Place A"]', current_date - 1, '07:30', 'Matin', 'Voiture', 1, 1, null),
  ('18100000-0000-4000-8000-000000000015', null, 'Seed Driver', 'Quartier A',
   '["Place A"]', current_date + 2, '07:30', 'Matin', 'Voiture', 1, 1, null);

insert into public.wallet_transactions (user_id, label, amount, kind)
values ('18100000-0000-4000-8000-000000000002', 'Solde de test', 5, 'recharge');

insert into public.bookings (id, trip_id, passenger_id, pickup, pay)
values ('18100000-0000-4000-8000-000000000021', '18100000-0000-4000-8000-000000000013',
  '18100000-0000-4000-8000-000000000003', 'Place A', 'wallet');

select pg_temp.expect(not has_function_privilege('anon', 'public.book_ride_seat(uuid,text,text)', 'execute'), 'anonymous cannot book');
select pg_temp.expect(not has_column_privilege('authenticated','public.trips','plate','select'), 'private plate excluded from direct reads');
select pg_temp.expect(not has_table_privilege('authenticated','public.bookings','insert,update,delete'), 'member ledger writes use the RPCs');
select pg_temp.expect(not has_table_privilege('authenticated','public.wallet_transactions','insert,update,delete'), 'member wallet writes use the RPCs');
select pg_temp.expect(not has_column_privilege('authenticated','public.ratings','from_id','select'), 'private reviewer identifier excluded');
select pg_temp.expect(not has_table_privilege('anon','public.ride_driver_display','select'), 'driver directory requires sign-in');

set local role authenticated;
select set_config('request.jwt.claim.sub', '18100000-0000-4000-8000-000000000002', true);

select pg_temp.expect((select count(*) = 1 from public.profiles), 'member sees only their own profile');
select pg_temp.expect((select count(*) = 1 from public.ride_driver_display where role = 'conducteur' and filiere = 'Réseaux'), 'minimal driver display remains available');
select pg_temp.expect((select count(*) = 0 from public.read_trip_plates(array['18100000-0000-4000-8000-000000000011'::uuid])), 'no plate before booking');

do $$
begin
  begin perform public.book_ride_seat('18100000-0000-4000-8000-000000000011', 'Non planifié', 'wallet');
    raise exception 'Expected invalid pickup';
  exception when raise_exception then if sqlerrm <> 'RKEB_INVALID_PICKUP' then raise; end if; end;
  begin perform public.book_ride_seat('18100000-0000-4000-8000-000000000011', 'Place A', 'points');
    raise exception 'Expected unsupported payment rejection';
  exception when raise_exception then if sqlerrm <> 'RKEB_WALLET_ONLY' then raise; end if; end;
  begin perform public.book_ride_seat('18100000-0000-4000-8000-000000000014', 'Place A', 'wallet');
    raise exception 'Expected past departure rejection';
  exception when raise_exception then if sqlerrm <> 'RKEB_RIDE_UNAVAILABLE' then raise; end if; end;
  begin perform public.book_ride_seat('18100000-0000-4000-8000-000000000015', 'Place A', 'wallet');
    raise exception 'Expected unassigned ride rejection';
  exception when raise_exception then if sqlerrm <> 'RKEB_RIDE_UNAVAILABLE' then raise; end if; end;
end
$$;

select pg_temp.expect(public.read_my_wallet_balance() = 5, 'failed transactions leave balance untouched');
select set_config('rkeb.fixture_booking', public.book_ride_seat('18100000-0000-4000-8000-000000000011', 'Place A', 'wallet')::text, true);
select pg_temp.expect(public.book_ride_seat('18100000-0000-4000-8000-000000000011', 'Place A', 'wallet')::text =
  current_setting('rkeb.fixture_booking'), 'repeated book returns original booking');
select pg_temp.expect(public.read_my_wallet_balance() = 0, 'booking debits only once');
select pg_temp.expect((select count(*) = 1 from public.wallet_transactions where kind = 'trajet'), 'one debit recorded');
select pg_temp.expect((select seats_left = 0 and status = 'complet' from public.trips where id = '18100000-0000-4000-8000-000000000011'), 'last seat is reserved');
select pg_temp.expect((select pickup = 'Place A' from public.bookings where id = current_setting('rkeb.fixture_booking')::uuid), 'confirmed pickup is saved');
select pg_temp.expect((select plate = 'fixture-plate' from public.read_trip_plates(array['18100000-0000-4000-8000-000000000011'::uuid])), 'booked passenger can see plate');

do $$
begin
  begin perform public.book_ride_seat('18100000-0000-4000-8000-000000000012', 'Place A', 'wallet');
    raise exception 'Expected insufficient balance';
  exception when raise_exception then if sqlerrm <> 'RKEB_LOW_BALANCE' then raise; end if; end;
  begin perform public.book_ride_seat('18100000-0000-4000-8000-000000000011', 'Arrêt B', 'wallet');
    raise exception 'Expected existing booking to block a different pickup';
  exception when raise_exception then if sqlerrm <> 'RKEB_BOOKING_EXISTS' then raise; end if; end;
end
$$;
select pg_temp.expect((select seats_left = 2 from public.trips where id = '18100000-0000-4000-8000-000000000012'), 'insufficient balance leaves seats untouched');

select set_config('request.jwt.claim.sub', '18100000-0000-4000-8000-000000000003', true);
select pg_temp.expect((select count(*) = 0 from public.read_trip_plates(array['18100000-0000-4000-8000-000000000011'::uuid])), 'unrelated member cannot see private plate');
do $$
begin
  begin perform public.book_ride_seat('18100000-0000-4000-8000-000000000011', 'Place A', 'wallet');
    raise exception 'Expected full ride rejection';
  exception when raise_exception then if sqlerrm <> 'RKEB_RIDE_FULL' then raise; end if; end;
  begin perform public.cancel_ride_booking(current_setting('rkeb.fixture_booking')::uuid);
    raise exception 'Expected ownership check';
  exception when raise_exception then if sqlerrm <> 'RKEB_BOOKING_UNAVAILABLE' then raise; end if; end;
end
$$;
select pg_temp.expect(public.cancel_ride_booking('18100000-0000-4000-8000-000000000021') = 0, 'unlinked legacy booking does not mint a refund');
select pg_temp.expect(public.read_my_wallet_balance() = 0, 'legacy cancellation leaves ledger untouched');

select set_config('request.jwt.claim.sub', '18100000-0000-4000-8000-000000000002', true);
select pg_temp.expect(public.cancel_ride_booking(current_setting('rkeb.fixture_booking')::uuid) = 5, 'booked wallet debit is refunded exactly');
select pg_temp.expect(public.cancel_ride_booking(current_setting('rkeb.fixture_booking')::uuid) = 0, 'cancellation replay is a no-op');
select pg_temp.expect(public.read_my_wallet_balance() = 5, 'refund restores balance');
select pg_temp.expect((select count(*) = 1 from public.wallet_transactions where kind = 'remboursement'), 'single refund recorded');
select pg_temp.expect((select seats_left = 1 and status = 'ouvert' from public.trips where id = '18100000-0000-4000-8000-000000000011'), 'seat is released and ride reopens');
select pg_temp.expect((select count(*) = 0 from public.read_trip_plates(array['18100000-0000-4000-8000-000000000011'::uuid])), 'cancelled passenger loses plate access');

rollback;
