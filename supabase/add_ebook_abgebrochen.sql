-- E-Book-Kennzeichen und Status "abgebrochen".
-- Ausgeführt am 13.12.2026 im Supabase SQL Editor (kann gefahrlos wiederholt werden).

-- 1) E-Book: einfacher Ein/Aus-Schalter
alter table public.books
  add column if not exists is_ebook boolean not null default false;

-- 2) Status "abgebrochen" zum Enum book_status hinzufügen
alter type public.book_status add value if not exists 'abgebrochen';

-- 3) Bisherige Regel: Monat/Jahr nur bei "gelesen". Abgebrochene Bücher
--    haben ebenfalls ein Datum (Einordnung im Tab Gelesen).
--    Vergleich über ::text, weil der neue Enum-Wert in derselben
--    Transaktion noch nicht als Literal benutzt werden darf.
do $$
declare r record;
begin
  for r in
    select conname from pg_constraint
    where conrelid = 'public.books'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%status%'
  loop
    execute format('alter table public.books drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.books add constraint books_completed_date_check check (
  (status::text = 'gelesen' and completed_month is not null and completed_year is not null)
  or status::text = 'abgebrochen'
  or (status::text not in ('gelesen', 'abgebrochen') and completed_month is null and completed_year is null)
);

notify pgrst, 'reload schema';
