// ========================================
// ЗАГРУЗКА ВСЕХ НОВОСТЕЙ НА СТРАНИЦУ /news.html
// ========================================

// ========================================
// Защита от XSS при вставке данных с сервера
// ========================================
function escapeHtml(text) {
  if (text === null || text === undefined) return '';
  return text.toString()
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// ========================================
// Безопасное экранирование URL
// Разрешаем только http/https/относительные пути
// ========================================
function safeUrl(url) {
  if (!url) return '#';
  const str = String(url).trim();
  // Разрешаем только относительные пути и http(s)
  if (/^(https?:)?\/\//i.test(str) || /^\//.test(str) || /^[\w\-./?#]+$/.test(str)) {
    return escapeHtml(str);
  }
  return '#';
}

// ========================================
// Загрузка и рендер всех новостей
// ========================================
document.addEventListener('DOMContentLoaded', async () => {
  const grid = document.getElementById('allNewsGrid');
  if (!grid) return;

  try {
    const res = await fetch('/api/news');
    if (!res.ok) throw new Error('Ошибка загрузки');
    const news = await res.json();

    if (!news || news.length === 0) {
      grid.innerHTML = '<div class="news-grid-loading">Публикации пока отсутствуют</div>';
      return;
    }

    grid.innerHTML = news.map(item => `
      <article class="news-card">
        <div class="news-card-image-wrap">
          <span class="news-badge badge-law">${escapeHtml(item.category || 'Законодательство')}</span>
          <img src="${safeUrl(item.image || '/img/news-dopog-2026.jpg')}"
               alt="${escapeHtml(item.imageAlt || item.title || '')}"
               class="news-card-img" loading="lazy">
        </div>
        <div class="news-card-content">
          <div class="news-meta">
            <time datetime="${escapeHtml(item.date || '')}">
              <i class="far fa-calendar-alt"></i> ${escapeHtml(item.date || '—')}
            </time>
          </div>
          <h3 class="news-title">
            <a href="${safeUrl(item.url)}">${escapeHtml(item.title || '')}</a>
          </h3>
          <p class="news-excerpt">
            ${escapeHtml(item.excerpt || '')}
          </p>
          <a href="${safeUrl(item.url)}" class="news-link-more">
            Читать полностью <i class="fas fa-arrow-right"></i>
          </a>
        </div>
      </article>
    `).join('');
  } catch (err) {
    grid.innerHTML = '<div class="news-grid-error">Не удалось загрузить список новостей</div>';
  }
});