import assert from 'node:assert/strict';
import {stat,readFile} from 'node:fs/promises';
import {resolve,relative,isAbsolute} from 'node:path';
import catalog from '../data/destinations.json' with {type:'json'};
import records from '../data/trips.json' with {type:'json'};
import friends from '../data/friends.json' with {type:'json'};
import friendPicks from '../data/friend-picks.json' with {type:'json'};
import {albums} from '../places.js';
import {readPublishedLayout} from '../layout-data.js';
import layout from '../home-layout.json' with {type:'json'};
import {MAX_FAVORITES_PER_YEAR,MAX_REASON_LEN,charLength,validateFriendPicksList} from '../favorites-shared.js';
import {continentOf,CONTINENTS} from '../continents.js';

const root=resolve(import.meta.dirname,'../public');
const slug=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
function unique(list,what){
  assert.equal(new Set(list).size,list.length,what+'重复');
}
async function checkArt(file){
  assert.equal(typeof file,'string','素材须填写相对 public 的文件名');
  const path=resolve(root,file),rel=relative(root,path);
  assert(rel && !rel.startsWith('..') && !isAbsolute(file),'素材路径超出 public');
  assert((await stat(path)).isFile(),'缺少素材 '+file);
}
unique(catalog.map(p=>p.id),'地点 ID');
unique(records.map(t=>t.id),'旅行 ID');
const corePlaces = catalog.filter(p=>p.tier!=='extra');
const extraPlaces = catalog.filter(p=>p.tier==='extra');
for(const p of catalog){
  assert(slug.test(p.id) && p.name && p.region,'地点缺少标识或名称');
  assert(p.coords?.length===2 && p.coords.every(Number.isFinite) &&
    Math.abs(p.coords[0])<=180 && Math.abs(p.coords[1])<=90,'经纬度无效 '+p.id);
  assert(Array.isArray(p.items),'需要贴纸列表 '+p.id);
  if(p.tier!==undefined)assert.equal(p.tier,'extra','未知地点层级 '+p.id);
  if(p.aliases!==undefined){
    assert(Array.isArray(p.aliases) && p.aliases.every(a=>typeof a==='string' && a.trim()),'别名无效 '+p.id);
  }
  unique(p.items.map(i=>i.id ?? i.art.split('/').pop().split('.')[0]),'地点内贴纸 ID '+p.id);
  for(const item of p.items){assert(item.name);await checkArt(item.art);}
}
for(const extra of extraPlaces){
  for(const core of corePlaces){
    const d=Math.hypot(extra.coords[0]-core.coords[0],extra.coords[1]-core.coords[1]);
    if(d<0.35)console.warn(`[提示] 扩展城市 ${extra.name}(${extra.id}) 距离常驻预设 ${core.name}(${core.id}) 较近 (${d.toFixed(2)}°)`);
  }
}
// 大洲归属（continents.js）：每个地点都必须能判定出大洲，判不出来说明坐标或窗口有问题。
for(const place of catalog){
  assert(continentOf(place.coords),`无法判定大洲归属 ${place.id} ${JSON.stringify(place.coords)}`);
}
// 这些坐标的归属是有意的设计决定，不是巧合；改 continents.js 的窗口前先确认它们仍然成立。
const continentProbes=[
  ['伊斯坦布尔（博斯普鲁斯以西）',[28.98,41.01],'europe'],
  ['伊兹密尔（安纳托利亚）',[27.14,38.42],'asia'],
  ['安塔利亚（土耳其南岸）',[30.71,36.9],'asia'],
  ['格雷梅（卡帕多西亚）',[34.83,38.64],'asia'],
  ['圣托里尼',[25.38,36.46],'europe'],
  ['瓦莱塔（马耳他）',[14.51,35.9],'europe'],
  ['突尼斯',[10.18,36.81],'africa'],
  ['开罗',[31.24,30.04],'africa'],
  ['特拉维夫',[34.78,32.09],'asia'],
  ['第比利斯',[44.83,41.72],'asia'],
  ['阿拉木图',[76.89,43.24],'asia'],
  ['雅库茨克',[129.73,62.03],'asia'],
  ['莫斯科',[37.62,55.76],'europe'],
  ['圣彼得堡',[30.34,59.93],'europe'],
  ['巴厘岛',[115.22,-8.67],'asia'],
  ['帕劳水母湖',[134.38,7.16],'oceania'],
  ['斐济',[178.06,-17.71],'oceania'],
  ['夏威夷',[-155.92,19.52],'north-america'],
  ['复活节岛',[-109.28,-27.13],'south-america'],
  ['哥斯达黎加',[-84.7,10.46],'north-america'],
  ['卡塔赫纳（哥伦比亚）',[-75.48,10.39],'south-america'],
  ['路易港（毛里求斯）',[57.5,-20.16],'africa'],
];
for(const [name,coords,want] of continentProbes){
  const got=continentOf(coords);
  assert.equal(got,want,`大洲边界回归：${name} 应为 ${want}，实际 ${got}`);
}
for(const t of records){
  assert(slug.test(t.id) && Number.isInteger(t.year) && t.year>=1 && Number.isInteger(t.month) &&
    t.month>=1 && t.month<=12 && t.places?.length,'旅行日期或地点无效 '+t.id);
  unique(t.places,'同一趟内的地点');
  for(const id of t.places)assert(catalog.some(p=>p.id===id),'未知地点 '+id);
  if(t.icon)await checkArt(t.icon);
  if(t.friends){assert(t.friends.every(n=>typeof n==='string' && n.trim()));unique(t.friends,'同行昵称');}
}
assert(Array.isArray(friends),'friends.json 须为数组');
unique(friends.map(f=>f.name),'好友昵称');
for(const f of friends){
  assert(typeof f.name==='string' && f.name.trim(),'好友缺少昵称');
  if(f.avatar)await checkArt(f.avatar);
}
validateFriendPicksList(friendPicks);
readPublishedLayout(layout);
const journal=JSON.parse(await readFile(resolve(root,'travel-journal/index.json'),'utf8'));
const loveByYear=new Map();
for(const [key,entry] of Object.entries(journal)){
  assert(Object.hasOwn(albums,key),'相册找不到对应的旅行地点 '+key);
  for(const photo of entry.photos){
    await checkArt(photo.file);
    if(photo.preview)await checkArt(photo.preview);
  }
  for(const person of entry.people)if(person.avatar)await checkArt(person.avatar);
  if(entry.love){
    assert(typeof entry.love==='object' && typeof (entry.love.text ?? '')==='string','年度挚爱格式无效 '+key);
    assert(charLength(entry.love.text ?? '')<=MAX_REASON_LEN,`年度挚爱理由超过 ${MAX_REASON_LEN} 字 `+key);
    const year=albums[key].year;
    const placeId=key.slice(key.indexOf('--')+2);
    const set=loveByYear.get(year) ?? new Set();
    set.add(placeId);
    assert(set.size<=MAX_FAVORITES_PER_YEAR,`${year} 年年度挚爱超过 ${MAX_FAVORITES_PER_YEAR} 个`);
    loveByYear.set(year,set);
  }
}
console.log(`通过：${corePlaces.length} 个常驻地点 + ${extraPlaces.length} 个扩展城市，${records.length} 趟旅行，${Object.keys(journal).length} 份相册记录，${friendPicks.length} 份好友名片`);
console.log('大洲：'+CONTINENTS.map(c=>`${c.name} ${catalog.filter(place=>continentOf(place.coords)===c.id).length}`).join(' / '));
