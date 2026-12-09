// 「挚爱名片」面板（本机 dev 模式专用）：导出可读纯文本名片一键复制，或粘贴导入好友的年度挚爱。
import catalog from './data/destinations.json' with {type:'json'};
import records from './data/trips.json' with {type:'json'};
import { friends } from './journal-data.js';
import { readJournal, readFriendPicks } from './portable-map.js';
import {
  MAX_NICKNAME_LEN, MAX_PERSONA_LEN,
  collectOwnerFavorites, formatFavoritesCard, generateUid, parseFavoritesCard,
} from './favorites-shared.js';
import './favorites-card.css';

const ME_KEY = 'travel-map.my-nickname';
const UID_KEY = 'travel-map.owner-uid';
const PERSONA_KEY = 'travel-map.my-persona';

function readStore(key, fallback = '') {
  try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; }
}
function writeStore(key, value) {
  try { localStorage.setItem(key, value); } catch {}
}
export function getOwnerProfile() {
  let uid = readStore(UID_KEY, '').trim().toLowerCase();
  if (!/^[a-z0-9]{4,16}$/.test(uid)) {
    uid = generateUid();
    writeStore(UID_KEY, uid);
  }
  return {
    uid,
    name: readStore(ME_KEY, '').trim() || '我',
    persona: readStore(PERSONA_KEY, '').trim(),
  };
}

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(c => c != null && c !== false));
  return node;
}

async function postFriendPicks(body) {
  const response = await fetch(import.meta.env.BASE_URL + 'api/friend-picks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(data.error ?? '保存失败，请重试');
  return data;
}

export function mountFavoritesCard(container) {
  const open = el('button', { id: 'favorites-open', type: 'button', textContent: '♥ 分享挚爱' });
  const dialog = el('dialog', { id: 'favorites-dialog', ariaLabel: '分享与导入挚爱' });
  container.append(open, dialog);

  const tabs = el('div', { className: 'fav-tabs', role: 'tablist' });
  const tabExport = el('button', { type: 'button', role: 'tab', textContent: '分享我的挚爱' });
  const tabImport = el('button', { type: 'button', role: 'tab', textContent: '导入好友挚爱' });
  tabs.append(tabExport, tabImport);
  const close = el('button', { type: 'button', className: 'fav-close', ariaLabel: '关闭', textContent: '×' });
  close.onclick = () => dialog.close();

  const exportPanel = el('section', { className: 'fav-panel', role: 'tabpanel' });
  const importPanel = el('section', { className: 'fav-panel', role: 'tabpanel', hidden: true });
  dialog.append(el('header', {}, el('h2', { textContent: '分享与导入挚爱' }), tabs, close), exportPanel, importPanel);

  function selectTab(which) {
    const isExp = which === 'export';
    tabExport.setAttribute('aria-selected', String(isExp));
    tabImport.setAttribute('aria-selected', String(!isExp));
    exportPanel.hidden = !isExp;
    importPanel.hidden = isExp;
  }
  tabExport.onclick = () => selectTab('export');
  tabImport.onclick = () => selectTab('import');

  // --- Export Panel ---
  const owner = getOwnerProfile();
  const nameInput = el('input', { type: 'text', maxLength: MAX_NICKNAME_LEN, value: owner.name, placeholder: '你的昵称' });
  const personaInput = el('input', { type: 'text', maxLength: MAX_PERSONA_LEN, value: owner.persona, placeholder: '选填，如：偏爱海边和小巷' });
  const uidCode = el('code', { textContent: owner.uid });
  const exportText = el('textarea', { className: 'fav-textarea', readOnly: true });
  const exportStatus = el('p', { className: 'fav-status', role: 'status' });
  const copyBtn = el('button', { type: 'button', className: 'fav-btn', textContent: '复制名片文本' });
  let cachedOwnerPicks = [];

  function refreshExportText() {
    const nick = nameInput.value.trim() || '我';
    const persona = personaInput.value.trim();
    writeStore(ME_KEY, nick);
    writeStore(PERSONA_KEY, persona);
    if (!cachedOwnerPicks.length) {
      exportText.value = '';
      exportText.placeholder = '还没有标记年度挚爱。点开地球上已去过地点的相册气泡，点顶部爱心按钮即可标记（每年最多 3 个）。';
      copyBtn.disabled = true;
      exportStatus.textContent = '尚未标记年度挚爱';
      exportStatus.className = 'fav-status';
      return;
    }
    const card = formatFavoritesCard({ uid: owner.uid, name: nick, persona, picks: cachedOwnerPicks });
    exportText.value = card;
    copyBtn.disabled = false;
    exportStatus.textContent = `已收录 ${cachedOwnerPicks.length} 个年度挚爱地点`;
    exportStatus.className = 'fav-status';
  }
  nameInput.oninput = refreshExportText;
  personaInput.oninput = refreshExportText;

  copyBtn.onclick = async () => {
    if (!exportText.value) return;
    try {
      await navigator.clipboard.writeText(exportText.value);
    } catch {
      exportText.select();
      document.execCommand('copy');
    }
    exportStatus.textContent = '已复制！直接粘贴发给微信好友即可';
    exportStatus.className = 'fav-status is-ok';
    window.dispatchEvent(new CustomEvent('travel-favorites-saved', { detail: { source: 'favorites-card' } }));
  };

  exportPanel.append(
    el('p', { className: 'fav-hint', textContent: '只分享你标记的年度挚爱（不含照片和全部行程），复制一段轻文本发给朋友互相种草。' }),
    el('div', { className: 'fav-row' },
      el('label', {}, '昵称', nameInput),
      el('div', { className: 'fav-uid', title: '自动生成并保存在本机浏览器，无需数据库；用于区分同名好友及更新时自动覆盖' }, '识别码 ', uidCode)),
    el('div', { className: 'fav-row' },
      el('label', {}, '旅行人格（选填）', personaInput)),
    exportText,
    el('div', { className: 'fav-actions' }, exportStatus, copyBtn),
  );

  // --- Import Panel ---
  const importInput = el('textarea', {
    className: 'fav-textarea',
    placeholder: '粘贴好友发来的【旅行地图·年度挚爱】v1 文本…',
  });
  const previewBox = el('div', { className: 'fav-preview', hidden: true });
  const conflictBox = el('div', { className: 'fav-conflict', hidden: true });
  const importStatus = el('p', { className: 'fav-status', role: 'status' });
  const importBtn = el('button', { type: 'button', className: 'fav-btn', textContent: '导入到我的地图', disabled: true });
  const importedWrap = el('div', { className: 'fav-imported' });

  let parsedEntry = null;
  let existingPicks = [];
  let mergeChoice = 'new';
  let conflictTargetName = '';

  function renderImportedList() {
    if (!existingPicks.length) {
      importedWrap.replaceChildren(
        el('h3', { textContent: '已导入的好友名片' }),
        el('p', { className: 'fav-hint', textContent: '还没有导入好友名片。导入后，点击地图左上角好友头像即可查看 TA 的年度挚爱并飞到地图定位。' }),
      );
      return;
    }
    importedWrap.replaceChildren(
      el('h3', { textContent: `已导入的好友名片（${existingPicks.length} 位）` }),
      el('ul', {}, ...existingPicks.map(item => {
        const years = [...new Set(item.picks.map(p => p.year))].sort((a, b) => b - a);
        const remove = el('button', { type: 'button', textContent: '移除' });
        let armed = false;
        remove.onclick = async () => {
          if (!armed) { armed = true; remove.textContent = '确认移除？'; remove.classList.add('is-armed'); return; }
          remove.disabled = true;
          try {
            const res = await postFriendPicks({ action: 'delete', uid: item.uid });
            existingPicks = res.list;
            renderImportedList();
            window.dispatchEvent(new CustomEvent('travel-favorites-saved', { detail: { source: 'favorites-card' } }));
          } catch (error) {
            armed = false;
            remove.disabled = false;
            remove.textContent = '移除';
            remove.classList.remove('is-armed');
            importStatus.textContent = error.message;
            importStatus.className = 'fav-status is-error';
          }
        };
        const label = `${item.name}（ID:${item.uid}）· ${item.picks.length} 个挚爱（${years.join(' / ')}）${item.linkedFriend ? ` · 已合并至「${item.linkedFriend}」` : ''}`;
        return el('li', {}, el('span', { textContent: label }), remove);
      })),
    );
  }

  function updateParsePreview() {
    const raw = importInput.value;
    parsedEntry = null;
    mergeChoice = 'new';
    conflictTargetName = '';
    conflictBox.hidden = true;
    conflictBox.replaceChildren();

    if (!raw.trim()) {
      previewBox.hidden = true;
      importBtn.disabled = true;
      importStatus.textContent = '';
      importStatus.className = 'fav-status';
      return;
    }
    const result = parseFavoritesCard(raw);
    if (!result.ok) {
      previewBox.hidden = true;
      importBtn.disabled = true;
      importStatus.textContent = result.error;
      importStatus.className = 'fav-status is-error';
      return;
    }
    parsedEntry = result.entry;
    if (parsedEntry.uid === owner.uid) {
      parsedEntry = null;
      previewBox.hidden = true;
      importBtn.disabled = true;
      importStatus.textContent = '这是你自己的名片，直接发给好友导入即可';
      importStatus.className = 'fav-status is-error';
      return;
    }
    const sameUid = existingPicks.find(p => p.uid === parsedEntry.uid);
    const sameRosterFriend = !sameUid ? friends.find(f => f.name === parsedEntry.name) : null;
    if (sameUid?.linkedFriend) {
      mergeChoice = 'merge';
      conflictTargetName = sameUid.linkedFriend;
    }

    const warnLines = result.warnings ?? [];
    previewBox.hidden = false;
    previewBox.replaceChildren(...[
      el('h3', {
        textContent: `${parsedEntry.name} · ${parsedEntry.picks.length} 个年度挚爱` +
          (sameUid ? (sameUid.linkedFriend ? `（将更新并保持合并至「${sameUid.linkedFriend}」）` : '（将覆盖更新已有记录）') : ''),
      }),
      parsedEntry.persona ? el('p', { className: 'fav-hint', textContent: '人格：' + parsedEntry.persona }) : null,
      warnLines.length ? el('p', {
        className: 'fav-status is-error',
        textContent: `注意：有 ${warnLines.length} 行未能识别（${warnLines[0].slice(0, 24)}…），请核对是否缺少「｜」或坐标`,
      }) : null,
      el('ul', {}, ...parsedEntry.picks.map(pick =>
        el('li', {},
          el('span', { className: 'fav-heart', textContent: '♥' }),
          el('span', { textContent: `${pick.year} · ${pick.name}${pick.reason ? '：' + pick.reason : ''}` })))),
    ].filter(Boolean));

    if (sameRosterFriend) {
      conflictTargetName = sameRosterFriend.name;
      const optNew = el('input', { type: 'radio', name: 'fav-merge', value: 'new', checked: true });
      const optMerge = el('input', { type: 'radio', name: 'fav-merge', value: 'merge' });
      optNew.onchange = () => { mergeChoice = 'new'; };
      optMerge.onchange = () => { mergeChoice = 'merge'; };
      conflictBox.hidden = false;
      conflictBox.replaceChildren(
        el('strong', { textContent: `检测到同名好友「${sameRosterFriend.name}」，请选择导入方式：` }),
        el('label', {}, optNew, '作为新好友独立显示（默认，避免覆盖虚拟示例好友）'),
        el('label', {}, optMerge, `合并展示到已有好友「${sameRosterFriend.name}」的头像卡片中`),
      );
    }

    importBtn.disabled = false;
    importStatus.textContent = warnLines.length ? `已识别 ${parsedEntry.picks.length} 条，另有 ${warnLines.length} 行未识别` : '名片格式校验通过';
    importStatus.className = warnLines.length ? 'fav-status is-error' : 'fav-status is-ok';
  }
  importInput.oninput = updateParsePreview;

  importBtn.onclick = async () => {
    if (!parsedEntry) return;
    importBtn.disabled = true;
    importStatus.textContent = '正在保存…';
    importStatus.className = 'fav-status';
    try {
      const payload = {
        ...parsedEntry,
        ...(mergeChoice === 'merge' && conflictTargetName ? { linkedFriend: conflictTargetName } : {}),
      };
      const res = await postFriendPicks({ action: 'upsert', entry: payload });
      existingPicks = res.list;
      importInput.value = '';
      updateParsePreview();
      renderImportedList();
      importStatus.textContent = `已导入「${res.entry.name}」的年度挚爱！点击左上角头像即可查看`;
      importStatus.className = 'fav-status is-ok';
      window.dispatchEvent(new CustomEvent('travel-favorites-saved', { detail: { source: 'favorites-card' } }));
    } catch (error) {
      importBtn.disabled = false;
      importStatus.textContent = error.message;
      importStatus.className = 'fav-status is-error';
    }
  };

  importPanel.append(
    el('p', { className: 'fav-hint', textContent: '粘贴好友发来的年度挚爱名片文本，按 ID 自动匹配更新，不会改动你自己的行程与照片。' }),
    importInput, previewBox, conflictBox,
    el('div', { className: 'fav-actions' }, importStatus, importBtn),
    importedWrap,
  );

  async function refreshAll() {
    let journal = {};
    try { journal = await readJournal(); } catch {}
    cachedOwnerPicks = collectOwnerFavorites(journal, records, catalog);
    try { existingPicks = await readFriendPicks(); } catch { existingPicks = []; }
    refreshExportText();
    renderImportedList();
  }

  open.onclick = async () => {
    selectTab(dialog.dataset.tab ?? 'export');
    dialog.showModal();
    await refreshAll();
  };
  tabs.addEventListener('click', () => {
    dialog.dataset.tab = tabExport.getAttribute('aria-selected') === 'true' ? 'export' : 'import';
  });
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  window.addEventListener('travel-favorites-saved', event => {
    if (dialog.open && event.detail?.source !== 'favorites-card') refreshAll();
  });
}
