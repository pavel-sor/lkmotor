// ========================================
// КНОПКА «НАВЕРХ» — scroll-to-top.js
// ========================================

document.addEventListener('DOMContentLoaded', () => {
  // Если кнопка уже есть — не дублируем
  if (document.querySelector('.scroll-to-top')) return;

  // Создаём кнопку
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'scroll-to-top';
  btn.setAttribute('aria-label', 'Наверх');
  btn.setAttribute('title', 'Наверх');
  btn.innerHTML = '<i class="fas fa-arrow-up"></i>';
  document.body.appendChild(btn);

  // Показывать кнопку после прокрутки на 300px
  const SHOW_AFTER = 300;

  const onScroll = () => {
    if (window.scrollY > SHOW_AFTER) {
      btn.classList.add('is-visible');
    } else {
      btn.classList.remove('is-visible');
    }
  };

  // Throttle через rAF, чтобы не дёргать layout на каждом скролле
  let ticking = false;
  window.addEventListener('scroll', () => {
    if (!ticking) {
      requestAnimationFrame(() => {
        onScroll();
        ticking = false;
      });
      ticking = true;
    }
  }, { passive: true });

  // Клик → плавный скролл наверх
  btn.addEventListener('click', () => {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({
      top: 0,
      behavior: reduceMotion ? 'auto' : 'smooth'
    });
  });

  // Проверяем начальное положение (если страница открылась уже прокрученной)
  onScroll();
});