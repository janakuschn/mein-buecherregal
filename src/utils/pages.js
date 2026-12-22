// ZIEL-PFAD: src/utils/pages.js
//
// Aktuelle Seite eines Buchs. Gelesene Bücher stehen immer auf der
// Gesamtzahl. Bücher ohne eingetragene Seite (current_page leer) stammen aus
// der Zeit des Schiebereglers: dort wird der Fortschritt in % umgerechnet.
export function getCurrentPage({ status, current_page, page_count, progress }) {
  const total = Number(page_count) || 0
  if (status === 'gelesen' && total) return total
  if (current_page !== null && current_page !== undefined) return Number(current_page)
  return Math.round((total * (Number(progress) || 0)) / 100)
}

// Anteil in %, ohne Gesamtzahl bleibt der bisher gespeicherte Fortschritt.
export function getProgress(book) {
  if (book.status === 'gelesen') return 100
  const total = Number(book.page_count) || 0
  if (!total) return Number(book.progress) || 0
  return Math.min(100, Math.round((getCurrentPage(book) / total) * 100))
}
