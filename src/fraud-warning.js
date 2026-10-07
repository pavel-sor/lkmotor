// ========================================
// МОДАЛЬНОЕ ОКНО: ОСТОРОЖНО, МОШЕННИКИ
// ========================================

document.addEventListener('DOMContentLoaded', () => {
  const openBtn = document.getElementById('headerWarningBtn');
  const modal = document.getElementById('fraudWarningModal');
  const closeBtn = document.getElementById('fraudModalClose');

  if (!openBtn || !modal) return;

  function openModal(e) {
    if (e) e.preventDefault();
    modal.style.display = 'flex';
    document.body.classList.add('fraud-modal-open');
  }

  function closeModal() {
    modal.style.display = 'none';
    document.body.classList.remove('fraud-modal-open');
  }

  openBtn.addEventListener('click', openModal);
  closeBtn?.addEventListener('click', closeModal);

  // Закрытие по клику на фон
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  // Закрытие по Escape
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal.style.display === 'flex') closeModal();
  });
});