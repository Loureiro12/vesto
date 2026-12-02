-- Nome do usuário, pedido no cadastro (ou vindo do login com Apple/Google).
-- A saudação do Início usa só o primeiro nome.
alter table public.profiles
  add column first_name text check (first_name is null or char_length(btrim(first_name)) between 1 and 40);
