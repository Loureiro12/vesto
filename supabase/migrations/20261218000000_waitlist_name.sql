-- Nome na lista de espera. Quem entrou antes fica sem nome, e a função ainda
-- aceita a chamada sem p_name, para o site publicado não parar entre esta
-- migration e o deploy da página nova.
alter table public.waitlist
  add column name text check (char_length(name) between 1 and 80);

drop function public.join_waitlist(text, text);

create function public.join_waitlist(p_email text, p_platform text, p_name text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(p_email));
  v_name text := nullif(btrim(regexp_replace(p_name, '\s+', ' ', 'g')), '');
begin
  if v_email is null or char_length(v_email) > 254 or v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$' then
    raise exception 'INVALID_EMAIL' using errcode = '22023';
  end if;
  if p_platform is null or p_platform not in ('IOS', 'ANDROID') then
    raise exception 'INVALID_PLATFORM' using errcode = '22023';
  end if;
  if char_length(v_name) > 80 then
    raise exception 'INVALID_NAME' using errcode = '22023';
  end if;
  insert into public.waitlist (email, platform, name) values (v_email, p_platform, v_name)
  on conflict (email) do update
    set platform = excluded.platform, name = coalesce(excluded.name, public.waitlist.name);
end;
$$;

revoke all on function public.join_waitlist(text, text, text) from public;
grant execute on function public.join_waitlist(text, text, text) to anon, authenticated;

-- A API (PostgREST) relê as funções.
notify pgrst, 'reload schema';
