// 「回忆」面板：回看自己的每一趟旅行，也能查看与好友的同行回忆及导入的好友年度挚爱。
import catalog from './data/destinations.json' with {type:'json'};
import records from './data/trips.json' with {type:'json'};
import { placeLabel, trips as months } from './places.js';
import { friends, stationAlbum } from './journal-data.js';
import { assetUrl, readJournal, readFriendPicks } from './portable-map.js';
import { nicknameTail } from './journal-ui.js';
import { collectOwnerFavorites, colorForId, matchCatalogPlace } from './favorites-shared.js';
import './memories.css';

const byId = Object.fromEntries(catalog.map(place => [place.id, place]));
const art = id => byId[id]?.items[0]?.art ?? 'place-mark.svg';
const name = id => byId[id] ? placeLabel(byId[id]) : id;
const newestFirst = (a, b) => b.year - a.year || b.month - a.month;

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

export function mountMemories(container, homepage) {
  const open = el('button', { id: 'memories-open', type: 'button', textContent: '回忆' });
  const dialog = el('dialog', { id: 'memories' });
  dialog.setAttribute('aria-label', '回忆');
  container.prepend(open);
  container.append(dialog);

  // 在地图上看：关掉面板，选中那个月份（自己的旅行）或瞬时高亮好友挚爱地点。
  function showMine(trip) {
    dialog.close();
    const index = months.findIndex(month => month.entries.some(entry => entry.id === trip.id));
    document.querySelectorAll('#timeline button.date')[index]?.click();
  }
  function showFavorite(pick, friend) {
    dialog.close();
    const matched = matchCatalogPlace(pick, catalog);
    homepage.setTransientHighlight({
      name: pick.name,
      coords: pick.coords,
      reason: pick.reason ?? '',
      year: pick.year,
      ownerName: friend.name,
      color: friend.color || colorForId(friend.uid || friend.name),
      art: matched?.items?.[0]?.art ?? '',
      placeId: matched?.id ?? '',
    });
  }

  const tabs = el('div', { className: 'memo-tabs', role: 'tablist' });
  const panels = {};
  for (const [key, label] of [['mine', '我的旅行'], ['friends', '好友挚爱']]) {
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
      el('div', { className: 'memo-date' }, el('strong', { textContent: trip.month + '月' }), el('span', { textContent: String(trip.year) })),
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
    const ownerPicks = collectOwnerFavorites(journal, records, catalog);
    let ownerName = '我';
    try { ownerName = localStorage.getItem('travel-map.my-nickname')?.trim() || '我'; } catch {}
    const myFavsHeading = el('h4', { textContent: `我的年度挚爱${ownerPicks.length ? `（${ownerPicks.length}）` : ''}` });
    const myFavsList = ownerPicks.length
      ? el('div', {}, ...ownerPicks.map(pick =>
        el('article', { className: 'memo-card is-friend' },
          el('div', { className: 'memo-date' }, el('strong', { textContent: '♥' }), el('span', { textContent: String(pick.year) })),
          el('div', { className: 'memo-body' },
            el('p', { className: 'memo-note', textContent: `${pick.name}${pick.reason ? '：' + pick.reason : ''}` }),
            el('button', {
              type: 'button',
              className: 'memo-show',
              textContent: '在地图上看',
              onclick: () => showFavorite(pick, { name: ownerName, color: '#c94a3d' }),
            })))))
      : el('p', { className: 'memo-empty', textContent: '还没有标记年度挚爱。点开已去过地点的相册气泡，点顶部爱心按钮即可标记（每年最多 3 个）。' });
    const years = el('div', {});
    for (const year of [...new Set(list.map(trip => trip.year))]) {
      years.append(el('h3', { className: 'memo-year', textContent: year + ' 年' }),
        ...list.filter(trip => trip.year === year).map(trip =>
          tripCard(trip, memories.get(trip.id), { mine: true, onShow: () => showMine(trip) })));
    }
    panels.mine.replaceChildren(summary, myFavsHeading, myFavsList, years);
  }

  function drawFriends(journal, friendPicks) {
    const chips = el('div', { className: 'memo-friends', role: 'group' });
    chips.setAttribute('aria-label', '选择好友');
    const detail = el('div', {});
    const together = friendName => [...records].sort(newestFirst)
      .map(trip => ({ trip, memory: tripMemory(trip, journal) }))
      .filter(({ memory }) => memory.people.some(person => person.name === friendName));

    // 合并内置好友（头像/人设）与导入的好友挚爱名片
    const list = friends.map(f => ({ ...f, picks: [] }));
    for (const item of friendPicks ?? []) {
      if (!item?.picks?.length) continue;
      const target = item.linkedFriend ? list.find(f => f.name === item.linkedFriend) : null;
      if (target) {
        target.picks = item.picks;
        if (!target.persona && item.persona) target.persona = item.persona;
      } else {
        list.push({ uid: item.uid, name: item.name, avatar: '', persona: item.persona ?? '', color: item.color, picks: item.picks });
      }
    }

    function show(friend) {
      for (const chip of chips.children) chip.setAttribute('aria-pressed', String(chip.dataset.key === friend._key));
      const shared = together(friend.name);
      const picks = [...(friend.picks ?? [])].sort((a, b) => b.year - a.year);
      detail.replaceChildren(
        el('div', { className: 'memo-profile' }, avatar(friend, 64),
          el('div', {}, el('h3', { textContent: friend.name }), el('p', { textContent: friend.persona ?? '' }),
            el('p', { className: 'memo-stat', textContent: `年度挚爱 ${picks.length} 个 · 和你一起旅行 ${shared.length} 次` }))),
        el('h4', { textContent: `${friend.name} 的年度挚爱` }),
        picks.length ? el('div', {}, ...picks.map(pick =>
          el('article', { className: 'memo-card is-friend' },
            el('div', { className: 'memo-date' }, el('strong', { textContent: '♥' }), el('span', { textContent: String(pick.year) })),
            el('div', { className: 'memo-body' },
              el('p', { className: 'memo-note', textContent: `${pick.name}${pick.reason ? '：' + pick.reason : ''}` }),
              el('button', { type: 'button', className: 'memo-show', textContent: '在地图上看', onclick: () => showFavorite(pick, friend) })))))
          : el('p', { className: 'memo-empty', textContent: '还没有导入 TA 的年度挚爱。点右下角「♥ 分享挚爱」即可粘贴导入好友的种草文本。' }),
        el('h4', { textContent: '和你一起' }),
        shared.length ? el('div', {}, ...shared.map(({ trip, memory }) => tripCard(trip, memory, { mine: true, onShow: () => showMine(trip) })))
          : el('p', { className: 'memo-empty', textContent: '还没有一起的旅行。记录旅行时选上 ' + friend.name + '，就会出现在这里。' }),
      );
    }

    list.forEach((friend, idx) => {
      friend._key = friend.uid ? 'uid:' + friend.uid : 'name:' + friend.name + ':' + idx;
      const chip = el('button', { type: 'button' }, avatar(friend, 30), el('span', { textContent: friend.name }));
      chip.dataset.key = friend._key;
      chip.onclick = () => show(friend);
      chips.append(chip);
    });
    panels.friends.replaceChildren(chips, detail);
    const preferred = list.find(f => f.picks.length) ?? list[0];
    if (preferred) show(preferred);
    else detail.append(el('p', { className: 'memo-empty', textContent: '还没有好友。' }));
  }

  open.onclick = async () => {
    select(dialog.dataset.tab ?? 'mine');
    panels.mine.replaceChildren(el('p', { className: 'memo-empty', textContent: '正在翻相册…' }));
    dialog.showModal();
    let journal = {}, friendPicks = [];
    try { journal = await readJournal(); } catch { /* 没有相册也能看行程 */ }
    try { friendPicks = await readFriendPicks(); } catch {}
    drawMine(journal);
    drawFriends(journal, friendPicks);
  };
  tabs.addEventListener('click', event => { if (event.target.dataset.tab) dialog.dataset.tab = event.target.dataset.tab; });
}
