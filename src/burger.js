document.addEventListener('DOMContentLoaded', () => {
  const burgerBtn = document.getElementById('aboutBurgerBtn');
  const dropdownMenu = document.getElementById('aboutDropdownMenu');

  if (!burgerBtn || !dropdownMenu) return;

  // Открытие/закрытие по клику на бургер
  burgerBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    burgerBtn.classList.toggle('active');
    dropdownMenu.classList.toggle('show');
  });

  // Закрытие при клике на любую ссылку в меню
  dropdownMenu.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => {
      burgerBtn.classList.remove('active');
      dropdownMenu.classList.remove('show');
    });
  });

  // Закрытие при клике снаружи
  document.addEventListener('click', (e) => {
    if (!burgerBtn.contains(e.target) && !dropdownMenu.contains(e.target)) {
      burgerBtn.classList.remove('active');
      dropdownMenu.classList.remove('show');
    }
  });

  // Закрытие по клавише Esc
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      burgerBtn.classList.remove('active');
      dropdownMenu.classList.remove('show');
    }
  });
});