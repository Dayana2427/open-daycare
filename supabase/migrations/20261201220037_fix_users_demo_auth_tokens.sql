do $fix_demo_auth_tokens$
declare
  affected_rows integer;
begin
  update auth.users as account
  set
    confirmation_token = coalesce(account.confirmation_token, ''),
    recovery_token = coalesce(account.recovery_token, ''),
    email_change = coalesce(account.email_change, ''),
    email_change_token_new = coalesce(account.email_change_token_new, ''),
    updated_at = now()
  where account.email = 'staff@opendaycare.test'
    and (
      account.confirmation_token is null
      or account.recovery_token is null
      or account.email_change is null
      or account.email_change_token_new is null
    );

  get diagnostics affected_rows = row_count;

  if affected_rows <> 1 then
    raise exception
      'Expected to fix exactly one demo Auth account, updated %',
      affected_rows;
  end if;
end;
$fix_demo_auth_tokens$;