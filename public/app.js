import { jpegToPdf } from './pdf.js'

const $ = id => document.getElementById(id)
const canvas = $('canvas')
const ctx = canvas.getContext('2d')
const image = (size, path) => `https://image.tmdb.org/t/p/${size}${path}`

const DISPLAY = '"Bebas Neue", "Arial Narrow", sans-serif'
const LABEL = '"D-DIN Condensed", "Arial Narrow", sans-serif'
const YEAR = 'Arial, Helvetica, sans-serif'
const MARGIN = 110
const INNER = canvas.width - 2 * MARGIN
const PDF_PAGES = {
  a4: { pageWidth: 595.28, pageHeight: 841.89, margin: 28.35 },
  '4x6': { pageWidth: 288, pageHeight: 432, margin: 0 },
}

let movie
let picture
let latest = 0

// Only the newest action may touch the page; tasks check isCurrent() after each await.
async function run(message, task) {
  const id = ++latest
  const isCurrent = () => id === latest
  $('status').textContent = message
  $('exports').disabled = true
  let result = ''
  try {
    await task(isCurrent)
  } catch (error) {
    result = error.message
  }
  if (!isCurrent()) return
  $('status').textContent = result
  $('exports').disabled = false
}

async function api(path) {
  let res, data
  try {
    res = await fetch(path)
    data = await res.json()
  } catch {
    throw new Error('Could not reach the site. Check your connection and try again.')
  }
  if (!res.ok) throw new Error(data.error)
  return data
}

function show(view) {
  $('results').hidden = view !== 'results'
  $('poster').hidden = view !== 'poster'
}

function button(label, onclick, ...children) {
  const el = document.createElement('button')
  el.type = 'button'
  el.ariaLabel = label
  el.onclick = onclick
  el.append(...children)
  return el
}

function thumbnail(size, path) {
  const img = document.createElement('img')
  img.alt = ''
  img.loading = 'lazy'
  if (path) img.src = image(size, path)
  return img
}

function text(tag, value) {
  const el = document.createElement(tag)
  el.textContent = value
  return el
}

$('search').onsubmit = event => {
  event.preventDefault()
  const q = $('q').value.trim()
  if (!q) return
  show()
  run('Searching…', async isCurrent => {
    const movies = await api(`/api/search?q=${encodeURIComponent(q)}`)
    if (!isCurrent()) return
    if (!movies.length) throw new Error(`No movies found for “${q}”.`)
    $('results').replaceChildren(
      ...movies.map(m => {
        const li = document.createElement('li')
        li.append(button(`${m.title} ${m.year}`, () => openMovie(m.id), thumbnail('w185', m.poster), text('strong', m.title), text('span', m.year)))
        return li
      }),
    )
    show('results')
  })
}

$('back').onclick = () => {
  latest++
  $('status').textContent = ''
  show('results')
}

function openMovie(id) {
  run('Making your poster…', async isCurrent => {
    const data = await api(`/api/movie/${id}`)
    await Promise.all(['Bebas Neue', 'D-DIN Condensed'].map(font => document.fonts.load(`100px "${font}"`)))
    if (!isCurrent()) return
    movie = data
    picture = undefined
    $('stills').replaceChildren(
      ...movie.stills.map((path, i) =>
        button(`Picture ${i + 1}`, () => run('Loading picture…', current => useStill(path, current)), thumbnail('w300', path)),
      ),
    )
    $('stills').hidden = movie.stills.length < 2
    canvas.ariaLabel = `Poster for ${movie.title} ${movie.year}`
    draw()
    show('poster')
    $('poster').scrollIntoView()
    $('stills').scrollTo(0, 0)
    if (!movie.stills.length) throw new Error('No picture is available for this movie.')
    await useStill(movie.stills[0], isCurrent)
  })
}

async function useStill(path, isCurrent) {
  const img = new Image()
  img.crossOrigin = 'anonymous' // without this the canvas cannot be exported
  img.src = image('original', path)
  try {
    await img.decode()
  } catch {
    throw new Error('That picture could not be loaded. Try another one.')
  }
  if (!isCurrent()) return
  picture = img
  $('crop').value = 50
  ;[...$('stills').children].forEach((el, i) => (el.ariaPressed = String(movie.stills[i] === path)))
  draw()
}

$('crop').oninput = draw

function draw() {
  ctx.fillStyle = '#dedbd5'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = '#b9b5ad'
  ctx.fillRect(MARGIN, 130, INNER, INNER)
  if (picture) {
    const { naturalWidth: w, naturalHeight: h } = picture
    const side = Math.min(w, h)
    const shift = $('crop').value / 100
    ctx.drawImage(picture, (w - side) * shift, (h - side) * shift, side, side, MARGIN, 130, INNER, INNER)
  }

  let y = drawTitle() + 125
  y = drawRow('running time', movie.runtime ? [`${movie.runtime} minutes`] : [], y)
  y = drawRow('directed by', movie.directors, y)
  y = drawRow('produced by', movie.producers, y)
  drawRow('starring', movie.cast, y + 95)
}

function measure(font, value) {
  ctx.font = font
  return ctx.measureText(value).width
}

// Returns the baseline of the last title line.
function drawTitle() {
  const words = movie.title.toUpperCase().split(' ')
  const yearRatio = 0.61
  // Text width scales with font size, so measuring at 100px gives the largest size that fits.
  const fit = (lines, max) => {
    const widths = lines.map(line => measure(`100px ${DISPLAY}`, line))
    if (movie.year) widths[widths.length - 1] += 20 + measure(`${100 * yearRatio}px ${YEAR}`, movie.year)
    return { lines, size: Math.min(max, (INNER * 100) / Math.max(...widths)) }
  }
  let best = fit([words.join(' ')], 262)
  if (best.size < 160) {
    for (let i = 1; i < words.length; i++) {
      const split = fit([words.slice(0, i).join(' '), words.slice(i).join(' ')], 200)
      if (split.size > best.size) best = split
    }
  }

  const { lines, size } = best
  let y = 1910 + 45 + size * 0.7
  ctx.fillStyle = '#161514'
  lines.forEach((line, i) => {
    if (i) y += size * 0.92
    const width = measure(`${size}px ${DISPLAY}`, line)
    ctx.fillText(line, MARGIN, y)
    if (i === lines.length - 1) {
      ctx.font = `${size * yearRatio}px ${YEAR}`
      ctx.fillText(movie.year, MARGIN + width + size * 0.2, y)
    }
  })
  return y
}

function drawRow(label, values, y) {
  if (!values.length) return y
  const labelWidth = measure(`72px ${LABEL}`, label)
  ctx.fillStyle = '#4a4744'
  ctx.fillText(label, MARGIN, y)
  const x = MARGIN + labelWidth + 45
  const value = values.join('   ').toUpperCase()
  const size = Math.min(68, (68 * (canvas.width - MARGIN - x)) / measure(`68px ${DISPLAY}`, value))
  ctx.font = `${size}px ${DISPLAY}`
  ctx.fillStyle = '#2b2927'
  ctx.fillText(value, x, y)
  return y + 95
}

const toBlob = type =>
  new Promise((resolve, reject) =>
    canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('The export failed. Try again.'))), type, 0.95),
  )

$('exports').onclick = event => {
  const format = event.target.dataset.format
  if (!format) return
  const name = `${movie.title} ${movie.year}`.trim().replace(/[\\/:*?"<>|]/g, '')
  run('Preparing your file…', async () => {
    if (format === 'png' || format === 'jpg') {
      return download(await toBlob(format === 'png' ? 'image/png' : 'image/jpeg'), `${name}.${format}`)
    }
    const jpeg = new Uint8Array(await (await toBlob('image/jpeg')).arrayBuffer())
    const pdf = jpegToPdf(jpeg, { pxWidth: canvas.width, pxHeight: canvas.height, ...PDF_PAGES[format] })
    download(pdf, `${name} ${format}.pdf`)
  })
}

function download(blob, filename) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
}
