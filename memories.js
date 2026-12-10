// 「回忆」面板：回看自己的每一趟旅行，也能查看与好友的同行回忆及导入的好友年度挚爱。
import catalog from './data/destinations.json' with {type:'json'};
import records from './data/trips.json' with {type:'json'};
import { placeLabel, placeSearchText } from './places.js';
import { CONTINENTS, continentOf, continentStats } from './continents.js';
import { friends, stationAlbum } from './journal-data.js';
import { assetUrl, readJournal, readFriendPicks } from './portable-map.js';
import { nicknameTail } from './journal-ui.js';
import { collectOwnerFavorites, colorForId, matchCatalogPlace } from './favorites-shared.js';
import './memories.css';

const byId = Object.fromEntries(catalog.map(place => [place.id, place]));
const art = id => byId[id]?.items[0]?.art ?? 'place-mark.svg';
const name = id => byId[id] ? placeLabel(byId[id]) : id;
const newestFirst = (a, b) => b.year - a.year || b.month - a.month;
const orderedTrips = [...records].sort(newestFirst);
const placeContinents = Object.fromEntries(catalog.map(place => [place.id, continentOf(place.coords)]));
const searchByPlace = Object.fromEntries(catalog.map(place => [place.id, placeSearchText(place)]));
const visitedContinents = new Set(records.flatMap(trip => trip.places.map(id => placeContinents[id])));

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

function route(places, onStop, matchedStops) {
  const partialMatch = matchedStops && matchedStops.length < places.length;
  return el('ol', { className: 'memo-route' }, ...places.map(id => {
    const stop = el('button', {
      type: 'button',
      className: partialMatch && matchedStops.includes(id) ? 'memo-stop is-match' : 'memo-stop',
      onclick: () => onStop(id),
    }, el('img', { src: assetUrl(art(id)), alt: '' }), el('span', { textContent: name(id) }));
    stop.setAttribute('aria-label', `打开${name(id)}的相册`);
    return el('li', {}, stop);
  }));
}

// Gather people, photos and comments from every stop of one trip.
function tripMemory(trip, journal, stops = trip.places) {
  const people = new Map(), photos = [], comments = [];
  for (const place of stops) {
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

  function showMine(trip, placeId = trip.places[0]) {
    dialog.close();
    homepage.openVisit(trip.id, placeId);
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
    dialog.dataset.tab = key;
    for (const tab of tabs.children) tab.setAttribute('aria-selected', String(tab.dataset.tab === key));
    for (const [panel, node] of Object.entries(panels)) node.hidden = panel !== key;
  }
  const close = el('button', { type: 'button', className: 'memo-close', textContent: '×' });
  close.setAttribute('aria-label', '关闭');
  close.onclick = () => dialog.close();
  dialog.append(el('header', {}, el('h2', { textContent: '回忆' }), tabs, close), panels.mine, panels.friends);
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });

  const yearFilter = el('select', {}, el('option', { value: '', textContent: '全部年份' }),
    ...[...new Set(orderedTrips.map(trip => trip.year))].map(year => el('option', { value: String(year), textContent: `${year} 年` })));
  const continentFilter = el('select', {}, el('option', { value: '', textContent: '全部大洲' }),
    ...CONTINENTS.filter(continent => visitedContinents.has(continent.id))
      .map(continent => el('option', { value: continent.id, textContent: continent.name })));
  const search = el('input', { type: 'search', placeholder: '输入地点名、国家名或拼音', autocomplete: 'off' });
  const reset = el('button', { type: 'button', className: 'memo-reset', textContent: '清除筛选' });
  const filters = el('fieldset', { className: 'memo-filters', hidden: !records.length },
    el('legend', { className: 'visually-hidden', textContent: '筛选旅行' }),
    el('label', { className: 'memo-search' }, '搜索旅行', search),
    el('label', {}, '年份', yearFilter),
    el('label', {}, '大洲', continentFilter), reset);
  const summary = el('p', { className: 'memo-summary', role: 'status' });
  const results = el('div', { className: 'memo-results' });
  panels.mine.append(filters, summary, results);
  let journal = {};
  let openRequest = 0;
  yearFilter.onchange = continentFilter.onchange = search.oninput = drawMine;
  reset.onclick = () => {
    resetFilters();
    drawMine();
    yearFilter.focus();
  };

  function resetFilters(continent = '') {
    yearFilter.value = '';
    continentFilter.value = continent;
    search.value = '';
  }

  function tripCard(trip, memory, { mine, note, onShow, matchedStops }) {
    const card = el('article', { className: 'memo-card' + (mine ? '' : ' is-friend') },
      el('div', { className: 'memo-date' }, el('strong', { textContent: trip.month + '月' }), el('span', { textContent: String(trip.year) })),
      el('div', { className: 'memo-body' },
        route(trip.places, placeId => showMine(trip, placeId), matchedStops),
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

  function drawMine() {
    const query = search.value.trim().toLowerCase();
    const matchesYear = year => !yearFilter.value || year === Number(yearFilter.value);
    const matchesStop = id => (!continentFilter.value || placeContinents[id] === continentFilter.value)
      && (!query || searchByPlace[id]?.includes(query));
    const filtered = Boolean(yearFilter.value || continentFilter.value || search.value);
    reset.disabled = !filtered;
    const list = orderedTrips.filter(trip => matchesYear(trip.year))
      .map(trip => ({ trip, stops: trip.places.filter(matchesStop) }))
      .filter(({ stops }) => stops.length);
    const scopedTrips = list.map(({ trip, stops }) => ({ ...trip, places: stops }));
    const stats = continentStats(scopedTrips, journal, catalog).all;
    summary.hidden = !records.length;
    summary.replaceChildren(...[[stats.trips, '趟旅行'], [stats.places, '个地点'],
      [stats.regions, '个国家和地区'], [stats.photos, '张照片']]
      .map(([count, unit]) => el('span', {}, el('b', { textContent: String(count) }), unit)));
    if (!list.length) {
      results.replaceChildren(el('p', {
        className: 'memo-empty',
        textContent: records.length ? '没有符合条件的旅行。可以调整筛选或清除筛选。'
          : '还没有旅行记录。点右下角「记录旅行」，第一趟就会出现在这里。',
      }));
      return;
    }
    const ownerPicks = collectOwnerFavorites(journal, records, catalog)
      .filter(pick => matchesYear(pick.year) && matchesStop(pick.placeId));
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
    for (const year of new Set(list.map(({ trip }) => trip.year))) {
      years.append(el('h3', { className: 'memo-year', textContent: year + ' 年' }),
        ...list.filter(({ trip }) => trip.year === year).map(({ trip, stops }) =>
          tripCard(trip, tripMemory(trip, journal, stops), {
            mine: true, matchedStops: stops, onShow: () => showMine(trip, stops[0]),
          })));
    }
    const favorites = !filtered || ownerPicks.length ? [myFavsHeading, myFavsList] : [];
    results.replaceChildren(...favorites, years);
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

  async function openMemories(continent) {
    const request = ++openRequest;
    if (continent) resetFilters(continent);
    select(continent ? 'mine' : dialog.dataset.tab ?? 'mine');
    filters.disabled = true;
    summary.hidden = true;
    results.replaceChildren(el('p', { className: 'memo-empty', textContent: '正在翻相册…' }));
    dialog.showModal();
    const [loadedJournal, friendPicks] = await Promise.all([
      readJournal().catch(() => ({})), readFriendPicks().catch(() => []),
    ]);
    if (request !== openRequest) return;
    journal = loadedJournal;
    filters.disabled = false;
    drawMine();
    drawFriends(journal, friendPicks);
  }
  open.onclick = () => openMemories();
  return openMemories;
}
