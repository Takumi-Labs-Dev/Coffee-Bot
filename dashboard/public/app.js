const $ = (id) => document.getElementById(id);
const state = { me: null, guild: null, shopId: null, data: null, tab: 'menu', dirty: false };

/** Build an element. Text always goes in as text, never as HTML. */
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

let toastTimer;
function toast(message, bad = false) {
  const box = $('toast');
  box.textContent = message;
  box.className = bad ? 'toast bad' : 'toast';
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.hidden = true; }, bad ? 6000 : 3000);
}

async function api(url, method = 'GET', body) {
  const res = await fetch(url, {
    method,
    headers: { 'X-Coffee': '1', ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) { state.dirty = false; location.replace('/'); }
  if (!res.ok) throw new Error(data.error || 'Request failed.');
  return data;
}
const guard = (fn) => async (...args) => { try { await fn(...args); } catch (err) { toast(err.message, true); } };
const shopUrl = (path = '') => `/api/shops/${state.shopId}${path}`;

// ── Menu editor ──────────────────────────────────────────────────────────────
function setDirty(dirty = true) {
  state.dirty = dirty;
  $('savebar').hidden = !dirty;
}

function itemRow(item = {}) {
  const category = !!item.is_category;
  const row = el('div', { className: category ? 'row category' : 'row' });
  row.dataset.id = item.id || '';
  row.dataset.category = category ? '1' : '';
  row.dataset.visible = item.visible === 0 ? '' : '1';
  if (item.id) row.dataset.base = item.quantity;
  row.classList.toggle('hidden-item', item.visible === 0);

  const field = (cls, label, value, extra = {}) => {
    const input = el('input', { className: cls, value: value ?? '', ariaLabel: label, placeholder: label, ...extra });
    input.addEventListener('input', changed);
    return input;
  };
  const press = (text, label, onClick, cls = 'small') =>
    el('button', { type: 'button', className: cls, textContent: text, title: label, ariaLabel: label, onclick: onClick });
  const move = (dir) => () => {
    const other = dir < 0 ? row.previousElementSibling : row.nextElementSibling;
    if (!other) return;
    if (dir < 0) other.before(row); else other.after(row);
    changed();
  };
  const hide = press(item.visible === 0 ? 'Show' : 'Hide', 'Show or hide in Discord', () => {
    const visible = !row.dataset.visible;
    row.dataset.visible = visible ? '1' : '';
    row.classList.toggle('hidden-item', !visible);
    hide.textContent = visible ? 'Hide' : 'Show';
    changed();
  });
  const actions = el('div', { className: 'actions' }, hide, press('✕', 'Remove row', () => { row.remove(); changed(); }, 'small danger'));
  const arrows = el('div', { className: 'move' }, press('▲', 'Move up', move(-1), ''), press('▼', 'Move down', move(1), ''));
  const name = field('name', category ? 'Category name' : 'Item name', item.name, { maxLength: 80 });

  if (category) {
    row.append(arrows, name, actions);
    return row;
  }
  const qty = field('stock', 'Stock', item.quantity ?? 0, { type: 'number', min: 0 });
  const step = (delta) => () => { qty.value = Math.max(0, (parseInt(qty.value, 10) || 0) + delta); changed(); };
  const emoji = field('emoji', 'Emoji', item.emoji, { maxLength: 64 });
  emoji.setAttribute('list', 'emoji-list');
  row.append(
    arrows, emoji, name,
    field('price', 'Price', item.price, { maxLength: 40 }),
    el('div', { className: 'qty' }, press('−', 'One less', step(-1), ''), qty, press('+', 'One more', step(1), '')),
    actions,
  );
  return row;
}

function readRows() {
  return [...$('rows').children].map((row) => {
    const value = (cls) => row.querySelector(`.${cls}`)?.value.trim() ?? '';
    return {
      id: row.dataset.id ? Number(row.dataset.id) : null,
      is_category: row.dataset.category ? 1 : 0,
      visible: row.dataset.visible ? 1 : 0,
      name: value('name'), emoji: value('emoji'), price: value('price'),
      quantity: parseInt(value('stock'), 10) || 0,
      base_quantity: row.dataset.base === undefined ? undefined : Number(row.dataset.base),
    };
  });
}

function emojiNode(text) {
  const custom = text.match(/^<(a?):\w+:(\d+)>$/);
  if (!custom) return text || '•';
  return el('img', { className: 'emoji', alt: '', src: `https://cdn.discordapp.com/emojis/${custom[2]}.${custom[1] ? 'gif' : 'png'}` });
}

function refreshPreview() {
  const rows = readRows().filter((r) => r.name);
  const items = rows.filter((r) => !r.is_category);
  $('s-items').textContent = items.length;
  $('s-stock').textContent = items.filter((r) => r.quantity > 0).length;
  $('s-out').textContent = items.filter((r) => r.quantity <= 0).length;
  $('s-units').textContent = items.reduce((sum, r) => sum + Math.max(0, r.quantity), 0);

  $('preview-title').textContent = `${state.data.shop.name}'s menu`;
  const body = $('preview-body');
  body.replaceChildren(el('div', { textContent: 'Open a ticket to order. Stock updates after every sale.' }));
  for (const r of rows.filter((x) => x.visible)) {
    if (r.is_category) body.append(el('div', { className: 'cat', textContent: r.name }));
    else {
      body.append(el('div', {}, emojiNode(r.emoji), ' ', el('code', { textContent: r.name }), ' ',
        el('code', { textContent: r.price || '—' }), ` ${r.quantity > 0 ? `✅ ${r.quantity} left` : '❌ sold out'}`));
    }
  }
  if (!rows.length) body.append(el('div', { textContent: 'The shelves are empty for now.' }));
}

function changed() { setDirty(); refreshPreview(); }

function renderMenu() {
  $('rows').replaceChildren(...state.data.items.map(itemRow));
  setDirty(false);
  refreshPreview();
}

function addRow(item) {
  const row = itemRow(item);
  $('rows').append(row);
  row.querySelector('.name').focus();
  changed();
}

const save = guard(async () => {
  const items = readRows();
  const nameless = items.findIndex((i) => !i.name);
  if (nameless >= 0) {
    $('rows').children[nameless].querySelector('.name').focus();
    return toast('Give every row a name (or remove it).', true);
  }
  $('save').disabled = true;
  try {
    state.data.items = (await api(shopUrl('/items'), 'PUT', { items })).items;
    renderMenu();
    toast('Saved! The Discord menu is updating.');
  } finally { $('save').disabled = false; }
});

// ── Sales ────────────────────────────────────────────────────────────────────
const loadSales = guard(async () => {
  const [sales, { stats }] = await Promise.all([api(shopUrl('/purchases')), api(shopUrl())]);
  $('t-sales').textContent = stats.total_sales;
  $('t-buyers').textContent = stats.unique_buyers;
  $('no-sales').hidden = sales.length > 0;
  $('sales').replaceChildren(...sales.map((sale) => {
    const remove = el('button', {
      className: 'small danger', textContent: '✕', ariaLabel: 'Delete entry',
      onclick: guard(async () => {
        if (!confirm('Delete this entry? Stock is not restored.')) return;
        await api(shopUrl(`/purchases/${sale.id}`), 'DELETE');
        await loadSales();
      }),
    });
    const date = new Date(`${sale.date.replace(' ', 'T')}Z`);
    return el('tr', {},
      el('td', {}, sale.discord_tag && sale.discord_tag !== 'manual-entry' ? sale.discord_tag : 'Member', el('small', { textContent: sale.discord_id })),
      el('td', {}, sale.items.map((i) => `${i.name} ×${i.qty}`).join(', '), el('small', { textContent: sale.note || '' })),
      el('td', { textContent: sale.amount || '—' }),
      el('td', {}, date.toLocaleDateString(), el('small', { textContent: sale.type === 'manual' ? 'manual' : 'ticket' })),
      el('td', {}, remove));
  }));
});

// ── Settings ─────────────────────────────────────────────────────────────────
function renderSettings() {
  const { shop } = state.data;
  $('name').value = shop.name;
  for (const select of document.querySelectorAll('#settings select')) {
    const kind = select.dataset.kind;
    const options = kind === 'role'
      ? state.guild.roles.map((r) => [r.id, `@${r.name}`])
      : state.guild.channels.filter((c) => c.category === (kind === 'category'))
        .map((c) => [c.id, kind === 'category' ? c.name : `#${c.name}`]);
    const current = shop[select.name] || '';
    if (current && !options.some(([id]) => id === current)) options.unshift([current, '(set, but not visible to you)']);
    select.replaceChildren(new Option('— none —', ''), ...options.map(([id, label]) => new Option(label, id)));
    select.value = current;
    select.disabled = kind === 'role' && !state.me.isManager;
  }
  $('danger').hidden = !state.me.isManager;
}

const saveSettings = guard(async (event) => {
  event.preventDefault();
  const body = {};
  for (const field of $('settings').querySelectorAll('input, select')) if (!field.disabled) body[field.name] = field.value;
  await api(shopUrl('/config'), 'PUT', body);
  await reloadShop();
  const option = $('shop-picker').selectedOptions[0];
  if (option) option.textContent = state.data.shop.name;
  toast('Settings saved.');
});

const post = (what, label) => guard(async () => {
  await api(shopUrl(`/post/${what}`), 'POST');
  toast(`${label} posted.`);
});

// ── Navigation ───────────────────────────────────────────────────────────────
async function reloadShop() {
  // Keep unsaved menu edits: only the shop settings are refreshed while dirty.
  const data = await api(shopUrl());
  const items = state.dirty ? state.data.items : data.items;
  state.data = { ...data, items };
  if (!state.dirty) renderMenu(); else refreshPreview();
  renderSettings();
}

function showTab(name) {
  state.tab = name;
  for (const button of document.querySelectorAll('[data-tab]')) button.setAttribute('aria-selected', button.dataset.tab === name);
  for (const section of document.querySelectorAll('main section')) section.hidden = section.id !== `tab-${name}`;
  if (name === 'sales') loadSales();
}

async function openShop(id) {
  state.shopId = id;
  setDirty(false);
  await reloadShop();
  showTab(state.tab);
}

async function boot() {
  state.me = await api('/api/me');
  state.guild = await api('/api/guild');
  $('guild-name').textContent = state.me.guild.name;
  $('user-name').textContent = state.me.user.name;
  $('avatar').onload = () => { $('avatar').hidden = false; };
  $('avatar').src = state.me.user.avatar;
  $('emoji-list').replaceChildren(...state.guild.emojis.map((e) => new Option(e.name, e.value)));

  const { shops } = state.me;
  $('no-shop').hidden = shops.length > 0;
  if (!shops.length) return;
  const picker = $('shop-picker');
  picker.replaceChildren(...shops.map((s) => new Option(s.name, s.id)));
  picker.hidden = shops.length < 2;
  await openShop(shops[0].id);
}

for (const button of document.querySelectorAll('[data-tab]')) button.onclick = () => state.shopId && showTab(button.dataset.tab);
$('shop-picker').onchange = guard(async (event) => {
  if (state.dirty && !confirm('Discard unsaved changes?')) { event.target.value = state.shopId; return; }
  await openShop(Number(event.target.value));
});
$('add-item').onclick = () => addRow({});
$('add-category').onclick = () => addRow({ is_category: 1 });
$('save').onclick = save;
$('discard').onclick = guard(async () => { setDirty(false); await reloadShop(); });
$('settings').onsubmit = saveSettings;
$('post-menu').onclick = post('menu', 'Menu');
$('post-panel').onclick = post('panel', 'Order buttons');
$('delete-shop').onclick = guard(async () => {
  if (!confirm(`Delete "${state.data.shop.name}" and all of its data?`)) return;
  await api(shopUrl(), 'DELETE');
  setDirty(false);
  location.reload();
});
$('logout').onclick = guard(async () => { await api('/auth/logout', 'POST'); state.dirty = false; location.replace('/'); });
window.addEventListener('beforeunload', (event) => { if (state.dirty) event.preventDefault(); });

boot().catch((err) => toast(err.message, true));
