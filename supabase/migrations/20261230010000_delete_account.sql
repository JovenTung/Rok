-- Lets a signed-in user delete their own account, and nobody else's.
-- It takes no user id, so there is nothing to tamper with. Their rows go too, through on delete cascade.
create function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Not signed in';
  end if;
  delete from auth.users where id = (select auth.uid());
end $$;

revoke all on function public.delete_account() from public, anon;
grant execute on function public.delete_account() to authenticated;
