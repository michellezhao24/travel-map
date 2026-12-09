// 「回忆」面板：回看自己的每一趟旅行，也能看看好友们去过哪里。
import catalog from './data/destinations.json' with {type:'json'};
import records from './data/trips.json' with {type:'json'};
import friendTrips from './data/friend-trips.json' with {type:'json'};
import { placeLabel, trips as months } from './places.js';
import { friends, stationAlbum } from './journal-data.js';
import { assetUrl, readJournal } from './portable-map.js';
import { nicknameTail } from './journal-ui.js';
import './memories.css';

const byId = Object.fromEntries(catalog.map(place => [place.id, place]));
const art = id => byId[id]?.items[0]?.art ?? 'place-mark.svg';
const name = id => byId[id] ? placeLabel(byId[id]) : id;
const newestFirst = (a, b) => b.year - a.year || b.month - a.month || (b.day ?? 0) - (a.day ?? 0);

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  // Skip empty parts (null, false, 0) so optional rows can be written inline.
  node.append(...children.filter(child => child instanceof Node || (typeof child === 'string' && child)));
  return node;
}

function avatar(person, size = 28) {
  const box = el('span', { className: 'memo-avatar', title: person.name });
  box.style.setProperty('--size', size + 'px');
  if (person.avatar) box.append(el('img', { src: assetUrl(person.avatar), alt: person.name }));
  else box.append(el('span', { textContent: nicknameTail(person.name) || '·' }), el('span', { className: 'visually-hidden', textContent: person.name }));
  return box;
}

function route(places) {
  return el('ol', { className: 'memo-route' }, ...places.map(id =>
    el('li', {}, el('img', { src: assetUrl(art(id)), alt: '' }), el('span', { textContent: name(id) }))));
}

// Gather people, photos and comments from every stop of one trip.
function tripMemory(trip, journal) {
  const people = new Map(), photos = [], comments = [];
  for (const place of trip.places) {
    const album = stationAlbum(trip.id + '--' + place, journal[trip.id + '--' + place]);
    for (const person of album.people) if (!people.has(person.name)) people.set(person.name, person);
    photos.push(...album.photos);
    for (const comment of album.comments) {
      const author = album.authors.find(person => person.id === comment.author);
      comments.push({ text: comment.text, author: author?.name });
    }
  }
  return { people: [...people.values()], photos, comments };
}

export function mountMemories(container, homepage, { onFriendPlace } = {}) {
  const open = el('button', { id: 'memories-open', type: 'button', textContent: '回忆' });
  const dialog = el('dialog', { id: 'memories' });
  dialog.setAttribute('aria-label', '回忆');
  container.prepend(open);
  container.append(dialog);

  // 在地图上看：关掉面板，选中那个月份（自己的旅行）或飞到第一站（好友的旅行）。
  function showMine(trip) {
    dialog.close();
    const index = months.findIndex(month => month.entries.some(entry => entry.id === trip.id));
    document.querySelectorAll('#timeline button.date')[index]?.click();
  }
  function showPlace(id) {
    dialog.close();
    onFriendPlace?.();
    if (byId[id]?.coords) homepage.focusCoords(byId[id].coords);
  }

  const tabs = el('div', { className: 'memo-tabs', role: 'tablist' });
  const panels = {};
  for (const [key, label] of [['mine', '我的旅行'], ['friends', '好友旅行']]) {
    const tab = el('button', { type: 'button', role: 'tab', textContent: label });
    tab.dataset.tab = key;
    tab.onclick = () => select(key);
    tabs.append(tab);
    panels[key] = el('section', { className: 'memo-panel', role: 'tabpanel' });
  }
  function select(key) {
    for (const tab of tabs.children) tab.setAttribute('aria-selected', String(tab.dataset.tab === key));
    for (const [panel, node] of Object.entries(panels)) node.hidden = panel !== key;
  }
  const close = el('button', { type: 'button', className: 'memo-close', textContent: '×' });
  close.setAttribute('aria-label', '关闭');
  close.onclick = () => dialog.close();
  dialog.append(el('header', {}, el('h2', { textContent: '回忆' }), tabs, close), panels.mine, panels.friends);
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });

  function tripCard(trip, memory, { mine, note, onShow }) {
    const card = el('article', { className: 'memo-card' + (mine ? '' : ' is-friend') },
      el('div', { className: 'memo-date' }, el('strong', { textContent: trip.month + '月' + (trip.day ? trip.day + '日' : '') }), el('span', { textContent: String(trip.year) })),
      el('div', { className: 'memo-body' },
        route(trip.places),
        note && el('p', { className: 'memo-note', textContent: note }),
        memory?.people.length && el('div', { className: 'memo-people' }, ...memory.people.map(person => avatar(person, 26))),
        memory?.photos.length && el('div', { className: 'memo-photos' },
          ...memory.photos.slice(0, 6).map(photo => el('img', { src: assetUrl(photo.preview ?? photo.file), alt: '', loading: 'lazy' })),
          memory.photos.length > 6 && el('span', { className: 'memo-more', textContent: '+' + (memory.photos.length - 6) })),
        memory?.comments.length && el('ul', { className: 'memo-comments' },
          ...memory.comments.slice(0, 2).map(comment => el('li', {},
            comment.author && el('b', { textContent: comment.author + '：' }), comment.text))),
        el('button', { type: 'button', className: 'memo-show', textContent: '在地图上看', onclick: onShow })));
    return card;
  }

  function drawMine(journal) {
    const list = [...records].sort(newestFirst);
    if (!list.length) {
      panels.mine.replaceChildren(el('p', { className: 'memo-empty', textContent: '还没有旅行记录。点右下角「记录旅行」，第一趟就会出现在这里。' }));
      return;
    }
    const memories = new Map(list.map(trip => [trip.id, tripMemory(trip, journal)]));
    const visited = new Set(list.flatMap(trip => trip.places));
    const regions = new Set([...visited].map(id => byId[id]?.region || byId[id]?.name));
    const photoCount = [...memories.values()].reduce((sum, memory) => sum + memory.photos.length, 0);
    const summary = el('p', { className: 'memo-summary' },
      ...[[list.length, '趟旅行'], [visited.size, '个地点'], [regions.size, '个国家和地区'], [photoCount, '张照片']]
        .map(([count, unit]) => el('span', {}, el('b', { textContent: String(count) }), unit)));
    const years = el('div', {});
    for (const year of [...new Set(list.map(trip => trip.year))]) {
      years.append(el('h3', { className: 'memo-year', textContent: year + ' 年' }),
        ...list.filter(trip => trip.year === year).map(trip =>
          tripCard(trip, memories.get(trip.id), { mine: true, onShow: () => showMine(trip) })));
    }
    panels.mine.replaceChildren(summary, years);
  }

  function drawFriends(journal) {
    const chips = el('div', { className: 'memo-friends', role: 'group' });
    chips.setAttribute('aria-label', '选择好友');
    const detail = el('div', {});
    const together = name => [...records].sort(newestFirst)
      .map(trip => ({ trip, memory: tripMemory(trip, journal) }))
      .filter(({ memory }) => memory.people.some(person => person.name === name));
    function show(friend) {
      for (const chip of chips.children) chip.setAttribute('aria-pressed', String(chip.dataset.name === friend.name));
      const own = friendTrips.filter(trip => trip.friend === friend.name).sort(newestFirst);
      const shared = together(friend.name);
      const places = new Set([...own.flatMap(trip => trip.places), ...shared.flatMap(({ trip }) => trip.places)]);
      detail.replaceChildren(
        el('div', { className: 'memo-profile' }, avatar(friend, 64),
          el('div', {}, el('h3', { textContent: friend.name }), el('p', { textContent: friend.persona ?? '' }),
            el('p', { className: 'memo-stat', textContent: '去过 ' + places.size + ' 个地方 · 和你一起旅行 ' + shared.length + ' 次' }))),
        el('h4', { textContent: '和你一起' }),
        shared.length ? el('div', {}, ...shared.map(({ trip, memory }) => tripCard(trip, memory, { mine: true, onShow: () => showMine(trip) })))
          : el('p', { className: 'memo-empty', textContent: '还没有一起的旅行。记录旅行时选上 ' + friend.name + '，就会出现在这里。' }),
        el('h4', { textContent: friend.name + ' 的旅行' }),
        own.length ? el('div', {}, ...own.map(trip => tripCard(trip, null, { note: trip.note, onShow: () => showPlace(trip.places[0]) })))
          : el('p', { className: 'memo-empty', textContent: '还没有记录。' }),
        el('p', { className: 'memo-footnote', textContent: '这些是虚拟好友的示例旅行。' }));
    }
    for (const friend of friends) {
      const chip = el('button', { type: 'button' }, avatar(friend, 30), el('span', { textContent: friend.name }));
      chip.dataset.name = friend.name;
      chip.onclick = () => show(friend);
      chips.append(chip);
    }
    panels.friends.replaceChildren(chips, detail);
    if (friends.length) show(friends[0]);
    else detail.append(el('p', { className: 'memo-empty', textContent: '还没有好友。' }));
  }

  open.onclick = async () => {
    select(dialog.dataset.tab ?? 'mine');
    panels.mine.replaceChildren(el('p', { className: 'memo-empty', textContent: '正在翻相册…' }));
    dialog.showModal();
    let journal = {};
    try { journal = await readJournal(); } catch { /* 没有相册也能看行程 */ }
    drawMine(journal);
    drawFriends(journal);
  };
  tabs.addEventListener('click', event => { if (event.target.dataset.tab) dialog.dataset.tab = event.target.dataset.tab; });
}
