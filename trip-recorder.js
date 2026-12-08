// 「记录旅行」面板：在本机网页里新增或删除一趟旅行。
// 保存后地点会点亮，点开地名气泡就能加照片、加朋友、写留言。
import catalog from './data/destinations.json' with {type:'json'};
import records from './data/trips.json' with {type:'json'};
import { placeLabel } from './places.js';
import { friends } from './journal-data.js';
import './trip-recorder.css';

const meKey = 'travel-map.my-nickname';
const readMe = () => { try { return localStorage.getItem(meKey) ?? ''; } catch { return ''; } };
const writeMe = value => { try { localStorage.setItem(meKey, value); } catch { /* 浏览器不让存也没关系 */ } };
const byId = Object.fromEntries(catalog.map(place => [place.id, place]));
const searchText = place => [place.name, place.region, ...(place.aliases ?? []), ...place.items.map(item => item.name)]
  .filter(Boolean).join(' ').toLowerCase();

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(child => child != null));
  return node;
}

async function post(body) {
  const response = await fetch(import.meta.env.BASE_URL + 'api/trips', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(data.error ?? '保存失败，请重试');
  return data;
}

// 写入 data/trips.json 后本机服务会刷新页面；没刷新的话这里补一次。
function reloadSoon() { setTimeout(() => location.reload(), 900); }

export function mountTripRecorder(container) {
  const open = el('button', { id: 'trip-open', type: 'button', textContent: '＋ 记录旅行' });
  const dialog = el('dialog', { id: 'trip-recorder', ariaLabel: '记录旅行' });
  container.append(open, dialog);

  const now = new Date();
  const state = { stops: [], friends: new Set(), withMe: true };

  const close = el('button', { type: 'button', className: 'trip-close', ariaLabel: '关闭', textContent: '×' });
  close.onclick = () => dialog.close();

  // 地点
  const chosen = el('ol', { className: 'trip-chosen' });
  const search = el('input', { type: 'search', placeholder: '搜地名，例如 奈良、巴黎', autocomplete: 'off' });
  const list = el('div', { className: 'trip-places', role: 'group', ariaLabel: '可选地点' });
  const visited = new Set(records.flatMap(trip => trip.places));
  function drawChosen() {
    chosen.replaceChildren(...state.stops.map((id, index) => {
      const remove = el('button', { type: 'button', ariaLabel: '移除' + byId[id].name, textContent: '×' });
      remove.onclick = () => { state.stops.splice(index, 1); drawChosen(); drawPlaces(); };
      return el('li', {}, el('span', { textContent: (index + 1) + '. ' + placeLabel(byId[id]) }), remove);
    }));
    chosen.hidden = !state.stops.length;
  }
  function drawPlaces() {
    const query = search.value.trim().toLowerCase();
    list.replaceChildren(...catalog.filter(place => !query || searchText(place).includes(query)).map(place => {
      const on = state.stops.includes(place.id);
      const button = el('button', { type: 'button', className: visited.has(place.id) ? 'is-visited' : '' },
        el('img', { src: import.meta.env.BASE_URL + (place.items[0]?.art ?? 'place-mark.svg'), alt: '', loading: 'lazy' }),
        el('span', { textContent: placeLabel(place) }));
      button.setAttribute('aria-pressed', String(on));
      button.title = visited.has(place.id) ? '去过，可再记一次' : '还没去过';
      button.onclick = () => {
        if (on) state.stops = state.stops.filter(id => id !== place.id);
        else state.stops.push(place.id);
        drawChosen(); drawPlaces();
      };
      return button;
    }));
    if (!list.children.length) list.append(el('p', { className: 'trip-empty', textContent: '地图上还没有这个地点，告诉 Claude 就能加上。' }));
  }
  search.oninput = drawPlaces;

  // 时间
  const year = el('input', { type: 'number', min: 1950, max: 2100, value: now.getFullYear(), inputMode: 'numeric' });
  const month = el('select', {}, ...Array.from({ length: 12 }, (_, i) => el('option', { value: i + 1, textContent: (i + 1) + ' 月' })));
  month.value = String(now.getMonth() + 1);

  // 同行
  const meBox = el('input', { type: 'checkbox', checked: true });
  const meName = el('input', { type: 'text', placeholder: '地图上怎么称呼你', maxLength: 20, value: readMe() });
  meBox.onchange = () => { state.withMe = meBox.checked; meName.disabled = !meBox.checked; };
  const friendRow = el('div', { className: 'trip-friends', role: 'group', ariaLabel: '同行好友' },
    ...friends.map(friend => {
      const button = el('button', { type: 'button', title: friend.persona ?? '' },
        el('img', { src: import.meta.env.BASE_URL + friend.avatar, alt: '' }), el('span', { textContent: friend.name }));
      button.setAttribute('aria-pressed', 'false');
      button.onclick = () => {
        const on = !state.friends.has(friend.name);
        on ? state.friends.add(friend.name) : state.friends.delete(friend.name);
        button.setAttribute('aria-pressed', String(on));
      };
      return button;
    }));

  const message = el('p', { className: 'trip-message', role: 'status' });
  const save = el('button', { type: 'submit', className: 'trip-save', textContent: '保存，点亮地点' });
  const form = el('form', { method: 'dialog', className: 'trip-form' },
    el('h2', { textContent: '记录一趟旅行' }),
    el('section', {}, el('h3', { textContent: '去了哪里' }), el('p', { className: 'trip-hint', textContent: '按先后顺序点选，可以选好几站' }), chosen, search, list),
    el('section', { className: 'trip-when' }, el('h3', { textContent: '什么时候' }),
      el('label', {}, year, ' 年'), el('label', {}, month)),
    el('section', {}, el('h3', { textContent: '和谁一起' }),
      el('label', { className: 'trip-me' }, meBox, ' 我也去了', meName), friendRow),
    el('footer', {}, message, save));

  form.onsubmit = async event => {
    event.preventDefault();
    const me = meName.value.trim();
    if (!state.stops.length) { message.textContent = '先选至少一个地点'; return; }
    if (state.withMe && !me) { message.textContent = '填一个你的昵称，或者取消「我也去了」'; meName.focus(); return; }
    if (state.withMe) writeMe(me);
    save.disabled = true; message.textContent = '正在保存…';
    try {
      await post({ year: Number(year.value), month: Number(month.value), places: state.stops, friends: [...state.friends], me: state.withMe ? me : '' });
      message.textContent = '已保存！地图马上刷新，点亮的地名就能加照片了。';
      reloadSoon();
    } catch (error) { message.textContent = error.message; save.disabled = false; }
  };

  // 已记录的旅行
  const history = el('section', { className: 'trip-history' }, el('h3', { textContent: '已记录的旅行' }));
  const sorted = [...records].sort((a, b) => b.year - a.year || b.month - a.month);
  history.append(sorted.length ? el('ul', {}, ...sorted.map(trip => {
    const remove = el('button', { type: 'button', textContent: '删除' });
    let armed = false;
    remove.onclick = async () => {
      if (!armed) { armed = true; remove.textContent = '确认删除？'; remove.classList.add('is-armed'); return; }
      remove.disabled = true;
      try { await post({ action: 'delete', id: trip.id }); remove.textContent = '已删除'; reloadSoon(); }
      catch (error) { remove.textContent = error.message; }
    };
    const label = trip.year + ' 年 ' + trip.month + ' 月 · ' + trip.places.map(id => byId[id] ? byId[id].name : id).join(' → ');
    return el('li', {}, el('span', { textContent: label }), remove);
  })) : el('p', { className: 'trip-hint', textContent: '还没有记录，从上面开始第一趟吧。' }));

  dialog.append(close, form, history);
  drawChosen(); drawPlaces();
  open.onclick = () => { dialog.showModal(); search.focus({ preventScroll: true }); };
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
}
