-- Zeitpunkt der letzten Abfrage von Seitenzahl/Klappentext ("Buchdaten
-- nachladen" im Dashboard). Verhindert, dass Bücher ohne Treffer bei jedem
-- Öffnen erneut als fehlend gezählt werden.
-- Ausgeführt am 13.12.2026 im Supabase SQL Editor.
alter table public.books
  add column if not exists details_checked_at timestamptz;

notify pgrst, 'reload schema';
