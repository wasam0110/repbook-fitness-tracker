create table if not exists public.nutrition_ai_consents (
  user_id uuid primary key references auth.users (id) on delete cascade,
  ai_meal_suggestions_enabled boolean not null default false,
  consent_notice_version text check (
    consent_notice_version is null
    or char_length(btrim(consent_notice_version)) between 1 and 80
  ),
  consented_at timestamptz,
  revoked_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint nutrition_ai_consent_requires_notice
    check (
      not ai_meal_suggestions_enabled
      or (consent_notice_version is not null and consented_at is not null and revoked_at is null)
    )
);

create table if not exists public.user_dietary_restrictions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  restriction_key text not null check (char_length(btrim(restriction_key)) between 1 and 120),
  category text not null check (category in ('dietary_pattern', 'intolerance', 'religious', 'ethical', 'other')),
  label text not null check (char_length(btrim(label)) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint user_dietary_restrictions_owner_key unique (user_id, restriction_key)
);

create table if not exists public.user_food_allergies (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  allergen_key text not null check (char_length(btrim(allergen_key)) between 1 and 120),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 120),
  avoid_cross_contact boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint user_food_allergies_owner_key unique (user_id, allergen_key)
);

alter table public.nutrition_ai_consents enable row level security;
alter table public.user_dietary_restrictions enable row level security;
alter table public.user_food_allergies enable row level security;

revoke all on table public.nutrition_ai_consents from anon, authenticated;
revoke all on table public.user_dietary_restrictions from anon, authenticated;
revoke all on table public.user_food_allergies from anon, authenticated;
grant select, insert, update, delete on table public.nutrition_ai_consents to authenticated;
grant select, insert, update, delete on table public.user_dietary_restrictions to authenticated;
grant select, insert, update, delete on table public.user_food_allergies to authenticated;

drop policy if exists "nutrition consent owner select" on public.nutrition_ai_consents;
drop policy if exists "nutrition consent owner insert" on public.nutrition_ai_consents;
drop policy if exists "nutrition consent owner update" on public.nutrition_ai_consents;
drop policy if exists "nutrition consent owner delete" on public.nutrition_ai_consents;
create policy "nutrition consent owner select" on public.nutrition_ai_consents
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "nutrition consent owner insert" on public.nutrition_ai_consents
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "nutrition consent owner update" on public.nutrition_ai_consents
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "nutrition consent owner delete" on public.nutrition_ai_consents
  for delete to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "dietary restrictions owner select" on public.user_dietary_restrictions;
drop policy if exists "dietary restrictions owner insert" on public.user_dietary_restrictions;
drop policy if exists "dietary restrictions owner update" on public.user_dietary_restrictions;
drop policy if exists "dietary restrictions owner delete" on public.user_dietary_restrictions;
create policy "dietary restrictions owner select" on public.user_dietary_restrictions
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "dietary restrictions owner insert" on public.user_dietary_restrictions
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "dietary restrictions owner update" on public.user_dietary_restrictions
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "dietary restrictions owner delete" on public.user_dietary_restrictions
  for delete to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "food allergies owner select" on public.user_food_allergies;
drop policy if exists "food allergies owner insert" on public.user_food_allergies;
drop policy if exists "food allergies owner update" on public.user_food_allergies;
drop policy if exists "food allergies owner delete" on public.user_food_allergies;
create policy "food allergies owner select" on public.user_food_allergies
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "food allergies owner insert" on public.user_food_allergies
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "food allergies owner update" on public.user_food_allergies
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "food allergies owner delete" on public.user_food_allergies
  for delete to authenticated using ((select auth.uid()) = user_id);

create or replace function public.save_nutrition_settings(
  p_ai_meal_suggestions_enabled boolean,
  p_consent_notice_version text,
  p_restrictions jsonb,
  p_allergies jsonb
)
returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_restrictions is null or jsonb_typeof(p_restrictions) <> 'array' then
    raise exception 'Invalid dietary restrictions payload' using errcode = '22023';
  end if;
  if jsonb_array_length(p_restrictions) > 50 then
    raise exception 'Invalid dietary restrictions payload' using errcode = '22023';
  end if;
  if p_allergies is null or jsonb_typeof(p_allergies) <> 'array' then
    raise exception 'Invalid food allergies payload' using errcode = '22023';
  end if;
  if jsonb_array_length(p_allergies) > 50 then
    raise exception 'Invalid food allergies payload' using errcode = '22023';
  end if;
  if p_ai_meal_suggestions_enabled and coalesce(char_length(btrim(p_consent_notice_version)), 0) not between 1 and 80 then
    raise exception 'Consent notice version required for opt-in' using errcode = '22023';
  end if;

  insert into public.nutrition_ai_consents as saved (
    user_id, ai_meal_suggestions_enabled, consent_notice_version, consented_at, revoked_at, updated_at
  ) values (
    current_user_id,
    p_ai_meal_suggestions_enabled,
    case when p_ai_meal_suggestions_enabled then btrim(p_consent_notice_version) else null end,
    case when p_ai_meal_suggestions_enabled then now() else null end,
    null,
    now()
  )
  on conflict (user_id) do update
  set ai_meal_suggestions_enabled = excluded.ai_meal_suggestions_enabled,
      consent_notice_version = case
        when excluded.ai_meal_suggestions_enabled then excluded.consent_notice_version
        else saved.consent_notice_version
      end,
      consented_at = case
        when excluded.ai_meal_suggestions_enabled
          and (not saved.ai_meal_suggestions_enabled
            or saved.consent_notice_version is distinct from excluded.consent_notice_version)
          then now()
        else saved.consented_at
      end,
      revoked_at = case
        when not excluded.ai_meal_suggestions_enabled and saved.ai_meal_suggestions_enabled then now()
        when excluded.ai_meal_suggestions_enabled then null
        else saved.revoked_at
      end,
      updated_at = now();

  delete from public.user_dietary_restrictions where user_id = current_user_id;
  insert into public.user_dietary_restrictions (user_id, restriction_key, category, label)
  select current_user_id, item.restriction_key, item.category, item.label
  from jsonb_to_recordset(p_restrictions) as item(restriction_key text, category text, label text);

  delete from public.user_food_allergies where user_id = current_user_id;
  insert into public.user_food_allergies (user_id, allergen_key, display_name, avoid_cross_contact)
  select current_user_id, item.allergen_key, item.display_name, coalesce(item.avoid_cross_contact, true)
  from jsonb_to_recordset(p_allergies) as item(allergen_key text, display_name text, avoid_cross_contact boolean);
end;
$$;

revoke all on function public.save_nutrition_settings(boolean, text, jsonb, jsonb) from public, anon;
grant execute on function public.save_nutrition_settings(boolean, text, jsonb, jsonb) to authenticated;
