// ZIEL-PFAD: src/utils/yearReview.js
//
// Jahresrückblick: wählt die beendeten Bücher eines Jahres aus und zeichnet
// daraus ein Bild (Cover-Wand, 1080x1920) zum Teilen mit Freunden.
import { RATING_IMAGES } from '../components/Books/StarRating'

const WIDTH = 1080
const HEIGHT = 1920
const MARGIN = 72
const GAP = 20
const GRID_TOP = 350
const GRID_BOTTOM = HEIGHT - 210 // darunter die Reihe mit allen Bewertungsicons
const MIN_COLUMNS = 3 // damit bei wenigen Büchern die Cover nicht riesig werden
const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
const PINK = '#f7c9dc'
const RED = '#980201'
const CREAM = '#fdf3ec'

// Nur beendete Bücher: keine Hörbücher, keine abgebrochenen.
const isEligible = (b) => b.status === 'gelesen' && !b.is_audiobook && !!b.completed_year

export function getReviewYears(books) {
  return [...new Set(books.filter(isEligible).map((b) => b.completed_year))].sort((a, b) => b - a)
}

// Zuletzt beendetes Buch zuerst. Gespeichert ist nur der Monat, innerhalb
// eines Monats zählt daher wie in der Statistik das zuletzt angelegte Buch.
export function getReviewBooks(books, year) {
  return books
    .filter((b) => isEligible(b) && b.completed_year === year)
    .sort(
      (a, b) =>
        (b.completed_month || 0) - (a.completed_month || 0) ||
        new Date(b.created_at) - new Date(a.created_at)
    )
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = src
  })
}

// Cover per fetch laden statt direkt als <img>: sonst sperrt der Browser den
// Export des Canvas. Zweiter Versuch am Cache vorbei, weil Safari dort eine
// Antwort ohne CORS-Freigabe aus der normalen Cover-Anzeige haben kann.
async function loadCover(url) {
  if (!url) return null
  for (const cache of ['default', 'reload']) {
    try {
      const response = await fetch(url, { cache })
      if (!response.ok) continue
      const objectUrl = URL.createObjectURL(await response.blob())
      try {
        return await loadImage(objectUrl)
      } finally {
        URL.revokeObjectURL(objectUrl)
      }
    } catch {
      // nächster Versuch bzw. Platzhalter
    }
  }
  return null
}

// Spaltenzahl, bei der die Cover (2:3) am größten sind und alle passen.
function getLayout(count) {
  const areaWidth = WIDTH - 2 * MARGIN
  const areaHeight = GRID_BOTTOM - GRID_TOP
  let best = null
  for (let columns = MIN_COLUMNS; columns <= Math.max(MIN_COLUMNS, count); columns++) {
    const rows = Math.ceil(count / columns)
    const width = Math.min(
      (areaWidth - (columns - 1) * GAP) / columns,
      ((areaHeight - (rows - 1) * GAP) / rows) * (2 / 3)
    )
    if (!best || width > best.width) best = { columns, rows, width, height: width * 1.5 }
  }
  return best
}

function drawCover(ctx, img, x, y, w, h) {
  // wie object-fit: cover
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight)
  const sw = w / scale
  const sh = h / scale
  ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, x, y, w, h)
}

// Icon mittig in ein Quadrat einpassen (die Icons sind verschieden breit/hoch).
function drawIcon(ctx, icon, centerX, centerY, size) {
  const scale = size / Math.max(icon.naturalWidth, icon.naturalHeight)
  const w = icon.naturalWidth * scale
  const h = icon.naturalHeight * scale
  ctx.drawImage(icon, centerX - w / 2, centerY - h / 2, w, h)
}

function drawPlaceholder(ctx, title, x, y, w, h) {
  ctx.fillStyle = CREAM
  ctx.fillRect(x, y, w, h)
  const size = Math.max(14, w * 0.11)
  const padding = w * 0.08
  ctx.font = `600 ${size}px ${FONT}`
  ctx.fillStyle = RED
  ctx.textAlign = 'center'
  const lines = []
  for (const word of (title || '').split(/\s+/)) {
    const joined = lines.length ? `${lines[lines.length - 1]} ${word}` : word
    if (lines.length && ctx.measureText(joined).width <= w - 2 * padding) {
      lines[lines.length - 1] = joined
    } else {
      lines.push(word)
    }
  }
  const shown = lines.slice(0, 6)
  if (lines.length > shown.length) shown[shown.length - 1] += ' …'
  const lineHeight = size * 1.25
  shown.forEach((line, i) => {
    ctx.fillText(
      line,
      x + w / 2,
      y + h / 2 + (i - (shown.length - 1) / 2) * lineHeight + size * 0.35,
      w - 2 * padding
    )
  })
}

export async function createYearReviewImage(books, year) {
  const [icons, covers] = await Promise.all([
    Promise.all(RATING_IMAGES.map(loadImage)),
    Promise.all(books.map((b) => loadCover(b.cover_url))),
  ])
  const heart = icons[4]

  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingQuality = 'high'

  ctx.fillStyle = PINK
  ctx.fillRect(0, 0, WIDTH, HEIGHT)

  ctx.fillStyle = RED
  ctx.textAlign = 'left'
  ctx.font = `700 150px ${FONT}`
  ctx.fillText(String(year), MARGIN, 210)
  ctx.font = `400 46px ${FONT}`
  ctx.fillText(`${books.length} ${books.length === 1 ? 'Buch' : 'Bücher'} gelesen`, MARGIN, 285)

  const heartWidth = 170
  const heartHeight = (heartWidth * heart.naturalHeight) / heart.naturalWidth
  ctx.drawImage(heart, WIDTH - MARGIN - heartWidth, 95, heartWidth, heartHeight)

  // Immer von links oben nach rechts unten; der Abstand zwischen den Spalten
  // füllt die Breite, damit das Raster bündig mit Jahr und Herz abschließt.
  const { columns, width, height } = getLayout(books.length)
  const gapX = (WIDTH - 2 * MARGIN - columns * width) / (columns - 1)
  books.forEach((book, i) => {
    const x = MARGIN + (i % columns) * (width + gapX)
    const y = GRID_TOP + Math.floor(i / columns) * (height + GAP)
    ctx.save()
    ctx.beginPath()
    const r = width * 0.05
    ctx.moveTo(x + r, y)
    ctx.arcTo(x + width, y, x + width, y + height, r)
    ctx.arcTo(x + width, y + height, x, y + height, r)
    ctx.arcTo(x, y + height, x, y, r)
    ctx.arcTo(x, y, x + width, y, r)
    ctx.closePath()
    ctx.clip()
    if (covers[i]) drawCover(ctx, covers[i], x, y, width, height)
    else drawPlaceholder(ctx, book.title, x, y, width, height)
    ctx.restore()

    const icon = icons[book.rating - 1]
    if (icon) {
      // Heller Kreis dahinter, damit das Icon auf jedem Cover erkennbar ist
      const radius = width * 0.13
      const centerX = x + width - radius - width * 0.05
      const centerY = y + height - radius - width * 0.05
      ctx.fillStyle = CREAM
      ctx.beginPath()
      ctx.arc(centerX, centerY, radius, 0, 2 * Math.PI)
      ctx.fill()
      drawIcon(ctx, icon, centerX, centerY, radius * 1.4)
    }
  })

  icons.forEach((icon, i) => {
    drawIcon(ctx, icon, WIDTH / 2 + (i - 2) * 110, HEIGHT - 110, 64)
  })

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92))
  if (!blob) throw new Error('Bild konnte nicht erstellt werden')
  return new File([blob], `Lesejahr-${year}.jpg`, { type: 'image/jpeg' })
}
