/* Cronología Chile: render seguro, filtros y persistencia sin dependencias. */
(() => {
  'use strict';
  const STORAGE_KEY = 'cronologia-chile.events.v1';
  const CATEGORIES = ['Declaración', 'Noticia', 'Proyecto de Ley'];
  const $ = (id) => document.getElementById(id);
  const timeline = $('timeline');
  const status = $('status');
  let baseEvents = [];
  let events = [];
  let currentXReady = false;
  let currentXUrl = '';

  const validDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00`));
  const validTime = (value) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
  const validSourceUrl = (value) => { try { const u = new URL(value); return u.protocol === 'https:' || u.protocol === 'http:'; } catch { return false; } };
  const isSocialStatus = (url) => /^https:\/\/(www\.)?(x|twitter)\.com\/\w+\/status\/\d+/.test(url);
  const cleanText = (value, limit = 500) => typeof value === 'string' ? value.trim().slice(0, limit) : '';

  function normalizeEvent(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const source = raw.source && typeof raw.source === 'object' ? raw.source : {};
    const item = {
      id: cleanText(raw.id, 80) || `evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      date: cleanText(raw.date, 10), time: cleanText(raw.time, 5), category: cleanText(raw.category, 30),
      actor: cleanText(raw.actor, 100), title: cleanText(raw.title, 160), summary: cleanText(raw.summary, 500),
      source: { label: cleanText(source.label, 100), url: cleanText(source.url, 500), previewText: cleanText(source.previewText, 240), handle: cleanText(source.handle, 15), tweetId: cleanText(source.tweetId, 30), mediaType: ['video', 'photo'].includes(source.mediaType) ? source.mediaType : 'none', thumbnail: cleanText(source.thumbnail, 1000) }
    };
    if (!validDate(item.date) || !validTime(item.time) || !CATEGORIES.includes(item.category) || !item.actor || !item.title || !item.summary || !item.source.label || !validSourceUrl(item.source.url) || !item.source.previewText) return null;
    return item;
  }

  function sortEvents(list) { return [...list].sort((a, b) => `${b.date}T${b.time}`.localeCompare(`${a.date}T${a.time}`)); }
  function mergeEvents(local) {
    const byId = new Map(baseEvents.map((item) => [item.id, item]));
    if (Array.isArray(local)) local.forEach((raw) => { const item = normalizeEvent(raw); if (item) byId.set(item.id, item); });
    return sortEvents([...byId.values()]);
  }
  function persist() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(events)); }
    catch { status.textContent = 'No se pudo guardar en este dispositivo. Revisa el espacio disponible.'; }
  }
  function formatDate(date, time) {
    const parsed = new Date(`${date}T${time}:00`);
    return `${new Intl.DateTimeFormat('es-CL', { day: '2-digit', month: 'long', year: 'numeric' }).format(parsed)} · ${time}`;
  }
  function textElement(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.textContent = value;
    return node;
  }
  function renderCard(item) {
    const article = document.createElement('article'); article.className = 'event'; article.id = item.id;
    const meta = document.createElement('div'); meta.className = 'event-meta';
    const date = textElement('time', 'event-date', formatDate(item.date, item.time)); date.dateTime = `${item.date}T${item.time}`;
    meta.append(date, textElement('span', 'badge', item.category));
    article.append(meta, textElement('p', 'actor', item.actor), textElement('h2', '', item.title), textElement('p', 'summary', item.summary));
    const preview = document.createElement('div'); preview.className = 'preview';
    preview.append(textElement('p', 'preview-label', isSocialStatus(item.source.url) ? 'Publicación' : 'Vista previa de la fuente'), textElement('p', '', item.source.previewText));
    if (item.source.mediaType === 'video' || item.source.mediaType === 'photo') preview.append(textElement('span', 'media-badge', item.source.mediaType === 'video' ? 'Video' : 'Foto'));
    if (item.source.thumbnail && validSourceUrl(item.source.thumbnail)) {
      const image = document.createElement('img'); image.className = 'thumbnail'; image.src = item.source.thumbnail; image.alt = item.source.mediaType === 'video' ? 'Miniatura del video enlazado' : 'Imagen de la publicación enlazada'; image.loading = 'lazy'; image.referrerPolicy = 'no-referrer'; preview.append(image);
    }
    const link = document.createElement('a');
    const postMatch = item.source.url.match(/^https:\/\/(?:www\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})\/status\/(\d+)/i);
    const isAndroid = /Android/i.test(navigator.userAgent);
    if (postMatch && isAndroid) {
      const canonical = `https://x.com/${postMatch[1]}/status/${postMatch[2]}`;
      const fallback = encodeURIComponent(canonical);
      link.href = `intent://x.com/${postMatch[1]}/status/${postMatch[2]}#Intent;scheme=https;package=com.twitter.android;S.browser_fallback_url=${fallback};end`;
      link.target = '_self';
      link.rel = 'noopener';
      link.textContent = `Abrir en la aplicación X ↗`;
    } else {
      link.href = item.source.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = `Abrir ${item.source.label} ↗`;
    }
    preview.append(link); article.append(preview); return article;
  }
  function populateOptions() {
    const selectedYear = $('year-filter').value; const selectedMonth = $('month-filter').value; const selectedJump = $('date-jump').value;
    const years = [...new Set(events.map((e) => e.date.slice(0, 4)))].sort().reverse();
    const months = [...new Set(events.map((e) => e.date.slice(5, 7)))].sort();
    const replaceOptions = (select, placeholder, values, selected, labeler = (v) => v) => {
      while (select.options.length > 1) select.remove(1);
      values.forEach((v) => { const option = document.createElement('option'); option.value = v; option.textContent = labeler(v); select.append(option); });
      if ([...select.options].some((o) => o.value === selected)) select.value = selected;
    };
    replaceOptions($('year-filter'), 'Todos los años', years, selectedYear);
    replaceOptions($('month-filter'), 'Todos los meses', months, selectedMonth, (m) => new Intl.DateTimeFormat('es-CL', { month: 'long' }).format(new Date(2000, Number(m) - 1, 1)));
    const jump = $('date-jump'); while (jump.options.length > 1) jump.remove(1);
    sortEvents(events).forEach((e) => { const o = document.createElement('option'); o.value = e.id; o.textContent = `${e.date} · ${e.title}`; jump.append(o); });
    if (events.some((e) => e.id === selectedJump)) jump.value = selectedJump;
  }
  function render() {
    populateOptions(); const query = $('search').value.trim().toLocaleLowerCase('es-CL');
    const year = $('year-filter').value; const month = $('month-filter').value; const category = $('category-filter').value;
    const filtered = sortEvents(events).filter((e) => (!year || e.date.startsWith(year)) && (!month || e.date.slice(5, 7) === month) && (!category || e.category === category) && (!query || `${e.title} ${e.summary} ${e.actor}`.toLocaleLowerCase('es-CL').includes(query)));
    timeline.replaceChildren();
    if (filtered.length) filtered.forEach((e) => timeline.append(renderCard(e)));
    else { const empty = textElement('div', 'empty', events.length ? 'No hay hitos que coincidan con estos filtros.' : 'Todavía no hay hitos. Agrega el primero para comenzar.'); timeline.append(empty); }
    status.textContent = `${filtered.length} ${filtered.length === 1 ? 'hito visible' : 'hitos visibles'} · ${events.length} en total`;
    $('previous').disabled = $('next').disabled = filtered.length < 2;
  }
  function moveBy(step) {
    const cards = [...timeline.querySelectorAll('.event')]; if (cards.length < 2) return;
    const visibleIndex = cards.findIndex((el) => { const r = el.getBoundingClientRect(); return r.bottom > 110; });
    const target = cards[Math.min(cards.length - 1, Math.max(0, (visibleIndex < 0 ? 0 : visibleIndex) + step))];
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function downloadJson() {
    const blob = new Blob([`${JSON.stringify(events, null, 2)}\n`], { type: 'application/json' });
    const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = 'cronologia-chile-historial.json'; link.click(); URL.revokeObjectURL(link.href);
  }
  function importJson(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)); const entries = Array.isArray(parsed) ? parsed : parsed.events;
        if (!Array.isArray(entries)) throw new Error('El archivo debe contener una lista de hitos o un objeto con events.');
        const valid = entries.map(normalizeEvent).filter(Boolean);
        if (valid.length !== entries.length) throw new Error('El archivo contiene hitos incompletos o inválidos. No se importó ningún cambio.');
        const combined = new Map(events.map((e) => [e.id, e])); valid.forEach((e) => combined.set(e.id, e));
        events = sortEvents([...combined.values()]); persist(); render(); status.textContent = `Historial restaurado: ${valid.length} hitos importados.`;
      } catch (error) { status.textContent = `No se pudo restaurar el historial: ${error.message}`; }
    };
    reader.onerror = () => { status.textContent = 'No se pudo leer el archivo JSON.'; }; reader.readAsText(file);
  }
  function showDialog() { $('event-dialog').showModal(); }
  function closeDialog() { $('event-dialog').close(); }
  $('add-event').addEventListener('click', () => { $('event-form').reset(); $('autocomplete-status').textContent = 'Pega un enlace de X/Twitter para cargar sus datos.'; $('live-preview').replaceChildren(); currentXReady = false; currentXUrl = ''; $('save-x-post').disabled = true; showDialog(); });
  $('close-dialog').addEventListener('click', closeDialog); $('cancel-dialog').addEventListener('click', closeDialog);
  $('event-dialog').addEventListener('click', (event) => { if (event.target === $('event-dialog')) closeDialog(); });
  $('event-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const inputUrl = cleanText(form.get('xUrl'), 500);
    if (!currentXReady || inputUrl !== currentXUrl) { $('autocomplete-status').textContent = 'Espera a que termine la lectura del enlace de X antes de guardar.'; return; }
    const tweetId = cleanText(form.get('tweetId'), 30);
    if (!tweetId || !isSocialStatus(form.get('sourceUrl'))) { $('autocomplete-status').textContent = 'Solo se permiten enlaces directos a publicaciones de X/Twitter.'; return; }
    const duplicate = events.find((entry) => entry.source.tweetId === tweetId);
    if (duplicate) { $('autocomplete-status').textContent = 'Esta publicación ya está registrada.'; status.textContent = `Esta publicación ya existe: ${duplicate.title}.`; return; }
    const raw = { id: `evt-local-${Date.now()}`, date: form.get('date'), time: form.get('time'), category: 'Noticia', actor: form.get('actor'), title: form.get('title'), summary: form.get('summary'), source: { label: form.get('sourceLabel'), url: form.get('sourceUrl'), previewText: form.get('previewText'), handle: form.get('handle'), tweetId, mediaType: form.get('mediaType'), thumbnail: form.get('thumbnail') } };
    const item = normalizeEvent(raw);
    if (!item) { $('autocomplete-status').textContent = 'No se pudieron validar los datos de esta publicación. Prueba con un enlace directo de X.'; return; }
    events = sortEvents([item, ...events]); persist(); closeDialog(); $('year-filter').value = ''; $('month-filter').value = ''; $('category-filter').value = ''; $('search').value = ''; render(); document.getElementById(item.id).scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  ['year-filter', 'month-filter', 'category-filter'].forEach((id) => $(id).addEventListener('change', render));
  $('search').addEventListener('input', render); $('previous').addEventListener('click', () => moveBy(-1)); $('next').addEventListener('click', () => moveBy(1));
  $('date-jump').addEventListener('change', (event) => { const target = document.getElementById(event.target.value); if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  $('export-json').addEventListener('click', downloadJson); $('import-json').addEventListener('click', () => $('import-file').click());
  $('import-file').addEventListener('change', (event) => { const file = event.target.files && event.target.files[0]; if (file) importJson(file); event.target.value = ''; });
  const menuToggle = $('menu-toggle'); const menuPanel = $('menu-panel');
  function setMenu(open) { menuPanel.hidden = !open; menuToggle.setAttribute('aria-expanded', String(open)); menuToggle.setAttribute('aria-label', open ? 'Cerrar menú de filtros' : 'Abrir menú de filtros'); }
  menuToggle.addEventListener('click', () => setMenu(menuPanel.hidden));
  document.addEventListener('click', (event) => { if (!menuPanel.hidden && !menuPanel.contains(event.target) && !menuToggle.contains(event.target)) setMenu(false); });
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape') setMenu(false); });
  menuPanel.querySelectorAll('button').forEach((button) => button.addEventListener('click', () => { if (button.id !== 'import-json') setMenu(false); }));


  // El parseo Snowflake es local; la consulta a FxTwitter solo enriquece los metadatos.
  const xPattern = /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})\/status\/(\d+)(?:\/(video|photo)\/\d+)?/i;
  let autocompleteTimer = 0;
  let requestNumber = 0;
  function dateTimeInSantiago(date) {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date);
    const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    return { date: `${value.year}-${value.month}-${value.day}`, time: `${value.hour}:${value.minute}` };
  }
  function snowflakeDateTime(tweetId) {
    const milliseconds = (BigInt(tweetId) >> 22n) + 1288834974657n;
    return dateTimeInSantiago(new Date(Number(milliseconds)));
  }
  function previewForm() {
    const form = $('event-form'); const data = new FormData(form); const preview = $('live-preview'); preview.replaceChildren();
    const card = document.createElement('div'); card.className = 'preview live-card';
    card.append(textElement('p', 'preview-label', 'Vista previa del hito'), textElement('p', 'event-date', `${data.get('date') || 'Fecha'} · ${data.get('time') || 'Hora'}`), textElement('span', 'badge', data.get('category')), textElement('p', 'actor', data.get('actor') || 'Actor'), textElement('h3', '', data.get('title') || 'Titular'), textElement('p', '', data.get('summary') || 'Resumen'), textElement('p', '', data.get('previewText') || 'Texto de vista previa'));
    const media = data.get('mediaType'); if (media === 'video' || media === 'photo') card.append(textElement('span', 'media-badge', media === 'video' ? 'Video' : 'Foto'));
    const thumb = data.get('thumbnail'); if (thumb && validSourceUrl(String(thumb))) { const image = document.createElement('img'); image.className = 'thumbnail'; image.src = String(thumb); image.alt = 'Miniatura de la fuente'; image.loading = 'lazy'; image.referrerPolicy = 'no-referrer'; card.append(image); }
    preview.append(card);
  }
  function setField(name, value) { const input = $('event-form').elements.namedItem(name); if (input && value !== undefined && value !== null) input.value = String(value); }
  function extractMetadata(tweet) {
    const media = tweet?.media;
    let mediaType = 'none'; let thumbnail = '';
    if (Array.isArray(media)) {
      const first = media[0];
      if (first) { const type = String(first.type || first.mediaType || '').toLowerCase(); mediaType = type.includes('video') || first.video ? 'video' : type.includes('photo') || first.url || first.thumbnail_url ? 'photo' : 'none'; thumbnail = first.thumbnail_url || first.thumbnail || first.url || first.preview_image_url || ''; }
    } else if (media && typeof media === 'object') {
      const type = String(media.type || media.mediaType || '').toLowerCase();
      mediaType = type.includes('video') || media.video ? 'video' : type.includes('photo') || media.photo || media.thumbnail_url ? 'photo' : 'none';
      thumbnail = media.thumbnail_url || media.thumbnail || media.url || media.preview_image_url || media.video?.thumbnail_url || '';
    }
    if (!['video', 'photo'].includes(mediaType)) mediaType = 'none';
    if (!validSourceUrl(thumbnail)) thumbnail = '';
    return { mediaType, thumbnail };
  }
  async function completeXLink(rawUrl, sequence) {
    const input = $('x-url'); const url = rawUrl.trim();
    if (!url) return;
    currentXReady = false; currentXUrl = url; $('save-x-post').disabled = true;
    const match = xPattern.exec(url);
    if (!match) {
      $('autocomplete-status').textContent = 'Enlace no válido. Pega una URL directa de X/Twitter con /status/ y el ID de la publicación.';
      return;
    }
    const handle = match[1]; const tweetId = match[2]; const mediaType = (match[3] || 'none').toLowerCase();
    const canonicalUrl = `https://x.com/${handle}/status/${tweetId}`;
    const snowflake = snowflakeDateTime(tweetId);
    setField('handle', handle); setField('tweetId', tweetId); setField('mediaType', mediaType);
    setField('date', snowflake.date); setField('time', snowflake.time); setField('category', 'Noticia'); setField('actor', `@${handle}`);
    setField('title', `Publicación de @${handle}`); setField('summary', `Registro de una publicación de X de @${handle}.`);
    setField('sourceLabel', `X · @${handle}`); setField('sourceUrl', canonicalUrl);
    setField('previewText', `Texto de @${handle} no disponible todavía; puedes completarlo manualmente.`);
    $('autocomplete-status').textContent = 'Enlace reconocido. Consultando texto y multimedia de la publicación…'; previewForm();
    const controller = new AbortController(); const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch(`https://api.fxtwitter.com/${encodeURIComponent(handle)}/status/${encodeURIComponent(tweetId)}`, { signal: controller.signal, headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error('API no disponible');
      const payload = await response.json();
      if (sequence !== requestNumber || input.value.trim() !== url) return;
      const tweet = payload?.tweet || payload?.data?.tweet || payload?.data || payload;
      const text = cleanText(tweet?.text, 5000);
      const authorName = cleanText(tweet?.author?.name, 100);
      const screenName = cleanText(tweet?.author?.screen_name, 15) || handle;
      if (authorName) setField('actor', authorName);
      setField('handle', screenName);
      if (text) { setField('previewText', text.slice(0, 240)); setField('title', text.replace(/\s+/g, ' ').slice(0, 90)); setField('summary', text.replace(/\s+/g, ' ').slice(0, 500)); }
      const created = Number(tweet?.created_timestamp);
      if (Number.isFinite(created) && created > 0) { const exact = dateTimeInSantiago(new Date(created * 1000)); setField('date', exact.date); setField('time', exact.time); }
      const metadata = extractMetadata(tweet); setField('mediaType', metadata.mediaType !== 'none' ? metadata.mediaType : mediaType); setField('thumbnail', metadata.thumbnail);
      $('autocomplete-status').textContent = text ? 'Publicación cargada. Revisa la vista previa y guarda.' : 'No se obtuvo el texto de X; se guardará el enlace con los datos básicos disponibles.';
      previewForm();
    } catch {
      if (sequence === requestNumber && input.value.trim() === url) { $('autocomplete-status').textContent = 'FxTwitter no respondió. Se usarán los datos básicos extraídos del enlace; el texto y la multimedia podrían no estar disponibles.'; previewForm(); }
    } finally { clearTimeout(timeout); if (sequence === requestNumber && input.value.trim() === url) { currentXReady = true; $('save-x-post').disabled = false; } }
  }
  $('x-url').addEventListener('input', (event) => {
    clearTimeout(autocompleteTimer); const sequence = ++requestNumber; const value = event.target.value;
    currentXReady = false; currentXUrl = value.trim(); $('save-x-post').disabled = true; $('live-preview').replaceChildren();
    autocompleteTimer = setTimeout(() => completeXLink(value, sequence), 300);
  });
  $('x-url').addEventListener('paste', (event) => {
    const pasted = event.clipboardData?.getData('text'); if (pasted) { clearTimeout(autocompleteTimer); const sequence = ++requestNumber; currentXReady = false; currentXUrl = pasted.trim(); $('save-x-post').disabled = true; autocompleteTimer = setTimeout(() => completeXLink(pasted, sequence), 300); }
  });


  fetch('data/events.json').then((response) => { if (!response.ok) throw new Error('No se pudo cargar events.json'); return response.json(); }).then((data) => {
    baseEvents = Array.isArray(data) ? data.map(normalizeEvent).filter(Boolean) : [];
    let local = []; try { const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); local = Array.isArray(stored) ? stored : []; } catch { local = []; }
    events = mergeEvents(local); render();
  }).catch((error) => { status.textContent = `${error.message}. Inicia el servidor con python -m http.server 8080.`; timeline.replaceChildren(textElement('div', 'empty', 'No se pudo cargar el archivo de datos.')); });
})();
