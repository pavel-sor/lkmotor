// ========================================
// ЗАГРУЗКА ДИНАМИЧЕСКОГО КОНТЕНТА — content-loader.js
// ========================================

document.addEventListener('DOMContentLoaded', () => {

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

    // Безопасное экранирование URL (разрешаем только http/https/относительные)
    function safeUrl(url) {
        if (!url) return '#';
        const str = String(url).trim();
        if (/^(https?:)?\/\//i.test(str) || /^\//.test(str) || /^[\w\-./?#]+$/.test(str)) {
            return escapeHtml(str);
        }
        return '#';
    }

    // 1. Загрузка заголовка и описания первого экрана
    const savedHeroTitle = localStorage.getItem('hero_title');
    const savedHeroSubtitle = localStorage.getItem('hero_subtitle');

    if (savedHeroTitle) {
        const slideTitles = document.querySelectorAll('.slide-title');
        slideTitles.forEach(titleEl => {
            titleEl.textContent = savedHeroTitle;
        });

        const serviceTitles = document.querySelectorAll('.transport-title, .gas-title');
        if (serviceTitles.length > 0 && !localStorage.getItem('services_title')) {
            serviceTitles[0].textContent = savedHeroTitle;
        }
    }

    if (savedHeroSubtitle) {
        const slideDescs = document.querySelectorAll('.slide-desc');
        slideDescs.forEach(descEl => {
            // Экранируем перевод строк, но не HTML — заменяем \n на <br> безопасно
            descEl.innerHTML = escapeHtml(savedHeroSubtitle).replace(/\n/g, '<br>');
        });
    }

    // 2. Загрузка динамического адреса
    const savedAddress = localStorage.getItem('company_address');
    if (savedAddress) {
        const addressElements = document.querySelectorAll('[data-address]');
        addressElements.forEach(el => {
            el.textContent = savedAddress;
        });
    }

    // 3. Динамическая подгрузка 3 свежих новостей из API (с XSS-защитой)
    const newsGrid = document.querySelector('.news-grid');
    if (newsGrid) {
        fetch('/api/news')
            .then(res => res.ok ? res.json() : [])
            .then(articles => {
                if (Array.isArray(articles) && articles.length > 0) {
                    const top3 = articles.slice(0, 3);
                    newsGrid.innerHTML = top3.map(item => `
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
                                <p class="news-excerpt">${escapeHtml(item.excerpt || '')}</p>
                                <a href="${safeUrl(item.url)}" class="news-link-more">
                                    Читать полностью <i class="fas fa-arrow-right"></i>
                                </a>
                            </div>
                        </article>
                    `).join('');
                }
            })
            .catch(() => {});
    }
});