-- Trail Finder, deleting a photo wipes its file: run once in the Supabase SQL Editor (paste, then Run). Safe to run again.
-- Storage only deletes a file that the person may both see and delete (supabase.com/docs/guides/storage/security/permissions).
--  - Trail photos had a delete rule and no see rule, so deleting one took it off the map and could leave the file itself.
--  - Photo search pictures ("Which trail is this?", a private bucket) had neither, so deleting an account took the
--    picture's row (delete_my_account) and could leave the file.
-- These rules let a signed-in person see and delete the files they uploaded themselves, nobody else's, and let alex remove a
-- reported trail photo's file. They add no way to list other people's files. account.js uses them at Delete my account.

drop policy if exists "riders see own trail photo files" on storage.objects;
create policy "riders see own trail photo files" on storage.objects for select to authenticated
  using (bucket_id = 'trail-photos' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.tf_is_admin())));

drop policy if exists "riders see own match photos" on storage.objects;
create policy "riders see own match photos" on storage.objects for select to authenticated
  using (bucket_id = 'trail-match-photos' and owner = (select auth.uid()));
drop policy if exists "riders delete own match photos" on storage.objects;
create policy "riders delete own match photos" on storage.objects for delete to authenticated
  using (bucket_id = 'trail-match-photos' and owner = (select auth.uid()));
