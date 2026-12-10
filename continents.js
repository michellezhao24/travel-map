// 大洲归属：只按坐标判定，不维护「国家 → 大洲」映射表。
//
// 为什么不用 region：data/destinations.json 里的 region 存的是国家名（法国、日本…），
// 而目录里有 436 个地点、357 个扩展城市，国家映射表会随数据增长失控（每加一个城市都要改表）。
// 坐标是每个地点本来就有的字段，用经纬度窗口判断既够用，也不会因为新增城市而失配。
//
// 窗口按数组顺序命中即返回，顺序本身携带了优先级：
//   南极洲 > 大洋洲 > 欧洲 > 非洲 > 亚洲 > 南美洲 > 北美洲
// 顺序不是随意排的，几个必须遵守的点：
//   - 非洲排在亚洲前面，否则开罗(31.24E)会被"经度≥26 的亚洲窗口"吃掉；
//   - 欧洲排在亚洲前面，且欧洲窗口被切成三块，用来处理土耳其与俄罗斯：
//       a) 经度 -25..26：欧洲本土（含希腊、冰岛）
//       b) 经度 26..32 且纬度≥40：伊斯坦布尔（博斯普鲁斯以西）、巴尔干东部、圣彼得堡
//       c) 经度 32..62 且纬度≥48：俄罗斯西部（乌拉尔山以西）
//     伊兹密尔(27.14E,38.42N)、安塔利亚(30.71E,36.9N)、卡帕多西亚(34.83E,38.64N)
//     都落在窗口之外，因此按亚洲处理——与"土耳其大部分领土在亚洲"的常识一致。
//   - 中美洲窗口（经度 -90..-77、纬度 7..18）从南美洲里挖出来归北美洲，
//     否则哥斯达黎加、巴拿马会被判成南美；
//   - 大洋洲第二个窗口（经度≥130、纬度 -12..12）是为帕劳这类密克罗尼西亚岛国留的；
//     巴厘岛(115.22E,-8.67)、科莫多(119.49E,-8.59) 因此在亚洲，不会被大洋洲吃掉。

export const CONTINENTS = [
  { id: 'asia', name: '亚洲', center: [95, 30] },
  { id: 'europe', name: '欧洲', center: [15, 50] },
  { id: 'africa', name: '非洲', center: [20, 5] },
  { id: 'north-america', name: '北美洲', center: [-100, 40] },
  { id: 'south-america', name: '南美洲', center: [-60, -15] },
  { id: 'oceania', name: '大洋洲', center: [135, -25] },
  { id: 'antarctica', name: '南极洲', center: [0, -80] },
];

const RULES = [
  {
    id: 'antarctica',
    test: ([lon, lat]) => lat <= -58,
  },
  {
    id: 'oceania',
    test: ([lon, lat]) =>
      (lon >= 110 && lat <= -10) ||                        // 澳洲/新西兰/斐济
      (lon >= 130 && lon <= 180 && lat > -12 && lat <= 12) || // 帕劳等密克罗尼西亚
      (lon >= -160 && lon <= -130 && lat > -25 && lat <= 0),  // 法属波利尼西亚（塔希提一带）
  },
  {
    id: 'europe',
    test: ([lon, lat]) =>
      (lon >= -25 && lon <= 20 && lat >= 36.95) || // 伊比利亚/西欧/意大利；36.95 切掉北非海岸
      (lon > 20 && lon <= 27 && lat >= 34) ||      // 希腊、爱琴海（圣托里尼 36.46N）
      (lon > 27 && lon <= 32 && lat >= 40) ||      // 伊斯坦布尔、巴尔干东部、圣彼得堡
      (lon > 32 && lon <= 62 && lat >= 48) ||      // 乌拉尔山以西的俄罗斯
      (lon > 14 && lon <= 15.5 && lat >= 35 && lat < 36.4), // 马耳他（比突尼斯更靠北的岛）
  },
  {
    id: 'africa',
    test: ([lon, lat]) => {
      if (lon >= 33 && lat >= 33) return false;  // 塞浦路斯、黎凡特归亚洲
      if (lat > 35.5 && lon > 26) return false;  // 土耳其南岸（安塔利亚 30.71E,36.9N）归亚洲
      if (lon >= 34 && lat >= 13) return false;  // 阿拉伯半岛归亚洲
      if (lon >= -20 && lon <= 52 && lat >= -37 && lat <= 37.5) return true;
      if (lon > 34 && lon <= 52 && lat > -37 && lat <= 12.5) return true; // 非洲之角
      if (lon > 52 && lon <= 62 && lat > -30 && lat <= 0) return true;    // 毛里求斯/塞舌尔
      return false;
    },
  },
  {
    id: 'asia',
    test: ([lon, lat]) => lon >= 26 && lon <= 180 && lat >= -12 && lat <= 80,
  },
  {
    id: 'south-america',
    test: ([lon, lat]) => {
      if (lon > -34 || lon < -112 || lat > 13) return false;
      if (lon >= -90 && lon <= -77 && lat >= 7 && lat <= 18) return false; // 中美洲归北美洲
      return true;
    },
  },
  {
    id: 'north-america',
    test: ([lon, lat]) => lon <= -50 && lat >= 5,
  },
];

/** 返回大洲 id；判不出来返回 null（check-data 会因为 null 报错）。 */
export function continentOf(coords) {
  if (!Array.isArray(coords) || coords.length !== 2) return null;
  const [lon, lat] = coords;
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;
  for (const rule of RULES) if (rule.test([lon, lat])) return rule.id;
  return null;
}

export function continentName(id) {
  return CONTINENTS.find(continent => continent.id === id)?.name ?? '';
}

const emptyStats = () => ({ trips: 0, places: 0, regions: 0, photos: 0 });

/**
 * 每个大洲的四个数字，口径与「回忆 → 我的旅行」那行统计一致：
 * 趟旅行 / 个地点 / 个国家和地区 / 张照片。
 * 需要 catalog 是因为 trips 里只存地点 id，坐标要从地点目录取。
 * 一趟旅行跨两个大洲时两个大洲各记一次，所以各洲之和不等于总数——这是有意的：
 * 筛选回答的是"这个洲我去了多少"，不是"把总量按大洲分摊"。
 */
export function continentStats(trips, journal, catalog) {
  const byId = new Map(catalog.map(place => [place.id, place]));
  const regionOf = placeId => byId.get(placeId)?.region ?? byId.get(placeId)?.name ?? '';
  const continentOfPlace = placeId => {
    const place = byId.get(placeId);
    return place ? continentOf(place.coords) : null;
  };

  const stats = { all: emptyStats() };
  for (const continent of CONTINENTS) stats[continent.id] = emptyStats();

  const regionsByContinent = new Map();
  const countedPlaces = new Set();

  for (const trip of trips) {
    stats.all.trips += 1;
    const hit = new Set();
    for (const placeId of trip.places ?? []) {
      const continent = continentOfPlace(placeId);
      if (!continent) continue;
      hit.add(continent);
      if (countedPlaces.has(placeId)) continue;
      countedPlaces.add(placeId);
      stats[continent].places += 1;
      const regions = regionsByContinent.get(continent) ?? new Set();
      regions.add(regionOf(placeId));
      regionsByContinent.set(continent, regions);
    }
    for (const continent of hit) stats[continent].trips += 1;
  }

  for (const placeId of countedPlaces) stats.all.places += 1;
  stats.all.regions = new Set([...countedPlaces].map(regionOf)).size;
  for (const [continent, regions] of regionsByContinent) stats[continent].regions = regions.size;

  for (const [key, entry] of Object.entries(journal ?? {})) {
    const split = key.indexOf('--');
    if (split < 1) continue;
    const continent = continentOfPlace(key.slice(split + 2));
    if (!continent || !stats[continent]) continue;
    const count = (entry.photos ?? []).length;
    stats[continent].photos += count;
    stats.all.photos += count;
  }

  return stats;
}
