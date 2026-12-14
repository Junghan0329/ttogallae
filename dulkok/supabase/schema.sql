-- 또갈래 Supabase 스키마
-- Supabase 대시보드 → SQL Editor → New query 에 전체를 붙여넣고 Run.
-- 여러 번 실행해도 안전하도록 작성했다 (create if not exists / or replace / drop policy if exists).

-- ─────────────────────────────────────────────
-- 1. 테이블
-- ─────────────────────────────────────────────

-- 사용자 프로필 (auth.users 1:1)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 10),
  avatar_emoji text not null default '🐻' check (char_length(avatar_emoji) <= 16),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 커플 (두 사람이 공유하는 기록장)
create table if not exists public.couples (
  id uuid primary key default gen_random_uuid(),
  anniversary_date date not null,
  invite_code text unique, -- 상대가 들어오면 null 로 지운다
  invite_expires_at timestamptz, -- 초대 코드는 7일만 유효 (regenerate_invite 로 다시 발급)
  -- 만든 사람이 탈퇴해도 짝꿍의 기록장은 남도록 set null
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 커플 구성원: 한 사람은 한 커플에만, 한 커플은 최대 두 자리(partner_a / partner_b)
create table if not exists public.couple_members (
  couple_id uuid not null references public.couples (id) on delete cascade,
  user_id uuid not null unique references auth.users (id) on delete cascade,
  slot text not null check (slot in ('partner_a', 'partner_b')),
  joined_at timestamptz not null default now(),
  primary key (couple_id, user_id),
  unique (couple_id, slot)
);

-- 데이트 기록
create table if not exists public.visits (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples (id) on delete cascade,
  place_name text not null check (char_length(place_name) between 1 and 40),
  region text not null default '' check (char_length(region) <= 20),
  address text check (char_length(address) <= 80),
  phone text check (char_length(phone) <= 20),
  -- AND 는 단락 평가가 보장되지 않아서 case 로 배열일 때만 길이를 잰다
  links jsonb not null default '[]'::jsonb
    check (case when jsonb_typeof(links) = 'array' then jsonb_array_length(links) <= 5 else false end),
  info_note text check (char_length(info_note) <= 120),
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  kakao_place_id text,
  category text not null check (category in ('cafe','restaurant','bar','exhibition','outdoor','travel','activity','etc')),
  visit_date date not null,
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_by_slot text check (created_by_slot in ('partner_a', 'partner_b')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- 사진·후기가 (visit_id, couple_id) 복합 외래키로 묶이도록: 다른 커플 기록에 붙는 걸 스키마 차원에서 차단
  unique (id, couple_id)
);
create index if not exists visits_couple_date_idx on public.visits (couple_id, visit_date desc);

-- 사진 메타데이터 (실제 파일은 Storage 'photos' 버킷: {couple_id}/{visit_id}/{photo_id}.jpg)
create table if not exists public.photos (
  id uuid primary key default gen_random_uuid(),
  visit_id uuid not null,
  couple_id uuid not null references public.couples (id) on delete cascade,
  storage_path text not null unique,
  mime_type text not null default 'image/jpeg',
  width int,
  height int,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  foreign key (visit_id, couple_id) references public.visits (id, couple_id) on delete cascade,
  check (storage_path like couple_id::text || '/' || visit_id::text || '/%' and storage_path not like '%..%')
);
create index if not exists photos_visit_idx on public.photos (visit_id, sort_order);

-- 파트너별 후기 (기록당 자리마다 하나)
create table if not exists public.reviews (
  visit_id uuid not null,
  slot text not null check (slot in ('partner_a', 'partner_b')),
  couple_id uuid not null references public.couples (id) on delete cascade,
  author_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  rating numeric(2, 1) not null check (rating between 0.5 and 5 and rating * 2 = floor(rating * 2)),
  revisit_intent text not null check (revisit_intent in ('yes', 'maybe', 'no')),
  comment text not null default '' check (char_length(comment) <= 200),
  highlight text check (char_length(highlight) <= 40),
  updated_at timestamptz not null default now(),
  primary key (visit_id, slot),
  foreign key (visit_id, couple_id) references public.visits (id, couple_id) on delete cascade
);

-- 초대 코드 입력 실패 기록 (무차별 대입 방지: 15분에 10번까지). 클라이언트는 접근 불가, RPC 안에서만 쓴다
create table if not exists public.join_attempts (
  user_id uuid not null references auth.users (id) on delete cascade,
  attempted_at timestamptz not null default now()
);
create index if not exists join_attempts_user_idx on public.join_attempts (user_id, attempted_at);

-- 가기 전 공유·예약함 (네이버 지도·카카오맵 등에서 공유한 장소 + 예약 링크 + 한마디)
create table if not exists public.shared_places (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples (id) on delete cascade,
  place_name text not null check (char_length(trim(place_name)) between 1 and 60),
  region text not null default '' check (char_length(region) <= 30),
  address text check (char_length(address) <= 120),
  map_url text check (char_length(map_url) <= 500),
  reservation_url text check (char_length(reservation_url) <= 500),
  note text not null default '' check (char_length(note) <= 200),
  open_at timestamptz,
  source text not null default 'manual' check (source in ('naver', 'kakao', 'manual')),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_by_slot text not null check (created_by_slot in ('partner_a', 'partner_b')),
  seen_by_partner_at timestamptz,
  status text not null default 'saved' check (status in ('saved', 'visited')),
  converted_visit_id uuid references public.visits (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists shared_places_couple_created_idx on public.shared_places (couple_id, created_at desc);
-- 잠금화면 푸시를 이미 보냈는지 (send-push 가 한 번만 보내게). 클라이언트는 못 고친다 (아래 컬럼 단위 grant)
alter table public.shared_places add column if not exists push_sent_at timestamptz;
-- 링크는 http(s) 만. API 로 직접 넣어도 intent: / javascript: 같은 값이 저장되지 않게
alter table public.shared_places drop constraint if exists shared_places_map_url_scheme;
alter table public.shared_places add constraint shared_places_map_url_scheme
  check (map_url is null or map_url ~* '^https?://');
alter table public.shared_places drop constraint if exists shared_places_reservation_url_scheme;
alter table public.shared_places add constraint shared_places_reservation_url_scheme
  check (reservation_url is null or reservation_url ~* '^https?://');

-- 잠금화면 Web Push 구독 (선택: 3순위 알림 켠 기기만 저장)
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  couple_id uuid not null references public.couples (id) on delete cascade,
  endpoint text not null unique check (char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) <= 256),
  auth text not null check (char_length(auth) <= 128),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists push_subscriptions_couple_idx on public.push_subscriptions (couple_id, user_id);

-- ─────────────────────────────────────────────
-- 2. 도우미 함수
-- ─────────────────────────────────────────────

-- 로그인한 사람의 커플 id / 자리. RLS 정책 안에서 재귀 없이 쓰려고 security definer.
create or replace function public.my_couple_id()
returns uuid language sql stable security definer set search_path = ''
as $$ select couple_id from public.couple_members where user_id = auth.uid() $$;

create or replace function public.my_slot()
returns text language sql stable security definer set search_path = ''
as $$ select slot from public.couple_members where user_id = auth.uid() $$;

-- updated_at 자동 갱신
create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = ''
as $$ begin new.updated_at := now(); return new; end $$;

drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();
drop trigger if exists couples_touch on public.couples;
create trigger couples_touch before update on public.couples for each row execute function public.touch_updated_at();
drop trigger if exists visits_touch on public.visits;
create trigger visits_touch before update on public.visits for each row execute function public.touch_updated_at();
drop trigger if exists reviews_touch on public.reviews;
create trigger reviews_touch before update on public.reviews for each row execute function public.touch_updated_at();
drop trigger if exists shared_places_touch on public.shared_places;
create trigger shared_places_touch before update on public.shared_places for each row execute function public.touch_updated_at();
drop trigger if exists push_subscriptions_touch on public.push_subscriptions;
create trigger push_subscriptions_touch before update on public.push_subscriptions for each row execute function public.touch_updated_at();

-- 사귄 날은 미래일 수 없다. DB 는 UTC 라서 한국 날짜 기준으로 비교 (자정~오전 9시에 '오늘'이 막히지 않게)
create or replace function public.check_anniversary()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.anniversary_date > (now() at time zone 'Asia/Seoul')::date then
    raise exception '사귄 날은 오늘보다 뒤일 수 없어';
  end if;
  return new;
end $$;
drop trigger if exists couples_anniversary on public.couples;
create trigger couples_anniversary before insert or update of anniversary_date on public.couples
  for each row execute function public.check_anniversary();

-- 6자리 초대 코드 (헷갈리는 0/O/1/I 제외, 암호학적 난수: gen_random_uuid 의 앞 6바이트)
create or replace function public.gen_invite_code()
returns text language plpgsql volatile set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- 32자 → 256 % 32 = 0 이라 치우침 없음
  bytes bytea;
  code text;
begin
  loop
    bytes := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    code := '';
    for i in 0..5 loop
      code := code || substr(alphabet, (get_byte(bytes, i) % 32) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.couples where invite_code = code);
  end loop;
  return code;
end $$;

-- ─────────────────────────────────────────────
-- 3. 커플 만들기 / 초대 코드로 들어가기 (RPC)
-- ─────────────────────────────────────────────

create or replace function public.create_couple(anniversary date)
returns table (couple_id uuid, invite_code text)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  new_id uuid;
  new_code text;
begin
  if auth.uid() is null then raise exception '로그인이 필요해'; end if;
  if not exists (select 1 from public.profiles where id = auth.uid()) then
    raise exception '프로필을 먼저 만들어줘';
  end if;
  if exists (select 1 from public.couple_members m where m.user_id = auth.uid()) then
    raise exception '이미 커플에 연결돼 있어';
  end if;
  -- 사귄 날이 미래인지는 couples_anniversary 트리거가 한국 날짜 기준으로 검사한다

  new_code := public.gen_invite_code();
  insert into public.couples (anniversary_date, invite_code, invite_expires_at, created_by)
  values (anniversary, new_code, now() + interval '7 days', auth.uid())
  returning id into new_id;
  insert into public.couple_members (couple_id, user_id, slot) values (new_id, auth.uid(), 'partner_a');
  return query select new_id, new_code;
end $$;

-- 코드가 틀렸거나 만료됐으면 null 을 돌려준다 (예외를 던지면 실패 기록까지 롤백되기 때문)
create or replace function public.join_couple(code text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  target uuid;
  expires timestamptz;
  member_count int;
  recent_fails int;
begin
  if auth.uid() is null then raise exception '로그인이 필요해'; end if;
  if not exists (select 1 from public.profiles where id = auth.uid()) then
    raise exception '프로필을 먼저 만들어줘';
  end if;
  if exists (select 1 from public.couple_members m where m.user_id = auth.uid()) then
    raise exception '이미 커플에 연결돼 있어';
  end if;

  delete from public.join_attempts a where a.user_id = auth.uid() and a.attempted_at < now() - interval '1 day';
  select count(*) into recent_fails from public.join_attempts a
  where a.user_id = auth.uid() and a.attempted_at > now() - interval '15 minutes';
  if recent_fails >= 10 then raise exception '코드를 너무 많이 틀렸어. 15분 뒤에 다시 해줘'; end if;

  select c.id, c.invite_expires_at into target, expires from public.couples c
  where c.invite_code = upper(trim(code))
  for update;
  if target is null or expires is null or expires < now() then
    insert into public.join_attempts (user_id) values (auth.uid());
    return null;
  end if;

  select count(*) into member_count from public.couple_members m where m.couple_id = target;
  if member_count >= 2 then raise exception '이미 두 사람이 연결된 기록장이야'; end if;

  insert into public.couple_members (couple_id, user_id, slot) values (target, auth.uid(), 'partner_b');
  update public.couples set invite_code = null, invite_expires_at = null where id = target;
  return target;
end $$;

-- 짝꿍이 아직 안 들어온 기록장의 초대 코드 새로 받기 (만료됐거나 유출이 걱정될 때)
create or replace function public.regenerate_invite()
returns table (invite_code text, invite_expires_at timestamptz)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  cid uuid;
  new_code text;
  new_exp timestamptz;
begin
  cid := public.my_couple_id();
  if cid is null then raise exception '먼저 기록장을 만들어줘'; end if;
  -- join_couple 과 같은 행을 잠가서, 짝꿍이 들어오는 중에 코드가 바뀌지 않게
  perform 1 from public.couples c where c.id = cid for update;
  if (select count(*) from public.couple_members m where m.couple_id = cid) >= 2 then
    raise exception '이미 짝꿍이 연결돼 있어';
  end if;
  new_code := public.gen_invite_code();
  new_exp := now() + interval '7 days';
  update public.couples c set invite_code = new_code, invite_expires_at = new_exp where c.id = cid;
  return query select new_code, new_exp;
end $$;

revoke all on function public.create_couple(date) from public, anon;
revoke all on function public.join_couple(text) from public, anon;
revoke all on function public.regenerate_invite() from public, anon;
revoke all on function public.gen_invite_code() from public, anon, authenticated;
revoke all on function public.my_couple_id() from public, anon;
revoke all on function public.my_slot() from public, anon;
revoke all on function public.touch_updated_at() from public, anon, authenticated;
revoke all on function public.check_anniversary() from public, anon, authenticated;
grant execute on function public.create_couple(date) to authenticated;
grant execute on function public.join_couple(text) to authenticated;
grant execute on function public.regenerate_invite() to authenticated;
grant execute on function public.my_couple_id() to authenticated;
grant execute on function public.my_slot() to authenticated;

-- ─────────────────────────────────────────────
-- 4. RLS: 내 커플 데이터만, 내 후기만
-- ─────────────────────────────────────────────

alter table public.profiles enable row level security;
alter table public.couples enable row level security;
alter table public.couple_members enable row level security;
alter table public.visits enable row level security;
alter table public.photos enable row level security;
alter table public.reviews enable row level security;
alter table public.shared_places enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.join_attempts enable row level security; -- 정책 없음 = 클라이언트 접근 불가
revoke all on public.join_attempts from anon, authenticated;

-- 새 Supabase 프로젝트는 "Grant API access to new tables automatically"가 기본으로 꺼져 있어서
-- Data API로 쓸 테이블 권한을 직접 준다. 어느 행에 접근할지는 아래 RLS 정책이 막는다.
-- (couples, couple_members 는 아래에서 컬럼·동작 단위로 따로 준다)
grant usage on schema public to anon, authenticated;
revoke all on public.profiles, public.visits, public.photos, public.reviews, public.shared_places, public.push_subscriptions from anon;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.visits, public.photos, public.reviews, public.shared_places, public.push_subscriptions to authenticated;
-- shared_places 는 작성자(created_by, created_by_slot)·커플·푸시 발송 기록을 고칠 수 없게 컬럼 단위로만 update 허용
revoke update on public.shared_places from authenticated;
grant update (place_name, region, address, map_url, reservation_url, note, open_at, source, seen_by_partner_at, status, converted_visit_id)
  on public.shared_places to authenticated;

-- profiles: 나와 내 짝꿍 것만 보기, 내 것만 만들기/고치기
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated using (
  id = auth.uid()
  or id in (select m.user_id from public.couple_members m where m.couple_id = public.my_couple_id())
);
drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles for insert to authenticated with check (id = auth.uid());
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- couples: 내 커플만 보기. 만들기는 RPC로만. 고치기는 사귄 날만 (아래 column grant)
drop policy if exists couples_select on public.couples;
create policy couples_select on public.couples for select to authenticated using (id = public.my_couple_id());
drop policy if exists couples_update on public.couples;
create policy couples_update on public.couples for update to authenticated
  using (id = public.my_couple_id()) with check (id = public.my_couple_id());
revoke insert, update, delete on public.couples from anon, authenticated;
grant select on public.couples to authenticated;
grant update (anniversary_date) on public.couples to authenticated;

-- couple_members: 내 커플 구성원만 보기. 추가는 RPC로만
drop policy if exists members_select on public.couple_members;
create policy members_select on public.couple_members for select to authenticated
  using (couple_id = public.my_couple_id());
revoke insert, update, delete on public.couple_members from anon, authenticated;
grant select on public.couple_members to authenticated;

-- visits: 내 커플 기록은 둘 다 읽고 쓸 수 있다
drop policy if exists visits_all on public.visits;
create policy visits_all on public.visits for all to authenticated
  using (couple_id = public.my_couple_id())
  with check (couple_id = public.my_couple_id());

-- photos: 내 커플 것만
drop policy if exists photos_all on public.photos;
create policy photos_all on public.photos for all to authenticated
  using (couple_id = public.my_couple_id())
  with check (
    couple_id = public.my_couple_id()
    and exists (select 1 from public.visits v where v.id = visit_id and v.couple_id = public.my_couple_id())
  );

-- reviews: 읽기는 커플 둘 다, 쓰기·고치기·지우기는 내 자리 후기만
drop policy if exists reviews_select on public.reviews;
create policy reviews_select on public.reviews for select to authenticated using (couple_id = public.my_couple_id());
drop policy if exists reviews_insert on public.reviews;
create policy reviews_insert on public.reviews for insert to authenticated with check (
  couple_id = public.my_couple_id()
  and slot = public.my_slot()
  and author_id = auth.uid()
  and exists (select 1 from public.visits v where v.id = visit_id and v.couple_id = public.my_couple_id())
);
drop policy if exists reviews_update on public.reviews;
create policy reviews_update on public.reviews for update to authenticated
  using (author_id = auth.uid() and slot = public.my_slot() and couple_id = public.my_couple_id())
  with check (
    author_id = auth.uid()
    and slot = public.my_slot()
    and couple_id = public.my_couple_id()
    and exists (select 1 from public.visits v where v.id = visit_id and v.couple_id = public.my_couple_id())
  );
drop policy if exists reviews_delete on public.reviews;
create policy reviews_delete on public.reviews for delete to authenticated
  using (author_id = auth.uid() and slot = public.my_slot() and couple_id = public.my_couple_id());

-- shared_places: 내 커플 공유함만 접근. 작성 시 본인 자리(slot)만 허용
drop policy if exists shared_places_select on public.shared_places;
create policy shared_places_select on public.shared_places for select to authenticated
  using (couple_id = public.my_couple_id());
drop policy if exists shared_places_insert on public.shared_places;
create policy shared_places_insert on public.shared_places for insert to authenticated
  with check (
    couple_id = public.my_couple_id()
    and created_by_slot = public.my_slot()
    and created_by = auth.uid() -- 짝꿍 명의로 만들 수 없게 (send-push 가 created_by 로 권한을 본다)
    and (
      converted_visit_id is null
      or exists (select 1 from public.visits v where v.id = converted_visit_id and v.couple_id = public.my_couple_id())
    )
  );
drop policy if exists shared_places_update on public.shared_places;
create policy shared_places_update on public.shared_places for update to authenticated
  using (couple_id = public.my_couple_id())
  with check (
    couple_id = public.my_couple_id()
    and (
      converted_visit_id is null
      or exists (select 1 from public.visits v where v.id = converted_visit_id and v.couple_id = public.my_couple_id())
    )
  );
drop policy if exists shared_places_delete on public.shared_places;
create policy shared_places_delete on public.shared_places for delete to authenticated
  using (couple_id = public.my_couple_id());

-- push_subscriptions: 본인 기기 구독 정보만 관리
drop policy if exists push_subscriptions_own on public.push_subscriptions;
create policy push_subscriptions_own on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid() and couple_id = public.my_couple_id())
  with check (user_id = auth.uid() and couple_id = public.my_couple_id());

-- ─────────────────────────────────────────────
-- 5. Storage: 사진 버킷 (비공개, 커플 폴더만 접근)
-- ─────────────────────────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "ttogallae photos select" on storage.objects;
create policy "ttogallae photos select" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = public.my_couple_id()::text);
drop policy if exists "ttogallae photos insert" on storage.objects;
create policy "ttogallae photos insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = public.my_couple_id()::text);
drop policy if exists "ttogallae photos update" on storage.objects;
create policy "ttogallae photos update" on storage.objects for update to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = public.my_couple_id()::text)
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = public.my_couple_id()::text);
drop policy if exists "ttogallae photos delete" on storage.objects;
create policy "ttogallae photos delete" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = public.my_couple_id()::text);

-- ─────────────────────────────────────────────
-- 6. 실시간: 짝꿍이 쓴 기록·후기가 바로 보이게
-- ─────────────────────────────────────────────

do $$
declare t text;
begin
  foreach t in array array['visits', 'reviews', 'photos', 'couples', 'couple_members', 'profiles', 'shared_places'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ─────────────────────────────────────────────
-- 7. 계정 합치기 (2026-12-14)
--    이메일로 가입한 계정(남길 계정)에 구글을 연결하려는데, 그 구글로 이미 다른 또갈래 계정이 만들어져 있을 때.
--    ① 남길 계정으로 로그인한 채 start_account_merge() → 15분짜리 일회용 표를 받는다
--    ② 그 구글로 로그인(= 없어질 계정)해서 finish_account_merge(표) → 없어질 계정의 커플·기록을 남길 계정으로 옮기고 지운다
--    ③ 없어질 계정은 로그아웃되고, 사람이 남길 계정의 비밀번호로 다시 로그인하면 앱이 구글 연결을 이어서 묻는다
--       (남길 계정의 토큰은 기기에 보관하지 않는다: 공용 기기에서 다른 사람이 이어받지 못하게)
--    두 계정 모두에 로그인할 수 있어야만 합쳐진다 (표는 남길 계정만, 실행은 없어질 계정만 할 수 있다)
-- ─────────────────────────────────────────────

create table if not exists public.account_merges (
  token uuid primary key default gen_random_uuid(),
  keeper_id uuid not null references auth.users (id) on delete cascade,
  expires_at timestamptz not null default now() + interval '15 minutes'
);
alter table public.account_merges enable row level security; -- 정책 없음 = 클라이언트 접근 불가
revoke all on public.account_merges from anon, authenticated;

create or replace function public.start_account_merge()
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  t uuid;
begin
  if auth.uid() is null then raise exception '로그인이 필요해'; end if;
  delete from public.account_merges m where m.keeper_id = auth.uid() or m.expires_at < now();
  insert into public.account_merges (keeper_id) values (auth.uid()) returning token into t;
  return t;
end $$;

create or replace function public.finish_account_merge(merge_token uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  old_id uuid := auth.uid(); -- 지금 로그인한 계정 = 없어질 계정
  keeper uuid;
  keeper_couple uuid;
  old_couple uuid;
begin
  if old_id is null then raise exception '로그인이 필요해'; end if;
  delete from public.account_merges m where m.token = merge_token and m.expires_at > now()
  returning m.keeper_id into keeper;
  if keeper is null then raise exception '합치기 시간이 지났어. 처음부터 다시 해줘'; end if;
  if keeper = old_id then raise exception '같은 계정이라 합칠 게 없어'; end if;

  select m.couple_id into keeper_couple from public.couple_members m where m.user_id = keeper;
  select m.couple_id into old_couple from public.couple_members m where m.user_id = old_id;
  -- join_couple 과 같이 기록장(couples) 행을 먼저 잠근다. 두 개면 id 순서로 잠가 서로 기다리다 멈추지 않게 한다
  perform 1 from public.couples c where c.id in (keeper_couple, old_couple) order by c.id for update;
  -- 잠근 뒤 다시 읽는다 (그사이 짝꿍이 들어왔을 수 있다)
  select m.couple_id into keeper_couple from public.couple_members m where m.user_id = keeper;
  select m.couple_id into old_couple from public.couple_members m where m.user_id = old_id;

  if old_couple is not null and keeper_couple is not null then
    if old_couple = keeper_couple then
      raise exception '두 계정이 같은 기록장의 두 사람으로 연결돼 있어서 합치면 한쪽 후기가 사라져. 합칠 수 없어';
    end if;
    -- 없어질 계정이 혼자 만들어 둔 빈 기록장(짝꿍·기록·공유 장소 없음)이면 같이 정리한다
    if exists (select 1 from public.couple_members m where m.couple_id = old_couple and m.user_id <> old_id)
       or exists (select 1 from public.visits v where v.couple_id = old_couple)
       or exists (select 1 from public.shared_places s where s.couple_id = old_couple) then
      raise exception '두 계정 모두 기록장이 있어서 합칠 수 없어. 한쪽 기록장을 먼저 정리해줘';
    end if;
    delete from public.couples c where c.id = old_couple;
    old_couple := null;
  end if;

  if old_couple is not null then
    -- 남길 계정은 기록장이 없다 → 없어질 계정의 자리·후기·애칭을 그대로 넘긴다 (기록은 자리 기준이라 그대로 이어진다)
    update public.couple_members m set user_id = keeper where m.user_id = old_id;
    update public.reviews r set author_id = keeper where r.author_id = old_id;
    insert into public.profiles (id, name, avatar_emoji)
    select keeper, p.name, p.avatar_emoji from public.profiles p where p.id = old_id
    on conflict (id) do update set name = excluded.name, avatar_emoji = excluded.avatar_emoji;
    update public.push_subscriptions s set user_id = keeper where s.user_id = old_id;
  end if;
  update public.visits v set created_by = keeper where v.created_by = old_id;
  update public.shared_places s set created_by = keeper where s.created_by = old_id;
  update public.couples c set created_by = keeper where c.created_by = old_id;
  -- 사진 파일 주인 표시도 넘긴다 (권한은 기록장 폴더 기준이라 표시용). 저장소 버전에 따라 칸이 달라도 합치기는 계속한다
  -- owner_id(새 칸)와 owner(옛 칸)를 따로 옮긴다: 한쪽 칸이 없어져도 다른 쪽은 옮겨지게
  begin
    update storage.objects o set owner_id = keeper::text where o.owner_id = old_id::text;
  exception when others then
    null;
  end;
  begin
    update storage.objects o set owner = keeper where o.owner = old_id;
  exception when others then
    null;
  end;

  delete from auth.users u where u.id = old_id; -- 소셜 연결·세션도 같이 지워져서 이제 남길 계정에 연결할 수 있다
  return case when old_couple is not null then 'moved_couple' else 'merged' end;
end $$;

revoke all on function public.start_account_merge() from public, anon;
revoke all on function public.finish_account_merge(uuid) from public, anon;
grant execute on function public.start_account_merge() to authenticated;
grant execute on function public.finish_account_merge(uuid) to authenticated;
