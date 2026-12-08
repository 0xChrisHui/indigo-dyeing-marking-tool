create table semi_invitations (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique check (length(token_hash) = 64),
  created_by uuid not null,
  invited_access text not null check (invited_access in ('admin', 'maker')),
  run_id text references admin_fixture_runs(run_id) on delete cascade,
  created_at timestamptz not null,
  expires_at timestamptz not null check (expires_at = created_at + interval '48 hours'),
  revoked_at timestamptz,
  redeemed_at timestamptz,
  check (revoked_at is null or redeemed_at is null)
);
create index semi_invitations_history on semi_invitations (run_id, created_at desc);
alter table semi_invitations enable row level security;
grant select on semi_invitations to :"web_role";
grant insert (token_hash, created_by, invited_access, run_id, created_at, expires_at) on semi_invitations to :"web_role";
grant update (revoked_at, redeemed_at) on semi_invitations to :"web_role";

create policy semi_invitations_read on semi_invitations for select to :"web_role"
  using (
    coalesce(run_id, '') = current_setting('indigo.semi_invite_scope', true)
    and (
      current_setting('indigo.actor_kind', true) = 'system'
      or (
        current_setting('indigo.actor_kind', true) = 'admin'
        and (run_id is not null or exists (
          select 1 from profiles
          where id::text = current_setting('indigo.actor_id', true) and active and access_kind = 'admin'
        ))
      )
    )
  );
create policy semi_invitations_create on semi_invitations for insert to :"web_role"
  with check (
    current_setting('indigo.actor_kind', true) = 'admin'
    and created_by::text = current_setting('indigo.actor_id', true)
    and coalesce(run_id, '') = current_setting('indigo.semi_invite_scope', true)
    and (run_id is not null or exists (
      select 1 from profiles
      where id::text = current_setting('indigo.actor_id', true) and active and access_kind = 'admin'
    ))
  );
create policy semi_invitations_revoke on semi_invitations for update to :"web_role"
  using (current_setting('indigo.actor_kind', true) = 'admin' and revoked_at is null and redeemed_at is null)
  with check (current_setting('indigo.actor_kind', true) = 'admin' and revoked_at is not null and redeemed_at is null);
create policy semi_invitations_redeem on semi_invitations for update to :"web_role"
  using (
    current_setting('indigo.actor_kind', true) = 'system'
    and id::text = current_setting('indigo.semi_invite_id', true)
    and revoked_at is null and redeemed_at is null
  )
  with check (
    current_setting('indigo.actor_kind', true) = 'system'
    and id::text = current_setting('indigo.semi_invite_id', true)
    and revoked_at is null and redeemed_at is not null and redeemed_at < expires_at
  );

alter table auth_login_states add column semi_invite_id uuid references semi_invitations(id) on delete cascade;
create index admin_login_invitation on auth_login_states (semi_invite_id) where semi_invite_id is not null;

-- The invitation ID is also the new profile ID. These grants only permit the two inserts
-- during the transaction redeeming a real invitation, with its original role.
grant insert (id, access_kind) on profiles to :"web_role";
create policy profiles_semi_invite on profiles for insert to :"web_role"
  with check (
    current_setting('indigo.actor_kind', true) = 'system'
    and id::text = current_setting('indigo.semi_invite_id', true)
    and exists (
      select 1 from semi_invitations
      where id::text = current_setting('indigo.semi_invite_id', true)
        and run_id is null and redeemed_at = transaction_timestamp() and invited_access = access_kind
    )
  );

grant insert (profile_id, auth_provider, auth_subject) on profile_identities to :"web_role";
create policy profile_identities_semi_invite on profile_identities for insert to :"web_role"
  with check (
    current_setting('indigo.actor_kind', true) = 'system'
    and profile_id::text = current_setting('indigo.semi_invite_id', true)
    and exists (
      select 1 from semi_invitations
      where id::text = current_setting('indigo.semi_invite_id', true)
        and run_id is null and redeemed_at = transaction_timestamp()
    )
  );
