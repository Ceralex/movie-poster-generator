import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { server } from './server.js'
import { jpegToPdf } from './public/pdf.js'

process.env.TMDB_API_KEY = 'secret-test-key'
const realFetch = globalThis.fetch
let reply, lastUrl, base

before(async () => {
  globalThis.fetch = async url => {
    lastUrl = new URL(url)
    return reply()
  }
  await new Promise(resolve => server.listen(0, resolve))
  base = `http://localhost:${server.address().port}`
})
after(() => {
  globalThis.fetch = realFetch
  server.close()
  server.closeAllConnections()
})

const get = async path => {
  const res = await realFetch(base + path)
  return { status: res.status, cache: res.headers.get('cache-control'), body: await res.json() }
}
// fetch() tidies "../" away before sending, so traversal needs a raw request.
const rawStatus = path =>
  new Promise((resolve, reject) => {
    const { port } = server.address()
    http.get({ port, path }, res => { res.resume(); resolve(res.statusCode) }).on('error', reject)
  })

test('search trims the query and maps results', async () => {
  reply = () => Response.json({ results: [{ id: 238, title: 'The Godfather', release_date: '1972-03-14', poster_path: '/p.jpg' }, { id: 2, title: 'Undated', poster_path: null }] })
  const { status, body } = await get('/api/search?q=%20god%20father%20')
  assert.equal(status, 200)
  assert.equal(lastUrl.searchParams.get('query'), 'god father')
  assert.deepEqual(body, [
    { id: 238, title: 'The Godfather', year: '1972', poster: '/p.jpg' },
    { id: 2, title: 'Undated', year: '', poster: null },
  ])
  assert.equal((await get('/api/search?q=%20')).status, 400)
})

test('movie picks directors, exact producers and three cast members', async () => {
  reply = () => Response.json({
    title: 'The Godfather', release_date: '1972-03-14', runtime: 175, backdrop_path: '/b.jpg', poster_path: '/p.jpg',
    credits: {
      cast: ['A', 'B', 'C', 'D'].map(name => ({ name })),
      crew: [{ job: 'Director', name: 'Dir' }, { job: 'Producer', name: 'Pro' }, { job: 'Executive Producer', name: 'Exec' }],
    },
    images: { backdrops: [{ file_path: '/1.jpg' }, { file_path: '/2.jpg' }] },
  })
  assert.deepEqual((await get('/api/movie/238')).body, {
    title: 'The Godfather', year: '1972', runtime: 175, directors: ['Dir'], producers: ['Pro'], cast: ['A', 'B', 'C'], stills: ['/1.jpg', '/2.jpg'],
  })
})

test('movie with missing details falls back to its poster', async () => {
  reply = () => Response.json({ title: 'X', release_date: '', runtime: 0, backdrop_path: null, poster_path: '/p.jpg', credits: { cast: [], crew: [] }, images: { backdrops: [] } })
  const { body } = await get('/api/movie/1')
  assert.deepEqual(body, { title: 'X', year: '', runtime: 0, directors: [], producers: [], cast: [], stills: ['/p.jpg'] })
})

test('bad ids and unlisted files are not served', async () => {
  reply = () => assert.fail('TMDB must not be called')
  for (const path of ['/api/movie/abc', '/api/movie/1/../2', '/../.env', '/.env', '/server.js', '/fonts/../../.env', '/__proto__', '//']) {
    assert.equal(await rawStatus(path), 404, path)
  }
})

test('TMDB failures become clear, uncached errors without the key', async () => {
  for (const [fail, status] of [
    [() => new Response('{}', { status: 401 }), 502],
    [() => new Response('{}', { status: 404 }), 404],
    [() => { throw new TypeError('secret-test-key') }, 502],
  ]) {
    reply = fail
    const res = await get('/api/movie/1')
    assert.equal(res.status, status)
    assert.equal(res.cache, 'no-cache')
    assert.ok(res.body.error && !res.body.error.includes('secret'))
  }
})

test('pdf has the page size, valid offsets and the untouched jpeg', async () => {
  const jpeg = Uint8Array.from({ length: 256 }, (_, i) => i)
  const blob = jpegToPdf(jpeg, { pxWidth: 2000, pxHeight: 3000, pageWidth: 595.28, pageHeight: 841.89, margin: 28.35 })
  const pdf = Buffer.from(await blob.arrayBuffer())
  const str = pdf.toString('latin1')
  assert.match(str, /MediaBox \[0 0 595\.28 841\.89\]/)
  assert.ok(pdf.includes(jpeg))
  const xref = Number(str.match(/startxref\n(\d+)/)[1])
  assert.ok(str.startsWith('xref', xref))
  const offsets = [...str.slice(xref).matchAll(/(\d{10}) 00000 n/g)].map(m => Number(m[1]))
  assert.equal(offsets.length, 5)
  offsets.forEach((offset, i) => assert.ok(str.startsWith(`${i + 1} 0 obj`, offset)))
})
