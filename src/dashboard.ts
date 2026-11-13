export function renderDashboard(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Music Box API Dashboard</title>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 800px; margin: 40px auto; padding: 0 20px; background: #0f172a; color: #f8fafc; }
    h1 { color: #38bdf8; font-size: 1.5rem; margin-bottom: 24px; }
    .card { background: #1e293b; padding: 16px; border-radius: 8px; margin-bottom: 16px; border: 1px solid #334155; }
    h2 { font-size: 1rem; margin-top: 0; color: #94a3b8; }
    .row { display: flex; gap: 8px; margin-top: 8px; }
    input, select, button { padding: 8px 12px; border-radius: 6px; border: 1px solid #475569; background: #0f172a; color: #f8fafc; font-size: 14px; }
    input { flex: 1; }
    button { background: #0284c7; color: white; border: none; cursor: pointer; font-weight: 500; }
    button:hover { background: #0369a1; }
    #status { font-weight: 600; margin: 12px 0 6px; font-size: 14px; }
    pre { background: #020617; padding: 16px; border-radius: 8px; overflow-x: auto; max-height: 400px; border: 1px solid #1e293b; color: #a5f3fc; font-size: 13px; }
  </style>
</head>
<body>
  <h1>Music Box API Dashboard</h1>

  <div class="card">
    <h2>Search Spotify</h2>
    <div class="row">
      <input id="search-q" placeholder="Search track, artist, album..." value="radiohead">
      <select id="search-type">
        <option value="track">Track</option>
        <option value="artist">Artist</option>
        <option value="album">Album</option>
      </select>
      <button onclick="runSearch()">Search</button>
    </div>
  </div>

  <div class="card">
    <h2>Get Track by ID</h2>
    <div class="row">
      <input id="track-id" placeholder="Spotify Track ID (e.g. 4cOdK2wGLETKBW3PvgPWqT)">
      <button onclick="runTrack()">Fetch Track</button>
    </div>
  </div>

  <div id="status"></div>
  <pre id="output">Response will appear here...</pre>

  <script>
    const out = document.getElementById('output');
    const statusEl = document.getElementById('status');

    async function handleReq(url) {
      statusEl.textContent = 'Loading...';
      statusEl.style.color = '#94a3b8';
      out.textContent = 'Fetching ' + url + '...';
      try {
        const res = await fetch(url);
        const data = await res.json();
        statusEl.textContent = 'Status: ' + res.status + ' ' + res.statusText;
        statusEl.style.color = res.ok ? '#4ade80' : '#f87171';
        out.textContent = JSON.stringify(data, null, 2);
      } catch (err) {
        statusEl.textContent = 'Request failed';
        statusEl.style.color = '#f87171';
        out.textContent = err.message;
      }
    }

    function runSearch() {
      const q = encodeURIComponent(document.getElementById('search-q').value.trim());
      const type = document.getElementById('search-type').value;
      if (!q) return alert('Enter search term');
      handleReq('/spotify/search?q=' + q + '&type=' + type);
    }

    function runTrack() {
      const id = encodeURIComponent(document.getElementById('track-id').value.trim());
      if (!id) return alert('Enter track ID');
      handleReq('/spotify/tracks/' + id);
    }
  </script>
</body>
</html>`
}
