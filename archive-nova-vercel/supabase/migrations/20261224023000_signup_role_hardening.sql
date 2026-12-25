-- Preserve existing profiles and remove email-based admin assignment.
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'pg_temp'
AS $function$
declare
  requested_username text;
  final_username text;
  requested_display_name text;
  initial_role text := 'USER';
begin
  requested_username := regexp_replace(
    coalesce(
      new.raw_user_meta_data ->> 'username',
      split_part(coalesce(new.email, ''), '@', 1),
      'user'
    ),
    '[^A-Za-z0-9_]',
    '_',
    'g'
  );

  if char_length(requested_username) < 3 then
    requested_username :=
      'user_' || substr(replace(new.id::text, '-', ''), 1, 8);
  end if;

  requested_username := left(requested_username, 40);
  final_username := requested_username;

  if exists (
    select 1
    from public.profiles p
    where p.username = final_username
  ) then
    final_username :=
      left(requested_username, 31)
      || '_'
      || substr(replace(new.id::text, '-', ''), 1, 8);
  end if;

  requested_display_name := nullif(
    left(
      btrim(
        coalesce(
          new.raw_user_meta_data ->> 'display_name',
          ''
        )
      ),
      80
    ),
    ''
  );

  -- New accounts never receive administrative privileges from email.

  insert into public.profiles(
    id,
    username,
    display_name,
    role
  )
  values (
    new.id,
    final_username,
    requested_display_name,
    initial_role
  );

  insert into public.user_preferences(user_id)
  values (new.id);

  insert into public.pseuds(
    user_id,
    name,
    is_default
  )
  values (
    new.id,
    final_username,
    true
  );

  return new;
end;
$function$;
