const API = 'https://digitals-pages-community.kadnef.workers.dev';
const siteKey = '0x4AAAAAAGXjhenbKlfW0Oj1';
const siteRoot = new URL('./', import.meta.url);
const articlePath = /^scr[A-Za-z0-9]+\/(?:[A-Za-z0-9_-]+\/)*(?:[A-Za-z0-9_-]+\.html)?$/;
const path = location.pathname.slice(siteRoot.pathname.length);
const page = path.replace(/(?:^|\/)index\.html$/, match => match.startsWith('/') ? '/' : '');
const article = document.querySelector('main article, article');
let host = document.querySelector('[data-digitals-community]');
if (!host && article && articlePath.test(page)) {
  host = document.createElement('div');
  article.after(host);
}
if (host) host.classList.add('digitals-community');
const number = new Intl.NumberFormat('uk-UA');
const date = new Intl.DateTimeFormat('uk-UA', {dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Kyiv'});

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function urlFor(route, params = {}) {
  const url = new URL(route, API);
  url.search = new URLSearchParams(params);
  return url;
}
async function request(route, params, body) {
  const options = {credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000)};
  if (body !== undefined) Object.assign(options, {method: 'POST', body});
  const response = await fetch(urlFor(route, params), options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'unavailable');
  return data;
}
function panel(id, title) {
  const section = el('section', '', 'digitals-panel');
  section.id = id;
  section.append(el('h2', title));
  return section;
}
async function pageViews(container) {
  const footer = el('footer', '', 'digitals-page-views');
  footer.id = 'digitals-views';
  const label = el('strong', 'Перегляди сторінки');
  const summary = el('span', 'Завантаження…');
  footer.append(label, summary);
  container.append(footer);
  try {
    const totals = await request('/views', {page}, '');
    const metrics = [
      ['today', 'сьогодні'],
      ['week', 'за 7 днів'],
      ['month', 'за 30 днів'],
      ['total', 'усього']
    ];
    summary.textContent = (page ? '' : 'Увесь сайт · ') + metrics.map(([key, name]) => name + ' — ' + number.format(totals[key])).join(' · ');
  } catch {
    summary.textContent = 'Статистика тимчасово недоступна.';
  }
}
function authorAndTime(author, created) {
  const meta = el('div', '', 'digitals-meta');
  const time = el('time', date.format(new Date(created)));
  time.dateTime = created;
  meta.append(el('strong', author), time);
  return meta;
}
async function recentComments(container) {
  const section = panel('digitals-recent', 'Свіжі коментарі');
  const status = el('p', 'Завантаження…', 'digitals-status');
  section.append(status);
  container.append(section);
  try {
    const comments = await request('/recent');
    if (!comments.length) {
      status.textContent = 'Поки що немає нових схвалених коментарів.';
      return;
    }
    const list = el('ul', '', 'digitals-recent-list');
    const pageTitles = new Map();
    for (const {page} of comments) {
      if (!articlePath.test(page) || pageTitles.has(page)) continue;
      const url = new URL(page, siteRoot);
      pageTitles.set(page, fetch(url, {signal: AbortSignal.timeout(5000)})
        .then(response => response.ok ? response.text() : '')
        .then(html => {
          const doc = new DOMParser().parseFromString(html, 'text/html');
          return doc.querySelector('h1')?.textContent.trim() || doc.title.trim() || page;
        }).catch(() => page));
    }
    for (const comment of comments) {
      if (!pageTitles.has(comment.page)) continue;
      const item = el('li');
      const link = el('a', await pageTitles.get(comment.page));
      link.href = new URL(comment.page + '?comment=' + comment.id + '#comment-' + comment.id, siteRoot).href;
      item.append(authorAndTime(comment.author, comment.created), link, el('p', comment.snippet));
      list.append(item);
    }
    section.append(list);
    status.remove();
  } catch {
    status.textContent = 'Не вдалося завантажити свіжі коментарі.';
  }
}
function field(label, name, tag, max) {
  const wrapper = el('label', label);
  const input = el(tag);
  input.name = name;
  input.required = true;
  input.maxLength = max;
  if (tag === 'input') input.autocomplete = 'name';
  else input.rows = 4;
  wrapper.append(input);
  return wrapper;
}
function commentForm(section) {
  const form = el('form', '', 'digitals-form');
  const challenge = el('div');
  challenge.id = 'digitals-turnstile';
  const send = el('button', 'Надіслати коментар');
  const status = el('p', '', 'digitals-status');
  status.setAttribute('role', 'status');
  form.append(field('Ім’я', 'author', 'input', 60), field('Коментар', 'body', 'textarea', 2000), challenge, send, status);
  section.append(el('p', 'Коментар з’явиться після перевірки модератором.', 'digitals-status'), form);

  let widget;
  let loader;
  let pending;
  let verifying = false;
  let submitting = false;
  let timer;

  function stopVerification(message) {
    clearTimeout(timer);
    pending = undefined;
    verifying = false;
    status.textContent = message;
    send.disabled = false;
  }

  async function publishComment(token) {
    if (!pending || !verifying) return;
    clearTimeout(timer);
    const {author, body} = pending;
    pending = undefined;
    verifying = false;
    submitting = true;
    send.disabled = true;
    status.textContent = 'Надсилання…';
    try {
      await request('/comments', {page}, JSON.stringify({author, body, token}));
      form.reset();
      status.textContent = 'Дякуємо! Коментар надіслано на модерацію.';
    } catch (error) {
      status.textContent = error.message === 'verification'
        ? 'Потрібно повторити перевірку від спаму. Натисніть «Надіслати коментар» ще раз.'
        : 'Не вдалося надіслати коментар. Спробуйте ще раз.';
    } finally {
      submitting = false;
      send.disabled = false;
    }
  }

  function verify() {
    if (!pending) return;
    try {
      if (widget === undefined) {
        widget = window.turnstile.render(challenge, {
          sitekey: siteKey,
          action: 'digitals-comment',
          language: 'uk',
          size: form.clientWidth < 300 ? 'compact' : 'normal',
          execution: 'execute',
          appearance: 'interaction-only',
          callback: publishComment,
          'expired-callback': () => stopVerification('Термін перевірки минув. Натисніть «Надіслати коментар» ще раз.'),
          'timeout-callback': () => stopVerification('Перевірка не завершилася. Спробуйте ще раз.'),
          'error-callback': () => {
            stopVerification('Не вдалося пройти перевірку від спаму. Спробуйте ще раз.');
            return true;
          }
        });
      } else {
        window.turnstile.reset(widget);
      }
      window.turnstile.execute('#digitals-turnstile');
    } catch {
      stopVerification('Не вдалося запустити перевірку від спаму. Спробуйте ще раз.');
    }
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    if (submitting) return;
    if (verifying) {
      status.textContent = 'Перевірка від спаму триває. Якщо з’явиться запит, виконайте його.';
      return;
    }
    const fields = new FormData(form);
    const author = fields.get('author').trim();
    const body = fields.get('body').trim();
    if (!author || !body) {
      status.textContent = 'Введіть ім’я та текст коментаря.';
      return;
    }
    pending = {author, body};
    verifying = true;
    status.textContent = 'Перевірка від спаму…';
    timer = setTimeout(() => stopVerification('Перевірка не завершилася. Натисніть «Надіслати коментар» ще раз.'), 45000);
    if (window.turnstile?.render) {
      verify();
    } else if (!loader) {
      window.digitalsTurnstileReady = verify;
      loader = el('script');
      loader.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=digitalsTurnstileReady';
      loader.async = true;
      loader.addEventListener('error', () => {
        loader.remove();
        loader = undefined;
        stopVerification('Перевірка від спаму недоступна. Перевірте з’єднання і спробуйте ще раз.');
      });
      document.head.append(loader);
    }
  });
}
function articleComments(container) {
  const section = panel('digitals-comments', 'Коментарі');
  const list = el('div', '', 'digitals-comment-list');
  const status = el('p', 'Завантаження…', 'digitals-status');
  const formHost = el('div');
  const more = el('button', 'Показати попередні коментарі');
  more.type = 'button';
  more.hidden = true;
  const target = /^comment-(\d+)$/.exec(location.hash.slice(1));
  let before = target && Number.isSafeInteger(Number(target[1]) + 1) ? String(Number(target[1]) + 1) : undefined;
  section.append(formHost, status, list, more);
  container.append(section);
  let formAdded = false;

  async function load() {
    more.disabled = true;
    try {
      const data = await request('/comments', before ? {page, before} : {page});
      if (!formAdded) {
        formAdded = true;
        commentForm(formHost);
      }
      for (const comment of data.items) {
        const item = el('article', '', 'digitals-comment');
        item.id = 'comment-' + comment.id;
        item.append(authorAndTime(comment.author, comment.created), el('p', comment.body));
        list.append(item);
      }
      before = data.items.at(-1)?.id;
      more.hidden = !data.more;
      status.textContent = list.childElementCount ? '' : 'Поки що немає нових коментарів.';
      if (target) document.getElementById(target[0])?.scrollIntoView();
    } catch {
      status.textContent = 'Не вдалося завантажити коментарі.';
    } finally {
      more.disabled = false;
    }
  }
  more.addEventListener('click', load);
  load();
}
async function addSharedMenu() {
  if (document.querySelector('#menu-container, .menu-wrapper')) return;
  try {
    const response = await fetch(new URL('menu.html', siteRoot));
    if (!response.ok) return;
    const container = el('div');
    container.id = 'menu-container';
    container.innerHTML = await response.text();
    document.body.prepend(container);
  } catch {
    // The page's existing navigation remains available.
  }
}
const hasCommunity = host && (!page || page === 'comments.html' || articlePath.test(page));
if (hasCommunity || document.querySelector('[data-digitals-menu]')) {
  addSharedMenu();
}
if (hasCommunity) {
  const footerContainer = host.parentElement;
  const sectionNav = footerContainer.querySelector('nav[aria-label="Навігація розділу"]');
  if (sectionNav) {
    const link = el('a', 'Коментарі');
    link.href = new URL('comments.html', siteRoot).href;
    sectionNav.append(' · ', link);
  }
  if (page === 'comments.html') recentComments(host);
  else if (page) articleComments(host);
  pageViews(footerContainer);
}
