// 好友足迹：在地球上标出虚拟好友去过的地方。
// 彩色圆点 = 去过的地点，虚线 = 一趟里的路线，小头像 = TA 最近一趟的落脚点。
import friendTrips from './data/friend-trips.json' with {type:'json'};
import catalog from './data/destinations.json' with {type:'json'};
import { friends } from './journal-data.js';
import { assetUrl } from './portable-map.js';

const coords = Object.fromEntries(catalog.map(place => [place.id, place.coords]));
const storageKey = 'travel-map.friend-traces';
const readVisible = () => { try { return localStorage.getItem(storageKey) !== 'off'; } catch { return true; } };
const saveVisible = on => { try { localStorage.setItem(storageKey, on ? 'on' : 'off'); } catch { /* 记不住也没关系 */ } };
const newest = (a, b) => b.year - a.year || b.month - a.month;

export function createFriendTraces(redraw) {
  let visible = readVisible();
  const colorOf = Object.fromEntries(friends.map(friend => [friend.name, friend.color ?? '#5a5b52']));
  const avatars = new Map(friends.filter(friend => friend.avatar).map(friend => {
    const image = new Image();
    image.onload = redraw;
    image.src = assetUrl(friend.avatar);
    return [friend.name, image];
  }));
  const routes = friendTrips.filter(trip => trip.places.length > 1 && trip.places.every(id => coords[id]))
    .map(trip => ({ friend: trip.friend, line: { type: 'LineString', coordinates: trip.places.map(id => coords[id]) } }));
  const visitors = new Map();
  for (const trip of friendTrips) for (const id of trip.places) {
    if (!coords[id]) continue;
    if (!visitors.has(id)) visitors.set(id, []);
    if (!visitors.get(id).includes(trip.friend)) visitors.get(id).push(trip.friend);
  }
  const latest = friends.map(friend => {
    const trip = friendTrips.filter(item => item.friend === friend.name).sort(newest)[0];
    return trip && { friend: friend.name, place: trip.places.at(-1) };
  }).filter(Boolean);

  return {
    get visible() { return visible; },
    setVisible(on) { visible = on; saveVisible(on); redraw(); },
    // Routes and dots sit under the stickers.
    paintTrails(ctx, path, project, scale, strength) {
      if (!visible || strength < .02) return;
      ctx.save();
      ctx.globalAlpha = strength;
      ctx.lineCap = ctx.lineJoin = 'round';
      for (const { friend, line } of routes) {
        ctx.beginPath();
        path(line);
        ctx.setLineDash([]);
        ctx.strokeStyle = 'rgba(255, 255, 252, .9)';
        ctx.lineWidth = 3.6 * scale;
        ctx.stroke();
        ctx.setLineDash([5 * scale, 4 * scale]);
        ctx.strokeStyle = colorOf[friend];
        ctx.lineWidth = 1.7 * scale;
        ctx.stroke();
      }
      ctx.setLineDash([]);
      for (const [id, names] of visitors) {
        const pin = project(coords[id]);
        if (!pin) continue;
        const [x, y, horizon] = pin;
        names.forEach((name, index) => {
          ctx.globalAlpha = strength * horizon;
          ctx.beginPath();
          ctx.arc(x + (index - (names.length - 1) / 2) * 7 * scale, y + 6 * scale, 3.3 * scale, 0, Math.PI * 2);
          ctx.fillStyle = colorOf[name];
          ctx.fill();
          ctx.lineWidth = 1.4 * scale;
          ctx.strokeStyle = '#ffffff';
          ctx.stroke();
        });
      }
      ctx.restore();
    },
    // Small avatar badges go on top so they are never hidden.
    paintBadges(ctx, project, scale, strength) {
      if (!visible || strength < .02) return;
      const crowd = new Map();
      ctx.save();
      for (const { friend, place } of latest) {
        const pin = project(coords[place]);
        const image = avatars.get(friend);
        if (!pin) continue;
        const [px, py, horizon] = pin;
        const slot = crowd.get(place) ?? 0;
        crowd.set(place, slot + 1);
        const r = 8 * scale, x = px + 15 * scale + slot * r * 1.7, y = py + 13 * scale;
        ctx.globalAlpha = strength * horizon;
        ctx.beginPath();
        ctx.arc(x, y, r + 2 * scale, 0, Math.PI * 2);
        ctx.fillStyle = colorOf[friend];
        ctx.shadowColor = 'rgba(40, 38, 30, .3)';
        ctx.shadowBlur = 4 * scale;
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = '#fffefa';
        ctx.fill();
        if (image?.naturalWidth) {
          ctx.save();
          ctx.clip();
          ctx.drawImage(image, x - r, y - r, r * 2, r * 2);
          ctx.restore();
        } else {
          ctx.fillStyle = '#35362c';
          ctx.font = `600 ${Math.max(8, 9 * scale)}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(Array.from(friend.trim()).at(-1) ?? '友', x, y + 0.5 * scale);
        }
      }
      ctx.restore();
    },
  };
}

// 右下角的开关按钮。
export function mountTraceToggle(container, traces) {
  const button = Object.assign(document.createElement('button'), { id: 'traces-toggle', type: 'button' });
  const dots = friends.map(friend => `<i style="background:${friend.color ?? '#5a5b52'}"></i>`).join('');
  button.innerHTML = `<span class="trace-dots" aria-hidden="true">${dots}</span>好友足迹`;
  const sync = () => button.setAttribute('aria-pressed', String(traces.visible));
  button.onclick = () => { traces.setVisible(!traces.visible); sync(); };
  sync();
  container.prepend(button);
  return { show() { if (!traces.visible) { traces.setVisible(true); sync(); } } };
}
