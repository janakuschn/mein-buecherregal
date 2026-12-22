-- Aktuelle Seite je Buch (Detailansicht "120 / 384 Seiten"), Grundlage für
-- Fortschrittsbalken und Seiten-Statistik. Leer = noch nie eingetragen, dann
-- rechnet die App den bisherigen Fortschritt um (siehe src/utils/pages.js).
-- Ausgeführt am 22.12.2026 im Supabase SQL Editor (kann gefahrlos wiederholt werden).
alter table public.books
  add column if not exists current_page integer check (current_page >= 0);

notify pgrst, 'reload schema';
