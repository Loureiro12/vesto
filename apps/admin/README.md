# Painel do Vestory

Página estática, sem dependências, para acompanhar clientes, assinaturas, uso e
custo de IA. Os dados vêm das funções `admin_*` do banco
(`supabase/migrations/20261221010000_backoffice.sql`), que só respondem a quem
está na tabela `admins`.

## Rodar na sua máquina

```bash
pnpm --filter @vesto/admin dev   # http://127.0.0.1:4322
```

Sem variáveis definidas, o build usa o endereço e a chave pública de
`apps/mobile/.env` (Supabase local).

## Publicar na Vercel

Projeto separado do site, com **Root Directory** `apps/admin` e as variáveis
`SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY` (a chave pública, nunca a secreta).

## Dar acesso a alguém

A pessoa precisa de uma conta com senha no app. Depois, no SQL Editor do
Supabase:

```sql
insert into public.admins (user_id)
select id from auth.users where email = 'email@exemplo.com';
```
