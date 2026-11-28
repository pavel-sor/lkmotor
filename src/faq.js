// ========================================
// АККОРДЕОН ЧАВО — faq.js
// Логика "шторки": список скрыт по умолчанию, 
// при открытии — открыт только первый вопрос.
// ========================================

document.addEventListener('DOMContentLoaded', () => {
  const faqList = document.querySelector('.faq-list');
  const toggleBtn = document.getElementById('faqToggleAllBtn');
  const ctaBanner = document.querySelector('.faq-mirror-banner');
  const items = Array.from(document.querySelectorAll('.faq-item'));
  
  if (!faqList || !toggleBtn || !items.length) return;

  // 1. Инициализация: скрываем список и баннер при загрузке
  faqList.classList.add('is-hidden');
  if (ctaBanner) ctaBanner.classList.add('is-hidden');
  
  toggleBtn.innerHTML = '<i class="fas fa-chevron-down"></i> Показать вопросы';

  // 2. Обработчик клика по кнопке
  toggleBtn.addEventListener('click', () => {
    const isHidden = faqList.classList.contains('is-hidden');
    
    if (isHidden) {
      // РАЗВОРАЧИВАЕМ СПИСОК
      faqList.classList.remove('is-hidden');
      if (ctaBanner) ctaBanner.classList.remove('is-hidden');
      toggleBtn.innerHTML = '<i class="fas fa-chevron-up"></i> Скрыть вопросы';
      
      // Сворачиваем ВСЕ вопросы, кроме первого
      items.forEach((item, index) => {
        item.open = (index === 0);
      });
      
      // Плавно скроллим к началу секции, чтобы пользователь увидел вопросы
      setTimeout(() => {
        const yOffset = -80;
        const y = faqList.getBoundingClientRect().top + window.pageYOffset + yOffset;
        window.scrollTo({ top: y, behavior: 'smooth' });
      }, 100);
      
    } else {
      // СВОРАЧИВАЕМ СПИСОК
      faqList.classList.add('is-hidden');
      if (ctaBanner) ctaBanner.classList.add('is-hidden');
      toggleBtn.innerHTML = '<i class="fas fa-chevron-down"></i> Показать вопросы';
      
      // Плавно скроллим к заголовку секции
      setTimeout(() => {
        const faqSection = document.querySelector('.faq-section');
        const yOffset = -100;
        const y = faqSection.getBoundingClientRect().top + window.pageYOffset + yOffset;
        window.scrollTo({ top: y, behavior: 'smooth' });
      }, 100);
    }
  });

  // 3. Внутренний аккордеон (открыт только один)
  items.forEach((item) => {
    item.addEventListener('toggle', () => {
      if (item.open) {
        items.forEach((other) => {
          if (other !== item && other.open) {
            other.open = false;
          }
        });
      }
    });
  });
});