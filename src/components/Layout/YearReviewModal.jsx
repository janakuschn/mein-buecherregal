// ZIEL-PFAD: src/components/Layout/YearReviewModal.jsx
//
// Vorschau des Jahresrückblicks (Cover-Wand) mit Jahresauswahl und Teilen.
// Das Bild wird schon für die Vorschau fertig erzeugt, weil iOS das
// Teilen-Menü nur unmittelbar nach einem Antippen öffnet.
import React, { useState, useEffect } from 'react'
import { createYearReviewImage, getReviewBooks, getReviewYears } from '../../utils/yearReview'
import LoadingSpinner from '../Common/LoadingSpinner'

export default function YearReviewModal({ books, onClose }) {
  const years = getReviewYears(books)
  const [year, setYear] = useState(years[0])
  const [image, setImage] = useState(null) // { file, url }
  const [error, setError] = useState(null)

  useEffect(() => {
    let cancelled = false
    let url = null
    setImage(null)
    setError(null)
    createYearReviewImage(getReviewBooks(books, year), year)
      .then((file) => {
        if (cancelled) return
        url = URL.createObjectURL(file)
        setImage({ file, url })
      })
      .catch(() => {
        if (!cancelled) setError('Das Bild konnte nicht erstellt werden.')
      })
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [books, year])

  const handleShare = async () => {
    setError(null)
    if (navigator.canShare?.({ files: [image.file] })) {
      try {
        await navigator.share({ files: [image.file] })
      } catch (err) {
        // AbortError = Teilen-Menü ohne Auswahl geschlossen
        if (err.name !== 'AbortError') setError('Teilen hat nicht geklappt. Bitte nochmal versuchen.')
      }
      return
    }
    // Browser ohne Teilen-Menü (z.B. am Rechner): herunterladen
    const link = document.createElement('a')
    link.href = image.url
    link.download = image.file.name
    link.click()
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-shell dashboard-shell" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" onClick={onClose} aria-label="Schließen">
          ✕
        </button>
        <div className="modal-content">
          <select
            className="year-review-select"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            aria-label="Jahr auswählen"
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <div className="year-review-preview">
            {image ? (
              <img src={image.url} alt={`Jahresrückblick ${year}`} />
            ) : (
              !error && <LoadingSpinner />
            )}
          </div>
          {error && <p className="dashboard-backfill-status">{error}</p>}
          <button className="btn-primary year-review-share" onClick={handleShare} disabled={!image}>
            Teilen
          </button>
        </div>
      </div>
    </div>
  )
}
