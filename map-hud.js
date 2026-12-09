import { readJournal, readFriendPicks } from './portable-map.js';
import { albums } from './places.js';
import { friends as roster, stationAlbum } from './journal-data.js';
import { partyAvatar } from './travel-gallery.js';
import catalog from './data/destinations.json' with {type:'json'};
import records from './data/trips.json' with {type:'json'};
import { collectOwnerFavorites, colorForId, matchCatalogPlace } from './favorites-shared.js';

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

export function mountMapHud(timeline, { onFocusFavorite } = {}) {
  const hud = document.createElement('aside');
  hud.className = 'map-hud';
  hud.setAttribute('aria-label', '旅行小队与方向');
  hud.innerHTML = '<div class="map-party" role="group" aria-label="旅行小队"></div><svg role="img" aria-label="北方" viewBox="0 0 44 55"><text x="22" y="11" text-anchor="middle">N</text><path d="m22 16 4.2 14 13 5-13.5 3.3L21.8 51l-3.9-13.2L5 34.9l13.3-4.5Z" fill="var(--map-paper)"/><path d="m22 16 4.2 14-4.3 5-3.6-4.6Z" fill="#da6553"/></svg>';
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
