-- E-Book-Kennzeichen und Status "abgebrochen".
-- Einmalig im Supabase SQL Editor ausführen (kann gefahrlos wiederholt werden).

-- 1) E-Book: einfacher Ein/Aus-Schalter
alter table public.books
  add column if not exists is_ebook boolean not null default false;

-- 2) Status "abgebrochen" erlauben. Je nachdem, wie die Spalte "status"
--    angelegt wurde, gibt es eine Check-Einschränkung oder einen Enum-Typ
--    (oder gar nichts) - alle Fälle werden hier abgedeckt.
do $$
declare
  r record;
  enum_type text;
begin
  select udt_name into enum_type
  from information_schema.columns
  where table_schema = 'public' and table_name = 'books'
    and column_name = 'status' and data_type = 'USER-DEFINED';

  if enum_type is not null then
    execute format('alter type public.%I add value if not exists %L', enum_type, 'abgebrochen');
  else
    for r in
      select conname from pg_constraint
      where conrelid = 'public.books'::regclass and contype = 'c'
        and pg_get_constraintdef(oid) ilike '%status%'
    loop
      execute format('alter table public.books drop constraint %I', r.conname);
    end loop;
    alter table public.books add constraint books_status_check
      check (status in ('aktuell', 'gelesen', 'ungelesen', 'wunsch', 'abgebrochen'));
  end if;
end $$;

-- PostgREST soll die neue Spalte sofort kennen
notify pgrst, 'reload schema';
