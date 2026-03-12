-- Fonction RPC appelée par le script d'import pour vider la table chunks.
-- Nécessite le service role key (security definer).
create or replace function truncate_chunks()
returns void
language plpgsql
security definer
as $$
begin
    truncate table chunks restart identity;
end;
$$;

-- Restreindre l'exécution au service role uniquement
revoke execute on function truncate_chunks() from public, anon, authenticated;
