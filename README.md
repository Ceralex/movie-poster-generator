# Movie poster generator

Search for a movie, get a minimalist poster, export it as PNG, JPG or PDF (A4, 4×6 in).

## Run

Needs Node 24.2 or newer. There is nothing to install.

1. Create a free API key at <https://www.themoviedb.org/settings/api>.
2. Copy `.env.example` to `.env` and paste the key in.
3. `npm start`, then open <http://localhost:3000>.

`npm test` runs the checks; it needs no key.

## Deploy

Use any host that runs Node. The start command is `npm start`; set `TMDB_API_KEY` in the host's
environment settings (`PORT` is usually set for you). There is no rate limiting, so turn on your
host's if the site gets real traffic.

TMDB's free key is for non-commercial use, and film stills are copyrighted. Selling prints or
running ads needs separate permission. Keep the TMDB notice in the footer: their terms require it.

The fonts are Bebas Neue and D-DIN Condensed; their licences are in `public/fonts/`.
