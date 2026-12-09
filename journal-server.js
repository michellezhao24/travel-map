import { randomUUID, createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { editAlbum } from './journal-actions.js';
import {
  MAX_FAVORITES_PER_YEAR, MAX_REASON_LEN, charLength, cleanReason,
  validatePickEntry,
} from './favorites-shared.js';

function invalidImage(message) { throw Object.assign(new Error(message),{status:400}); }

async function writePreview(input, file) {
  await sharp(input).resize({width:768,height:768,fit:'inside',withoutEnlargement:true})
    .webp({quality:76}).toFile(file);
}

async function saveManifest(manifest, journal) {
  // Also used for data/trips.json: write a temp file, then rename, so readers never see half a file.
  const temp = manifest+'.'+randomUUID()+'.tmp';
  try {
    await writeFile(temp,JSON.stringify(journal,null,2)+'\n');
    await rename(temp,manifest);
  } finally {
    await rm(temp,{force:true}).catch(()=>{});
  }
}

export function journalPlugin() {
  return {name:'local-travel-journal',async configureServer(server) {
    const root = join(server.config.publicDir,'travel-journal');
    const manifest = join(root,'index.json');
    const tripsFile = join(server.config.root,'data/trips.json');
    const pendingFile = join(server.config.root,'data/.pending-trip.json');
    const catalogFile = join(server.config.root,'data/destinations.json');
    const friendsFile = join(server.config.root,'data/friends.json');
    const friendPicksFile = join(server.config.root,'data/friend-picks.json');
    const readJson = async file => JSON.parse(await readFile(file,'utf8'));
    const readPending = () => readJson(pendingFile).catch(() => null);
    // Read trips (and any staged pending trip) from disk on every request, so uploads work before commit.
    async function knownAlbum(key) {
      const split = key.indexOf('--');
      if (split<1) return false;
      const trip = key.slice(0,split), place = key.slice(split+2);
      if ((await readJson(tripsFile)).some(record=>record.id===trip && record.places.includes(place))) return true;
      const pending = await readPending();
      return Boolean(pending && pending.id===trip && Array.isArray(pending.places) && pending.places.includes(place));
    }
    async function cleanupPending() {
      const pending = await readPending();
      if (!pending?.id) return;
      const trips = await readJson(tripsFile).catch(()=>[]);
      // Only remove albums if this pending trip was never committed.
      if (!trips.some(trip=>trip.id===pending.id)) {
        const journal = await readJson(manifest).catch(()=>null);
        let changed = false;
        if (journal) {
          for (const key of Object.keys(journal)) {
            if (!key.startsWith(pending.id+'--')) continue;
            delete journal[key];
            changed = true;
            await rm(join(root,key),{recursive:true,force:true}).catch(()=>{});
          }
          if (changed) await saveManifest(manifest,journal);
        }
      }
      await rm(pendingFile,{force:true}).catch(()=>{});
    }
    // 启动时自动清理上次中断留下的孤儿暂存旅行，防止混入提交或导出。
    await cleanupPending();
    // Upgrade previously uploaded photos before accepting edits to the journal.
    const journal = JSON.parse(await readFile(manifest,'utf8'));
    let upgraded = false;
    for (const [place,entry] of Object.entries(journal)) {
      for (const photo of entry.photos ?? []) {
        if (photo.preview || !/^[\w-]+$/.test(place)) continue;
        const filename = photo.file?.split('/').pop();
        if (!/^[a-f\d-]{36}\.webp$/.test(filename) || photo.file !== 'travel-journal/'+place+'/'+filename) continue;
        const preview = filename.replace('.webp','-preview.webp');
        try {
          await writePreview(join(root,place,filename),join(root,place,preview));
          photo.preview = 'travel-journal/'+place+'/'+preview;
          upgraded = true;
        } catch (error) { server.config.logger.warn('相册预览生成失败 '+filename+' '+error.message); }
      }
    }
    if (upgraded) await saveManifest(manifest,journal);
    // This directory is excluded from Vite's watcher to keep open albums on screen.
    // Serve generated images from disk even when they were added after Vite started.
    server.middlewares.use(server.config.base+'travel-journal',async(req,res,next)=>{
      if(req.method!=='GET' && req.method!=='HEAD')return next();
      const path=(req.url ?? '').split('?')[0];
      if(path==='/index.json'){
        try{
          const json=await readFile(manifest);
          res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
          res.end(req.method==='HEAD'?undefined:json);
        }catch(error){next(error);}
        return;
      }
      if(!path.endsWith('.webp'))return next();
      const match=/^\/([\w-]+)\/([a-f\d-]{36}(?:-preview)?\.webp)$/.exec(path);
      if(!match || !await knownAlbum(match[1])){res.writeHead(404);res.end();return;}
      try{
        const image=await readFile(join(root,match[1],match[2]));
        res.writeHead(200,{'Content-Type':'image/webp','Content-Length':image.length,'Cache-Control':'private, max-age=31536000, immutable'});
        res.end(req.method==='HEAD'?undefined:image);
      }catch(error){
        if(error.code!=='ENOENT')return next(error);
        res.writeHead(404);res.end();
      }
    });
    // Edits use an HTTP response to update their own bubble. Asset writes must not reload other open bubbles.
    let queue = Promise.resolve();
    async function save(place,form) {
      const journal = JSON.parse(await readFile(manifest,'utf8'));
      const entry = journal[place] ??= {people:[],photos:[],comments:[],hidden:[]};
      const action=form.get('action');
      const id=randomUUID();
      const created = [];
      const obsolete = [];
      async function imageAsset(file,edge) {
        if (!file?.size || typeof file.arrayBuffer !== 'function') invalidImage('请选择图片');
        let img;
        try {
          img = await sharp(Buffer.from(await file.arrayBuffer()),{limitInputPixels:100_000_000})
            .autoOrient().resize({width:edge,height:edge,fit:'inside',withoutEnlargement:true})
            .webp({quality:88}).toBuffer({resolveWithObject:true});
        } catch {invalidImage('这张图片无法读取，请选择 JPG、PNG 或 WebP');}
        await mkdir(join(root,place),{recursive:true});
        const filename = join(root,place,id+'.webp');
        created.push(filename);
        await writeFile(filename,img.data);
        const asset = {file:'travel-journal/'+place+'/'+id+'.webp',width:img.info.width,height:img.info.height};
        if (action==='photo' || action==='legacy') {
          const preview = id+'-preview.webp';
          created.push(join(root,place,preview));
          await writePreview(img.data,join(root,place,preview));
          asset.preview = 'travel-journal/'+place+'/'+preview;
        }
        return asset;
      }
      try {
        await editAlbum(place,entry,form,{
          id,imageAsset,
          legacyId:async(file,oldId)=>'legacy-'+createHash('sha256').update(Buffer.from(await file.arrayBuffer())).update(oldId).digest('hex'),
          removeAsset:file=>obsolete.push(join(root,place,file.split('/').pop())),
        });
        await saveManifest(manifest,journal);
      } catch (error) {
        for (const file of created) await rm(file,{force:true}).catch(()=>{});
        throw error;
      }
      for (const file of obsolete) await rm(file,{force:true}).catch(error=>server.config.logger.warn(error.message));
      return entry;
    }
    server.middlewares.use('/api/travel-journal',async(req,res)=>{
      const respond=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
      try {
        if (req.method!=='POST') return respond(405,{error:'请使用相册编辑按钮'});
        const origin = new URL(req.headers.origin ?? 'about:blank');
        if (!['localhost','127.0.0.1','[::1]'].includes(origin.hostname) || origin.host!==req.headers.host) return respond(403,{error:'请从本机项目打开'});
        const place = (req.url ?? '').slice(1);
        if (!await knownAlbum(place)) return respond(404,{error:'未知地点'});
        const chunks=[];let size=0;
        for await (const chunk of req) {
          size+=chunk.length;
          if (size>80*1024*1024) return respond(413,{error:'单张图片请小于 80 MB'});
          chunks.push(chunk);
        }
        const form = await new Response(Buffer.concat(chunks),{headers:{'Content-Type':req.headers['content-type'] ?? ''}}).formData();
        const result=queue.then(()=>save(place,form));
        queue=result.catch(()=>{});
        respond(200,await result);
      } catch (error) { respond(error.status ?? 500,{error:error.status ? error.message : '项目写入失败，请检查文件与磁盘空间'}); }
    });

    // 记录旅行：支持直接保存，或 stage → 逐张上传照片 → commit（避免写 trips.json 触发刷新打断上传）。
    async function validateTripInput(data) {
      const year = Number(data.year), month = Number(data.month);
      if (!Number.isInteger(year) || year<1950 || year>2100) invalidImage('请填写正确的年份');
      if (!Number.isInteger(month) || month<1 || month>12) invalidImage('请选择月份');
      let day;
      if (data.day !== undefined && data.day !== null && String(data.day).trim() !== '') {
        day = Number(data.day);
        const maxDay = new Date(year, month, 0).getDate();
        if (!Number.isInteger(day) || day < 1 || day > maxDay) invalidImage(`请填写正确的日期（1~${maxDay} 日）`);
      }
      const catalog = await readJson(catalogFile);
      const ids = new Set(catalog.map(place=>place.id));
      const stops = Array.isArray(data.places) ? [...new Set(data.places.map(String))] : [];
      if (!stops.length) invalidImage('请至少选一个地点');
      if (stops.length>20 || stops.some(id=>!ids.has(id))) invalidImage('地点已变化，请刷新页面');
      const roster = await readJson(friendsFile).catch(()=>[]);
      const picked = Array.isArray(data.friends) ? [...new Set(data.friends.map(String))] : [];
      if (picked.some(name=>!roster.some(friend=>friend.name===name))) invalidImage('好友名单已变化，请刷新页面');
      const me = String(data.me ?? '').trim().slice(0,20);
      if (picked.includes(me)) invalidImage('你的昵称和好友重名了，换一个吧');
      return { year, month, day, stops, roster, picked, me };
    }
    function seedStationPeople(journal, id, stops, me, picked, roster) {
      for (const place of stops) {
        const entry = journal[id+'--'+place] ??= {people:[],photos:[],comments:[],hidden:[]};
        if (me && !entry.people.some(p=>p.name===me)) entry.people.push({id:randomUUID(),name:me,avatar:''});
        for (const name of picked) {
          if (entry.people.some(p=>p.name===name)) continue;
          const friend = roster.find(item=>item.name===name);
          entry.people.push({id:randomUUID(),name,avatar:friend.avatar ?? '',...(friend.persona ? {persona:friend.persona} : {})});
        }
      }
    }
    async function addTrip(data) {
      await cleanupPending();
      const { year, month, day, stops, roster, picked, me } = await validateTripInput(data);
      const trips = await readJson(tripsFile);
      let id;
      do id = 'trip-'+year+'-'+String(month).padStart(2,'0')+'-'+randomUUID().slice(0,4);
      while (trips.some(trip=>trip.id===id));
      const journal = await readJson(manifest);
      seedStationPeople(journal, id, stops, me, picked, roster);
      // Albums first: the trips file change makes the page reload.
      await saveManifest(manifest,journal);
      const trip = {id,year,month,...(day ? {day} : {}),places:stops};
      await saveManifest(tripsFile,[...trips,trip]);
      return trip;
    }
    async function stageTrip(data) {
      await cleanupPending();
      const { year, month, day, stops, roster, picked, me } = await validateTripInput(data);
      const trips = await readJson(tripsFile);
      let id;
      do id = 'trip-'+year+'-'+String(month).padStart(2,'0')+'-'+randomUUID().slice(0,4);
      while (trips.some(trip=>trip.id===id));
      const journal = await readJson(manifest);
      seedStationPeople(journal, id, stops, me, picked, roster);
      await saveManifest(manifest,journal);
      const pending = { id, year, month, ...(day ? {day} : {}), places:stops, friends:picked, me, createdAt:new Date().toISOString() };
      await saveManifest(pendingFile,pending);
      return { id, year, month, ...(day ? {day} : {}), places:stops };
    }
    async function commitTrip(data) {
      const pending = await readPending();
      const id = String(data.id ?? '');
      if (!pending || pending.id !== id) invalidImage('暂存的旅行已过期，请重新保存');
      const trips = await readJson(tripsFile);
      const trip = { id:pending.id, year:pending.year, month:pending.month, ...(pending.day ? {day:pending.day} : {}), places:pending.places };
      if (!trips.some(item=>item.id===id)) await saveManifest(tripsFile,[...trips,trip]);
      await rm(pendingFile,{force:true}).catch(()=>{});
      return trip;
    }
    async function deleteTrip(data) {
      const trips = await readJson(tripsFile);
      const rest = trips.filter(trip=>trip.id!==String(data.id));
      if (rest.length===trips.length) invalidImage('这趟旅行已经删除了');
      // 相册移到 deleted-trips.json 存档，照片文件留在原处，需要时可以找回。
      const journal = await readJson(manifest);
      const archived = {};
      for (const key of Object.keys(journal)) {
        if (!key.startsWith(String(data.id)+'--')) continue;
        const entry = journal[key];
        if ((entry.photos ?? []).length || (entry.comments ?? []).length || entry.love) archived[key] = entry;
        delete journal[key];
      }
      if (Object.keys(archived).length) {
        const archiveFile = join(root,'deleted-trips.json');
        const archive = await readJson(archiveFile).catch(()=>({}));
        archive[String(data.id)] = {trip:trips.find(trip=>trip.id===String(data.id)),albums:archived,deletedAt:new Date().toISOString()};
        await saveManifest(archiveFile,archive);
      }
      await saveManifest(manifest,journal);
      await saveManifest(tripsFile,rest);
      return {id:String(data.id)};
    }
    server.middlewares.use('/api/trips',async(req,res)=>{
      const respond=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
      try {
        if (req.method!=='POST') return respond(405,{error:'请使用记录旅行按钮'});
        let origin;
        try { origin = new URL(req.headers.origin ?? ''); } catch { return respond(403,{error:'请从本机项目打开'}); }
        if (!['localhost','127.0.0.1','[::1]'].includes(origin.hostname) || origin.host!==req.headers.host) return respond(403,{error:'请从本机项目打开'});
        const chunks=[];let size=0;
        for await (const chunk of req) {
          size+=chunk.length;
          if (size>64*1024) return respond(413,{error:'内容过大'});
          chunks.push(chunk);
        }
        let data;
        try { data=JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return respond(400,{error:'内容无法读取'}); }
        const task = data.action==='delete' ? ()=>deleteTrip(data) :
          data.action==='stage' ? ()=>stageTrip(data) :
          data.action==='commit' ? ()=>commitTrip(data) :
          data.action==='abort' ? async()=>{ await cleanupPending(); return {ok:true}; } :
          ()=>addTrip(data);
        const result=queue.then(task);
        queue=result.catch(()=>{});
        respond(200,await result);
      } catch (error) { respond(error.status ?? 500,{error:error.status ? error.message : '项目写入失败，请检查文件与磁盘空间'}); }
    });

    // 年度挚爱（主人本机专用）：原子校验每年 ≤ 3 个，支持一键替换旧挚爱。
    async function saveLove(data) {
      const key = String(data.key ?? '');
      const split = key.indexOf('--');
      if (split < 1) invalidImage('无效的旅行站点');
      const tripId = key.slice(0, split), placeId = key.slice(split + 2);
      const trips = await readJson(tripsFile);
      const trip = trips.find(t => t.id === tripId && t.places.includes(placeId));
      if (!trip) invalidImage('找不到对应的旅行地点');
      const year = trip.year;
      const tripYearById = new Map(trips.map(t => [t.id, t.year]));
      const journal = await readJson(manifest);

      if (data.remove) {
        if (journal[key]?.love) {
          delete journal[key].love;
          await saveManifest(manifest, journal);
        }
        return { ok: true, key, entry: journal[key] ?? { people: [], photos: [], comments: [], hidden: [] }, cleared: key };
      }
      const entry = journal[key] ??= { people: [], photos: [], comments: [], hidden: [] };

      const text = cleanReason(data.text ?? '');
      if (charLength(text) > MAX_REASON_LEN) invalidImage(`推荐理由最多 ${MAX_REASON_LEN} 字`);

      const replaceKey = data.replaceKey ? String(data.replaceKey) : '';
      if (replaceKey) {
        const rSplit = replaceKey.indexOf('--');
        const rTripId = rSplit > 0 ? replaceKey.slice(0, rSplit) : '';
        if (tripYearById.get(rTripId) !== year || !journal[replaceKey]?.love) {
          invalidImage('要替换的年度挚爱已变化，请重新打开');
        }
      }

      // Collect distinct places already marked as love in this year (excluding current place and replaced key).
      const otherPlaces = new Set();
      const samePlaceOldKeys = [];
      for (const [k, item] of Object.entries(journal)) {
        if (!item?.love || k === key || k === replaceKey) continue;
        const s = k.indexOf('--');
        if (s < 1) continue;
        const kTripId = k.slice(0, s), kPlaceId = k.slice(s + 2);
        if (tripYearById.get(kTripId) !== year) continue;
        if (kPlaceId === placeId) samePlaceOldKeys.push(k);
        else otherPlaces.add(kPlaceId);
      }
      if (otherPlaces.size >= MAX_FAVORITES_PER_YEAR) {
        throw Object.assign(new Error(`${year} 年已选满 ${MAX_FAVORITES_PER_YEAR} 个年度挚爱，请先选择一个替换`), { status: 409 });
      }

      if (replaceKey && journal[replaceKey]) delete journal[replaceKey].love;
      for (const oldKey of samePlaceOldKeys) delete journal[oldKey].love;
      entry.love = { text };
      await saveManifest(manifest, journal);
      return { ok: true, key, entry, cleared: replaceKey || null };
    }

    server.middlewares.use('/api/love', async (req, res) => {
      const respond = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(data)); };
      try {
        if (req.method !== 'POST') return respond(405, { error: '请使用年度挚爱按钮' });
        let origin;
        try { origin = new URL(req.headers.origin ?? ''); } catch { return respond(403, { error: '请从本机项目打开' }); }
        if (!['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname) || origin.host !== req.headers.host) return respond(403, { error: '请从本机项目打开' });
        const chunks = []; let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 16 * 1024) return respond(413, { error: '内容过大' });
          chunks.push(chunk);
        }
        let data;
        try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return respond(400, { error: '内容无法读取' }); }
        const result = queue.then(() => saveLove(data));
        queue = result.catch(() => {});
        respond(200, await result);
      } catch (error) { respond(error.status ?? 500, { error: error.status ? error.message : '保存年度挚爱失败' }); }
    });

    // 好友挚爱名片（本机读写 data/friend-picks.json）。
    async function readSafeFriendPicks(strict) {
      let raw;
      try {
        raw = await readJson(friendPicksFile);
      } catch (error) {
        if (error.code === 'ENOENT') return [];
        if (strict) throw Object.assign(new Error('friend-picks.json 文件损坏，请检查后再操作'), { status: 500 });
        server.config.logger.warn('读取 friend-picks.json 失败：' + error.message);
        return [];
      }
      if (!Array.isArray(raw)) {
        if (strict) throw Object.assign(new Error('friend-picks.json 格式损坏'), { status: 500 });
        return [];
      }
      const valid = [];
      const seen = new Set();
      for (const item of raw) {
        try {
          const clean = validatePickEntry(item);
          if (seen.has(clean.uid)) continue;
          seen.add(clean.uid);
          valid.push(clean);
        } catch (error) {
          server.config.logger.warn('跳过无效好友名片条目：' + error.message);
        }
      }
      return valid;
    }

    server.middlewares.use('/api/friend-picks', async (req, res) => {
      const respond = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(data)); };
      try {
        if (req.method === 'GET') {
          return respond(200, await readSafeFriendPicks(false));
        }
        if (req.method !== 'POST') return respond(405, { error: '不支持的请求方式' });
        let origin;
        try { origin = new URL(req.headers.origin ?? ''); } catch { return respond(403, { error: '请从本机项目打开' }); }
        if (!['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname) || origin.host !== req.headers.host) return respond(403, { error: '请从本机项目打开' });
        const chunks = []; let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 64 * 1024) return respond(413, { error: '内容过大' });
          chunks.push(chunk);
        }
        let data;
        try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return respond(400, { error: '内容无法读取' }); }
        const task = async () => {
          const list = await readSafeFriendPicks(true);
          if (data.action === 'delete') {
            const uid = String(data.uid ?? '').trim().toLowerCase();
            const next = list.filter(item => item.uid !== uid);
            await saveManifest(friendPicksFile, next);
            return { ok: true, list: next };
          }
          let clean;
          try { clean = validatePickEntry(data.entry); }
          catch (error) { invalidImage(error.message); }
          const idx = list.findIndex(item => item.uid === clean.uid);
          if (idx >= 0) list[idx] = clean;
          else list.push(clean);
          await saveManifest(friendPicksFile, list);
          return { ok: true, entry: clean, list };
        };
        const result = queue.then(task);
        queue = result.catch(() => {});
        respond(200, await result);
      } catch (error) { respond(error.status ?? 500, { error: error.status ? error.message : '保存好友名片失败，请检查文件与磁盘空间' }); }
    });
  }};
}
