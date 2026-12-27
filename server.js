import http from 'node:http'
import { readFile } from 'node:fs/promises'

const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/pdf.js': ['pdf.js', 'text/javascript; charset=utf-8'],
  '/tmdb.svg': ['tmdb.svg', 'image/svg+xml'],
  '/fonts/BebasNeue-Regular.ttf': ['fonts/BebasNeue-Regular.ttf', 'font/ttf'],
  '/fonts/D-DINCondensed.ttf': ['fonts/D-DINCondensed.ttf', 'font/ttf'],
  '/fonts/D-DINCondensed-Bold.ttf': ['fonts/D-DINCondensed-Bold.ttf', 'font/ttf'],
}

class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

async function tmdb(path, params) {
  const query = new URLSearchParams({ ...params, api_key: process.env.TMDB_API_KEY })
  let res
  try {
    res = await fetch(`https://api.themoviedb.org/3${path}?${query}`, { signal: AbortSignal.timeout(10_000) })
    if (res.ok) return await res.json()
  } catch (error) {
    console.error('TMDB request failed:', path, error.name)
    throw new HttpError(502, 'The movie database is not responding. Try again in a moment.')
  }
  if (res.status === 404) throw new HttpError(404, 'Movie not found.')
  console.error('TMDB returned', res.status, 'for', path)
  throw new HttpError(502, 'The movie database returned an error. Try again in a moment.')
}

const year = movie => movie.release_date?.slice(0, 4) ?? ''

async function search(q) {
  const query = q.trim().slice(0, 200)
  if (!query) throw new HttpError(400, 'Type a movie title to search.')
  const { results } = await tmdb('/search/movie', { query })
  return results.map(m => ({ id: m.id, title: m.title, year: year(m), poster: m.poster_path }))
}

async function movie(id) {
  const m = await tmdb(`/movie/${id}`, { append_to_response: 'credits,images', include_image_language: 'null' })
  const crew = job => m.credits.crew.filter(p => p.job === job).map(p => p.name)
  const stills = m.images.backdrops.slice(0, 20).map(i => i.file_path)
  return {
    title: m.title,
    year: year(m),
    runtime: m.runtime,
    directors: crew('Director'),
    producers: crew('Producer'),
    cast: m.credits.cast.slice(0, 3).map(p => p.name),
    stills: stills.length ? stills : [m.backdrop_path ?? m.poster_path].filter(Boolean),
  }
}

async function handle(req, res) {
  const send = (status, type, body, cache = 'no-cache') =>
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' }).end(body)
  const json = (status, data, cache) => send(status, 'application/json', JSON.stringify(data), cache)
  try {
    const [path, query] = req.url.split('?')
    if (Object.hasOwn(FILES, path)) {
      const [file, type] = FILES[path]
      const body = await readFile(new URL(`public/${file}`, import.meta.url))
      return send(200, type, body, type === 'font/ttf' ? 'public, max-age=604800' : undefined)
    }
    if (path === '/api/search') {
      return json(200, await search(new URLSearchParams(query).get('q') ?? ''), 'public, max-age=3600')
    }
    const id = path.match(/^\/api\/movie\/(\d{1,10})$/)?.[1]
    if (id) return json(200, await movie(id), 'public, max-age=3600')
    throw new HttpError(404, 'Not found.')
  } catch (error) {
    if (!error.status) console.error(error)
    json(error.status ?? 500, { error: error.status ? error.message : 'Something went wrong.' })
  }
}

export const server = http.createServer(handle)

if (import.meta.main) {
  try {
    process.loadEnvFile(new URL('.env', import.meta.url))
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  if (!process.env.TMDB_API_KEY) {
    console.error('TMDB_API_KEY is missing. Copy .env.example to .env and add your key.')
    process.exit(1)
  }
  const port = process.env.PORT || 3000
  server.listen(port, () => console.log(`http://localhost:${port}`))
}
