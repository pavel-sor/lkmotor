import { csrfHeaders } from '/src/csrf.js';

// ========================================
// ЛОГИКА ФОРМ И КНОПОК ПЕРЕХОДА — hero.js
// ========================================

document.addEventListener('DOMContentLoaded', () => {
  const btnTransport = document.querySelector('.mirror-btn-left');
  const btnSupply = document.querySelector('.mirror-btn-right');
  const secTransport = document.getElementById('services-transport');
  const secSupply = document.getElementById('services-supply');

  if (!secTransport || !secSupply) return;

  // Флаг: блокирует автоскрытие во время программной прокрутки
  let isAutoScrolling = false;
  let scrollLockTimer = null;

  // ========================================
  // IntersectionObserver: следит за секциями услуг
  // ========================================
  const sectionObserver = new IntersectionObserver((entries) => {
    // ВАЖНО: если идёт начальное открытие или программная прокрутка — не трогаем
    if (isAutoScrolling) return;

    entries.forEach(entry => {
      const sec = entry.target;

      // Дополнительная защита: не закрываем секцию, если она была открыта меньше 1.5 сек назад
      if (sec.dataset.justOpened === '1') return;

      if (!entry.isIntersecting && sec.classList.contains('is-open')) {
        sec.classList.remove('is-open');
        if (btnTransport) btnTransport.classList.remove('active');
        if (btnSupply) btnSupply.classList.remove('active');
      }
    });
  }, {
    threshold: 0,
    rootMargin: '-115px 0px 0px 0px'
  });

  // ========================================
  // Открытие секции + плавная прокрутка
  // ========================================
  function openService(targetSec, targetBtn, otherSec, otherBtn, skipScroll = false) {
    const realTargetSec = targetSec || document.getElementById('services-transport');
    const realOtherSec = otherSec || document.getElementById('services-supply');
    const realTargetBtn = targetBtn || document.querySelector('.mirror-btn-left');
    const realOtherBtn = otherBtn || document.querySelector('.mirror-btn-right');

    if (realOtherSec) realOtherSec.classList.remove('is-open');
    if (realOtherBtn) realOtherBtn.classList.remove('active');

    if (realTargetSec) {
      realTargetSec.classList.add('is-open');
      // Помечаем: секция только что открыта — Observer её не трогает 1.5 сек
      realTargetSec.dataset.justOpened = '1';
      setTimeout(() => {
        if (realTargetSec) delete realTargetSec.dataset.justOpened;
      }, 1500);
    }
    if (realTargetBtn) realTargetBtn.classList.add('active');

    isAutoScrolling = true;
    if (scrollLockTimer) clearTimeout(scrollLockTimer);

    // Снимаем блокировку через 1.5 сек (хватит, чтобы Observer "успокоился")
    scrollLockTimer = setTimeout(() => {
      isAutoScrolling = false;
    }, 1500);

    const isSupply = realTargetSec && realTargetSec.id === 'services-supply';

    setTimeout(() => {
      if (!realTargetSec || isSupply || skipScroll) {
        return;
      }

      const headerOffset = 115;
      const elementPosition = realTargetSec.getBoundingClientRect().top;
      const offsetPosition = elementPosition + window.pageYOffset - headerOffset;

      window.scrollTo({
        top: offsetPosition,
        behavior: 'smooth'
      });
    }, 50);
  }

  // ========================================
  // Обработка прямого перехода по якорю
  // ========================================
  // Обработка прямого перехода по якорю
  if (window.location.hash === '#services-transport') {
    setTimeout(() => openService(secTransport, btnTransport, secSupply, btnSupply), 300);
  } else if (window.location.hash === '#services-supply') {
    setTimeout(() => openService(secSupply, btnSupply, secTransport, btnTransport), 300);
  }
  // ОТКРЫТИЕ "ПЕРЕВОЗКИ" ПО УМОЛЧАНИЮ (без скролла)
  else {
    setTimeout(() => {
      openService(secTransport, btnTransport, secSupply, btnSupply, true);
    }, 100); // небольшая задержка, чтобы DOM точно прогрузился
  }

  // ========================================
  // Кнопки зеркала на главном экране
  // ========================================
  if (btnTransport && btnSupply) {
    btnTransport.addEventListener('click', (e) => {
      e.preventDefault();
      openService(secTransport, btnTransport, secSupply, btnSupply);
    });

    btnSupply.addEventListener('click', (e) => {
      e.preventDefault();
      openService(secSupply, btnSupply, secTransport, btnTransport);
    });
  }

  // ========================================
  // Универсальное делегирование кликов по ссылкам на услуги
  // ========================================
  document.addEventListener('click', (e) => {
    const link = e.target.closest('a[href="#services-transport"], a[href="#services-supply"], a.menu-services-link');
    if (!link) return;

    e.preventDefault();

    // Закрываем бургер-меню при клике на «Услуги»
    const burgerBtn = document.getElementById('aboutBurgerBtn');
    const dropdown = document.getElementById('aboutDropdownMenu');
    if (burgerBtn) burgerBtn.classList.remove('active');
    if (dropdown) dropdown.classList.remove('show');

    const href = link.getAttribute('href');

    if (link.classList.contains('menu-services-link') || href === '#services-transport') {
      openService(secTransport, btnTransport, secSupply, btnSupply);
    } else if (href === '#services-supply') {
      openService(secSupply, btnSupply, secTransport, btnTransport);
    }
  });
});

// ========================================
// Обработка отправки форм предложений (.offer-form)
// ========================================
document.addEventListener('DOMContentLoaded', () => {
  const offerForms = document.querySelectorAll('.offer-form');

  offerForms.forEach(form => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();

      const submitBtn = form.querySelector('button[type="submit"]');
      const originalBtnText = submitBtn ? submitBtn.innerHTML : '';

      const nameInput = form.querySelector('input[name="name"]');
      const phoneInput = form.querySelector('input[name="phone"]');
      const emailInput = form.querySelector('input[name="email"]');
      const formTitle = form.querySelector('.form-title')?.textContent?.trim() || 'Заявка на расчет';

      const name = nameInput ? nameInput.value.trim() : '';
      const phone = phoneInput ? phoneInput.value.trim() : '';
      const email = emailInput ? emailInput.value.trim() : '';
      const websiteTrap = form.querySelector('input[name="website_trap"]')?.value || '';

      // === Проверка согласия ===
      const consent = form.querySelector('input[name="consent"]');
      if (consent && !consent.checked) {
        alert('Пожалуйста, подтвердите согласие на обработку персональных данных.');
        return;
      }

      if (!name || !phone) {
        alert('Пожалуйста, укажите ваше имя и контактный телефон.');
        return;
      }

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Отправка...';
      }

      try {
        const res = await fetch('/api/offer', {
          method: 'POST',
          headers: csrfHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            name,
            phone,
            email,
            service: formTitle,
            website_trap: websiteTrap,
            consent: true
          })
        });

        const data = await res.json();
        if (!res.ok) {
          alert(`❌ Ошибка: ${data.error || 'Не удалось отправить заявку'}`);
          return;
        }

        alert(`✅ Спасибо, ${name}!\nВаша заявка принята и направлена на почту info@lkmotor.ru.`);
        form.reset();
      } catch (err) {
        alert('❌ Ошибка сети при отправке заявки. Пожалуйста, свяжитесь с нами напрямую: +7 (846) 300-20-20');
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = originalBtnText;
        }
      }
    });
  });
});

// ========================================
// ПРИНУДИТЕЛЬНОЕ ВОЗОБНОВЛЕНИЕ ФОНОВОГО ВИДЕО (для iOS Safari)
// ========================================
document.addEventListener('DOMContentLoaded', () => {
  const video = document.querySelector('.hero-bg-video');
  if (!video) return;

  // 1. Возобновляем при возврате на страницу (из фона или другой вкладки)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && video.paused) {
      video.play().catch(() => {
        // Если браузер всё равно блокирует — игнорируем ошибку
      });
    }
  });

  // 2. Возобновляем, если видео остановилось само (не по клику пользователя)
  video.addEventListener('pause', () => {
    // Небольшая задержка, чтобы не мешать пользователю, если он сам поставил на паузу
    setTimeout(() => {
      if (video.paused && !document.hidden) {
        video.play().catch(() => { });
      }
    }, 300);
  });

  // 3. Принудительный старт после полной загрузки страницы
  video.addEventListener('loadeddata', () => {
    video.play().catch(() => { });
  });
});