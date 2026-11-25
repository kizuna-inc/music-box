const out = document.getElementById('output');
const statusEl = document.getElementById('status');

function fmtMs(ms) {
  if (!ms) return '';
  const s = Math.floor(ms / 1000);
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

function setPlainRow(text) {
  out.replaceChildren();
  const li = document.createElement('li');
  li.className = 'result-item';
  li.textContent = text;
  out.appendChild(li);
}

function buildItemRow(item, kind) {
  const li = document.createElement('li');
  li.className = 'result-item';

  const imgUrl = (item.album && item.album.images && (item.album.images[1] || item.album.images[0]) && (item.album.images[1] || item.album.images[0]).url)
    || (item.images && (item.images[1] || item.images[0]) && (item.images[1] || item.images[0]).url);
  if (imgUrl) {
    const img = document.createElement('img');
    img.className = 'result-thumb';
    img.src = imgUrl;
    img.alt = item.name || kind;
    li.appendChild(img);
  }

  const body = document.createElement('div');
  body.className = 'result-body';

  const head = document.createElement('div');
  head.className = 'result-head';

  const left = document.createElement('div');
  const name = document.createElement('span');
  name.className = 'result-name';
  name.textContent = item.name || '(Untitled)';
  left.appendChild(name);

  const badge = document.createElement('span');
  badge.className = 'badge';
  badge.textContent = kind;
  left.appendChild(badge);

  if (item.explicit) {
    const exp = document.createElement('span');
    exp.className = 'badge badge-explicit';
    exp.textContent = 'Explicit';
    left.appendChild(exp);
  }
  head.appendChild(left);

  if (item.external_urls && item.external_urls.spotify) {
    const ext = document.createElement('a');
    ext.href = item.external_urls.spotify;
    ext.target = '_blank';
    ext.rel = 'noopener noreferrer';
    ext.textContent = 'Open in Spotify';
    head.appendChild(ext);
  }
  body.appendChild(head);

  const meta = document.createElement('div');
  meta.className = 'result-meta';
  const artists = Array.isArray(item.artists) ? item.artists.map((a) => a.name).join(', ') : '';
  if (kind === 'Track') {
    const parts = [artists, item.album && item.album.name, fmtMs(item.duration_ms)].filter(Boolean);
    meta.textContent = parts.join(' · ');
  } else if (kind === 'Artist') {
    const genres = Array.isArray(item.genres) && item.genres.length ? item.genres.slice(0, 3).join(', ') : 'No genres listed';
    const followers = item.followers && typeof item.followers.total === 'number' ? item.followers.total.toLocaleString() + ' followers' : '';
    meta.textContent = [genres, followers, typeof item.popularity === 'number' ? 'Popularity ' + item.popularity : ''].filter(Boolean).join(' · ');
  } else {
    meta.textContent = [artists, item.release_date, item.total_tracks ? item.total_tracks + ' tracks' : ''].filter(Boolean).join(' · ');
  }
  body.appendChild(meta);

  if (item.id) {
    const sub = document.createElement('div');
    sub.className = 'result-sub';
    sub.textContent = 'ID: ' + item.id;
    if (kind === 'Track') {
      sub.appendChild(document.createTextNode(' · '));
      const inspect = document.createElement('a');
      inspect.href = '#track-section';
      inspect.textContent = 'Inspect Track';
      inspect.onclick = () => {
        document.getElementById('track-id').value = item.id;
        runTrack();
        return false;
      };
      sub.appendChild(inspect);
      sub.appendChild(document.createTextNode(' · '));
      const queue = document.createElement('a');
      queue.href = '#';
      queue.className = 'badge badge-play';
      queue.textContent = '+ Queue';
      queue.onclick = (e) => {
        e.preventDefault();
        addToQueue(item.id);
      };
      sub.appendChild(queue);
    }
    body.appendChild(sub);
  }

  li.appendChild(body);
  return li;
}

function renderList(data) {
  if (!data || typeof data !== 'object') return setPlainRow(String(data));
  if (data.error) {
    const msg = typeof data.error === 'string'
      ? (data.error_description ? data.error + ': ' + data.error_description : data.error)
      : (data.error.message || JSON.stringify(data.error));
    return setPlainRow('Error: ' + msg);
  }

  let items = null;
  let kind = 'Record';
  if (data.tracks && Array.isArray(data.tracks.items)) {
    items = data.tracks.items;
    kind = 'Track';
  } else if (data.artists && Array.isArray(data.artists.items)) {
    items = data.artists.items;
    kind = 'Artist';
  } else if (data.albums && Array.isArray(data.albums.items)) {
    items = data.albums.items;
    kind = 'Album';
  } else if (data.id && data.name) {
    items = [data];
    kind = 'Track';
  }

  if (items) {
    if (!items.length) return setPlainRow('No matching records found.');
    out.replaceChildren(...items.map((item) => buildItemRow(item, kind)));
    return;
  }

  const entries = Object.entries(data);
  if (!entries.length) return setPlainRow('Empty response.');
  out.replaceChildren(...entries.map(([k, v]) => {
    const li = document.createElement('li');
    li.className = 'result-item';
    li.textContent = k + ': ' + (typeof v === 'object' ? JSON.stringify(v) : String(v));
    return li;
  }));
}

// Render search results in search-output (different from catalog output)
function renderSearchResults(data) {
  if (!searchOutput) return;
  if (!data || typeof data !== 'object') {
    searchOutput.innerHTML = '<li class="result-item">Invalid response</li>';
    return;
  }
  if (data.error) {
    searchOutput.innerHTML = '<li class="result-item">Error: ' + data.error + '</li>';
    return;
  }

  let items = null;
  let kind = 'Record';
  if (data.tracks && Array.isArray(data.tracks.items)) {
    items = data.tracks.items;
    kind = 'Track';
  } else if (data.artists && Array.isArray(data.artists.items)) {
    items = data.artists.items;
    kind = 'Artist';
  } else if (data.albums && Array.isArray(data.albums.items)) {
    items = data.albums.items;
    kind = 'Album';
  }

  if (items) {
    if (!items.length) {
      searchOutput.innerHTML = '<li class="result-item">No matching records found.</li>';
      return;
    }
    searchOutput.innerHTML = '';
    searchOutput.append(...items.map((item) => buildSearchResultRow(item, kind)));
    return;
  }

  searchOutput.innerHTML = '<li class="result-item">Unexpected response format</li>';
}

function buildSearchResultRow(item, kind) {
  const li = document.createElement('li');
  li.className = 'result-item';

  const imgUrl = (item.album && item.album.images && (item.album.images[1] || item.album.images[0]) && (item.album.images[1] || item.album.images[0]).url)
    || (item.images && (item.images[1] || item.images[0]) && (item.images[1] || item.images[0]).url);
  if (imgUrl) {
    const img = document.createElement('img');
    img.className = 'result-thumb';
    img.src = imgUrl;
    img.alt = item.name || kind;
    li.appendChild(img);
  }

  const body = document.createElement('div');
  body.className = 'result-body';

  const head = document.createElement('div');
  head.className = 'result-head';

  const left = document.createElement('div');
  const name = document.createElement('span');
  name.className = 'result-name';
  name.textContent = item.name || '(Untitled)';
  left.appendChild(name);

  const badge = document.createElement('span');
  badge.className = 'badge';
  badge.textContent = kind;
  left.appendChild(badge);

  if (item.explicit) {
    const exp = document.createElement('span');
    exp.className = 'badge badge-explicit';
    exp.textContent = 'Explicit';
    left.appendChild(exp);
  }
  head.appendChild(left);

  if (item.external_urls && item.external_urls.spotify) {
    const ext = document.createElement('a');
    ext.href = item.external_urls.spotify;
    ext.target = '_blank';
    ext.rel = 'noopener noreferrer';
    ext.textContent = 'Open in Spotify';
    head.appendChild(ext);
  }
  body.appendChild(head);

  const meta = document.createElement('div');
  meta.className = 'result-meta';
  const artists = Array.isArray(item.artists) ? item.artists.map((a) => a.name).join(', ') : '';
  if (kind === 'Track') {
    const parts = [artists, item.album && item.album.name, fmtMs(item.duration_ms)].filter(Boolean);
    meta.textContent = parts.join(' · ');
  } else if (kind === 'Artist') {
    const genres = Array.isArray(item.genres) && item.genres.length ? item.genres.slice(0, 3).join(', ') : 'No genres listed';
    const followers = item.followers && typeof item.followers.total === 'number' ? item.followers.total.toLocaleString() + ' followers' : '';
    meta.textContent = [genres, followers, typeof item.popularity === 'number' ? 'Popularity ' + item.popularity : ''].filter(Boolean).join(' · ');
  } else {
    meta.textContent = [artists, item.release_date, item.total_tracks ? item.total_tracks + ' tracks' : ''].filter(Boolean).join(' · ');
  }
  body.appendChild(meta);

  if (item.id && kind === 'Track') {
    const sub = document.createElement('div');
    sub.className = 'result-sub';
    sub.textContent = 'ID: ' + item.id;
    sub.appendChild(document.createTextNode(' · '));
    const detail = document.createElement('a');
    detail.href = '#';
    detail.textContent = 'View Details';
    detail.onclick = (e) => {
      e.preventDefault();
      showTrackDetail(item);
    };
    sub.appendChild(detail);
    body.appendChild(sub);
  }

  li.appendChild(body);
  return li;
}

// Track detail view
let currentTrackDetail = null;

async function showTrackDetail(track) {
  if (!trackDetailSection || !trackDetailContent) return;
  currentTrackDetail = track;

  // Show loading
  trackDetailContent.innerHTML = '<p style="text-align: center; color: var(--overlay1);">Loading track details...</p>';
  trackDetailSection.style.display = 'block';

  try {
    // Fetch full track details
    const res = await fetch('/spotify/tracks/' + track.id);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to fetch track');

    renderTrackDetail(data);
  } catch (err) {
    trackDetailContent.innerHTML = '<p style="color: var(--red); text-align: center;">Failed to load track details: ' + err.message + '</p>';
  }
}

function renderTrackDetail(track) {
  if (!trackDetailContent) return;

  const imgUrl = track.album?.images?.[0]?.url || track.album?.images?.[1]?.url;
  const artists = track.artists?.map(a => a.name).join(', ') || 'Unknown Artist';
  const album = track.album?.name || 'Unknown Album';
  const releaseDate = track.album?.release_date || 'Unknown';
  const duration = fmtMs(track.duration_ms);
  const explicit = track.explicit ? '<span class="badge badge-explicit">Explicit</span>' : '';
  const popularity = typeof track.popularity === 'number' ? track.popularity : 'N/A';

  trackDetailContent.innerHTML = `
    <div style="display: flex; gap: 20px; align-items: flex-start; flex-wrap: wrap;">
      ${imgUrl ? `<img src="${imgUrl}" alt="${track.name}" style="width: 200px; height: 200px; border-radius: 8px; object-fit: cover; border: 1px solid var(--border);">` : ''}
      <div style="flex: 1; min-width: 200px;">
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
          <h3 style="margin: 0; font-size: 1.5rem;">${track.name}</h3>
          ${explicit}
        </div>
        <p style="margin: 4px 0; color: var(--overlay1); font-size: 1.1rem;">${artists}</p>
        <p style="margin: 4px 0; color: var(--overlay1);">Album: ${album} (${releaseDate})</p>
        <p style="margin: 4px 0; color: var(--overlay1);">Duration: ${duration} · Popularity: ${popularity}</p>
        <p style="margin: 4px 0; color: var(--overlay1); font-size: 0.85rem;">Spotify ID: ${track.id}</p>
        ${track.external_urls?.spotify ? `<a href="${track.external_urls.spotify}" target="_blank" rel="noopener" style="color: var(--sapphire);">Open in Spotify →</a>` : ''}
      </div>
    </div>
  `;

  // Update buttons
  if (addToQueueBtn) {
    addToQueueBtn.onclick = () => addToQueue(track.id);
  }
  if (playNowBtn) {
    playNowBtn.onclick = () => playTrackNow(track.id);
  }
}

function addToQueue(trackId) {
  if (!playDeviceSelect) return;
  const selectedDeviceId = playDeviceSelect.value || '';
  const isWebPlayer = deviceId && playDeviceSelect?.value === deviceId;
  
  // Web Playback SDK device doesn't support queue API - need regular device
  let targetDeviceId = '';
  if (isWebPlayer) {
    // Find a regular Spotify device
    const regularDevice = knownDevices.find(d => d.id && d.id !== deviceId);
    if (!regularDevice) {
      searchStatus.textContent = 'Error: No regular Spotify device available for queue. Open Spotify on a device first.';
      searchStatus.className = 'state-err';
      return;
    }
    targetDeviceId = regularDevice.id;
  } else {
    targetDeviceId = selectedDeviceId;
  }
  
  const params = new URLSearchParams();
  if (targetDeviceId) params.set('device_id', targetDeviceId);
  fetch('/spotify/queue', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ uri: 'spotify:track:' + trackId })
  }).then(res => res.json()).then(data => {
    if (data.success) {
      loadQueue();
      searchStatus.textContent = 'Added to queue!';
      searchStatus.className = 'state-ok';
    } else {
      searchStatus.textContent = 'Error: ' + (data.error || 'Unknown');
      searchStatus.className = 'state-err';
    }
  }).catch(err => {
    searchStatus.textContent = 'Error: ' + err.message;
    searchStatus.className = 'state-err';
  });
}

function playTrackNow(trackId) {
  if (!playDeviceSelect) return;
  const deviceId = playDeviceSelect.value || '';
  doPlay(trackId, deviceId).then(() => {
    loadQueue();
    loadPlaybackState();
  });
}

// Search output element (new location)
const searchOutput = document.getElementById('search-output');
const searchStatus = document.getElementById('search-status');
const trackDetailSection = document.getElementById('track-detail-section');
const trackDetailContent = document.getElementById('track-detail-content');
const closeTrackDetailBtn = document.getElementById('close-track-detail-btn');
const addToQueueBtn = document.getElementById('add-to-queue-btn');
const playNowBtn = document.getElementById('play-now-btn');


if (closeTrackDetailBtn) {
  closeTrackDetailBtn.onclick = () => {
    if (trackDetailSection) trackDetailSection.style.display = 'none';
    currentTrackDetail = null;
  };
}

async function handleReq(url) {
  setPlainRow('Fetching ' + url + '...');
  try {
    const res = await fetch(url);
    const text = await res.text();
    statusEl.textContent = 'Status: ' + res.status + ' ' + res.statusText;
    statusEl.className = res.ok ? 'state-ok' : 'state-err';
    try {
      renderList(JSON.parse(text));
    } catch {
      setPlainRow(text);
    }
  } catch (err) {
    statusEl.textContent = 'Request failed';
    statusEl.className = 'state-err';
    setPlainRow(err.message);
  }
}

function runSearch() {
  const q = encodeURIComponent(document.getElementById('search-q').value.trim());
  const type = document.getElementById('search-type').value;
  if (!q) return alert('Enter search term');
  handleSearch('/spotify/search?q=' + q + '&type=' + type);
}

async function handleSearch(url) {
  searchStatus.textContent = 'Loading...';
  searchStatus.className = 'state-loading';
  if (searchOutput) searchOutput.innerHTML = '<li class="result-item">Searching...</li>';
  try {
    const res = await fetch(url);
    const text = await res.text();
    if (searchStatus) {
      searchStatus.textContent = 'Status: ' + res.status + ' ' + res.statusText;
      searchStatus.className = res.ok ? 'state-ok' : 'state-err';
    }
    try {
      renderSearchResults(JSON.parse(text));
    } catch {
      if (searchOutput) searchOutput.innerHTML = '<li class="result-item">Invalid response</li>';
    }
  } catch (err) {
    if (searchStatus) {
      searchStatus.textContent = 'Request failed';
      searchStatus.className = 'state-err';
    }
    if (searchOutput) searchOutput.innerHTML = '<li class="result-item">Request failed: ' + err.message + '</li>';
  }
}

function runTrack() {
  const id = encodeURIComponent(document.getElementById('track-id').value.trim());
  if (!id) return alert('Enter track ID');
  handleReq('/spotify/tracks/' + id);
}

// --- Spotify player connection (PKCE via redirect) ---
const connectBtn = document.getElementById('connect-btn');
const refreshDevicesBtn = document.getElementById('refresh-devices-btn');
const connectStamp = document.getElementById('connect-stamp');
const connectedAs = document.getElementById('connected-as');
const devicesEl = document.getElementById('devices');
const playDeviceSelect = document.getElementById('play-device');
const nowPlayingEl = document.getElementById('now-playing');
const playHistoryEl = document.getElementById('play-history');
let knownDevices = [];

function setDeviceRow(text) {
  if (!devicesEl) return;
  devicesEl.replaceChildren();
  const li = document.createElement('li');
  li.className = 'device-item';
  li.textContent = text;
  devicesEl.appendChild(li);
}

function setConnected(user) {
  if (!connectStamp || !connectedAs) return;
  connectStamp.textContent = 'CONNECTED';
  connectStamp.style.borderColor = '#a6da95';
  connectStamp.style.color = '#a6da95';
  connectedAs.textContent = user.product === 'premium' ? '' : 'Free plan - playback commands unavailable.';
  const span = document.createElement('span');
  span.className = 'who';
  span.textContent = (user.display_name || user.id || 'Spotify user') + ' (' + user.product + ')';
  connectedAs.prepend(span, document.createTextNode(' '));
}

function renderDevices(data) {
  if (!playDeviceSelect) return;
  if (data.error) {
    setDeviceRow(typeof data.error === 'string' ? data.error : JSON.stringify(data.error));
    return;
  }
  const list = Array.isArray(data.devices) ? data.devices : [];
  knownDevices = list;
  if (!list.length && !deviceId) {
    playDeviceSelect.replaceChildren(
      Object.assign(document.createElement('option'), { value: '', textContent: 'Active device (default)' }),
    );
    setDeviceRow('No active player devices. Open the Spotify app or open.spotify.com, then Refresh.');
    return;
  }
  // If no Spotify devices but Web Playback device is registered, show it
  const hasWebDevice = deviceId && (!list.length || !list.some(d => d.id === deviceId));
  if (!list.length && deviceId) {
    playDeviceSelect.replaceChildren(
      Object.assign(document.createElement('option'), { value: '', textContent: 'Active device (default)' }),
      Object.assign(document.createElement('option'), { value: deviceId, textContent: 'Music Box Web Player (Web SDK)' }),
    );
    playDeviceSelect.value = deviceId;
    setDeviceRow('Web Playback SDK device ready. Select it to play.');
    return;
  }
  const currentPlayDevice = playDeviceSelect.value;
  const hasWebDeviceInList = list.some(d => d.id === deviceId);
  playDeviceSelect.replaceChildren(
    Object.assign(document.createElement('option'), { value: '', textContent: 'Active device (default)' }),
    ...list.map((d) => {
      const opt = document.createElement('option');
      opt.value = d.id || '';
      opt.textContent = (d.name || '(Unnamed device)') + (d.is_active ? ' (active)' : '');
      return opt;
    }),
    // Add Web Playback device if not already in list
    ...(deviceId && !hasWebDeviceInList ? [
      Object.assign(document.createElement('option'), { value: deviceId, textContent: 'Music Box Web Player (Web SDK)' })
    ] : []),
  );
  const defaultDevice = list.find((d) => d.is_active && d.id) || list.find((d) => !d.is_restricted && d.id) || (deviceId ? { id: deviceId } : null);
  playDeviceSelect.value = currentPlayDevice && (list.some((d) => d.id === currentPlayDevice) || currentPlayDevice === deviceId)
    ? currentPlayDevice
    : (defaultDevice && defaultDevice.id) || '';
  devicesEl.replaceChildren(...list.map((d) => {
    const li = document.createElement('li');
    li.className = 'device-item';
    const body = document.createElement('div');
    const name = document.createElement('div');
    name.className = 'device-name';
    name.textContent = d.name || '(Unnamed device)';
    body.appendChild(name);
    const meta = document.createElement('div');
    meta.className = 'device-meta';
    const bits = [d.type ? d.type : '', d.volume_percent != null ? d.volume_percent + '%' : '', d.is_active ? 'ACTIVE' : 'idle', d.is_restricted ? 'restricted' : ''].filter(Boolean);
    meta.textContent = bits.join(' · ');
    body.appendChild(meta);
    const sub = document.createElement('div');
    sub.className = 'device-sub';
    sub.textContent = 'ID: ' + d.id + (d.supported && d.supported.length ? ' · caps: ' + d.supported.join(', ') : '');
    body.appendChild(sub);
    li.appendChild(body);
    return li;
  }));
}

async function loadMe() {
  const res = await fetch('/spotify/me');
  const data = await res.json();
  if (res.ok) {
    setConnected(data);
    loadDevices();
    loadPlayback();
  }
  return res.ok;
}

// Wrap loadMe to also load queue/playlists when connected
const originalLoadMe2 = loadMe;
loadMe = async function() {
  const ok = await originalLoadMe2();
  if (ok) {
    loadQueue();
    loadPlaylists();
    if (playerController) {
      loadPlaybackState();
      if (playbackPollInterval) clearInterval(playbackPollInterval);
      playbackPollInterval = setInterval(loadPlaybackState, 3000);
    }
  } else if (playbackPollInterval) {
    clearInterval(playbackPollInterval);
    playbackPollInterval = null;
    updateControllerUI(null);
  }
  return ok;
}

async function loadDevices() {
  if (!playDeviceSelect) return;
  const res = await fetch('/spotify/me/player/devices');
  renderDevices(await res.json());
}

async function loadPlayback() {
  if (!nowPlayingEl || !playHistoryEl) return;
  const res = await fetch('/spotify/play/ledger');
  const data = await res.json();
  setLedgerRows(nowPlayingEl, data.now_playing || [], 'Nothing playing yet...');
  setLedgerRows(playHistoryEl, data.history || [], 'No plays recorded yet...');
}

// Full-page redirect flow: navigating to /spotify/auth/url 302s the page
// to Spotify; the callback 302s back to /dashboard once the token is stored.
if (connectBtn) {
  connectBtn.onclick = () => {
    connectBtn.textContent = 'Authorizing...';
    window.location.href = '/spotify/auth/url';
  };
}
if (refreshDevicesBtn) {
  refreshDevicesBtn.onclick = () => {
    loadMe().then((ok) => { if (!ok) setDeviceRow('Not connected. Use Connect to Spotify first.'); });
  };
}

// --- Playback (SQLite-backed ledger) ---
function fmtTime(iso) {
  try { return new Date(iso).toLocaleString(); } catch { return iso || ''; }
}

function setLedgerRows(el, rows, emptyText) {
  el.replaceChildren();
  if (!rows || !rows.length) {
    const li = document.createElement('li');
    li.className = 'result-item';
    li.textContent = emptyText;
    el.appendChild(li);
    return;
  }
  rows.forEach((row) => {
    const li = document.createElement('li');
    li.className = 'result-item';
    const body = document.createElement('div');
    body.className = 'result-body';
    const name = document.createElement('div');
    name.className = 'result-name';
    name.textContent = row.track_name || row.track_id;
    const badge = document.createElement('span');
    badge.className = 'badge';
    badge.textContent = row.device_name || row.device_id;
    name.appendChild(badge);
    body.appendChild(name);
    const meta = document.createElement('div');
    meta.className = 'result-meta';
    meta.textContent = [row.artists, fmtTime(row.created_at)].filter(Boolean).join(' · ');
    body.appendChild(meta);
    li.appendChild(body);
    el.appendChild(li);
  });
}

async function playTrack(trackId, button) {
  if (!statusEl) return;
  const originalText = button ? button.textContent : '';
  if (button) { button.textContent = 'Playing...'; button.disabled = true; }
  statusEl.textContent = 'Starting playback...';
  statusEl.className = 'state-loading';
  try {
    const deviceId = playDeviceSelect?.value || '';
    await doPlay(trackId, deviceId);
  } catch (err) {
    statusEl.textContent = 'Playback failed: ' + err.message;
    statusEl.className = 'state-err';
  } finally {
    if (button) { button.textContent = originalText; button.disabled = false; }
  }
}

async function doPlay(trackId, deviceId) {
  const params = new URLSearchParams();
  const dev = knownDevices.find((d) => d.id === deviceId);
  if (deviceId) params.set('device_id', deviceId);
  if (dev && dev.name) params.set('device_name', dev.name);
  const res = await fetch('/spotify/play/' + encodeURIComponent(trackId) + (params.toString() ? '?' + params.toString() : ''), {
    method: 'POST',
  });
  const data = await res.json();
  if (!res.ok) {
    const errMsg = data.error || 'Could not start playback. Is a device connected?';
    statusEl.textContent = errMsg;
    statusEl.className = 'state-err';
    setLedgerRows(nowPlayingEl, [], errMsg);
    if (res.status === 403 && /Connect to Spotify/i.test(errMsg)) {
      connectStamp.textContent = 'RECONNECT NEEDED';
      connectStamp.style.borderColor = '#ed8796';
      connectStamp.style.color = '#ed8796';
    }
    return;
  }
  statusEl.textContent = 'Playing on ' + (data.device_name || (dev && dev.name) || data.device_id);
  statusEl.className = 'state-ok';
  loadPlayback();
}

const refreshPlaybackBtn = document.getElementById('refresh-playback-btn');
if (refreshPlaybackBtn) {
  refreshPlaybackBtn.onclick = () => { loadDevices(); loadPlayback(); };
}

// --- Backend credential setup (shown only when the backend has none) ---
const credentialsSetup = document.getElementById('credentials-setup');
const credentialsStatus = document.getElementById('credentials-status');

async function checkCredentials() {
  if (!credentialsSetup) return;
  try {
    const res = await fetch('/spotify/credentials');
    const data = await res.json();
    credentialsSetup.style.display = data.source === 'none' ? 'block' : 'none';
  } catch { /* ignore; setup bar stays hidden */ }
}

async function saveCredentials() {
  if (!credentialsSetup || !credentialsStatus) return;
  const clientId = document.getElementById('client-id')?.value.trim();
  const clientSecret = document.getElementById('client-secret')?.value.trim();
  if (!clientId || !clientSecret) {
    credentialsStatus.textContent = 'Both Client ID and Client Secret are required.';
    credentialsStatus.className = 'error';
    return;
  }
  credentialsStatus.textContent = 'Saving...';
  credentialsStatus.className = '';
  try {
    const res = await fetch('/spotify/credentials', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: clientId, client_secret: clientSecret }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Save failed');
    credentialsSetup.style.display = 'none';
  } catch (err) {
    credentialsStatus.textContent = err.message;
    credentialsStatus.className = 'error';
  }
}
checkCredentials();

// The OAuth callback stores the token server-side before redirecting back,
// so a plain load always reflects the current session.
if (new URLSearchParams(location.search).has('connect_error')) {
  setDeviceRow(new URLSearchParams(location.search).get('connect_error'));
}

// --- Player Controller elements (must be before loadMe) ---
const playerController = document.getElementById('player-controller');
const controllerStatus = document.getElementById('controller-status');
const nowPlayingInfo = document.getElementById('now-playing-info');
const btnPlayPause = document.getElementById('btn-play-pause');
const btnPrevious = document.getElementById('btn-previous');
const btnNext = document.getElementById('btn-next');
const btnShuffle = document.getElementById('btn-shuffle');
const btnRepeat = document.getElementById('btn-repeat');
const btnTransfer = document.getElementById('btn-transfer');
const volumeValue = document.getElementById('volume-value');
const seekSlider = document.getElementById('seek-slider');
const seekTime = document.getElementById('seek-time');

let playbackState = null;
let playbackPollInterval = null;


function updateControllerUI(state) {
  if (!playerController || !controllerStatus) return;

  playbackState = state;

  if (!state || !state.item) {
    playerController.style.display = 'none';
    controllerStatus.textContent = 'NO PLAYBACK';
    controllerStatus.style.borderColor = '#ed8796';
    controllerStatus.style.color = '#ed8796';
    if (nowPlayingInfo) {
      nowPlayingInfo.innerHTML = '<p style="color: var(--overlay1); text-align: center;">No active playback</p>';
    }
    disableControls(true);
    return;
  }

  playerController.style.display = 'block';
  controllerStatus.textContent = state.is_playing ? 'PLAYING' : 'PAUSED';
  controllerStatus.style.borderColor = state.is_playing ? '#a6da95' : '#f5b8ab';
  controllerStatus.style.color = state.is_playing ? '#a6da95' : '#f5b8ab';

  // Update now playing info
  if (nowPlayingInfo) {
    const track = state.item;
    const artists = track.artists?.map(a => a.name).join(', ') || 'Unknown Artist';
    const album = track.album?.name || '';
    const albumArt = track.album?.images?.[1]?.url || track.album?.images?.[0]?.url;

    nowPlayingInfo.innerHTML = `
      <div style="display: flex; gap: 12px; align-items: center;">
        ${albumArt ? `<img src="${albumArt}" alt="" style="width: 56px; height: 56px; border-radius: 4px; object-fit: cover;">` : ''}
        <div style="flex: 1; min-width: 0;">
          <div style="font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${track.name}</div>
          <div style="color: var(--overlay1); font-size: 0.85rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${artists}${album ? ' · ' + album : ''}</div>
          <div style="color: var(--overlay1); font-size: 0.75rem;">Device: ${state.device?.name || 'Unknown'}</div>
        </div>
      </div>
    `;
  }

  // Update play/pause button
  if (btnPlayPause) {
    btnPlayPause.textContent = state.is_playing ? '⏸' : '▶';
    btnPlayPause.disabled = false;
  }

  // Enable other controls
  disableControls(false);

  // Update shuffle state
  if (btnShuffle) {
    btnShuffle.style.opacity = state.shuffle_state ? '1' : '0.4';
    btnShuffle.style.background = state.shuffle_state ? 'rgba(166, 218, 149, 0.15)' : '';
  }

  // Update repeat state
  if (btnRepeat) {
    const repeatIcons = { off: '🔁', track: '🔂', context: '🔁' };
    btnRepeat.textContent = repeatIcons[state.repeat_state] || '🔁';
    btnRepeat.style.opacity = state.repeat_state !== 'off' ? '1' : '0.4';
    btnRepeat.style.background = state.repeat_state !== 'off' ? 'rgba(166, 218, 149, 0.15)' : '';
  }

}

function disableControls(disable) {
  const buttons = [btnPrevious, btnNext, btnShuffle, btnRepeat, btnTransfer];
  buttons.forEach(btn => { if (btn) btn.disabled = disable; });
}

async function loadPlaybackState() {
  if (!playerController) return;
  try {
    const res = await fetch('/spotify/player');
    if (res.status === 204) {
      updateControllerUI(null);
      return;
    }
    const data = await res.json();
    if (res.ok) {
      updateControllerUI(data);
    } else if (data.error && data.error.includes('No active device')) {
      updateControllerUI(null);
    }
  } catch (err) {
    console.error('Failed to load playback state:', err);
  }
}

async function playerAction(endpoint, method = 'PUT', body = {}) {
  try {
    const res = await fetch('/spotify/player/' + endpoint, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: method !== 'GET' ? JSON.stringify(body) : undefined
    });
    if (res.ok || res.status === 204) {
      // Refresh state after action
      setTimeout(loadPlaybackState, 500);
      return true;
    }
    const err = await res.json();
    console.error('Player action failed:', err);
    return false;
  } catch (err) {
    console.error('Player action error:', err);
    return false;
  }
}

// Event listeners
if (btnPlayPause) {
  btnPlayPause.onclick = () => {
    if (!playbackState) return;
    const isWebPlayer = deviceId && playDeviceSelect?.value === deviceId;
    if (isWebPlayer) {
      webPlaybackPlay(playbackState.is_playing ? 'pause' : 'play');
    } else {
      playerAction(playbackState.is_playing ? 'pause' : 'play');
    }
  };
}

if (btnPrevious) {
  btnPrevious.onclick = () => {
    const isWebPlayer = deviceId && playDeviceSelect?.value === deviceId;
    if (isWebPlayer) webPlaybackPrevious();
    else playerAction('previous', 'POST');
  };
}

if (btnNext) {
  btnNext.onclick = () => {
    const isWebPlayer = deviceId && playDeviceSelect?.value === deviceId;
    if (isWebPlayer) webPlaybackNext();
    else playerAction('next', 'POST');
  };
}

if (btnShuffle) {
  btnShuffle.onclick = () => {
    const isWebPlayer = deviceId && playDeviceSelect?.value === deviceId;
    if (isWebPlayer) webPlaybackToggleShuffle();
    else playerAction('shuffle', 'PUT', { state: !playbackState?.shuffle_state });
  };
}

if (btnRepeat) {
  btnRepeat.onclick = () => {
    const isWebPlayer = deviceId && playDeviceSelect?.value === deviceId;
    if (isWebPlayer) webPlaybackToggleRepeat();
    else {
      const states = ['off', 'context', 'track'];
      const current = playbackState?.repeat_state || 'off';
      const next = states[(states.indexOf(current) + 1) % states.length];
      playerAction('repeat', 'PUT', { state: next });
    }
  };
}

if (btnTransfer) {
  btnTransfer.onclick = async () => {
    if (!playDeviceSelect || !playDeviceSelect.value) {
      alert('Select a device first');
      return;
    }
    await playerAction('transfer', 'PUT', { device_ids: [playDeviceSelect.value], play: true });
  };
}
// --- Queue & Playlist ---
const queueSection = document.getElementById('queue-section');
const queueList = document.getElementById('queue-list');
const refreshQueueBtn = document.getElementById('refresh-queue-btn');
const playlistTracks = document.getElementById('playlist-tracks');
const playlistSelect = document.getElementById('playlist-select');
const playlistActions = document.getElementById('playlist-actions');
const playlistNameInput = document.getElementById('playlist-name');
const savePlaylistBtn = document.getElementById('save-playlist-btn');
const playPlaylistBtn = document.getElementById('play-playlist-btn');
const shufflePlaylistBtn = document.getElementById('shuffle-playlist-btn');
const deletePlaylistBtn = document.getElementById('delete-playlist-btn');
const newPlaylistNameInput = document.getElementById('new-playlist-name');
const createPlaylistBtn = document.getElementById('create-playlist-btn');
const createPlaylistStatus = document.getElementById('create-playlist-status');
const importPlaylistUriInput = document.getElementById('import-playlist-uri');
const importPlaylistBtn = document.getElementById('import-playlist-btn');
const importPlaylistStatus = document.getElementById('import-playlist-status');
const addTrackUri = document.getElementById('add-track-uri');
const addToPlaylistBtn = document.getElementById('add-to-playlist-btn');
const addTrackForm = document.getElementById('add-track-form');

let currentPlaylistId = null;

async function loadQueue() {
  if (!queueList) return;
  try {
    let playlistId = currentPlaylistId;
    if (!playlistId) {
      const listRes = await fetch('/spotify/queue/playlists');
      const listData = await listRes.json();
      if (listRes.ok && listData.playlists?.length) {
        playlistId = listData.playlists[0].id;
      }
    }
    if (!playlistId) {
      queueSection.style.display = 'block';
      queueList.innerHTML = '<li class="result-item" style="text-align: center; color: var(--overlay1);">No playlist selected</li>';
      return;
    }
    const res = await fetch('/spotify/queue/playlists/' + encodeURIComponent(playlistId));
    const data = await res.json();
    if (res.ok && data.playlist?.tracks) {
      queueSection.style.display = 'block';
      queueList.innerHTML = data.playlist.tracks.length
        ? data.playlist.tracks.map((track, index) => `
        <li class="result-item">
          <div class="result-body">
            <div class="result-head">
              <div class="result-name">${track.name || track.uri}</div>
              <span class="badge">#${index + 1}</span>
            </div>
            <div class="result-meta">${track.artists || ''}${track.album ? ' · ' + track.album : ''}${track.duration_ms ? ' · ' + fmtMs(track.duration_ms) : ''}</div>
          </div>
        </li>
      `).join('')
        : '<li class="result-item" style="text-align: center; color: var(--overlay1);">Playlist is empty</li>';
    } else {
      queueSection.style.display = 'none';
    }
  } catch (err) {
    console.error('Failed to load playlist queue:', err)
  }
}

async function loadPlaylists() {
  if (!playlistSelect) return;
  try {
    const res = await fetch('/spotify/queue/playlists');
    const data = await res.json();
    if (res.ok && data.playlists) {
      const currentValue = playlistSelect.value;
      playlistSelect.innerHTML = '<option value="">-- Select a playlist --</option>' +
        data.playlists.map(p => `<option value="${p.id}" ${p.id === currentValue ? 'selected' : ''}>${p.name} (${p.track_count})</option>`).join('');
      if (currentValue && data.playlists.some(p => p.id === currentValue)) {
        loadPlaylist(currentValue);
      }
    }
  } catch (err) {
    console.error('Failed to load playlists:', err)
  }
}

async function loadPlaylist(id) {
  if (!playlistTracks || !playlistActions || !playlistNameInput) return;
  currentPlaylistId = id;
  try {
    const res = await fetch('/spotify/queue/playlists/' + encodeURIComponent(id));
    const data = await res.json();
    if (res.ok && data.playlist) {
      playlistNameInput.value = data.playlist.name;
      playlistActions.style.display = 'block';
      if (addTrackForm) addTrackForm.style.display = 'block';
      playlistTracks.innerHTML = data.playlist.tracks.map((track, index) => `
        <li class="result-item">
          <div class="result-body">
            <div class="result-head">
              <div class="result-name">${track.name || track.uri}</div>
              <span class="badge">#${index + 1}</span>
            </div>
            <div class="result-meta">${track.artists} · ${track.album} · ${track.duration_ms ? fmtMs(track.duration_ms) : ''}</div>
          </div>
        </li>
      `).join('')
      loadQueue();
    } else {
      playlistActions.style.display = 'none';
      if (addTrackForm) addTrackForm.style.display = 'none';
      playlistTracks.innerHTML = '<li class="result-item" style="text-align: center; color: var(--overlay1);">Playlist not found</li>'
    }
  } catch (err) {
    console.error('Failed to load playlist:', err)
  }
}

if (refreshQueueBtn) {
  refreshQueueBtn.onclick = loadQueue
}

if (playlistSelect) {
  playlistSelect.onchange = () => {
    if (playlistSelect.value) {
      loadPlaylist(playlistSelect.value);
    } else {
      currentPlaylistId = null;
      if (playlistActions) playlistActions.style.display = 'none';
      if (addTrackForm) addTrackForm.style.display = 'none';
      if (playlistTracks) playlistTracks.innerHTML = '<li class="result-item" style="text-align: center; color: var(--overlay1);">Select a playlist to view tracks</li>';
      if (playlistNameInput) playlistNameInput.value = '';
    }
  }
}

if (createPlaylistBtn) {
  createPlaylistBtn.onclick = async () => {
    const name = newPlaylistNameInput?.value?.trim();
    if (!name) return;
    if (createPlaylistStatus) {
      createPlaylistStatus.textContent = 'Creating...';
      createPlaylistStatus.className = 'status-message loading';
    }
    try {
      const res = await fetch('/spotify/queue/playlists', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name })
      });
      const data = await res.json();
      if (res.ok && data.playlist) {
        newPlaylistNameInput.value = '';
        if (createPlaylistStatus) {
          createPlaylistStatus.textContent = 'Playlist created!';
          createPlaylistStatus.className = 'status-message success';
        }
        loadPlaylists();
        // Auto-select the new playlist
        setTimeout(() => {
          if (playlistSelect) {
            playlistSelect.value = data.playlist.id;
            loadPlaylist(data.playlist.id);
          }
        }, 100);
      } else {
        throw new Error(data.error || 'Failed to create playlist');
      }
    } catch (err) {
      if (createPlaylistStatus) {
        createPlaylistStatus.textContent = err.message;
        createPlaylistStatus.className = 'status-message error';
      }
    }
  };
}

if (importPlaylistBtn) {
  importPlaylistBtn.onclick = async () => {
    const url = importPlaylistUriInput?.value?.trim();
    if (!url) return;
    if (importPlaylistStatus) {
      importPlaylistStatus.textContent = 'Importing...';
      importPlaylistStatus.className = 'status-message loading';
    }
    try {
      const res = await fetch('/spotify/queue/playlists/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url })
      });
      const data = await res.json();
      if (res.ok && data.playlist) {
        importPlaylistUriInput.value = '';
        if (importPlaylistStatus) {
          importPlaylistStatus.textContent = 'Playlist imported!';
          importPlaylistStatus.className = 'status-message success';
        }
        loadPlaylists();
        // Auto-select the new playlist
        setTimeout(() => {
          if (playlistSelect && data.playlist) {
            playlistSelect.value = data.playlist.id;
            loadPlaylist(data.playlist.id);
          }
        }, 100);
      } else {
        throw new Error(data.error || 'Failed to import playlist');
      }
    } catch (err) {
      if (importPlaylistStatus) {
        importPlaylistStatus.textContent = err.message;
        importPlaylistStatus.className = 'status-message error';
      }
    }
  };
}
if (savePlaylistBtn) {
  savePlaylistBtn.onclick = async () => {
    if (!currentPlaylistId) return;
    const name = playlistNameInput?.value?.trim();
    if (!name) return;
    try {
      const res = await fetch('/spotify/queue/playlists/' + encodeURIComponent(currentPlaylistId), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name })
      });
      if (res.ok) {
        loadPlaylists();
        loadPlaylist(currentPlaylistId);
      }
    } catch (err) {
      console.error('Failed to save playlist:', err)
    }
  };
}

if (deletePlaylistBtn) {
  deletePlaylistBtn.onclick = async () => {
    if (!currentPlaylistId) return;
    if (!confirm('Delete this playlist?')) return;
    try {
      const res = await fetch('/spotify/queue/playlists/' + encodeURIComponent(currentPlaylistId), {
        method: 'DELETE'
      });
      if (res.ok) {
        currentPlaylistId = null;
        loadPlaylists();
        if (playlistActions) playlistActions.style.display = 'none';
        if (addTrackForm) addTrackForm.style.display = 'none';
        if (playlistTracks) playlistTracks.innerHTML = '<li class="result-item" style="text-align: center; color: var(--overlay1);">Select a playlist to view tracks</li>';
        if (playlistNameInput) playlistNameInput.value = '';
      }
    } catch (err) {
      console.error('Failed to delete playlist:', err)
    }
  };
}

if (addToPlaylistBtn) {
  addToPlaylistBtn.onclick = async () => {
    if (!currentPlaylistId) return;
    const uri = addTrackUri?.value?.trim();
    if (!uri) return alert('Enter a Spotify URI');
    try {
      // First get track info from Spotify
      let trackInfo = { uri, name: '', artists: '', album: '', duration_ms: 0 };
      if (uri.startsWith('spotify:track:')) {
        const trackId = uri.replace('spotify:track:', '');
        const res = await fetch('/spotify/tracks/' + trackId);
        const data = await res.json();
        if (res.ok) {
          trackInfo = {
            uri,
            name: data.name,
            artists: data.artists?.map(a => a.name).join(', ') || '',
            album: data.album?.name || '',
            duration_ms: data.duration_ms || 0
          };
        }
      }
      const res = await fetch('/spotify/queue/playlists/' + encodeURIComponent(currentPlaylistId) + '/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(trackInfo)
      });
      if (res.ok) {
        addTrackUri.value = '';
        loadPlaylist(currentPlaylistId);
      }
    } catch (err) {
      console.error('Failed to add to playlist:', err)
    }
  };
}

async function playPlaylist(shuffle = false) {
  if (!currentPlaylistId) return;
  if (!playDeviceSelect?.value && !playbackState?.device?.id) {
    alert('Select a device first');
    return;
  }
  try {
    const res = await fetch('/spotify/queue/playlists/' + encodeURIComponent(currentPlaylistId) + '/play', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        device_id: playDeviceSelect?.value || playbackState?.device?.id,
        shuffle
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to play playlist');
    loadQueue();
    setTimeout(loadPlaybackState, 500);
  } catch (err) {
    alert(err.message);
  }
}

if (playPlaylistBtn) {
  playPlaylistBtn.onclick = () => playPlaylist(false);
}

if (shufflePlaylistBtn) {
  shufflePlaylistBtn.onclick = () => playPlaylist(true);
}

// Add queue/playlist loading to existing loadPlaybackState
const originalLoadPlaybackState = loadPlaybackState;
loadPlaybackState = async function() {
  await originalLoadPlaybackState();
  loadQueue();
}

// --- Spotify Web Playback SDK ---
let webPlaybackPlayer = null;
let deviceId = null;
let webPlaybackReady = false;
let webPlaybackInitialized = false;

// Expose init function globally for SDK callback
window.initWebPlaybackSDK = async function initWebPlaybackSDK() {

  // getOAuthToken will be called by SDK whenever it needs a fresh token
  async function getFreshToken() {
    try {
      const res = await fetch('/spotify/web-playback/token');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to get playback token');
      const token = data.access_token;
      if (!token) throw new Error('No access token');
      return token;
    } catch (err) {
      console.error('Failed to get fresh playback token:', err);
      throw err;
    }
  }

  try {
    // Create the player - getOAuthToken will be called each time SDK needs a token
    webPlaybackPlayer = new window.Spotify.Player({
      name: 'Music Box Web Player',
      getOAuthToken: async (cb) => {
        try {
          const token = await getFreshToken();
          cb(token);
        } catch (err) {
          console.error('getOAuthToken failed:', err);
          cb(''); // Pass empty token to signal failure
        }
      },
      volume: 0.5
    });
    // Error handling
    webPlaybackPlayer.addListener('initialization_error', ({ message }) => {
      console.error('Web Playback SDK initialization error:', message);
    });

    webPlaybackPlayer.addListener('authentication_error', ({ message }) => {
      console.error('Web Playback SDK authentication error:', message);
    });

    webPlaybackPlayer.addListener('account_error', ({ message }) => {
      console.error('Web Playback SDK account error:', message);
    });

    webPlaybackPlayer.addListener('playback_error', ({ message }) => {
      console.error('Web Playback SDK playback error:', message);
    });

    // Ready
    webPlaybackPlayer.addListener('ready', ({ device_id }) => {
      console.log('Web Playback SDK ready with device ID:', device_id);
      deviceId = device_id;
      webPlaybackReady = true;
      // Register as a device
      registerWebPlaybackDevice(device_id);
    });

    // Not ready
    webPlaybackPlayer.addListener('not_ready', ({ device_id }) => {
      console.log('Web Playback SDK not ready:', device_id);
      webPlaybackReady = false;
    });

    // Player state changed
    webPlaybackPlayer.addListener('player_state_changed', (state) => {
      if (!state) return;
      updateWebPlaybackUI(state);
    });

    // Connect
    const connected = await webPlaybackPlayer.connect();
    if (!connected) {
      throw new Error('Failed to connect to Web Playback SDK');
    }

    return true;
  } catch (err) {
    console.error('Web Playback SDK init error:', err);
    return false;
  }
}

async function registerWebPlaybackDevice(device_id) {
  // The device is now available in Spotify's device list
  // Refresh devices to show it
  loadDevices();
}

function updateWebPlaybackUI(state) {
  // Update our existing controller UI with Web Playback state
  const wsState = {
    device: { name: 'Music Box Web Player' },
    shuffle_state: state.shuffle,
    repeat_state: state.repeat_mode === 1 ? 'track' : state.repeat_mode === 2 ? 'context' : 'off',
    is_playing: !state.paused,
    progress_ms: state.position,
    duration_ms: state.duration,
    item: state.track_window?.current_track ? {
      name: state.track_window.current_track.name,
      artists: state.track_window.current_track.artists.map(a => ({ name: a.name })),
      album: {
        name: state.track_window.current_track.album.name,
        images: state.track_window.current_track.album.images.map(img => ({ url: img.url }))
      }
    } : null
  };
  updateControllerUI(wsState);
}

// Web Playback control functions
async function webPlaybackPlay(contextUri, offset = { position: 0 }) {
  if (!webPlaybackPlayer || !webPlaybackReady) return false;
  try {
    await webPlaybackPlayer.play(contextUri, offset);
    return true;
  } catch (err) {
    console.error('Web Playback play error:', err);
    return false;
  }
}

async function webPlaybackPause() {
  if (!webPlaybackPlayer || !webPlaybackReady) return false;
  try {
    await webPlaybackPlayer.pause();
    return true;
  } catch (err) {
    console.error('Web Playback pause error:', err);
    return false;
  }
}

async function webPlaybackNext() {
  if (!webPlaybackPlayer || !webPlaybackReady) return false;
  try {
    await webPlaybackPlayer.nextTrack();
    return true;
  } catch (err) {
    console.error('Web Playback next error:', err);
    return false;
  }
}

async function webPlaybackPrevious() {
  if (!webPlaybackPlayer || !webPlaybackReady) return false;
  try {
    await webPlaybackPlayer.previousTrack();
    return true;
  } catch (err) {
    console.error('Web Playback previous error:', err);
    return false;
  }
}

async function webPlaybackSeek(positionMs) {
  if (!webPlaybackPlayer || !webPlaybackReady) return false;
  try {
    await webPlaybackPlayer.seek(positionMs);
    return true;
  } catch (err) {
    console.error('Web Playback seek error:', err);
    return false;
  }
}

async function webPlaybackSetVolume(volume) {
  if (!webPlaybackPlayer || !webPlaybackReady) return false;
  try {
    await webPlaybackPlayer.setVolume(volume);
    return true;
  } catch (err) {
    console.error('Web Playback volume error:', err);
    return false;
  }
}

async function webPlaybackToggleShuffle() {
  if (!webPlaybackPlayer || !webPlaybackReady) return false;
  try {
    await webPlaybackPlayer.toggleShuffle();
    return true;
  } catch (err) {
    console.error('Web Playback shuffle error:', err);
    return false;
  }
}

async function webPlaybackToggleRepeat() {
  if (!webPlaybackPlayer || !webPlaybackReady) return false;
  try {
    await webPlaybackPlayer.toggleRepeat();
    return true;
  } catch (err) {
    console.error('Web Playback repeat error:', err);
    return false;
  }
}

// Initialize Web Playback SDK when connected
const originalLoadMe3 = loadMe;
loadMe = async function() {
  const ok = await originalLoadMe3();
  if (ok && !webPlaybackPlayer) {
    initWebPlaybackSDK();
  }
  return ok;
};

// Also initialize if already connected on page load
if (connectStamp?.textContent === 'CONNECTED') {
  initWebPlaybackSDK();
}

// Add Web Playback device to device select when ready
const originalLoadDevices = loadDevices;
loadDevices = async function() {
  await originalLoadDevices();
  if (deviceId && playDeviceSelect) {
    // Check if our web playback device is in the list
    const hasWebDevice = Array.from(playDeviceSelect.options).some(opt => opt.value === deviceId);
    if (!hasWebDevice) {
      const opt = document.createElement('option');
      opt.value = deviceId;
      opt.textContent = 'Music Box Web Player (Web SDK)';
      playDeviceSelect.appendChild(opt);
    }
  }
};

// --- Tab Navigation ---
const tabButtons = document.querySelectorAll('.tab-btn');
const tabPanels = document.querySelectorAll('.tab-panel');
const tabIndicator = document.querySelector('.tab-indicator');

function switchTab(tabName) {
  tabButtons.forEach(btn => {
    const isActive = btn.dataset.tab === tabName;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-selected', isActive);
  });
  tabPanels.forEach(panel => {
    const isActive = panel.id === 'tab-' + tabName;
    panel.classList.toggle('active', isActive);
  });
  // Update indicator position
  const activeBtn = document.querySelector('.tab-btn.active');
  if (activeBtn && tabIndicator) {
    tabIndicator.style.width = activeBtn.offsetWidth + 'px';
    tabIndicator.style.transform = 'translateX(' + activeBtn.offsetLeft + 'px)';
  }
  if (tabName === 'transactions' && typeof loadTransactions === 'function') {
    loadTransactions();
  }
}

tabButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    switchTab(btn.dataset.tab);
  });
});

// Initialize indicator position
if (tabIndicator) {
  const activeBtn = document.querySelector('.tab-btn.active');
  if (activeBtn) {
    tabIndicator.style.width = activeBtn.offsetWidth + 'px';
    tabIndicator.style.transform = 'translateX(' + activeBtn.offsetLeft + 'px)';
  }
}

// --- Transactions Ledger & Hold/Release Controls ---
const transactionsList = document.getElementById('transactions-list');
const transactionsStatus = document.getElementById('transactions-status');
const refreshTransactionsBtn = document.getElementById('refresh-transactions-btn');
const txFilterButtons = document.querySelectorAll('.tx-filter-btn');
const txStatRevenue = document.getElementById('tx-stat-revenue');
const txStatRevenueSub = document.getElementById('tx-stat-revenue-sub');
const txStatHeld = document.getElementById('tx-stat-held');
const txStatHeldSub = document.getElementById('tx-stat-held-sub');
const txStatPending = document.getElementById('tx-stat-pending');
const txStatPendingSub = document.getElementById('tx-stat-pending-sub');
const txStatCompleted = document.getElementById('tx-stat-completed');
const txStatCompletedSub = document.getElementById('tx-stat-completed-sub');

let currentTxFilter = 'all';

function fmtBaht(amount) {
  return '฿' + Number(amount || 0).toFixed(2);
}

function setTransactionsStatus(text, stateClass) {
  if (!transactionsStatus) return;
  transactionsStatus.textContent = text;
  transactionsStatus.className = stateClass || '';
}

function renderTransactionSummary(summary) {
  if (!summary) return;
  const counts = summary.counts || {};
  const paidOrCompleted = (counts.paid || 0) + (counts.completed || 0);
  if (txStatRevenue) txStatRevenue.textContent = fmtBaht(summary.total_revenue);
  if (txStatRevenueSub) txStatRevenueSub.textContent = paidOrCompleted + ' paid';
  if (txStatHeld) txStatHeld.textContent = fmtBaht(summary.held_amount);
  if (txStatHeldSub) txStatHeldSub.textContent = (counts.held || 0) + ' held';
  if (txStatPending) txStatPending.textContent = fmtBaht(summary.pending_amount);
  if (txStatPendingSub) txStatPendingSub.textContent = (counts.pending || 0) + ' pending';
  if (txStatCompleted) txStatCompleted.textContent = String(counts.completed || 0);
  if (txStatCompletedSub) txStatCompletedSub.textContent = (summary.total_count || 0) + ' total requests';

  const labelMap = {
    all: 'All (' + (summary.total_count || 0) + ')',
    pending: 'Pending (' + (counts.pending || 0) + ')',
    paid: 'Paid (' + (counts.paid || 0) + ')',
    held: 'Held (' + (counts.held || 0) + ')',
    completed: 'Completed (' + (counts.completed || 0) + ')',
    cancelled: 'Cancelled (' + (counts.cancelled || 0) + ')',
    refunded: 'Refunded (' + (counts.refunded || 0) + ')',
  };
  txFilterButtons.forEach((btn) => {
    const key = btn.dataset.status;
    if (key && labelMap[key]) {
      btn.textContent = labelMap[key];
    }
  });
}

function buildTxButton(label, cls, action, tx) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'tx-btn ' + cls;
  btn.textContent = label;
  btn.onclick = () => handleTransactionAction(tx, action, btn);
  return btn;
}

function renderTransactions(transactions) {
  if (!transactionsList) return;
  transactionsList.replaceChildren();
  if (!transactions || !transactions.length) {
    const li = document.createElement('li');
    li.className = 'result-item';
    li.textContent = currentTxFilter === 'all'
      ? 'No transactions recorded yet.'
      : 'No ' + currentTxFilter + ' transactions.';
    transactionsList.appendChild(li);
    return;
  }

  transactions.forEach((tx) => {
    const li = document.createElement('li');
    li.className = 'result-item';

    const body = document.createElement('div');
    body.className = 'result-body';

    const head = document.createElement('div');
    head.className = 'result-head';

    const left = document.createElement('div');
    const title = document.createElement('span');
    title.className = 'result-name';
    title.textContent = tx.track_name || tx.track_id;
    left.appendChild(title);

    const statusBadge = document.createElement('span');
    statusBadge.className = 'badge badge-' + tx.status;
    statusBadge.textContent = tx.status;
    left.appendChild(statusBadge);

    if (tx.status === 'held' && tx.previous_status) {
      const prevBadge = document.createElement('span');
      prevBadge.className = 'badge';
      prevBadge.textContent = 'was ' + tx.previous_status;
      left.appendChild(prevBadge);
    }

    head.appendChild(left);

    const amountEl = document.createElement('span');
    amountEl.className = 'tx-amount';
    amountEl.textContent = fmtBaht(tx.amount);
    head.appendChild(amountEl);

    body.appendChild(head);

    const meta = document.createElement('div');
    meta.className = 'result-meta';
    const metaParts = [
      tx.track_artist || null,
      'Requested by ' + tx.requester_name,
      tx.requester_message ? '"' + tx.requester_message + '"' : null,
    ].filter(Boolean);
    meta.textContent = metaParts.join(' · ');
    body.appendChild(meta);

    const sub = document.createElement('div');
    sub.className = 'result-sub';
    const subParts = [
      tx.payment_method ? tx.payment_method.toUpperCase() : null,
      tx.id,
      tx.reference ? 'Ref: ' + tx.reference : null,
      tx.created_at ? 'Created ' + fmtTime(tx.created_at) : null,
      tx.paid_at ? 'Paid ' + fmtTime(tx.paid_at) : null,
      tx.held_at ? 'Held ' + fmtTime(tx.held_at) : null,
      tx.completed_at ? 'Completed ' + fmtTime(tx.completed_at) : null,
    ].filter(Boolean);
    sub.textContent = subParts.join(' · ');
    body.appendChild(sub);

    if (tx.hold_reason) {
      const note = document.createElement('div');
      note.className = 'tx-hold-note';
      note.textContent = (tx.status === 'held' ? 'Hold reason: ' : 'Note: ') + tx.hold_reason;
      body.appendChild(note);
    }

    const actions = document.createElement('div');
    actions.className = 'tx-actions';
    if (tx.status === 'pending') {
      actions.appendChild(buildTxButton('Approve', 'tx-btn-approve', 'approve', tx));
      actions.appendChild(buildTxButton('Hold', 'tx-btn-hold', 'hold', tx));
      actions.appendChild(buildTxButton('Cancel', 'tx-btn-cancel', 'cancel', tx));
    } else if (tx.status === 'paid') {
      actions.appendChild(buildTxButton('Play', 'tx-btn-play', 'play', tx));
      actions.appendChild(buildTxButton('Hold', 'tx-btn-hold', 'hold', tx));
      actions.appendChild(buildTxButton('Refund', 'tx-btn-cancel', 'refund', tx));
    } else if (tx.status === 'held') {
      actions.appendChild(buildTxButton('Release', 'tx-btn-release', 'release', tx));
      if (!tx.paid_at) {
        actions.appendChild(buildTxButton('Approve', 'tx-btn-approve', 'approve', tx));
      }
      actions.appendChild(
        buildTxButton(tx.paid_at ? 'Refund' : 'Cancel', 'tx-btn-cancel', tx.paid_at ? 'refund' : 'cancel', tx),
      );
    } else if (tx.status === 'completed') {
      actions.appendChild(buildTxButton('Refund', 'tx-btn-cancel', 'refund', tx));
    }

    if (actions.childElementCount > 0) {
      body.appendChild(actions);
    }

    li.appendChild(body);
    transactionsList.appendChild(li);
  });
}

async function handleTransactionAction(tx, action, btn) {
  let url = '/api/transactions/' + encodeURIComponent(tx.id);
  let payload = undefined;

  if (action === 'hold') {
    const reason = window.prompt('Reason for holding this transaction (optional):', '');
    if (reason === null) return;
    url += '/hold';
    payload = { reason };
  } else if (action === 'release') {
    url += '/release';
  } else if (action === 'approve') {
    url += '/approve';
  } else if (action === 'play') {
    url += '/play';
    const selectedDeviceId = playDeviceSelect?.value || '';
    const dev = knownDevices.find((d) => d.id === selectedDeviceId);
    payload = {};
    if (selectedDeviceId) payload.device_id = selectedDeviceId;
    if (dev?.name) payload.device_name = dev.name;
  } else if (action === 'cancel' || action === 'refund') {
    const confirmed = window.confirm(
      action === 'refund'
        ? 'Mark this transaction as refunded?'
        : 'Cancel this pending transaction?',
    );
    if (!confirmed) return;
    url += '/cancel';
    payload = { refund: action === 'refund' };
  } else {
    return;
  }

  const originalText = btn ? btn.textContent : '';
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Working...';
  }
  setTransactionsStatus('Updating...', 'state-loading');

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: payload ? { 'Content-Type': 'application/json' } : undefined,
      body: payload ? JSON.stringify(payload) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Action failed');
    }

    await loadTransactions();
    if (action === 'play') {
      setTransactionsStatus('Playing requested track', 'state-ok');
      loadPlayback();
      loadPlaybackState();
    } else {
      setTransactionsStatus('Updated: ' + (data.transaction?.status || 'done'), 'state-ok');
    }
  } catch (err) {
    setTransactionsStatus('Error: ' + err.message, 'state-err');
  } finally {
    if (btn && btn.isConnected) {
      btn.disabled = false;
      btn.textContent = originalText;
    }
  }
}

async function loadTransactions() {
  if (!transactionsList) return;
  setTransactionsStatus('Loading...', 'state-loading');
  try {
    const params = new URLSearchParams();
    if (currentTxFilter && currentTxFilter !== 'all') {
      params.set('status', currentTxFilter);
    }
    const query = params.toString();
    const res = await fetch('/api/transactions' + (query ? '?' + query : ''));
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Failed to load transactions');
    }
    renderTransactionSummary(data.summary);
    renderTransactions(data.transactions || []);
    setTransactionsStatus('Status: Ready', 'state-ok');
  } catch (err) {
    setTransactionsStatus('Error: ' + err.message, 'state-err');
    transactionsList.replaceChildren();
    const li = document.createElement('li');
    li.className = 'result-item';
    li.textContent = 'Failed to load transactions: ' + err.message;
    transactionsList.appendChild(li);
  }
}

if (refreshTransactionsBtn) {
  refreshTransactionsBtn.onclick = loadTransactions;
}

if (txFilterButtons.length) {
  txFilterButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      currentTxFilter = btn.dataset.status || 'all';
      txFilterButtons.forEach((b) => b.classList.toggle('active', b === btn));
      loadTransactions();
    });
  });
}

if (transactionsList) {
  loadTransactions();
}
