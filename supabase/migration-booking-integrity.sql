-- Apply after schema.sql and migration-auth.sql (existing deployments). Coordinate with frontend release.
begin;

alter table public.bookings
  add column if not exists wallet_debit_id uuid references public.wallet_transactions(id) on delete set null;
create unique index if not exists bookings_wallet_debit_once
  on public.bookings (wallet_debit_id) where wallet_debit_id is not null;
create index if not exists wallet_transactions_by_user on public.wallet_transactions (user_id, created_at desc);
create index if not exists bookings_by_passenger on public.bookings (passenger_id, created_at desc);

-- Existing bookings have no trustworthy debit reference. Keep them; don't infer a payment from its label.
-- Reconcile availability from non-cancelled reservations. Overbooked rides stay full; none are auto-cancelled.
with inventory as (
  select t.id, greatest(t.seats_total - count(b.id)::int, 0) as available
  from public.trips t
  left join public.bookings b on b.trip_id = t.id and b.status <> 'annulé'
  where t.driver_id is not null
  group by t.id
)
update public.trips t
set seats_left = i.available,
    status = case
      when t.status not in ('ouvert', 'complet') then t.status
      when i.available = 0 then 'complet' else 'ouvert'
    end
from inventory i where i.id = t.id;

drop policy if exists "profiles read authenticated" on public.profiles;
drop policy if exists "profiles read own" on public.profiles;
create policy "profiles read own" on public.profiles for select to authenticated using (id = auth.uid());
drop policy if exists "profiles insert own" on public.profiles; -- signup trigger is the only member insert route

-- Intentionally exposes only fields used by the ride cards, for people who published a ride.
-- Does not expose names from private profiles, emails, CNEs, photos, or admin status.
create or replace view public.ride_driver_display with (security_barrier = true) as
  select p.id, p.filiere,
         case when p.role = 'conducteur' then 'conducteur'::text else null::text end as role
  from public.profiles p
  where exists (select 1 from public.trips t where t.driver_id = p.id);
revoke all on public.ride_driver_display from public, anon, authenticated;
grant select on public.ride_driver_display to authenticated;

-- Preserve public ride/aggregate review reads without sharing plates or reviewer identities.
revoke select on public.trips, public.ratings from public, anon, authenticated;
revoke select (plate) on public.trips from public, anon, authenticated;
revoke select (from_id, to_id) on public.ratings from public, anon, authenticated;
grant select (
  id, driver_id, driver_name, from_quarter, pickups, departure_date, departure_time,
  arrival_time, slot, vehicle, car, ambiance, seats_total, seats_left, price,
  recurring, last_minute, status, created_at
) on public.trips to anon, authenticated;
grant select (id, trip_id, stars, comment, created_at) on public.ratings to anon, authenticated;

drop policy if exists "trips insert driver" on public.trips;
create policy "trips insert driver" on public.trips for insert to authenticated with check (
  driver_id = auth.uid() and status = 'ouvert' and price = 5 and seats_left = seats_total
  and case when jsonb_typeof(pickups) = 'array' then pickups <> '[]'::jsonb and not exists (
    select 1 from jsonb_array_elements(pickups) as element(value)
    where jsonb_typeof(element.value) <> 'string'
      or (element.value #>> '{}') ~ '^[[:space:]]*$'
  ) else false end
  and (departure_date + departure_time) > (statement_timestamp() at time zone 'Africa/Casablanca')
);
drop policy if exists "trips update driver" on public.trips; -- no client trip editor; seat changes use the RPCs

drop policy if exists "bookings insert own" on public.bookings;
drop policy if exists "bookings update own" on public.bookings;
drop policy if exists "wallet insert own" on public.wallet_transactions;
-- Even an authenticated admin uses a separate service/operator workflow for ledger writes.
revoke insert, update, delete on public.bookings, public.wallet_transactions from public, anon, authenticated;
drop policy if exists "recharges insert own" on public.recharge_requests;
create policy "recharges insert own" on public.recharge_requests
  for insert to authenticated with check (user_id = auth.uid() and status = 'pending');

drop policy if exists "messages read participants" on public.messages;
create policy "messages read participants" on public.messages for select to authenticated using (
  exists (
    select 1 from public.bookings b
    where b.trip_id = messages.trip_id and b.passenger_id = auth.uid() and b.status = 'confirmé'
  )
  or exists (select 1 from public.trips t where t.id = messages.trip_id and t.driver_id = auth.uid())
);
drop policy if exists "messages insert own" on public.messages;
create policy "messages insert own" on public.messages for insert to authenticated with check (
  sender_id = auth.uid() and (
    exists (
      select 1 from public.bookings b
      where b.trip_id = messages.trip_id and b.passenger_id = auth.uid() and b.status = 'confirmé'
    )
    or exists (select 1 from public.trips t where t.id = messages.trip_id and t.driver_id = auth.uid())
  )
);

create or replace function public.read_trip_plates(p_trip_ids uuid[])
returns table(trip_id uuid, plate text)
language sql stable security definer set search_path = '' as $$
  select t.id, t.plate
  from public.trips t
  where t.id = any(p_trip_ids) and auth.uid() is not null and (
    t.driver_id = auth.uid() or public.is_admin() or exists (
      select 1 from public.bookings b
      where b.trip_id = t.id and b.passenger_id = auth.uid() and b.status in ('confirmé', 'terminé')
    )
  )
$$;

create or replace function public.read_my_wallet_balance()
returns bigint
language sql stable security invoker set search_path = '' as $$
  select coalesce(sum(w.amount), 0)
  from public.wallet_transactions w
  where auth.uid() is not null and w.user_id = auth.uid()
$$;

create or replace function public.book_ride_seat(p_trip_id uuid, p_pickup text, p_pay text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_ride public.trips%rowtype;
  v_existing public.bookings%rowtype;
  v_booking_id uuid;
  v_debit_id uuid;
  v_balance bigint;
  v_route text;
  v_pickup text := regexp_replace(p_pickup, '^[[:space:]]+|[[:space:]]+$', '', 'g');
begin
  if v_user is null then raise exception 'RKEB_AUTH_REQUIRED'; end if;

  -- Always lock the trip before locking the passenger wallet. This serializes last-seat
  -- requests and keeps two bookings on different trips from spending the same balance.
  select * into v_ride from public.trips where id = p_trip_id for update;
  if not found or v_ride.driver_id is null then raise exception 'RKEB_RIDE_UNAVAILABLE'; end if;
  if v_ride.driver_id = v_user then raise exception 'RKEB_OWN_RIDE'; end if;

  select * into v_existing from public.bookings where trip_id = v_ride.id and passenger_id = v_user;
  if found then
    if v_existing.status = 'annulé' then raise exception 'RKEB_ALREADY_CANCELLED'; end if;
    if regexp_replace(v_existing.pickup, '^[[:space:]]+|[[:space:]]+$', '', 'g') is distinct from v_pickup
       or v_existing.pay is distinct from p_pay then
      raise exception 'RKEB_BOOKING_EXISTS';
    end if;
    return v_existing.id;
  end if;

  if v_ride.status not in ('ouvert', 'complet')
     or (v_ride.departure_date + v_ride.departure_time) <= (clock_timestamp() at time zone 'Africa/Casablanca') then
    raise exception 'RKEB_RIDE_UNAVAILABLE';
  end if;
  if v_ride.status = 'complet' or v_ride.seats_left <= 0 then raise exception 'RKEB_RIDE_FULL'; end if;
  if v_pickup is null or v_pickup = '' or jsonb_typeof(v_ride.pickups) <> 'array' then
    raise exception 'RKEB_INVALID_PICKUP';
  end if;
  if not exists (
    select 1 from jsonb_array_elements(v_ride.pickups) as element(value)
    where jsonb_typeof(element.value) = 'string'
      and regexp_replace(element.value #>> '{}', '^[[:space:]]+|[[:space:]]+$', '', 'g') = v_pickup
  ) then
    raise exception 'RKEB_INVALID_PICKUP';
  end if;
  if p_pay is distinct from 'wallet' then raise exception 'RKEB_WALLET_ONLY'; end if;
  -- This release and the UI advertise a fixed fare. Reject a misconfigured ride rather than overcharging.
  if v_ride.price <> 5 then raise exception 'RKEB_RIDE_UNAVAILABLE'; end if;

  perform 1 from public.profiles where id = v_user for update;
  if not found then raise exception 'RKEB_AUTH_REQUIRED'; end if;
  select coalesce(sum(amount), 0) into v_balance from public.wallet_transactions where user_id = v_user;
  if v_balance < v_ride.price then raise exception 'RKEB_LOW_BALANCE'; end if;
  v_route := case when v_ride.slot = 'Matin' then v_ride.from_quarter || ' → ENSA'
                  else 'ENSA → ' || v_ride.from_quarter end;

  insert into public.wallet_transactions (user_id, label, amount, kind)
  values (v_user, 'Trajet ' || v_route, -v_ride.price, 'trajet')
  returning id into v_debit_id;
  insert into public.bookings (trip_id, passenger_id, pickup, pay, wallet_debit_id)
  values (v_ride.id, v_user, v_pickup, 'wallet', v_debit_id)
  returning id into v_booking_id;
  update public.trips
  set seats_left = seats_left - 1, status = case when seats_left = 1 then 'complet' else 'ouvert' end
  where id = v_ride.id;
  return v_booking_id;
end
$$;

create or replace function public.cancel_ride_booking(p_booking_id uuid)
returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_trip_id uuid;
  v_ride public.trips%rowtype;
  v_booking public.bookings%rowtype;
  v_remaining int;
  v_refund int := 0;
  v_route text;
begin
  if v_user is null then raise exception 'RKEB_AUTH_REQUIRED'; end if;
  select trip_id into v_trip_id from public.bookings
  where id = p_booking_id and passenger_id = v_user;
  if not found then raise exception 'RKEB_BOOKING_UNAVAILABLE'; end if;

  select * into v_ride from public.trips where id = v_trip_id for update;
  if not found then raise exception 'RKEB_BOOKING_UNAVAILABLE'; end if;
  select * into v_booking from public.bookings where id = p_booking_id and passenger_id = v_user for update;
  if not found then raise exception 'RKEB_BOOKING_UNAVAILABLE'; end if;
  if v_booking.status = 'annulé' then return 0; end if;
  if v_booking.status <> 'confirmé' or v_ride.status = 'terminé'
     or (v_ride.status <> 'annulé'
         and (v_ride.departure_date + v_ride.departure_time) <= (clock_timestamp() at time zone 'Africa/Casablanca')) then
    raise exception 'RKEB_BOOKING_UNAVAILABLE';
  end if;

  perform 1 from public.profiles where id = v_user for update;
  if not found then raise exception 'RKEB_AUTH_REQUIRED'; end if;
  if v_booking.pay = 'wallet' and v_booking.wallet_debit_id is not null then
    select -amount into v_refund
    from public.wallet_transactions
    where id = v_booking.wallet_debit_id and user_id = v_user and kind = 'trajet' and amount < 0;
    if not found then raise exception 'RKEB_BOOKING_UNAVAILABLE'; end if;
    v_route := case when v_ride.slot = 'Matin' then v_ride.from_quarter || ' → ENSA'
                    else 'ENSA → ' || v_ride.from_quarter end;
    insert into public.wallet_transactions (user_id, label, amount, kind)
    values (v_user, 'Remboursement : ' || v_route, v_refund, 'remboursement');
  end if;

  update public.bookings set status = 'annulé' where id = v_booking.id;
  select greatest(v_ride.seats_total - count(*)::int, 0) into v_remaining
  from public.bookings where trip_id = v_ride.id and status <> 'annulé';
  update public.trips
  set seats_left = v_remaining,
      status = case when status not in ('ouvert', 'complet') then status
                    when v_remaining = 0 then 'complet' else 'ouvert' end
  where id = v_ride.id;
  return v_refund;
end
$$;

revoke all on function public.book_ride_seat(uuid, text, text), public.cancel_ride_booking(uuid),
  public.read_trip_plates(uuid[]), public.read_my_wallet_balance() from public, anon, authenticated;
grant execute on function public.book_ride_seat(uuid, text, text), public.cancel_ride_booking(uuid),
  public.read_trip_plates(uuid[]), public.read_my_wallet_balance() to authenticated;

notify pgrst, 'reload schema';
commit;
