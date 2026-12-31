-- =============================================================================
-- Création du compte propriétaire : verrou en base + bibliothèque de catégories initiale.
-- Même si l'inscription publique restait activée dans Supabase, la base refuse tout autre compte.
-- =============================================================================

create function private.guard_signup() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_allowed text;
begin
  -- Deux inscriptions simultanées passent l'une après l'autre.
  perform pg_advisory_xact_lock(hashtext('personal-finance-manager:owner'));
  select owner_email into v_allowed from private.owner_config;
  if v_allowed is null or new.email is null or lower(new.email) <> v_allowed
     or exists (select 1 from private.app_owner) then
    raise exception 'Inscription fermée.' using errcode = '42501';
  end if;
  return new;
end $$;

create function private.seed_categories(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_group jsonb; v_child jsonb; v_parent uuid; v_i int := 0; v_j int;
begin
  for v_group in select * from jsonb_array_elements('[
    {"k":"expense","n":"Logement","i":"house","c":"#257de0","x":"fixed","s":[["Loyer","key-round","fixed"],["Électricité","zap","fixed"],["Eau","droplets","fixed"],["Internet","wifi","fixed"],["Entretien","wrench","variable"],["Achats maison","sofa","variable"]]},
    {"k":"expense","n":"Alimentation","i":"shopping-basket","c":"#f47230","x":"variable","s":[["Courses","shopping-cart","variable"],["Restaurants","utensils","variable"],["Café","coffee","variable"],["Livraison","bike","variable"]]},
    {"k":"expense","n":"Transport","i":"car","c":"#00b894","x":"variable","s":[["Carburant","fuel","variable"],["Taxi","car-taxi-front","variable"],["Transports en commun","bus","variable"],["Entretien véhicule","wrench","variable"],["Assurance","shield","fixed"]]},
    {"k":"expense","n":"Personnel","i":"user","c":"#ee7fac","x":"variable","s":[["Vêtements","shirt","variable"],["Soins","sparkles","variable"],["Santé","heart-pulse","variable"],["Sport","dumbbell","variable"],["Formation","graduation-cap","variable"]]},
    {"k":"expense","n":"Famille","i":"users","c":"#008a17","x":"variable","s":[["Aide familiale","hand-heart","variable"],["Parents","heart","variable"],["Cadeaux","gift","variable"],["Urgences familiales","siren","variable"]]},
    {"k":"expense","n":"Style de vie","i":"party-popper","c":"#6a4ce2","x":"variable","s":[["Sorties","ticket","variable"],["Voyages","plane","variable"],["Shopping","shopping-bag","variable"],["Abonnements","repeat","fixed"],["Loisirs","gamepad-2","variable"]]},
    {"k":"expense","n":"Frais financiers","i":"landmark","c":"#ec4647","x":"variable","s":[["Frais bancaires","receipt","fixed"],["Intérêts de crédit","percent","fixed","loan_interest"],["Frais de crédit","file-text","variable","loan_fees"],["Impôts","scale","variable"],["Autres frais","circle-ellipsis","variable"]]},
    {"k":"income","n":"Salaire","i":"briefcase","c":"#00b894","s":[]},
    {"k":"income","n":"Primes","i":"award","c":"#f2a600","s":[]},
    {"k":"income","n":"Freelance","i":"laptop","c":"#257de0","s":[]},
    {"k":"income","n":"Activité secondaire","i":"store","c":"#6a4ce2","s":[]},
    {"k":"income","n":"Intérêts reçus","i":"percent","c":"#008a17","y":"loan_interest_income","s":[]},
    {"k":"income","n":"Remboursements de frais","i":"undo-2","c":"#ee7fac","s":[]},
    {"k":"income","n":"Autres revenus","i":"circle-plus","c":"#f47230","s":[]}
  ]'::jsonb) loop
    v_i := v_i + 1;
    insert into public.categories (user_id, kind, name, icon, color, nature, system_key, sort_order)
    values (p_user, v_group ->> 'k', v_group ->> 'n', v_group ->> 'i', v_group ->> 'c', v_group ->> 'x', v_group ->> 'y', v_i)
    returning id into v_parent;
    v_j := 0;
    for v_child in select * from jsonb_array_elements(v_group -> 's') loop
      v_j := v_j + 1;
      insert into public.categories (user_id, parent_id, kind, name, icon, color, nature, system_key, sort_order)
      values (p_user, v_parent, v_group ->> 'k', v_child ->> 0, v_child ->> 1, v_group ->> 'c', v_child ->> 2, v_child ->> 3, v_j);
    end loop;
  end loop;
end $$;

create function private.provision_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.app_owner (user_id) values (new.id);
  insert into public.profiles (user_id) values (new.id);
  insert into public.app_settings (user_id) values (new.id);
  perform private.seed_categories(new.id);
  return null;
end $$;

revoke all on function private.guard_signup(), private.seed_categories(uuid), private.provision_owner() from public, anon, authenticated;

create trigger pfm_guard_signup before insert on auth.users
  for each row execute function private.guard_signup();
create trigger pfm_provision_owner after insert on auth.users
  for each row execute function private.provision_owner();

-- Réinstalle la bibliothèque de catégories après un effacement des données.
create function public.restore_default_categories() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_owner() then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if exists (select 1 from public.categories where user_id = auth.uid()) then
    raise exception 'Des catégories existent déjà.' using errcode = 'P0001';
  end if;
  perform private.seed_categories(auth.uid());
end $$;
revoke all on function public.restore_default_categories() from public, anon;
grant execute on function public.restore_default_categories() to authenticated;
