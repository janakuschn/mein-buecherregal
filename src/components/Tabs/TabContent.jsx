// ZIEL-PFAD: src/components/Tabs/TabContent.jsx
import React, { useState, useMemo } from 'react'
import BookGrid from '../Books/BookGrid'
import BookModal from '../Books/BookModal'
import { RATING_IMAGES } from '../Books/StarRating'
import { useBooks } from '../../hooks/useBooks'
import { groupBooksByYear, getMonthName } from '../../utils/groupBooks'
import LoadingSpinner from '../Common/LoadingSpinner'

export default function TabContent({
  tab,
  showRatings,
  selectedBook,
  onSelectBook,
  onAddRequest,
  onCloseModal,
}) {
  const { books, loading, error, createBook, editBook, removeBook, reorderBooks } = useBooks()
  const [searchQuery, setSearchQuery] = useState('')
  const [ungelesenFilter, setUngelesenFilter] = useState('ungelesen') // 'ungelesen' (ohne Wunschliste) | 'wunsch'
  const [ratingFilter, setRatingFilter] = useState([]) // leeres Array = Alle, sonst Mehrfachauswahl aus 1-5
  const [showAudiobooks, setShowAudiobooks] = useState(false) // Standard: Hörbücher in Gelesen ausgeblendet
  const [showYearGrouping, setShowYearGrouping] = useState(true) // true (Default) = nach Jahr gruppiert, false = eine flache Liste ohne Gruppierung
  const [showMonthlyBreakdown, setShowMonthlyBreakdown] = useState(false) // false = Jahresansicht, true = zusätzlich nach Monat

  const toggleRating = (r) => {
    setRatingFilter((prev) => (prev.includes(r) ? prev.filter((v) => v !== r) : [...prev, r]))
  }

  const filteredBooks = useMemo(() => {
    let result
    if (tab === 'aktuell') {
      result = books.filter((b) => b.status === 'aktuell')
    } else if (tab === 'gelesen') {
      // Abgebrochene Bücher erscheinen hier mit (Herz + Fortschritt).
      let gelesen = books.filter((b) => b.status === 'gelesen' || b.status === 'abgebrochen')
      if (ratingFilter.length > 0) {
        gelesen = gelesen.filter((b) => ratingFilter.includes(b.rating))
      }
      if (!showAudiobooks) {
        gelesen = gelesen.filter((b) => !b.is_audiobook)
      }
      result = gelesen
    } else if (tab === 'ungelesen') {
      result =
        ungelesenFilter === 'wunsch'
          ? books.filter((b) => b.status === 'wunsch')
          : books.filter((b) => b.status === 'ungelesen')
    } else {
      result = []
    }

    const query = searchQuery.trim().toLowerCase()
    if (query) {
      result = result.filter(
        (b) =>
          b.title?.toLowerCase().includes(query) || b.author?.toLowerCase().includes(query)
      )
    }
    return result
  }, [books, tab, ungelesenFilter, ratingFilter, showAudiobooks, searchQuery])

  if (loading) return <LoadingSpinner />
  if (error) return <p className="error-state">Fehler beim Laden: {error}</p>

  return (
    <div className="tab-content">
      <div className="search-row">
        <input
          type="text"
          className="search-input"
          placeholder="Titel oder Autor suchen..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
        {searchQuery && (
          <button
            className="search-clear-btn"
            onClick={() => setSearchQuery('')}
            aria-label="Suche zurücksetzen"
          >
            ✕
          </button>
        )}
      </div>

      {tab === 'ungelesen' && (
        <div className="sub-filter ungelesen-filter">
          <button
            className={`sub-filter-btn ${ungelesenFilter === 'ungelesen' ? 'active' : ''}`}
            onClick={() => setUngelesenFilter('ungelesen')}
          >
            Ungelesen
          </button>
          <button
            className={`sub-filter-btn ${ungelesenFilter === 'wunsch' ? 'active' : ''}`}
            onClick={() => setUngelesenFilter('wunsch')}
          >
            Wunschliste
          </button>
        </div>
      )}

      {tab === 'gelesen' && (
        <>
          <div className="sub-filter rating-filter">
            <button
              className={`sub-filter-btn ${ratingFilter.length === 0 ? 'active' : ''}`}
              onClick={() => setRatingFilter([])}
            >
              Alle
            </button>
            {[1, 2, 3, 4, 5].map((r) => (
              <button
                key={r}
                className={`rating-filter-btn ${ratingFilter.includes(r) ? 'active' : ''}`}
                onClick={() => toggleRating(r)}
                title={`Bewertung ${r} ein-/ausblenden`}
              >
                <img src={RATING_IMAGES[r - 1]} alt={`Bewertung ${r}`} className="rating-filter-icon" />
              </button>
            ))}
          </div>

          <div className="sub-filter toggle-filter-row">
            <button
              className={`toggle-filter-btn ${showYearGrouping ? 'active' : ''}`}
              onClick={() => setShowYearGrouping(!showYearGrouping)}
            >
              Jahr
            </button>
            <button
              className={`toggle-filter-btn ${showMonthlyBreakdown ? 'active' : ''}`}
              onClick={() => setShowMonthlyBreakdown(!showMonthlyBreakdown)}
            >
              Monat
            </button>
            <button
              className={`toggle-filter-btn ${showAudiobooks ? 'active' : ''}`}
              onClick={() => setShowAudiobooks(!showAudiobooks)}
            >
              &amp;Hörbücher
            </button>
          </div>
        </>
      )}

      {tab === 'gelesen' ? (
        <GelesenView
          books={filteredBooks}
          onBookClick={onSelectBook}
          showRatings={showRatings}
          filterActive={ratingFilter.length > 0 || searchQuery.trim().length > 0}
          showYearGrouping={showYearGrouping}
          showMonthlyBreakdown={showMonthlyBreakdown}
        />
      ) : (
        <BookGrid
          books={filteredBooks}
          onBookClick={onSelectBook}
          showProgress={tab === 'aktuell'}
          sortable={tab === 'aktuell' || tab === 'ungelesen'}
          onReorder={reorderBooks}
        />
      )}

      <button className="fab-add" onClick={onAddRequest} aria-label="Buch hinzufügen">
        +
      </button>

      {selectedBook !== null && (
        <BookModal
          book={selectedBook === 'new' ? null : selectedBook}
          onClose={onCloseModal}
          onSave={async (data) => {
            if (selectedBook === 'new') {
              await createBook(data)
            } else {
              await editBook(selectedBook.id, data)
            }
            onCloseModal()
          }}
          onDelete={
            selectedBook !== 'new'
              ? async () => {
                  await removeBook(selectedBook.id)
                  onCloseModal()
                }
              : undefined
          }
        />
      )}
    </div>
  )
}

function GelesenView({ books, onBookClick, showRatings, filterActive, showYearGrouping, showMonthlyBreakdown }) {
  if (books.length === 0) {
    return (
      <p className="empty-state">
        {filterActive
          ? 'Keine gelesenen Bücher mit dieser Bewertung.'
          : 'Noch keine gelesenen Bücher.'}
      </p>
    )
  }

  // "Jahr"-Filter aus: eine flache Liste ohne Gruppierung, neuestes
  // Beendet-Datum zuerst (links oben), ältestes zuletzt (rechts unten).
  // Bücher ohne Beendet-Datum landen ganz am Ende statt zu verschwinden.
  if (!showYearGrouping) {
    const sorted = [...books].sort((a, b) => {
      const aYear = a.completed_year ?? -Infinity
      const bYear = b.completed_year ?? -Infinity
      if (aYear !== bYear) return bYear - aYear
      const aMonth = a.completed_month ?? -Infinity
      const bMonth = b.completed_month ?? -Infinity
      return bMonth - aMonth
    })
    return (
      <BookGrid books={sorted} onBookClick={onBookClick} showRatings={showRatings} sortable={false} />
    )
  }

  const grouped = groupBooksByYear(books)
  const years = Object.keys(grouped).sort((a, b) => b - a)

  // Jahresansicht (default): Bücher pro Jahr in einem Grid, nach Monat absteigend sortiert
  if (!showMonthlyBreakdown) {
    return (
      <div>
        {years.map((year) => {
          const monthKeys = Object.keys(grouped[year]).sort((a, b) => b - a)
          const booksForYear = monthKeys.flatMap((month) => grouped[year][month])
          return (
            <section key={year} className="year-section">
              <h2 className="year-header">{year}</h2>
              <BookGrid
                books={booksForYear}
                onBookClick={onBookClick}
                showRatings={showRatings}
                sortable={false}
              />
            </section>
          )
        })}
      </div>
    )
  }

  // Monatsansicht: wie bisher mit Monatsgruppen
  return (
    <div>
      {years.map((year) => (
        <section key={year} className="year-section">
          <h2 className="year-header">{year}</h2>
          {Object.keys(grouped[year])
            .sort((a, b) => b - a)
            .map((month) => (
              <div key={`${year}-${month}`}>
                <h3 className="month-header">{getMonthName(month)}</h3>
                <BookGrid
                  books={grouped[year][month]}
                  onBookClick={onBookClick}
                  showRatings={showRatings}
                  sortable={false}
                />
              </div>
            ))}
        </section>
      ))}
    </div>
  )
}
