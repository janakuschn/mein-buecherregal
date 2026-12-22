// ZIEL-PFAD: src/utils/groupBooks.js

export function groupBooksByYear(books) {
  return books.reduce((grouped, book) => {
    // Abgebrochene Bücher stehen mit ihrem Datum ebenfalls im Tab Gelesen.
    if ((book.status !== 'gelesen' && book.status !== 'abgebrochen') || !book.completed_year) return grouped
    const year = book.completed_year
    const month = book.completed_month
    if (!grouped[year]) grouped[year] = {}
    if (!grouped[year][month]) grouped[year][month] = []
    grouped[year][month].push(book)
    return grouped
  }, {})
}

// Zuletzt beendetes Buch zuerst: Jahr, dann Monat, dann der Zeitpunkt, zu dem
// das Buch auf "Gelesen" gestellt wurde. Den gibt sort_order wieder: beim
// Statuswechsel rückt ein Buch immer an die erste Stelle (siehe useBooks.js),
// und im Tab Gelesen lässt sich nichts verschieben.
export function compareByFinished(a, b) {
  return (
    (b.completed_year || 0) - (a.completed_year || 0) ||
    (b.completed_month || 0) - (a.completed_month || 0) ||
    (a.sort_order ?? Number.MAX_SAFE_INTEGER) - (b.sort_order ?? Number.MAX_SAFE_INTEGER) ||
    new Date(b.created_at) - new Date(a.created_at)
  )
}

export function getMonthName(monthNum) {
  const months = [
    'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
    'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
  ]
  return months[monthNum - 1] || ''
}