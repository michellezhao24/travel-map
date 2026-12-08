// 标题和纸面背景：只占页面四角，地球保持在正中。
// 标题文字在 data/site.json；副标题留空时自动显示旅行统计。
import site from './data/site.json' with {type:'json'};
import records from './data/trips.json' with {type:'json'};
import './site-decor.css';

const ink = '#7b5a44';

function stats() {
  const places = new Set(records.flatMap(trip => trip.places));
  if (!records.length) return '从第一趟旅行开始，点亮世界';
  return `已点亮 ${places.size} 个地方 · ${records.length} 趟旅行`;
}

function yearSpan() {
  const years = records.map(trip => trip.year);
  if (!years.length) return String(new Date().getFullYear());
  const [from, to] = [Math.min(...years), Math.max(...years)];
  return from === to ? String(from) : `${from}–${String(to).slice(-2)}`;
}

// A postmark for the bottom-left corner.
function postmark() {
  return `<svg class="decor-stamp" viewBox="0 0 170 120" aria-hidden="true">
    <defs><path id="stamp-ring" d="M60 60m-38 0a38 38 0 1 1 76 0a38 38 0 1 1-76 0"/></defs>
    <g fill="none" stroke="${ink}" stroke-width="1.6">
      <circle cx="60" cy="60" r="47"/><circle cx="60" cy="60" r="29" stroke-dasharray="2 3"/>
      <path d="M104 44c10-6 18 6 28 0s18 6 30 0M106 60c10-6 18 6 28 0s18 6 28 0M104 76c10-6 18 6 28 0s18 6 30 0" stroke-linecap="round"/>
    </g>
    <text font-size="9.5" letter-spacing="2.2" fill="${ink}"><textPath href="#stamp-ring">TRAVEL DIARY · 旅行邮戳 · AROUND THE WORLD ·</textPath></text>
    <text x="60" y="58" text-anchor="middle" font-size="13" font-weight="600" fill="${ink}">${yearSpan()}</text>
    <text x="60" y="72" text-anchor="middle" font-size="8" letter-spacing="1" fill="${ink}">POSTED</text>
  </svg>`;
}

// A dotted flight path with a paper plane, under the compass.
function flightPath() {
  return `<svg class="decor-flight" viewBox="0 0 160 120" aria-hidden="true">
    <path d="M6 112C30 70 64 44 132 24" fill="none" stroke="${ink}" stroke-width="1.5" stroke-dasharray="1 6" stroke-linecap="round"/>
    <g transform="translate(134 22) rotate(-18)" fill="#fffefa" stroke="${ink}" stroke-width="1.4" stroke-linejoin="round">
      <path d="M-12 -2 14 -9 2 9 -1 2Z"/><path d="M-1 2 14 -9" fill="none"/>
    </g>
    <circle cx="6" cy="112" r="3" fill="${ink}"/>
  </svg>`;
}

export function mountSiteDecor(main) {
  const backdrop = Object.assign(document.createElement('div'), { id: 'map-backdrop' });
  backdrop.setAttribute('aria-hidden', 'true');
  backdrop.innerHTML = postmark() + flightPath();
  main.prepend(backdrop);

  const header = Object.assign(document.createElement('header'), { id: 'map-title' });
  const title = Object.assign(document.createElement('h1'), { textContent: site.title || '我的旅行地图' });
  const subtitle = Object.assign(document.createElement('p'), { textContent: site.subtitle || stats() });
  const squiggle = '<svg class="title-squiggle" viewBox="0 0 200 10" preserveAspectRatio="none" aria-hidden="true"><path d="M2 6c18-5 30 4 48 0s30-5 48 0 30 4 48 0 30-5 50-1"/></svg>';
  header.append(title);
  header.insertAdjacentHTML('beforeend', squiggle);
  header.append(subtitle);
  backdrop.after(header);
  document.title = title.textContent;
}
