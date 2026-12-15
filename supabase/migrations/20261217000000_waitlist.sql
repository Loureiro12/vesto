-- Lista de espera do site (apps/site). O site usa a chave pública, então a
-- tabela fica fechada para a API: a única porta é a função join_waitlist, que
-- só inclui. Para ver a lista, use o painel do Supabase.
create table public.waitlist (
  id uuid primary key default gen_random_uuid(),
  email text not null check (char_length(email) between 5 and 254),
  platform text not null check (platform in ('IOS', 'ANDROID')),
  created_at timestamptz not null default now()
);

create unique index waitlist_email_idx on public.waitlist (email);

alter table public.waitlist enable row level security;
revoke all on public.waitlist from anon, authenticated;

-- Repetir o e-mail só atualiza o aparelho e responde igual, para ninguém
-- descobrir por aqui se um endereço já está na lista.
create function public.join_waitlist(p_email text, p_platform text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(p_email));
begin
  if v_email is null or char_length(v_email) > 254 or v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$' then
    raise exception 'INVALID_EMAIL' using errcode = '22023';
  end if;
  if p_platform is null or p_platform not in ('IOS', 'ANDROID') then
    raise exception 'INVALID_PLATFORM' using errcode = '22023';
  end if;
  insert into public.waitlist (email, platform) values (v_email, p_platform)
  on conflict (email) do update set platform = excluded.platform;
end;
$$;

revoke all on function public.join_waitlist(text, text) from public;
grant execute on function public.join_waitlist(text, text) to anon, authenticated;
