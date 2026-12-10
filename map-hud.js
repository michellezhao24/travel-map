import { readJournal, readFriendPicks } from './portable-map.js';
import { albums } from './places.js';
import { friends as roster, stationAlbum } from './journal-data.js';
import { partyAvatar } from './travel-gallery.js';
import catalog from './data/destinations.json' with {type:'json'};
import records from './data/trips.json' with {type:'json'};
import { collectOwnerFavorites, colorForId, matchCatalogPlace } from './favorites-shared.js';
import { CONTINENTS, continentStats } from './continents.js';

const ME_KEY = 'travel-map.my-nickname';
const PERSONA_KEY = 'travel-map.my-persona';
function readStore(key) {
  try { return localStorage.getItem(key)?.trim() ?? ''; } catch { return ''; }
}

function groupByYear(picks) {
  const byYear = new Map();
  for (const item of picks) {
    const arr = byYear.get(item.year) ?? [];
    arr.push(item);
    byYear.set(item.year, arr);
  }
  return [...byYear.entries()].sort((a, b) => b[0] - a[0]);
}

export function mountMapHud(timeline, { homepage, onFocusFavorite, onOpenMemories } = {}) {
  const hud = document.createElement('aside');
  hud.className = 'map-hud';
  hud.setAttribute('aria-label', '旅行小队与方向');
  // 这一处是唯一写内联 SVG 的地方：图标是常量，不拼任何数据。
  // 手绘地球用了三条歪线和一块大陆，端点故意出头，避免画成标准正圆。
  hud.innerHTML = `<div class="map-party" role="group" aria-label="旅行小队"></div>
    <div class="map-marks">
      <div class="map-jump">
        <button class="map-jump-toggle" type="button" aria-label="按大洲看" aria-expanded="false" aria-pressed="false" aria-controls="continent-fold">
          <svg viewBox="0 0 46 46" aria-hidden="true">
            <path d="M21.3 3.9C12.4 4.2 4.5 12.1 4.1 21.6c-.4 9.9 6.9 18.4 16.5 19.2 10.1.9 19-6.4 19.7-16.3.8-9.8-6.5-18.5-16-19.3"/>
            <path d="M4.7 23.1c4.7-4.2 10.1-4.3 15.2-2.8 5.7 1.7 11.6 1.3 19.6-1.5"/>
            <path d="M20.2 4.3c-3.6 5.5-4 10.1-2.9 14.9 1.1 4.9 1.5 9.7-1.9 21.3"/>
            <path class="jump-land" d="M27.9 12.3c2.2-.9 4.3.1 4.9 2.2.5 1.9-.4 3.7-2.2 4.5-1.4.6-2.6.3-3.4-.6"/>
          </svg>
        </button>
        <div class="continent-fold" id="continent-fold" hidden>
          <svg class="fold-curl" viewBox="0 0 24 24" aria-hidden="true"><path d="M23.4 1C16.8 1.5 9 2.1 1.2 2.6c.4 7.2 1 14 1.5 20.3C10.4 15.7 17.2 8.3 23.4 1Z"/></svg>
          <div class="fold-body">
            <ul class="fold-list" role="list"></ul>
            <button class="fold-memories" type="button" hidden></button>
            <button class="fold-more" type="button" aria-expanded="false">+ 显示没去过的</button>
          </div>
        </div>
      </div>
      <svg class="map-compass" role="img" aria-label="北方" viewBox="0 0 44 55"><text x="22" y="11" text-anchor="middle">N</text><path d="m22 16 4.2 14 13 5-13.5 3.3L21.8 51l-3.9-13.2L5 34.9l13.3-4.5Z" fill="var(--map-paper)"/><path d="m22 16 4.2 14-4.3 5-3.6-4.6Z" fill="#da6553"/></svg>
    </div>`;
  timeline.before(hud);
  const party = hud.querySelector('.map-party');

  function closeAll(focusSummary = false) {
    for (const open of party.querySelectorAll('details.party-profile[open]')) {
      delete open.dataset.pinned;
      open.open = false;
      if (focusSummary) open.querySelector('summary')?.focus();
    }
  }
  function handleOutside(event) {
    const open = party.querySelector('details.party-profile[open]');
    if (!open) return;
    if (event.type === 'keydown') {
      if (event.key !== 'Escape') return;
      closeAll(true);
      return;
    }
    if (open.contains(event.target)) return;
    closeAll(false);
  }
  document.addEventListener('pointerdown', handleOutside, true);
  document.addEventListener('keydown', handleOutside);

  // ---------- 按大洲看 ----------
  // 只列出真正去过的大洲：如果所有旅行都在亚洲，一打开看到六个空白会很难堪。
  // 没去过的收在最后一行「+ 显示没去过的」后面，展开后标「—」且不可点。
  const jump = hud.querySelector('.map-jump');
  const jumpToggle = hud.querySelector('.map-jump-toggle');
  const fold = hud.querySelector('.continent-fold');
  const foldList = hud.querySelector('.fold-list');
  const foldMemories = hud.querySelector('.fold-memories');
  const foldMore = hud.querySelector('.fold-more');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const stats = continentStats(records, {}, catalog);
  const visitedContinents = CONTINENTS.filter(continent => (stats[continent.id]?.places ?? 0) > 0);
  const untouchedContinents = CONTINENTS.filter(continent => continent.id !== 'antarctica' && (stats[continent.id]?.places ?? 0) === 0);
  let foldOpen = false;
  let showEmpty = false;
  let foldTimer = 0;

  function foldRow({ id, name, count, isEmpty = false }) {
    const item = document.createElement('li');
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'fold-row' + (id ? '' : ' is-all');
    row.dataset.continent = id;
    // 高亮状态直接读 homepage 的第四个状态，避免「全部」或其他入口改了筛选后这里残留旧值。
    if (id && id === (homepage?.continentFilter ?? null)) {
      row.classList.add('is-active');
      row.setAttribute('aria-current', 'true');
    }
    const label = document.createElement('span');
    label.className = 'fold-name';
    label.textContent = name;
    const num = document.createElement('span');
    num.className = 'fold-num' + (isEmpty ? ' is-empty' : '');
    num.textContent = isEmpty ? '—' : String(count);
    row.append(label, num);
    if (isEmpty) row.disabled = true;
    row.onclick = () => {
      closeFold({ focusToggle: true });
      if (!id) {
        homepage?.overview();
      } else {
        homepage?.setContinent(id);
        homepage?.focusCoords(CONTINENTS.find(continent => continent.id === id).center);
      }
    };
    item.append(row);
    return item;
  }

  // 按钮的「已筛选」状态：底部一道淡黄荧光笔痕迹 + aria-pressed。
  // 状态只在 homepage 里，这里只负责画，不另存一份，避免不同入口退出后对不上。
  function paintJumpState() {
    const active = homepage?.continentFilter;
    jump.classList.toggle('is-filtered', Boolean(active));
    jumpToggle.setAttribute('aria-pressed', String(Boolean(active)));
    const continent = visitedContinents.find(item => item.id === active);
    foldMemories.hidden = !continent || !onOpenMemories;
    foldMemories.textContent = continent ? `看${continent.name}回忆` : '';
  }
  function renderFold() {
    const rows = [foldRow({ id: '', name: '全部', count: stats.all.places })];
    for (const continent of visitedContinents) {
      rows.push(foldRow({ id: continent.id, name: continent.name, count: stats[continent.id].places }));
    }
    if (showEmpty) {
      for (const continent of untouchedContinents) rows.push(foldRow({ id: continent.id, name: continent.name, isEmpty: true }));
    }
    foldList.replaceChildren(...rows);
    foldMore.hidden = untouchedContinents.length === 0;
    foldMore.textContent = showEmpty ? '− 收起没去过的' : '+ 显示没去过的';
    foldMore.setAttribute('aria-expanded', String(showEmpty));
    paintJumpState();
  }

  function openFold() {
    if (foldOpen) return;
    foldOpen = true;
    clearTimeout(foldTimer);
    fold.hidden = false;
    // 先按初始位置完成一次布局，再加 is-open，否则 320ms 的过渡不会触发。
    fold.getBoundingClientRect();
    fold.classList.add('is-open');
    jumpToggle.setAttribute('aria-expanded', 'true');
  }

  function closeFold({ focusToggle = false } = {}) {
    if (!foldOpen) return;
    foldOpen = false;
    fold.classList.remove('is-open');
    jumpToggle.setAttribute('aria-expanded', 'false');
    const hide = () => { if (!foldOpen) fold.hidden = true; };
    if (reducedMotion.matches) hide();
    else { clearTimeout(foldTimer); foldTimer = setTimeout(hide, 320); }
    if (focusToggle) jumpToggle.focus({ preventScroll: true });
  }

  jumpToggle.onclick = () => (foldOpen ? closeFold() : openFold());
  foldMemories.onclick = () => {
    const continent = homepage?.continentFilter;
    if (!continent) return;
    closeFold({ focusToggle: true });
    onOpenMemories?.(continent);
  };
  foldMore.onclick = () => {
    showEmpty = !showEmpty;
    renderFold();
    foldMore.focus({ preventScroll: true });
  };
  function handleFoldOutside(event) {
    if (!foldOpen) return;
    if (event.type === 'keydown') {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      closeFold({ focusToggle: true });
      return;
    }
    if (jump.contains(event.target)) return;
    closeFold();
  }
  document.addEventListener('pointerdown', handleFoldOutside, true);
  document.addEventListener('keydown', handleFoldOutside);
  window.addEventListener('travel-continent-changed', renderFold);
  renderFold();

  function buildFavoritesSection(person) {
    const grouped = groupByYear(person.favorites ?? []);
    if (!grouped.length) return null;
    const wrap = document.createElement('div');
    wrap.className = 'party-favorites';
    const heading = document.createElement('div');
    heading.className = 'party-fav-heading';
    heading.textContent = '♥ 年度挚爱';
    wrap.append(heading);

    grouped.forEach(([year, items], idx) => {
      const box = document.createElement('details');
      box.className = 'party-fav-year';
      if (idx === 0) box.open = true;
      const sum = document.createElement('summary');
      sum.textContent = `${year} 年（${items.length}）`;
      const ul = document.createElement('ul');
      for (const pick of items) {
        const li = document.createElement('li');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'party-fav-item';
        const title = document.createElement('strong');
        title.textContent = '♥ ' + pick.name;
        btn.append(title);
        if (pick.reason) {
          const reason = document.createElement('span');
          reason.textContent = pick.reason;
          btn.append(reason);
        }
        btn.onclick = event => {
          event.stopPropagation();
          closeAll(false);
          const matched = matchCatalogPlace(pick, catalog);
          onFocusFavorite?.({
            name: pick.name,
            coords: pick.coords,
            reason: pick.reason ?? '',
            year: pick.year,
            ownerName: person.name,
            color: person.color || colorForId(person.uid || person.name),
            art: matched?.items?.[0]?.art ?? '',
            placeId: matched?.id ?? '',
            isExtra: matched ? matched.tier === 'extra' : true,
          });
        };
        li.append(btn);
        ul.append(li);
      }
      box.append(sum, ul);
      wrap.append(box);
    });
    return wrap;
  }

  function render(people) {
    party.replaceChildren(...people.map(person => {
      const face = partyAvatar(person);
      if (!person.avatar && person.color) {
        const badge = face.querySelector('.friend-initial');
        if (badge) {
          badge.style.background = person.color + '24';
          badge.style.borderColor = person.color;
          badge.style.color = '#35362c';
        }
      }
      face.setAttribute('role', 'group');
      face.setAttribute('aria-label', person.name);
      face.title = person.name;
      const hasCard = Boolean(person.persona || person.favorites?.length);
      if (!hasCard) return face;

      const profile = document.createElement('details');
      profile.className = 'party-profile';
      const trigger = document.createElement('summary');
      trigger.setAttribute('aria-label', person.name + (person.favorites?.length ? '的年度挚爱与介绍' : '的旅行人格'));

      // 保留原有鼠标悬停，同时支持点击固定展开，方便点击卡片内的年度挚爱地点。
      profile.addEventListener('pointerenter', event => {
        if (event.pointerType === 'mouse' && !party.querySelector('details.party-profile[data-pinned="true"]')) {
          profile.open = true;
        }
      });
      profile.addEventListener('pointerleave', event => {
        if (event.pointerType === 'mouse' && profile.dataset.pinned !== 'true') {
          profile.open = false;
        }
      });
      trigger.addEventListener('click', event => {
        event.preventDefault();
        const alreadyPinned = profile.dataset.pinned === 'true' && profile.open;
        closeAll(false);
        if (!alreadyPinned) {
          profile.dataset.pinned = 'true';
          profile.open = true;
        }
      });

      face.removeAttribute('title');
      if (person.favorites?.length) {
        const dot = document.createElement('i');
        dot.className = 'party-fav-dot';
        dot.textContent = '♥';
        dot.setAttribute('aria-hidden', 'true');
        face.append(dot);
      }
      trigger.append(face);

      const card = document.createElement('div');
      card.className = 'party-persona' + (person.favorites?.length ? ' has-favorites' : '');
      const nickname = document.createElement('strong');
      nickname.textContent = person.name;
      card.append(nickname);
      if (person.persona) {
        const trait = document.createElement('span');
        trait.className = 'party-trait';
        trait.textContent = person.persona;
        card.append(trait);
      }
      const favs = buildFavoritesSection(person);
      if (favs) card.append(favs);

      profile.append(trigger, card);
      return profile;
    }));
  }

  let entries = {};
  let friendPicks = [];
  const rosterByName = new Map(roster.map(f => [f.name, f]));

  function update() {
    const peopleMap = new Map();
    const order = [];
    const put = (key, person) => {
      if (!peopleMap.has(key)) {
        peopleMap.set(key, { ...person, favorites: [] });
        order.push(key);
      } else {
        const cur = peopleMap.get(key);
        if (!cur.avatar && person.avatar) cur.avatar = person.avatar;
        if (!cur.persona && person.persona) cur.persona = person.persona;
        if (!cur.color && person.color) cur.color = person.color;
      }
      return peopleMap.get(key);
    };

    // 1. 同行小队成员（沿用原有逻辑）
    for (const key of Object.keys(albums)) {
      for (const person of stationAlbum(key, entries[key]).people) {
        const preset = rosterByName.get(person.name);
        put('name:' + person.name, {
          name: person.name,
          avatar: person.avatar || preset?.avatar || '',
          persona: person.persona || preset?.persona || '',
          color: preset?.color || '',
        });
      }
    }

    // 2. 地图主人的年度挚爱
    const ownerFavs = collectOwnerFavorites(entries, records, catalog);
    if (ownerFavs.length) {
      const savedMe = readStore(ME_KEY);
      const firstNonRoster = order.find(k => k.startsWith('name:') && !rosterByName.has(k.slice(5)));
      const ownerKey = (savedMe && peopleMap.has('name:' + savedMe)) ? ('name:' + savedMe) :
        peopleMap.has('name:我') ? 'name:我' :
          firstNonRoster ?? ('name:' + (savedMe || '我'));
      const ownerRec = put(ownerKey, {
        name: savedMe || (firstNonRoster ? firstNonRoster.slice(5) : '我'),
        avatar: '',
        persona: readStore(PERSONA_KEY),
        color: '#c94a3d',
      });
      if (!ownerRec.persona && readStore(PERSONA_KEY)) ownerRec.persona = readStore(PERSONA_KEY);
      ownerRec.favorites = ownerFavs;
    }

    // 3. 导入的好友年度挚爱名片
    for (const item of friendPicks) {
      if (!item?.picks?.length) continue;
      if (item.linkedFriend) {
        const preset = rosterByName.get(item.linkedFriend);
        const target = put('name:' + item.linkedFriend, {
          name: item.linkedFriend,
          avatar: preset?.avatar || '',
          persona: item.persona || preset?.persona || '',
          color: preset?.color || item.color || colorForId(item.uid),
        });
        target.favorites = item.picks;
      } else {
        const rec = put('uid:' + item.uid, {
          uid: item.uid,
          name: item.name,
          avatar: '',
          persona: item.persona || '',
          color: item.color || colorForId(item.uid),
        });
        rec.favorites = item.picks;
      }
    }

    render(order.map(k => peopleMap.get(k)));
  }

  async function loadAll() {
    try { entries = await readJournal(); } catch {}
    try { friendPicks = await readFriendPicks(); } catch { friendPicks = []; }
    update();
  }

  update();
  window.addEventListener('travel-roster-saved', ({ detail: { id, entry } }) => {
    entries[id] = { ...(entries[id] ?? {}), ...entry };
    update();
  });
  window.addEventListener('travel-favorites-saved', () => { loadAll(); });
  loadAll();
}
