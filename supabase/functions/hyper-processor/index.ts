// DIES IST KEINE DATEI FÜR VS CODE! Dieser Code kommt in den SUPABASE
// EDGE FUNCTION EDITOR - ersetzt den bisherigen hyper-processor Code.
//
// NEU: liefert zusätzlich Seitenzahl (pageCount) und Klappentext
// (description) mit, wenn eine Quelle das hergibt.
//
// FIX 1 (nach erstem Test des "Buchdaten nachladen"-Laufs): von ~65
// Büchern wurden nur wenige aktualisiert, der Rest als "ohne Treffer"
// abgewiesen. Google Books hat für viele deutsche Ausgaben schlicht keine
// Seitenzahl/Klappentext unter der exakten ISBN - das ließ sich nicht
// durch mehr Wiederholungen beheben, da es keine Rate-Limit-Sache war,
// sondern eine Abdeckungslücke im Katalog.
//
// FIX 2 (eigentliche Lösung für deutsche Bücher): die DNB liefert im
// MARC21-Format (statt des bisher genutzten oai_dc, das nur Titel/Autor
// hat) selbst die Seitenzahl (Feld 300) und bei vielen aktuell im Handel
// befindlichen Büchern sogar einen Link zu ihrem eigenen "Blurb"-Dienst
// (den echten Klappentext vom Verlag, über
// services.dnb.de/plus/idn/{ID}/blurb/). Das ist für deutsche Bücher
// zuverlässiger als der Umweg über Google Books, weil es dieselbe Quelle
// ist, die schon für Titel/Autor funktioniert - kein Rate-Limit, keine
// Katalog-Lücke. Live gegen die DNB getestet (siehe fetchDnbExtras unten).
//
// NEU (Dez. 2026): Google-Books-API-Key über Secret GOOGLE_BOOKS_API_KEY
// und Open-Library-Klappentext auf Werk-Ebene (openLibraryExtras).
//
// Suchkette: DNB (oai_dc: Titel/Autor, MARC21: Seitenzahl/Klappentext)
// → Google Books ISBN (exakt) → Google Books (Freitext) → Open Library
// (3 Endpunkte). Google Books bleibt als Ergänzung, falls die DNB im
// Einzelfall keine Seitenzahl/keinen Blurb hat.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const supabaseAdmin = createClient(
  Deno.env.get('SUPABASE_URL'),
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
)

// Optionaler Google-Books-API-Key (Supabase-Secret GOOGLE_BOOKS_API_KEY).
// Ohne Key teilt sich die Funktion das anonyme Kontingent mit allen
// anderen Supabase-Nutzern und bekommt fast immer HTTP 429.
const GOOGLE_BOOKS_API_KEY = Deno.env.get('GOOGLE_BOOKS_API_KEY') || ''

function googleUrl(url) {
  return GOOGLE_BOOKS_API_KEY ? `${url}&key=${GOOGLE_BOOKS_API_KEY}` : url
}

// Wiederholt eine Google-Books-Anfrage einmal nach 1.5s, falls die Antwort
// HTTP 429 (Too Many Requests) ist - hilft bei kurzen Rate-Limit-Spitzen,
// z.B. beim "Buchdaten nachladen"-Lauf über viele Bücher hintereinander.
async function fetchGoogleBooksWithRetry(url) {
  let res = await fetch(googleUrl(url))
  if (res.status === 429) {
    await new Promise((r) => setTimeout(r, 1500))
    res = await fetch(googleUrl(url))
  }
  return res
}

async function fetchDnbData(isbn) {
  const dnbUrl = `https://services.dnb.de/sru/dnb?version=1.1&operation=searchRetrieve&query=num%3D${isbn}&recordSchema=oai_dc&maximumRecords=1`
  const response = await fetch(dnbUrl)
  const xml = await response.text()

  const titleMatch = xml.match(/<dc:title>([^<]+)<\/dc:title>/)
  if (!titleMatch) return null

  const title = titleMatch[1].split(' / ')[0].trim()
  const creatorMatches = [...xml.matchAll(/<dc:creator>([^<]+)<\/dc:creator>/g)]

  const authors = creatorMatches
    .map((m) => m[1])
    .filter(
      (name) =>
        !name.includes('[Illustrator]') &&
        !name.includes('[Herausgeber]') &&
        !name.includes('[Übersetzer]')
    )
    .map((name) => {
      const clean = name.replace(/\s*\[.*?\]\s*/g, '').trim()
      const parts = clean.split(',').map((p) => p.trim())
      return parts.length === 2 ? `${parts[1]} ${parts[0]}` : clean
    })

  return { title, author: authors.join(', ') }
}

// Zweiter, separater DNB-Aufruf (MARC21 statt oai_dc) NUR für Seitenzahl
// und Klappentext - wird nur aufgerufen, wenn fetchDnbData() bereits
// erfolgreich Titel/Autor gefunden hat, damit die bewährte oai_dc-Abfrage
// oben unangetastet bleibt.
async function fetchDnbExtras(isbn) {
  try {
    const url = `https://services.dnb.de/sru/dnb?version=1.1&operation=searchRetrieve&query=num%3D${isbn}&recordSchema=MARC21-xml&maximumRecords=1`
    const res = await fetch(url)
    if (!res.ok) return null
    const xml = await res.text()

    // MARC21-Feld 300 (Umfang), z.B. "237 Seiten" oder "237 S." -
    // Ziffern vor "S" extrahieren.
    let pageCount = null
    const field300Match = xml.match(/<datafield tag="300"[^>]*>([\s\S]*?)<\/datafield>/)
    if (field300Match) {
      const subfieldA = field300Match[1].match(/<subfield code="a">([^<]+)<\/subfield>/)
      const pagesMatch = subfieldA?.[1].match(/(\d+)\s*S/i)
      if (pagesMatch) pageCount = parseInt(pagesMatch[1], 10)
    }

    // DNBs eigener Klappentext-Dienst (Feld 856, vom Verlag über MVB
    // eingespeist) - nicht bei jedem Buch vorhanden, aber wenn, ist es der
    // echte Verlagstext.
    let description = null
    const blurbUrlMatch = xml.match(/https:\/\/services\.dnb\.de\/plus\/idn\/\d+\/blurb\/?/)
    if (blurbUrlMatch) {
      try {
        const blurbRes = await fetch(blurbUrlMatch[0])
        if (blurbRes.ok) {
          const blurbText = (await blurbRes.text()).replace(/<[^>]+>/g, '').trim()
          if (blurbText) description = blurbText
        }
      } catch (e) {
        console.error('DNB Blurb Fehler:', e)
      }
    }

    return { pageCount, description }
  } catch (e) {
    console.error('DNB MARC21 Fehler:', e)
    return null
  }
}

async function fetchGoogleBooksMetadata(isbn) {
  const url = `https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}`
  const res = await fetchGoogleBooksWithRetry(url)
  if (!res.ok) return null
  const data = await res.json()
  const info = data.items?.[0]?.volumeInfo
  if (!info || !info.title) return null
  return {
    title: info.title,
    author: (info.authors || []).join(', '),
    pageCount: info.pageCount || null,
    description: info.description || null,
  }
}

async function searchGoogleBooksByText(query) {
  const url = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(query)}&country=DE&maxResults=3`
  const res = await fetchGoogleBooksWithRetry(url)
  if (!res.ok) return null
  const data = await res.json()
  const item = data.items?.[0]
  const info = item?.volumeInfo
  if (!info || !info.title) return null

  const identifiers = info.industryIdentifiers || []
  const isbnEntry =
    identifiers.find((i) => i.type === 'ISBN_13') || identifiers.find((i) => i.type === 'ISBN_10')

  const img = info.imageLinks?.thumbnail || info.imageLinks?.smallThumbnail

  return {
    title: info.title,
    author: (info.authors || []).join(', '),
    isbn: isbnEntry ? isbnEntry.identifier.replace(/[^0-9Xx]/g, '') : null,
    imageUrl: img ? img.replace('http://', 'https://').replace('&edge=curl', '') : null,
    pageCount: info.pageCount || null,
    description: info.description || null,
  }
}

// Open Library Fallback für englische/internationale Bücher.
// Versucht DREI unterschiedliche Open-Library-Endpunkte nacheinander, weil
// sie unterschiedlich vollständige Kataloge durchsuchen:
//
// 1. /isbn/{isbn}.json - direkter Edition-Datensatz (am zuverlässigsten
//    für eine exakte ISBN, verlangt aber einen zweiten Aufruf für den
//    Autorennamen, da hier nur ein Autoren-Schlüssel steht)
// 2. /search.json?isbn= - der (separate) Such-Index, der teils Bücher
//    findet, die im Edition-Katalog fehlen
// 3. /api/books (Legacy "Books API") - älteste Schnittstelle, als letzter
//    Versuch.

async function fetchOpenLibraryAuthorName(authorKey) {
  try {
    const res = await fetch(`https://openlibrary.org${authorKey}.json`)
    if (!res.ok) return ''
    const data = await res.json()
    return data.name || ''
  } catch {
    return ''
  }
}

async function openLibraryByEditionEndpoint(isbn) {
  try {
    const res = await fetch(`https://openlibrary.org/isbn/${isbn}.json`, { redirect: 'follow' })
    if (!res.ok) return null
    const data = await res.json()
    if (!data.title) return null

    let author = ''
    if (data.authors && data.authors.length > 0 && data.authors[0].key) {
      author = await fetchOpenLibraryAuthorName(data.authors[0].key)
    }

    const description =
      typeof data.description === 'string' ? data.description : data.description?.value || null

    return {
      title: data.title,
      author,
      isbn,
      imageUrl: `https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg`,
      pageCount: data.number_of_pages || null,
      description,
    }
  } catch (e) {
    console.error('Open Library (Edition-Endpunkt) Fehler:', e)
    return null
  }
}

async function openLibraryBySearchEndpoint(isbn) {
  try {
    const res = await fetch(`https://openlibrary.org/search.json?isbn=${isbn}`)
    if (!res.ok) return null
    const data = await res.json()
    const doc = data.docs?.[0]
    if (!doc || !doc.title) return null

    return {
      title: doc.title,
      author: (doc.author_name || []).join(', '),
      isbn,
      imageUrl: doc.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg` : null,
      pageCount: doc.number_of_pages_median || null,
      description: null,
    }
  } catch (e) {
    console.error('Open Library (Such-Index) Fehler:', e)
    return null
  }
}

async function openLibraryByLegacyBooksApi(isbn) {
  try {
    const url = `https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`
    const res = await fetch(url)
    if (!res.ok) return null
    const data = await res.json()
    const book = data[`ISBN:${isbn}`]
    if (!book || !book.title) return null

    return {
      title: book.title,
      author: book.authors?.[0]?.name || '',
      isbn,
      imageUrl: book.cover?.large || book.cover?.medium || null,
      pageCount: book.number_of_pages || null,
      description: null,
    }
  } catch (e) {
    console.error('Open Library (Legacy Books API) Fehler:', e)
    return null
  }
}

async function searchOpenLibraryByISBN(isbn) {
  return (
    (await openLibraryByEditionEndpoint(isbn)) ||
    (await openLibraryBySearchEndpoint(isbn)) ||
    (await openLibraryByLegacyBooksApi(isbn))
  )
}

// Bei Open Library steht der Klappentext meist beim Werk (/works/...),
// nicht bei der einzelnen Ausgabe. Holt Seitenzahl (Ausgabe) und
// Klappentext (Werk) als Ergänzung, wenn die übrigen Quellen nichts haben.
function olText(value) {
  if (!value) return null
  return typeof value === 'string' ? value : value.value || null
}

async function openLibraryExtras(isbn) {
  try {
    let workKey = null
    let pageCount = null
    let description = null

    const editionRes = await fetch(`https://openlibrary.org/isbn/${isbn}.json`, { redirect: 'follow' })
    if (editionRes.ok) {
      const edition = await editionRes.json()
      pageCount = edition.number_of_pages || null
      description = olText(edition.description)
      workKey = edition.works?.[0]?.key || null
    }
    if (!workKey || !pageCount) {
      const searchRes = await fetch(`https://openlibrary.org/search.json?isbn=${isbn}&fields=key,number_of_pages_median`)
      if (searchRes.ok) {
        const doc = (await searchRes.json()).docs?.[0]
        workKey = workKey || doc?.key || null
        pageCount = pageCount || doc?.number_of_pages_median || null
      }
    }
    if (!description && workKey) {
      const workRes = await fetch(`https://openlibrary.org${workKey}.json`)
      if (workRes.ok) description = olText((await workRes.json()).description)
    }
    return { pageCount, description }
  } catch (e) {
    console.error('Open Library (Werk) Fehler:', e)
    return null
  }
}

function slugify(text) {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || `buch-${Date.now()}`
  )
}

function isbn13to10(isbn13) {
  if (!isbn13 || isbn13.length !== 13 || !isbn13.startsWith('978')) return null
  const core = isbn13.slice(3, 12)
  let sum = 0
  for (let i = 0; i < 9; i++) {
    sum += parseInt(core[i], 10) * (10 - i)
  }
  const check = (11 - (sum % 11)) % 11
  const checkChar = check === 10 ? 'X' : String(check)
  return core + checkChar
}

async function coverFromGoogleByIsbn(isbn) {
  const url = `https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}&country=DE`
  const res = await fetch(googleUrl(url))
  if (!res.ok) return null
  const data = await res.json()
  const item = data.items?.[0]
  const img = item?.volumeInfo?.imageLinks?.thumbnail || item?.volumeInfo?.imageLinks?.smallThumbnail
  if (!img) return null
  return img.replace('http://', 'https://').replace('&edge=curl', '')
}

async function coverFromGoogleByTitleAuthor(title, author) {
  if (!title) return null
  const firstAuthor = (author || '').split(',')[0].trim()
  const q = firstAuthor
    ? `intitle:${encodeURIComponent(title)}+inauthor:${encodeURIComponent(firstAuthor)}`
    : `intitle:${encodeURIComponent(title)}`
  const url = `https://www.googleapis.com/books/v1/volumes?q=${q}&country=DE&maxResults=5`
  const res = await fetch(googleUrl(url))
  if (!res.ok) return null
  const data = await res.json()
  const items = data.items || []
  for (const item of items) {
    const img = item?.volumeInfo?.imageLinks?.thumbnail || item?.volumeInfo?.imageLinks?.smallThumbnail
    if (img) return img.replace('http://', 'https://').replace('&edge=curl', '')
  }
  return null
}

async function coverFromAmazon(isbn13) {
  const isbn10 = isbn13to10(isbn13)
  if (!isbn10) return null
  const url = `https://m.media-amazon.com/images/P/${isbn10}.01.LZZZZZZZ.jpg`
  const res = await fetch(url)
  if (!res.ok) return null
  const blob = await res.blob()
  if (blob.size < 1000) return null
  return { url, blob }
}

async function fetchAndStoreCover(storageKey, title, author, directImageUrl) {
  try {
    let imageUrl = directImageUrl || null
    let imageBlob = null

    if (!imageUrl) {
      imageUrl = await coverFromGoogleByIsbn(storageKey)
    }

    if (!imageUrl) {
      imageUrl = await coverFromGoogleByTitleAuthor(title, author)
    }

    if (imageUrl) {
      const imgRes = await fetch(imageUrl)
      if (imgRes.ok) {
        imageBlob = await imgRes.blob()
      } else {
        imageUrl = null
      }
    }

    if (!imageUrl || !imageBlob) {
      const amazonResult = await coverFromAmazon(storageKey)
      if (amazonResult) {
        imageUrl = amazonResult.url
        imageBlob = amazonResult.blob
      }
    }

    if (!imageUrl || !imageBlob) return null

    const path = `${storageKey}.jpg`
    const { error: uploadError } = await supabaseAdmin.storage
      .from('book-covers')
      .upload(path, imageBlob, { contentType: 'image/jpeg', upsert: true })

    if (uploadError) {
      console.error('Storage upload error:', uploadError)
      return null
    }

    const { data: publicUrlData } = supabaseAdmin.storage.from('book-covers').getPublicUrl(path)
    return publicUrlData.publicUrl
  } catch (e) {
    console.error('Cover-Fehler:', e)
    return null
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const { isbn: rawIsbn, query: rawQuery } = await req.json()
    const isbn = (rawIsbn || '').replace(/[^0-9Xx]/g, '')
    const query = (rawQuery || '').trim()

    if (isbn) {
      let title, author
      let fallbackImageUrl = null
      let pageCount = null
      let description = null
      // Merkt sich, ob für diese ISBN schon eine Google-Books-Anfrage lief
      // (egal ob erfolgreich) - verhindert eine zweite, überflüssige
      // Anfrage weiter unten und hält den Verbrauch des Rate-Limits niedrig.
      let googleAlreadyTried = false

      // Versuch 1: DNB (deutsche Bücher)
      const dnbData = await fetchDnbData(isbn)
      if (dnbData) {
        title = dnbData.title
        author = dnbData.author
        // Seitenzahl/Klappentext direkt von der DNB (siehe fetchDnbExtras)
        // statt wie bisher fast nur über Google Books, das für deutsche
        // Ausgaben oft keine Treffer hatte.
        const dnbExtras = await fetchDnbExtras(isbn)
        if (dnbExtras) {
          pageCount = dnbExtras.pageCount
          description = dnbExtras.description
        }
      } else {
        // Versuch 2: Google Books (exakte ISBN)
        const googleData = await fetchGoogleBooksMetadata(isbn)
        googleAlreadyTried = true
        if (googleData) {
          title = googleData.title
          author = googleData.author
          pageCount = googleData.pageCount
          description = googleData.description
        } else {
          // Versuch 3: Google Books (freie Textsuche mit ISBN)
          const textFallback = await searchGoogleBooksByText(isbn)
          if (textFallback) {
            title = textFallback.title
            author = textFallback.author
            fallbackImageUrl = textFallback.imageUrl
            pageCount = textFallback.pageCount
            description = textFallback.description
          } else {
            // Versuch 4: Open Library (englische/internationale Bücher)
            const openLibraryData = await searchOpenLibraryByISBN(isbn)
            if (openLibraryData) {
              title = openLibraryData.title
              author = openLibraryData.author
              fallbackImageUrl = openLibraryData.imageUrl
              pageCount = openLibraryData.pageCount
              description = openLibraryData.description
            }
          }
        }
      }

      if (!title) {
        return new Response(
          JSON.stringify({
            error: 'Buch nicht gefunden. Bitte Titel/Autor manuell eingeben.',
          }),
          { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      // Seitenzahl/Klappentext ergänzen, falls die bisher erfolgreiche Quelle
      // (z.B. DNB, die beides nicht liefert) noch etwas offen gelassen hat -
      // aber nur, wenn Google Books für diese ISBN nicht schon versucht
      // wurde (sonst unnötige zweite Anfrage mit identischem Ergebnis).
      if (!googleAlreadyTried && (!pageCount || !description)) {
        const extra = await fetchGoogleBooksMetadata(isbn)
        if (extra) {
          pageCount = pageCount || extra.pageCount
          description = description || extra.description
        }
      }

      // Letzte Ergänzung: Open Library auf Werk-Ebene.
      if (!pageCount || !description) {
        const ol = await openLibraryExtras(isbn)
        if (ol) {
          pageCount = pageCount || ol.pageCount
          description = description || ol.description
        }
      }

      const cover_url = await fetchAndStoreCover(isbn, title, author, fallbackImageUrl)

      return new Response(
        JSON.stringify({ isbn, title, author, cover_url, pageCount, description }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    if (query) {
      const result = await searchGoogleBooksByText(query)

      if (!result) {
        return new Response(
          JSON.stringify({
            error: 'Kein Buch zu diesem Text gefunden. Bitte Titel/Autor manuell eingeben.',
          }),
          { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      const storageKey = result.isbn || slugify(result.title)
      const cover_url = await fetchAndStoreCover(storageKey, result.title, result.author, result.imageUrl)

      return new Response(
        JSON.stringify({
          isbn: result.isbn || '',
          title: result.title,
          author: result.author,
          cover_url,
          pageCount: result.pageCount,
          description: result.description,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    return new Response(JSON.stringify({ error: 'Keine ISBN und kein Suchtext angegeben.' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (err) {
    console.error(err)
    return new Response(JSON.stringify({ error: 'Fehler bei der Anfrage.' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
