# Offline editor bundle

From this directory run `npm ci --ignore-scripts` and `node build.mjs` with Node 24. Commit the resulting JS, CSS and license notices under `public/vendor`. The desktop app and release builders use those local files directly.
