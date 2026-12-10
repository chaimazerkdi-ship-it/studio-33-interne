-- Suite de 20261210_alleger_regles.sql : la meme ecriture pour la regle
-- « acces limite » des fichiers du stockage. A part, parce que la table
-- storage.objects est geree par Supabase : si la modification y est refusee,
-- la regle reste telle quelle et la protection ne change pas.

do $$
begin
  perform set_config('lock_timeout', '4s', true);

  alter policy s33_limite_stockage on storage.objects
    using (not (select public.s33_acces_limite()))
    with check (not (select public.s33_acces_limite()));
end $$;
