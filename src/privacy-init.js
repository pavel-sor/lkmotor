// ========================================
// УПРАВЛЕНИЕ COOKIE И СОГЛАСИЯМИ — privacy-init.js
// ========================================

(function () {
    'use strict';

    const CONSENT_KEY = 'lkmotor_cookie_consent';
    const TIMESTAMP_KEY = 'lkmotor_cookie_timestamp';
    const CONSENT_LIFETIME_DAYS = 365; // 12 месяцев

    // ========================================
    // ⚠️ НАСТРОЙКА: ID счётчиков аналитики
    // ========================================
    const YANDEX_METRIKA_ID = 113376675;
    const GA4_MEASUREMENT_ID = null;
    const VK_RETARGETING_ID = null;

    // ========================================
    // Безопасная работа с localStorage
    // ========================================
    const storage = {
        get(key) {
            try {
                return localStorage.getItem(key);
            } catch (e) {
                return null;
            }
        },
        set(key, value) {
            try {
                localStorage.setItem(key, value);
                return true;
            } catch (e) {
                return false;
            }
        },
        remove(key) {
            try {
                localStorage.removeItem(key);
            } catch (e) {
                /* ignore */
            }
        }
    };

    // ========================================
    // Проверка, истёк ли срок согласия
    // ========================================
    function isConsentExpired() {
        const ts = storage.get(TIMESTAMP_KEY);
        if (!ts) return true;

        const savedDate = new Date(ts);
        const now = new Date();
        const diffDays = (now - savedDate) / (1000 * 60 * 60 * 24);

        return diffDays > CONSENT_LIFETIME_DAYS;
    }

    // ========================================
    // Получить текущее согласие (или null)
    // ========================================
    function getConsent() {
        const raw = storage.get(CONSENT_KEY);
        if (!raw) return null;
        try {
            return JSON.parse(raw);
        } catch (e) {
            return null;
        }
    }

    // ========================================
    // Инициализация
    // ========================================
    const savedConsent = getConsent();
    const expired = isConsentExpired();

    if (!savedConsent || expired) {
        if (expired && savedConsent) {
            storage.remove(CONSENT_KEY);
            storage.remove(TIMESTAMP_KEY);
        }
        createCookieBanner();
    } else {
        applyConsent(savedConsent);
    }

    // ========================================
    // Создание баннера (две кнопки: «Принять» / «Отклонить»)
    // ========================================
    function createCookieBanner() {
        if (document.getElementById('cookieConsentBanner')) return;

        const banner = document.createElement('div');
        banner.id = 'cookieConsentBanner';
        banner.className = 'cookie-banner';
        banner.setAttribute('role', 'region');
        banner.setAttribute('aria-label', 'Уведомление об использовании cookie');

        banner.innerHTML = `
  <div class="cookie-banner-content">
    <p class="cookie-banner-text">
        ООО «ЛК-Мотор» использует cookie для работы сайта и анализа посещаемости.
        Вы можете выбрать, какие категории cookie разрешить, или принять все сразу.
        Подробнее — в
        <a href="/privacy.html#cookies" target="_blank" rel="noopener">Политике использования cookie</a>
        и
        <a href="/privacy.html" target="_blank" rel="noopener">Политике обработки персональных данных</a>.
    </p>
    <div class="cookie-banner-buttons">
      <button type="button" id="cookieAcceptAll" class="cookie-btn cookie-btn-accept">
        Принять все
      </button>
      <button type="button" id="cookieRejectAll" class="cookie-btn cookie-btn-reject">
        Отклонить все
      </button>
      <button type="button" id="cookieOpenSettings" class="cookie-btn cookie-btn-settings">
        Настроить
      </button>
    </div>
  </div>
`;

        document.body.appendChild(banner);

        // Небольшая задержка для плавного появления
        requestAnimationFrame(() => banner.classList.add('show'));

        // «Принять все» — согласие на технические + аналитические + маркетинговые
        document.getElementById('cookieAcceptAll')?.addEventListener('click', () => {
            const consent = { necessary: true, analytics: true, marketing: true };
            saveConsent(consent);
            applyConsent(consent);
            removeBanner();
        });

        // «Отклонить все» — только технические cookie
        document.getElementById('cookieRejectAll')?.addEventListener('click', () => {
            const consent = { necessary: true, analytics: false, marketing: false };
            saveConsent(consent);
            applyConsent(consent);
            removeBanner();
        });

        // «Настроить» — открываем панель настроек
        document.getElementById('cookieOpenSettings')?.addEventListener('click', () => {
            openSettingsPanel();
        });
    }

    // ========================================
    // Панель настроек (доступна через футер → «Управление cookies»)
    // ========================================
    function openSettingsPanel() {
        const existing = document.getElementById('cookieSettingsPanel');
        if (existing) {
            existing.remove();
            return;
        }

        const panel = document.createElement('div');
        panel.id = 'cookieSettingsPanel';
        panel.className = 'cookie-settings-panel';
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-label', 'Настройки cookie');

        panel.innerHTML = `
      <h3>Настройки cookie</h3>
      <p class="cookie-settings-desc">
        Выберите, какие категории cookie вы разрешаете. Технические cookie отключить нельзя — без них сайт не работает.
      </p>

      <label class="cookie-category">
        <input type="checkbox" checked disabled>
        <div>
          <strong>Технические (обязательные)</strong>
          <span>Авторизация, сессия, безопасность. Не могут быть отключены.</span>
        </div>
      </label>

      <label class="cookie-category">
        <input type="checkbox" id="cookieCatAnalytics">
        <div>
          <strong>Аналитические</strong>
          <span>Яндекс.Метрика, Google Analytics. Помогают понять, как используется сайт.</span>
        </div>
      </label>

      <label class="cookie-category">
        <input type="checkbox" id="cookieCatMarketing">
        <div>
          <strong>Маркетинговые</strong>
          <span>Пиксели ретаргетинга, соцсети. Показывают релевантную рекламу.</span>
        </div>
      </label>

      <div class="cookie-settings-actions">
        <button type="button" id="cookieSettingsSave" class="cookie-btn cookie-btn-accept">
          Сохранить выбор
        </button>
        <button type="button" id="cookieSettingsCancel" class="cookie-btn cookie-btn-reject">
          Отмена
        </button>
      </div>
    `;

        document.body.appendChild(panel);

        const current = getConsent();
        if (current) {
            document.getElementById('cookieCatAnalytics').checked = !!current.analytics;
            document.getElementById('cookieCatMarketing').checked = !!current.marketing;
        }

        document.getElementById('cookieSettingsSave')?.addEventListener('click', () => {
            const analytics = document.getElementById('cookieCatAnalytics').checked;
            const marketing = document.getElementById('cookieCatMarketing').checked;

            const consent = { necessary: true, analytics, marketing };
            saveConsent(consent);
            applyConsent(consent);
            panel.remove();
            removeBanner();
        });

        document.getElementById('cookieSettingsCancel')?.addEventListener('click', () => {
            panel.remove();
        });
    }

    // ========================================
    // Сохранение согласия
    // ========================================
    function saveConsent(consentObj) {
        storage.set(CONSENT_KEY, JSON.stringify(consentObj));
        storage.set(TIMESTAMP_KEY, new Date().toISOString());
    }

    // ========================================
    // Применение согласия
    // ========================================
    function applyConsent(consent) {
        if (consent.analytics) {
            loadAnalytics();
        } else {
            blockAnalytics();
        }

        if (consent.marketing) {
            loadMarketing();
        } else {
            blockMarketing();
        }
    }

    // ========================================
    // Аналитика — ЗАГРУЖАЕТСЯ ТОЛЬКО ПОСЛЕ СОГЛАСИЯ
    // ========================================
    function loadAnalytics() {
        // ===== Яндекс.Метрика =====
        if (YANDEX_METRIKA_ID && !window.__ymLoaded) {
            window.__ymLoaded = true;

            (function (m, e, t, r, i, k, a) {
                m[i] = m[i] || function () { (m[i].a = m[i].a || []).push(arguments); };
                m[i].l = 1 * new Date();
                for (var j = 0; j < document.scripts.length; j++) {
                    if (document.scripts[j].src === r) { return; }
                }
                k = e.createElement(t);
                a = e.getElementsByTagName(t)[0];
                k.async = 1;
                k.src = r;
                a.parentNode.insertBefore(k, a);
            })(window, document, 'script', 'https://mc.yandex.ru/metrika/tag.js', 'ym');

            window.ym(YANDEX_METRIKA_ID, 'init', {
                ssr: true,
                webvisor: false,      // ← ОТКЛЮЧЕНО (запись действий пользователя — ПДн)
                clickmap: false,      // ← ОТКЛЮЧЕНО (карта кликов — ПДн)
                ecommerce: "dataLayer",
                referrer: document.referrer,
                url: location.href,
                accurateTrackBounce: true,
                trackLinks: true
            });
        }

        // ===== Google Analytics 4 =====
        if (GA4_MEASUREMENT_ID && !window.__gaLoaded) {
            window.__gaLoaded = true;

            const script = document.createElement('script');
            script.async = true;
            script.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(GA4_MEASUREMENT_ID);
            document.head.appendChild(script);

            window.dataLayer = window.dataLayer || [];
            function gtag() { dataLayer.push(arguments); }
            window.gtag = gtag;
            gtag('js', new Date());
            gtag('config', GA4_MEASUREMENT_ID);
        }
    }

    // ========================================
    // Маркетинг — ЗАГРУЖАЕТСЯ ТОЛЬКО ПОСЛЕ СОГЛАСИЯ
    // ========================================
    function loadMarketing() {
        // ===== VK Ретаргетинг =====
        if (VK_RETARGETING_ID && !window.__vkLoaded) {
            window.__vkLoaded = true;

            !function () {
                var t = document.createElement("script");
                t.type = "text/javascript";
                t.async = !0;
                t.src = "https://vk.com/js/api/openapi.js?169";
                t.onload = function () {
                    if (window.VK && VK.Retargeting) {
                        VK.Retargeting.Init(VK_RETARGETING_ID);
                        VK.Retargeting.Hit();
                    }
                };
                document.head.appendChild(t);
            }();
        }
    }

    // ========================================
    // Блокировка аналитики при отказе
    // ========================================
    function blockAnalytics() {
        // 1. Останавливаем сбор данных, если Метрика уже была загружена
        if (window.ym && YANDEX_METRIKA_ID) {
            try { window.ym(YANDEX_METRIKA_ID, 'destroy'); } catch (e) { /* ignore */ }
        }

        // 2. Физически удаляем тег <script> Метрики из DOM
        document.querySelectorAll('script[src*="mc.yandex.ru"]').forEach(s => s.remove());
        document.querySelectorAll('script[src*="googletagmanager.com"]').forEach(s => s.remove());

        // 3. Удаляем cookies аналитики
        ['_ym_uid', '_ym_d', '_ym_isad', '_ym_visorc', '_ym_retryReqs',
            'yandexuid', 'ymex', '_ga', '_gid', '_gat'].forEach(name => {
                document.cookie = `${name}=; Max-Age=-99999999; path=/; domain=${location.hostname}`;
                document.cookie = `${name}=; Max-Age=-99999999; path=/; domain=.${location.hostname}`;
            });

        // 4. Сбрасываем флаг, чтобы при повторном согласии Метрика загрузилась заново
        window.__ymLoaded = false;
        window.__gaLoaded = false;
    }

    function blockMarketing() {
        ['_fbp', '_gcl_au', 'VK_Retargeting'].forEach(name => {
            document.cookie = name + '=; Max-Age=-99999999; path=/';
        });
    }

    // ========================================
    // Удаление баннера
    // ========================================
    function removeBanner() {
        const banner = document.getElementById('cookieConsentBanner');
        if (!banner) return;
        banner.classList.add('cookie-banner-hiding');
        setTimeout(() => banner.remove(), 350);
    }

    // ========================================
    // Публичный API для сброса согласия
    // ========================================
    window.resetCookieConsent = function (event) {
        if (event) event.preventDefault();

        storage.remove(CONSENT_KEY);
        storage.remove(TIMESTAMP_KEY);
        blockAnalytics();
        blockMarketing();

        location.reload();
    };

    // ========================================
    // Публичный API для открытия настроек
    // ========================================
    window.openCookieSettings = function (event) {
        if (event) event.preventDefault();
        openSettingsPanel();
    };

    // ========================================
    // Делегирование кликов из футера:
    // - «Управление cookies» → открывает панель настроек
    // ========================================
    document.addEventListener('click', (e) => {
        const settingsLink = e.target.closest('[data-action="open-cookie-settings"]');
        if (settingsLink) {
            e.preventDefault();
            openSettingsPanel();
        }
    });
})();