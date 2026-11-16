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
          const play = document.createElement('a');
          play.href = '#';
          play.className = 'badge badge-play';
          play.textContent = 'Play';
          play.onclick = (e) => {
            e.preventDefault();
            playTrack(item.id, play);
          };
          sub.appendChild(play);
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

    async function handleReq(url) {
      statusEl.textContent = 'Loading...';
      statusEl.className = 'state-loading';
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
      handleReq('/spotify/search?q=' + q + '&type=' + type);
    }

    function runTrack() {
      const id = encodeURIComponent(document.getElementById('track-id').value.trim());
      if (!id) return alert('Enter track ID');
      handleReq('/spotify/tracks/' + id);
    }

    // --- Spotify player connection (PKCE via popup) ---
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
      devicesEl.replaceChildren();
      const li = document.createElement('li');
      li.className = 'device-item';
      li.textContent = text;
      devicesEl.appendChild(li);
    }

    function setConnected(user) {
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
      if (data.error) {
        setDeviceRow(typeof data.error === 'string' ? data.error : JSON.stringify(data.error));
        return;
      }
      const list = Array.isArray(data.devices) ? data.devices : [];
      knownDevices = list;
      if (!list.length) {
        playDeviceSelect.replaceChildren(
          Object.assign(document.createElement('option'), { value: '', textContent: 'Active device (default)' }),
        );
        setDeviceRow('No active player devices. Open the Spotify app or open.spotify.com, then Refresh.');
        return;
      }
      const currentPlayDevice = playDeviceSelect.value;
      playDeviceSelect.replaceChildren(
        Object.assign(document.createElement('option'), { value: '', textContent: 'Active device (default)' }),
        ...list.map((d) => {
          const opt = document.createElement('option');
          opt.value = d.id || '';
          opt.textContent = (d.name || '(Unnamed device)') + (d.is_active ? ' (active)' : '');
          return opt;
        }),
      );
      const defaultDevice = list.find((d) => d.is_active && d.id) || list.find((d) => !d.is_restricted && d.id);
      playDeviceSelect.value = currentPlayDevice && list.some((d) => d.id === currentPlayDevice)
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

    async function loadDevices() {
      const res = await fetch('/spotify/me/player/devices');
      renderDevices(await res.json());
    }

    // Full-page redirect flow: navigating to /spotify/auth/url 302s the page
    // to Spotify; the callback 302s back to /dashboard once the token is stored.
    connectBtn.onclick = () => {
      connectBtn.textContent = 'Authorizing...';
      window.location.href = '/spotify/auth/url';
    };

    refreshDevicesBtn.onclick = () => {
      loadMe().then((ok) => { if (!ok) setDeviceRow('Not connected. Use Connect to Spotify first.'); });
    };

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

    async function loadPlayback() {
      try {
        const res = await fetch('/spotify/play/ledger');
        const data = await res.json();
        if (data.error) {
          setLedgerRows(nowPlayingEl, [], data.error);
          return;
        }
        setLedgerRows(nowPlayingEl, data.now_playing, 'Nothing playing yet...');
        setLedgerRows(playHistoryEl, data.history, 'No plays recorded yet...');
      } catch { /* ledger is best-effort */ }
    }

    async function playTrack(trackId, button) {
      const deviceId = playDeviceSelect.value || '';
      if (button) {
        const original = button.textContent;
        button.textContent = 'Playing...';
        button.disabled = true;
        try {
          await doPlay(trackId, deviceId);
        } finally {
          button.textContent = original;
          button.disabled = false;
        }
      } else {
        await doPlay(trackId, deviceId);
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

    document.getElementById('refresh-playback-btn').onclick = () => { loadDevices(); loadPlayback(); };

    // --- Backend credential setup (shown only when the backend has none) ---
    const credentialsSetup = document.getElementById('credentials-setup');
    const credentialsStatus = document.getElementById('credentials-status');

    async function checkCredentials() {
      try {
        const res = await fetch('/spotify/credentials');
        const data = await res.json();
        credentialsSetup.style.display = data.source === 'none' ? 'block' : 'none';
      } catch { /* ignore; setup bar stays hidden */ }
    }

    async function saveCredentials() {
      const clientId = document.getElementById('client-id').value.trim();
      const clientSecret = document.getElementById('client-secret').value.trim();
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
    loadMe().catch(() => { /* not connected yet; stamp stays NOT CONNECTED */ });
