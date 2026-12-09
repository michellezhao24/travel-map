// 年度挚爱与轻量纯文本名片的共享校验与解析模块（前端、本机服务、check-data 共用）。

export const MAX_FAVORITES_PER_YEAR = 3;
export const MAX_FAVORITES_TOTAL = 30;
export const MAX_REASON_LEN = 50;
export const MAX_NICKNAME_LEN = 20;
export const MAX_PERSONA_LEN = 60;
export const CARD_HEADER = '【旅行地图·年度挚爱】v1';

export const FRIEND_PALETTE = [
  '#3d78a8', '#d2553f', '#c39213', '#7b52ab',
  '#4f8a6e', '#c06b3e', '#5878a3', '#a65378',
];

const UID_RE = /^[a-z0-9]{4,16}$/;
const INVISIBLE_RE = /[\u200B-\u200D\uFEFF]/g;

export function charLength(text) {
  return Array.from(String(text ?? '')).length;
}

export function cleanReason(text) {
  return String(text ?? '')
    .replace(INVISIBLE_RE, '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[|｜]/g, '／')
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanName(text) {
  return String(text ?? '')
    .replace(INVISIBLE_RE, '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim();
}

export function colorForId(seed) {
  const str = String(seed ?? 'friend');
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return FRIEND_PALETTE[Math.abs(hash) % FRIEND_PALETTE.length];
}

export function generateUid() {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function matchCatalogPlace(pick, catalog) {
  if (!pick || !Array.isArray(catalog)) return null;
  const targetName = cleanName(pick.name).toLowerCase();
  if (targetName) {
    const byName = catalog.find(place =>
      place.name.toLowerCase() === targetName ||
      (place.region && `${place.region}·${place.name}`.toLowerCase() === targetName) ||
      (place.aliases ?? []).some(a => a.toLowerCase() === targetName));
    if (byName) return byName;
  }
  if (Array.isArray(pick.coords) && pick.coords.length === 2 && pick.coords.every(Number.isFinite)) {
    let best = null;
    let bestDist = 0.3;
    for (const place of catalog) {
      if (!place.coords) continue;
      const d = Math.hypot(place.coords[0] - pick.coords[0], place.coords[1] - pick.coords[1]);
      if (d < bestDist) {
        bestDist = d;
        best = place;
      }
    }
    return best;
  }
  return null;
}

export function validatePickEntry(raw) {
  if (!raw || typeof raw !== 'object') throw Error('名片数据格式不正确');
  const uid = String(raw.uid ?? '').trim().toLowerCase();
  if (!UID_RE.test(uid)) throw Error('名片 ID 无效（需为 4~16 位小写字母或数字）');
  const name = cleanName(raw.name);
  if (!name || charLength(name) > MAX_NICKNAME_LEN) throw Error(`昵称需为 1~${MAX_NICKNAME_LEN} 字`);
  const persona = cleanName(raw.persona ?? '');
  if (charLength(persona) > MAX_PERSONA_LEN) throw Error(`旅行人格最多 ${MAX_PERSONA_LEN} 字`);
  const linkedFriend = cleanName(raw.linkedFriend ?? '');
  if (charLength(linkedFriend) > MAX_NICKNAME_LEN) throw Error('关联好友昵称过长');
  if (!Array.isArray(raw.picks)) throw Error('挚爱列表须为数组');
  if (raw.picks.length > MAX_FAVORITES_TOTAL) throw Error(`单份名片最多包含 ${MAX_FAVORITES_TOTAL} 条年度挚爱`);

  const byYear = new Map();
  const picks = [];
  for (const item of raw.picks) {
    if (!item || typeof item !== 'object') throw Error('挚爱条目格式错误');
    const year = item.year;
    if (typeof year !== 'number' || !Number.isInteger(year) || year < 1950 || year > 2100) throw Error('挚爱年份无效');
    const placeName = cleanName(item.name);
    if (!placeName || charLength(placeName) > 40) throw Error('地点名称无效');
    const coords = Array.isArray(item.coords) ? item.coords : null;
    if (!coords || coords.length !== 2 || !coords.every(v => typeof v === 'number' && Number.isFinite(v)) ||
        Math.abs(coords[0]) > 180 || Math.abs(coords[1]) > 90) {
      throw Error(`地点「${placeName}」经纬度无效`);
    }
    const reason = cleanReason(item.reason ?? '');
    if (charLength(reason) > MAX_REASON_LEN) throw Error(`「${placeName}」推荐理由超过 ${MAX_REASON_LEN} 字`);

    const yearSet = byYear.get(year) ?? new Set();
    const dedupKey = `${placeName.toLowerCase()}@${coords[0].toFixed(2)},${coords[1].toFixed(2)}`;
    if (yearSet.has(dedupKey)) continue;
    yearSet.add(dedupKey);
    if (yearSet.size > MAX_FAVORITES_PER_YEAR) {
      throw Error(`${year} 年最多只能包含 ${MAX_FAVORITES_PER_YEAR} 个年度挚爱`);
    }
    byYear.set(year, yearSet);
    picks.push({
      year,
      name: placeName,
      coords: [Math.round(coords[0] * 100) / 100, Math.round(coords[1] * 100) / 100],
      ...(reason ? { reason } : {}),
    });
  }
  picks.sort((a, b) => b.year - a.year || a.name.localeCompare(b.name, 'zh-CN'));
  return {
    uid,
    name,
    color: colorForId(uid),
    ...(persona ? { persona } : {}),
    ...(linkedFriend ? { linkedFriend } : {}),
    picks,
  };
}

export function validateFriendPicksList(list) {
  if (!Array.isArray(list)) throw Error('friend-picks.json 须为数组');
  const seen = new Set();
  const normalized = [];
  for (const item of list) {
    const clean = validatePickEntry(item);
    if (seen.has(clean.uid)) throw Error(`好友名片 ID 重复：${clean.uid}`);
    seen.add(clean.uid);
    normalized.push(clean);
  }
  return normalized;
}

export function formatFavoritesCard({ uid, name, persona, picks }) {
  const safeUid = String(uid ?? '').trim().toLowerCase() || generateUid();
  const safeName = cleanName(name) || '旅行者';
  const safePersona = cleanName(persona ?? '');
  const lines = [
    CARD_HEADER,
    `昵称：${safeName}　ID：${safeUid}`,
  ];
  if (safePersona) lines.push(`人格：${safePersona}`);

  const grouped = new Map();
  for (const pick of [...(picks ?? [])].sort((a, b) => b.year - a.year)) {
    const arr = grouped.get(pick.year) ?? [];
    if (arr.length < MAX_FAVORITES_PER_YEAR) arr.push(pick);
    grouped.set(pick.year, arr);
  }
  for (const [year, items] of [...grouped.entries()].sort((a, b) => b[0] - a[0])) {
    lines.push(String(year));
    items.forEach((item, index) => {
      // Text format uses human-readable lat,lon; internal coords are GeoJSON [lon, lat].
      const lat = Number(item.coords[1]).toFixed(2);
      const lon = Number(item.coords[0]).toFixed(2);
      const reason = cleanReason(item.reason ?? '');
      lines.push(`${index + 1}. ${cleanName(item.name)}｜${lat},${lon}${reason ? '｜' + reason : ''}`);
    });
  }
  return lines.join('\n');
}

export function parseFavoritesCard(rawText) {
  const cleaned = String(rawText ?? '')
    .replace(INVISIBLE_RE, '')
    .replace(/\r\n?/g, '\n')
    .trim();
  if (!cleaned) return { ok: false, error: '请粘贴好友发来的挚爱名片文本' };

  const lines = cleaned.split('\n').map(line => line.trim()).filter(Boolean);
  let name = '';
  let uid = '';
  let persona = '';
  let currentYear = null;
  const picks = [];
  const warnings = [];

  for (const line of lines) {
    if (/^【旅行地图[·•\s]*年度挚爱】/.test(line)) continue;

    // Header line: 昵称：小满　ID：k3f9a2 (or split across lines)
    if (/^昵称\s*[:：]/.test(line)) {
      const m = /^昵称\s*[:：]\s*(.+?)(?:[\s　]+ID\s*[:：]\s*(\S+))?$/i.exec(line);
      if (m) {
        name = cleanName(m[1]);
        if (m[2]) uid = m[2].trim().toLowerCase();
      }
      continue;
    }
    if (/^ID\s*[:：]/i.test(line)) {
      uid = line.replace(/^ID\s*[:：]\s*/i, '').trim().toLowerCase();
      continue;
    }
    if (/^(?:旅行)?人格\s*[:：]/.test(line)) {
      persona = cleanName(line.replace(/^(?:旅行)?人格\s*[:：]\s*/, ''));
      continue;
    }

    // Year heading: 2025 / 2025年 / --- 2025 ---
    const yearMatch = /^(?:[-—\s]*)(\d{4})\s*年?(?:[-—\s]*)$/.exec(line);
    if (yearMatch) {
      currentYear = Number(yearMatch[1]);
      continue;
    }

    // Item line: 1. 河内｜21.03,105.85｜理由  (accepts full/half width | and ,)
    const itemBody = line.replace(/^(?:\d+\s*[.、．)]\s*|[♥❤♡•·-]\s*)/, '');
    const parts = itemBody.split(/[|｜]/).map(s => s.trim());
    if (parts.length >= 2) {
      if (!currentYear) return { ok: false, error: `地点「${parts[0]}」前缺少四位数年份` };
      const coordMatch = /^(-?\d+(?:\.\d+)?)\s*[,，]\s*(-?\d+(?:\.\d+)?)$/.exec(parts[1]);
      if (!coordMatch) return { ok: false, error: `地点「${parts[0]}」的坐标格式无法识别（应为 纬度,经度）` };
      const lat = Number(coordMatch[1]);
      const lon = Number(coordMatch[2]);
      const reason = parts.slice(2).join('／').trim();
      picks.push({
        year: currentYear,
        name: parts[0],
        coords: [lon, lat],
        reason,
      });
    } else {
      warnings.push(line);
    }
  }

  if (!name) return { ok: false, error: '未识别到「昵称：...」' };
  if (!uid) return { ok: false, error: '未识别到「ID：...」' };
  if (!picks.length) return { ok: false, error: '名片里还没有可识别的年度挚爱地点' };

  try {
    const entry = validatePickEntry({ uid, name, persona, picks });
    return { ok: true, entry, warnings };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

export function collectOwnerFavorites(journal, trips, catalog) {
  const tripById = new Map((trips ?? []).map(t => [t.id, t]));
  const placeById = new Map((catalog ?? []).map(p => [p.id, p]));
  const seen = new Set();
  const picks = [];

  for (const [key, entry] of Object.entries(journal ?? {})) {
    if (!entry?.love) continue;
    const split = key.indexOf('--');
    if (split < 1) continue;
    const tripId = key.slice(0, split);
    const placeId = key.slice(split + 2);
    const trip = tripById.get(tripId);
    const place = placeById.get(placeId);
    if (!trip || !place) continue;
    const dedup = `${trip.year}::${placeId}`;
    if (seen.has(dedup)) continue;
    seen.add(dedup);
    picks.push({
      key,
      tripId,
      placeId,
      year: trip.year,
      name: place.name,
      region: place.region,
      coords: place.coords,
      reason: cleanReason(entry.love.text ?? ''),
    });
  }
  picks.sort((a, b) => b.year - a.year || a.name.localeCompare(b.name, 'zh-CN'));
  return picks;
}
