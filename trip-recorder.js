// 「记录旅行」面板：在本机网页里新增或删除一趟旅行。
// 保存后地点会点亮，点开地名气泡就能加照片、加朋友、写留言。
import catalog from './data/destinations.json' with {type:'json'};
import records from './data/trips.json' with {type:'json'};
import { placeLabel } from './places.js';
import { friends } from './journal-data.js';
import './trip-recorder.css';

const meKey = 'travel-map.my-nickname';
const readMe = () => { try { return localStorage.getItem(meKey) ?? ''; } catch { return ''; } };
const writeMe = value => { try { localStorage.setItem(meKey, value); } catch { /* 浏览器不让存也没关系 */ } };
const byId = Object.fromEntries(catalog.map(place => [place.id, place]));
const searchText = place => [place.name, place.region, ...(place.aliases ?? []), ...place.items.map(item => item.name)]
  .filter(Boolean).join(' ').toLowerCase();

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(child => child != null));
  return node;
}

async function post(body) {
  const response = await fetch(import.meta.env.BASE_URL + 'api/trips', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(data.error ?? '保存失败，请重试');
  return data;
}

const supportedMime = new Set(['image/jpeg', 'image/png', 'image/webp']);
const supportedExt = /\.(jpe?g|png|webp)$/i;
const heicExt = /\.(heic|heif)$/i;
function isSupportedImage(file) {
  if (!file) return false;
  if (heicExt.test(file.name) || /heic|heif/i.test(file.type)) return false;
  if (file.type) return supportedMime.has(file.type.toLowerCase());
  return supportedExt.test(file.name);
}
async function uploadPhoto(albumKey, item) {
  const form = new FormData();
  form.set('action', 'photo');
  form.set('image', item.file, item.file.name);
  form.set('requestId', item.requestId);
  const response = await fetch(import.meta.env.BASE_URL + 'api/travel-journal/' + albumKey, {
    method: 'POST', body: form,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(data.error ?? '照片上传失败');
  return data;
}

// 写入 data/trips.json 后本机服务会刷新页面；没刷新的话这里补一次。
function reloadSoon() { setTimeout(() => location.reload(), 900); }

export function mountTripRecorder(container) {
  const open = el('button', { id: 'trip-open', type: 'button', textContent: '＋ 记录旅行' });
  const dialog = el('dialog', { id: 'trip-recorder', ariaLabel: '记录旅行' });
  container.append(open, dialog);

  const now = new Date();
  const state = { stops: [], friends: new Set(), withMe: true, activePhotoStop: '', photos: [], staged: null, busy: false };

  const close = el('button', { type: 'button', className: 'trip-close', ariaLabel: '关闭', textContent: '×' });
  close.onclick = () => { if (!state.busy) dialog.close(); };

  // 地点：默认仅展示 79 个常驻精选（及已选站点），输入中文/拼音搜索时命中扩展的 200+ 城市级预设。
  const chosen = el('ol', { className: 'trip-chosen' });
  const search = el('input', { type: 'search', placeholder: '搜城市名或拼音，例如 成都、大理、京都、paris', autocomplete: 'off' });
  const list = el('div', { className: 'trip-places', role: 'group', ariaLabel: '可选地点' });
  const visited = new Set(records.flatMap(trip => trip.places));
  function syncPhotoStops() {
    if (!state.stops.length) {
      state.activePhotoStop = '';
    } else if (!state.stops.includes(state.activePhotoStop)) {
      state.activePhotoStop = state.stops[0];
    }
    for (const item of state.photos) {
      if (state.stops.length && !state.stops.includes(item.placeId)) item.placeId = state.stops[0];
    }
    drawPhotos();
  }
  function drawChosen() {
    chosen.replaceChildren(...state.stops.map((id, index) => {
      const remove = el('button', { type: 'button', ariaLabel: '移除' + byId[id].name, textContent: '×' });
      remove.onclick = () => { state.stops.splice(index, 1); drawChosen(); drawPlaces(); syncPhotoStops(); };
      return el('li', {}, el('span', { textContent: (index + 1) + '. ' + placeLabel(byId[id]) }), remove);
    }));
    chosen.hidden = !state.stops.length;
  }
  function drawPlaces() {
    const query = search.value.trim().toLowerCase();
    const matched = catalog.filter(place => {
      if (query) return searchText(place).includes(query);
      return place.tier !== 'extra' || state.stops.includes(place.id);
    });
    list.replaceChildren(...matched.map(place => {
      const on = state.stops.includes(place.id);
      const button = el('button', { type: 'button', className: visited.has(place.id) ? 'is-visited' : '' },
        el('img', { src: import.meta.env.BASE_URL + (place.items[0]?.art ?? 'place-mark.svg'), alt: '', loading: 'lazy' }),
        el('span', { textContent: placeLabel(place) }));
      button.setAttribute('aria-pressed', String(on));
      button.title = visited.has(place.id) ? '去过，可再记一次' : (place.tier === 'extra' ? '扩展城市（点亮后将在地图显现）' : '还没去过');
      button.onclick = () => {
        if (on) state.stops = state.stops.filter(id => id !== place.id);
        else state.stops.push(place.id);
        drawChosen(); drawPlaces(); syncPhotoStops();
      };
      return button;
    }));
    if (!list.children.length) {
      list.append(el('p', {
        className: 'trip-empty',
        textContent: '没搜到这个城市。当前内置 79 个常驻地标与 350+ 国内外城市级预设（支持中文、国家名和拼音检索，统一到城市级）；如需补充，可在仓库 data/destinations.json 中按规范添加。',
      }));
    }
  }
  search.oninput = drawPlaces;

  // 时间（支持精确到日，日期选填）
  const year = el('input', { type: 'number', min: 1950, max: 2100, value: now.getFullYear(), inputMode: 'numeric' });
  const month = el('select', {}, ...Array.from({ length: 12 }, (_, i) => el('option', { value: i + 1, textContent: (i + 1) + ' 月' })));
  month.value = String(now.getMonth() + 1);
  const day = el('input', { type: 'number', min: 1, max: 31, value: String(now.getDate()), placeholder: '选填', inputMode: 'numeric' });
  function syncMaxDay() {
    const max = new Date(Number(year.value) || now.getFullYear(), Number(month.value) || 1, 0).getDate();
    day.max = String(max);
    if (day.value && Number(day.value) > max) day.value = String(max);
  }
  year.onchange = month.onchange = syncMaxDay;
  syncMaxDay();

  // 同行
  const meBox = el('input', { type: 'checkbox', checked: true });
  const meName = el('input', { type: 'text', placeholder: '地图上怎么称呼你', maxLength: 20, value: readMe() });
  meBox.onchange = () => { state.withMe = meBox.checked; meName.disabled = !meBox.checked; };
  const friendRow = el('div', { className: 'trip-friends', role: 'group', ariaLabel: '同行好友' },
    ...friends.map(friend => {
      const icon = friend.avatar
        ? el('img', { src: import.meta.env.BASE_URL + friend.avatar, alt: '' })
        : el('span', { className: 'friend-initial', textContent: Array.from(friend.name.trim()).at(-1) ?? '友' });
      const button = el('button', { type: 'button', title: friend.persona ?? '' },
        icon, el('span', { textContent: friend.name }));
      button.setAttribute('aria-pressed', 'false');
      button.onclick = () => {
        const on = !state.friends.has(friend.name);
        on ? state.friends.add(friend.name) : state.friends.delete(friend.name);
        button.setAttribute('aria-pressed', String(on));
      };
      return button;
    }));

  // 添加照片（可选）：始终单上传框，多站时顶部胶囊切换目标站，缩略图点击可改站。
  const photoCount = el('span', { className: 'trip-photo-count' });
  const photoStops = el('div', { className: 'trip-photo-stops', role: 'group', ariaLabel: '选择照片归属地点' });
  const fileInput = el('input', { type: 'file', multiple: true, accept: 'image/jpeg,image/png,image/webp' });
  const dropMain = el('strong');
  const dropSub = el('span');
  const dropzone = el('label', { className: 'trip-dropzone' }, fileInput, dropMain, dropSub);
  const photoWarn = el('p', { className: 'trip-photo-warn', hidden: true });
  const photoList = el('ul', { className: 'trip-photo-list' });
  const photoBox = el('details', { className: 'trip-photos' },
    el('summary', {}, el('span', { textContent: '添加照片（可选，之后也能在相册里补）' }), photoCount),
    photoStops, dropzone, photoWarn, photoList);

  function addFiles(files) {
    if (!state.stops.length) {
      photoWarn.textContent = '请先在上方选择至少一个地点，再添加照片。';
      photoWarn.hidden = false;
      return;
    }
    const target = state.activePhotoStop || state.stops[0];
    let skipped = 0;
    for (const file of files) {
      if (!isSupportedImage(file)) { skipped++; continue; }
      state.photos.push({
        id: crypto.randomUUID(),
        requestId: crypto.randomUUID(),
        file,
        url: URL.createObjectURL(file),
        placeId: target,
        status: 'pending',
        error: '',
      });
    }
    if (skipped) {
      photoWarn.textContent = `已跳过 ${skipped} 张不支持的文件（仅支持 JPG、PNG 或 WebP）`;
      photoWarn.hidden = false;
    } else {
      photoWarn.hidden = true;
    }
    drawPhotos();
  }
  fileInput.onchange = () => {
    if (fileInput.files?.length) addFiles(fileInput.files);
    fileInput.value = '';
  };
  dropzone.ondragover = event => {
    event.preventDefault();
    if (state.stops.length && !state.busy) dropzone.classList.add('is-drag');
  };
  dropzone.ondragleave = () => dropzone.classList.remove('is-drag');
  dropzone.ondrop = event => {
    event.preventDefault();
    dropzone.classList.remove('is-drag');
    if (!state.busy && event.dataTransfer?.files?.length) addFiles(event.dataTransfer.files);
  };

  function drawPhotos() {
    photoCount.textContent = state.photos.length ? `已选 ${state.photos.length} 张` : '';
    const multi = state.stops.length >= 2;
    photoStops.hidden = !multi;
    if (multi) {
      photoStops.replaceChildren(
        el('span', { textContent: '放到：' }),
        ...state.stops.map((id, index) => {
          const btn = el('button', { type: 'button', textContent: `${index + 1}. ${byId[id].name}` });
          btn.setAttribute('aria-pressed', String(id === state.activePhotoStop));
          btn.disabled = state.busy;
          btn.onclick = () => { state.activePhotoStop = id; drawPhotos(); };
          return btn;
        }),
      );
    } else {
      photoStops.replaceChildren();
    }
    const disabled = !state.stops.length || state.busy;
    fileInput.disabled = disabled;
    dropzone.classList.toggle('is-disabled', disabled);
    if (!state.stops.length) {
      dropMain.textContent = '先在上方点选地点';
      dropSub.textContent = '选好地点后就能直接把照片拖进来';
    } else if (multi) {
      const targetName = byId[state.activePhotoStop]?.name ?? '';
      dropMain.textContent = `点击或拖入照片 → 放到「${targetName}」`;
      dropSub.textContent = '支持 JPG、PNG、WebP；点击上方按钮可切换站点';
    } else {
      dropMain.textContent = `点击或拖入「${byId[state.stops[0]].name}」的照片`;
      dropSub.textContent = '支持 JPG、PNG、WebP，可一次多选';
    }
    photoList.hidden = !state.photos.length;
    const stateText = { pending: '待上传', uploading: '上传中…', done: '已上传', failed: '失败' };
    photoList.replaceChildren(...state.photos.map(item => {
      const li = el('li', { className: 'trip-photo-item is-' + item.status });
      const remove = el('button', { type: 'button', className: 'trip-photo-remove', ariaLabel: '移除照片', textContent: '×', disabled: state.busy });
      remove.onclick = () => {
        URL.revokeObjectURL(item.url);
        const wasDone = item.status === 'done';
        state.photos = state.photos.filter(p => p.id !== item.id);
        if (wasDone && state.staged) {
          // 已有已上传照片被移除，下次提交重新 stage，避免把已删照片一并 commit。
          state.staged = null;
          for (const p of state.photos) { p.status = 'pending'; p.error = ''; }
        }
        drawPhotos();
      };
      li.append(el('img', { src: item.url, alt: item.file.name }), remove);
      if (multi) {
        const stopBtn = el('button', {
          type: 'button',
          className: 'trip-photo-stop-btn',
          textContent: (byId[item.placeId]?.name ?? item.placeId) + ' ↻',
          title: '点击切换这张照片所属地点',
          disabled: state.busy || item.status === 'done',
        });
        stopBtn.onclick = () => {
          const i = state.stops.indexOf(item.placeId);
          item.placeId = state.stops[(i + 1) % state.stops.length];
          if (item.status === 'failed') item.status = 'pending';
          drawPhotos();
        };
        li.append(stopBtn);
      }
      if (item.status !== 'pending' || item.error) {
        const label = el('span', { className: 'trip-photo-state', textContent: item.error || stateText[item.status] });
        li.append(label);
      }
      return li;
    }));
  }

  const message = el('p', { className: 'trip-message', role: 'status' });
  const save = el('button', { type: 'submit', className: 'trip-save', textContent: '保存，点亮地点' });
  const form = el('form', { method: 'dialog', className: 'trip-form' },
    el('h2', { textContent: '记录一趟旅行' }),
    el('section', {}, el('h3', { textContent: '去了哪里' }), el('p', { className: 'trip-hint', textContent: '按先后顺序点选，可以选好几站' }), chosen, search, list),
    el('section', { className: 'trip-when' }, el('h3', { textContent: '什么时候' }),
      el('label', {}, year, ' 年'), el('label', {}, month), el('label', {}, day, ' 日（选填）')),
    el('section', {}, el('h3', { textContent: '和谁一起' }),
      el('label', { className: 'trip-me' }, meBox, ' 我也去了', meName), friendRow),
    photoBox,
    el('footer', {}, message, save));

  form.onsubmit = async event => {
    event.preventDefault();
    if (state.busy) return;
    const me = meName.value.trim();
    if (!state.stops.length) { message.textContent = '先选至少一个地点'; return; }
    if (state.withMe && !me) { message.textContent = '填一个你的昵称，或者取消「我也去了」'; meName.focus(); return; }
    if (state.withMe) writeMe(me);
    const dayVal = day.value.trim() ? Number(day.value) : undefined;
    const payload = { year: Number(year.value), month: Number(month.value), ...(dayVal ? { day: dayVal } : {}), places: [...state.stops], friends: [...state.friends], me: state.withMe ? me : '' };
    state.busy = true;
    form.inert = true;
    save.disabled = true;
    drawPhotos();
    try {
      if (!state.photos.length) {
        message.textContent = '正在保存…';
        await post(payload);
        message.textContent = '已保存！地图马上刷新，点亮的地名就能加照片了。';
        reloadSoon();
        return;
      }
      const sig = JSON.stringify(payload);
      if (!state.staged || state.staged.sig !== sig) {
        message.textContent = '正在准备行程…';
        const staged = await post({ action: 'stage', ...payload });
        state.staged = { id: staged.id, sig };
        for (const item of state.photos) { item.status = 'pending'; item.error = ''; }
      }
      const total = state.photos.length;
      let failed = 0;
      for (let i = 0; i < total; i++) {
        const item = state.photos[i];
        if (item.status === 'done') continue;
        item.status = 'uploading'; item.error = '';
        message.textContent = `正在上传第 ${i + 1} / ${total} 张照片…`;
        drawPhotos();
        try {
          await uploadPhoto(`${state.staged.id}--${item.placeId}`, item);
          item.status = 'done';
        } catch (error) {
          item.status = 'failed';
          item.error = error.message;
          failed++;
        }
        drawPhotos();
      }
      if (failed) {
        state.busy = false;
        form.inert = false;
        save.disabled = false;
        message.textContent = `有 ${failed} 张照片上传失败，可移除失败项或再次点保存重试。`;
        drawPhotos();
        return;
      }
      message.textContent = '正在保存旅行…';
      await post({ action: 'commit', id: state.staged.id });
      state.staged = null;
      message.textContent = `已保存并上传 ${total} 张照片！地图马上刷新…`;
      reloadSoon();
    } catch (error) {
      state.busy = false;
      form.inert = false;
      save.disabled = false;
      message.textContent = error.message;
      drawPhotos();
    }
  };

  // 已记录的旅行
  const history = el('section', { className: 'trip-history' }, el('h3', { textContent: '已记录的旅行' }));
  const sorted = [...records].sort((a, b) => b.year - a.year || b.month - a.month || (b.day ?? 0) - (a.day ?? 0));
  history.append(sorted.length ? el('ul', {}, ...sorted.map(trip => {
    const remove = el('button', { type: 'button', textContent: '删除' });
    let armed = false;
    remove.onclick = async () => {
      if (!armed) { armed = true; remove.textContent = '确认删除？'; remove.classList.add('is-armed'); return; }
      remove.disabled = true;
      try { await post({ action: 'delete', id: trip.id }); remove.textContent = '已删除'; reloadSoon(); }
      catch (error) { remove.textContent = error.message; }
    };
    const label = trip.year + ' 年 ' + trip.month + ' 月' + (trip.day ? ' ' + trip.day + ' 日' : '') + ' · ' + trip.places.map(id => byId[id] ? byId[id].name : id).join(' → ');
    return el('li', {}, el('span', { textContent: label }), remove);
  })) : el('p', { className: 'trip-hint', textContent: '还没有记录，从上面开始第一趟吧。' }));

  dialog.append(close, form, history);
  drawChosen(); drawPlaces(); drawPhotos();
  open.onclick = () => { dialog.showModal(); search.focus({ preventScroll: true }); };
  dialog.addEventListener('cancel', event => { if (state.busy) event.preventDefault(); });
  dialog.addEventListener('close', () => {
    if (state.staged && !state.busy) {
      post({ action: 'abort' }).catch(() => {});
      state.staged = null;
      for (const p of state.photos) { p.status = 'pending'; p.error = ''; }
    }
  });
  dialog.addEventListener('click', event => { if (event.target === dialog && !state.busy) dialog.close(); });
}
