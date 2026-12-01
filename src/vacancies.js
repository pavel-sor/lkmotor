// ========================================
// Защита от XSS (только для полей, созданных админом)
// ========================================
function escapeHtml(text) {
  if (!text) return '';
  return text.toString()
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

document.addEventListener('DOMContentLoaded', async () => {
  const vacanciesGrid = document.getElementById('homeVacanciesGrid');
  if (!vacanciesGrid) return;

  try {
    const res = await fetch('/api/vacancies');
    if (!res.ok) return;
    const vacancies = await res.json();

    if (!vacancies || vacancies.length === 0) {
      vacanciesGrid.innerHTML = '<p style="grid-column: 1/-1; text-align: center; color: #64748b;">В данный момент открытых вакансий нет.</p>';
      return;
    }

    // Сохраняем вакансии в глобальную переменную, чтобы модалка могла брать описание
    window.__vacanciesData = vacancies;

    vacanciesGrid.innerHTML = vacancies.map(v => `
      <div class="vacancy-card">
        <div class="vacancy-info">
          <h3 class="vacancy-title">${escapeHtml(v.title)}</h3>
          <p class="vacancy-details"><i class="fas fa-map-marker-alt"></i> ${escapeHtml(v.details)}</p>

          <button type="button" class="vacancy-desc-link" data-vacancy-id="${escapeHtml(v.id)}">
            Подробнее <i class="fas fa-arrow-right"></i>
          </button>
        </div>
        <button type="button" class="vacancy-btn">Откликнуться</button>
      </div>
    `).join('');

    // Управляем классами в зависимости от точного количества вакансий
    vacanciesGrid.classList.remove('single-item', 'two-items');
    if (vacancies.length === 1) {
      vacanciesGrid.classList.add('single-item');
    } else if (vacancies.length === 2) {
      vacanciesGrid.classList.add('two-items');
    }

    // ✅ Инициализация модального окна описания
    // Логика отклика на вакансию остаётся в modal-wind.js — не дублируем её здесь
    initVacancyDescModal();

  } catch (err) {
    console.error('Ошибка загрузки вакансий на сайте:', err);
  }
});

// ========================================
// Модальное окно описания вакансии
// ========================================
function initVacancyDescModal() {
  if (window.__vacancyDescModalInited) return;
  window.__vacancyDescModalInited = true;

  const modal = document.getElementById('vacancyDescModal');
  const closeBtn = document.getElementById('vacancyDescModalClose');
  const titleEl = document.getElementById('vacancyDescModalTitle');
  const subtitleEl = document.getElementById('vacancyDescModalSubtitle');
  const contentEl = document.getElementById('vacancyDescModalContent');
  const applyBtn = document.getElementById('vacancyDescApplyBtn');

  if (!modal) return;

  let currentVacancy = null;

  function openModal(vacancyId) {
    const list = window.__vacanciesData || [];
    const vacancy = list.find(v => String(v.id) === String(vacancyId));
    if (!vacancy) return;

    currentVacancy = vacancy;

    titleEl.textContent = vacancy.title || 'Вакансия';
    subtitleEl.textContent = vacancy.details || '';
    // Если DOMPurify подключён — санитизируем, иначе fallback на innerHTML
    const rawDesc = vacancy.description || vacancy.desc || '<p>Описание скоро появится.</p>';
    contentEl.innerHTML = window.DOMPurify
      ? window.DOMPurify.sanitize(rawDesc)
      : rawDesc;

    modal.style.display = 'flex';
    document.body.classList.add('consult-modal-open');
  }

  function closeModal() {
    modal.style.display = 'none';
    currentVacancy = null;

    // Снимаем класс только если ни одна другая модалка не открыта
    const anyOpen = ['consultModal', 'vacancyModal', 'vacancyDescModal', 'serviceModal', 'supplyModal']
      .some(id => {
        const el = document.getElementById(id);
        return el && el.style.display === 'flex';
      });

    if (!anyOpen) {
      document.body.classList.remove('consult-modal-open');
    }
  }

  // Клик по ссылке «Подробнее» (делегирование)
  document.addEventListener('click', (e) => {
    const link = e.target.closest('.vacancy-desc-link');
    if (!link) return;
    e.preventDefault();
    openModal(link.dataset.vacancyId);
  });

  closeBtn?.addEventListener('click', closeModal);

  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal.style.display === 'flex') closeModal();
  });

  // Кнопка «Откликнуться» внутри модалки описания:
  // закрываем описание и эмулируем клик по кнопке .vacancy-btn в соответствующей карточке,
  // чтобы вся логика формы отклика оставалась в modal-wind.js
  applyBtn?.addEventListener('click', () => {
    if (!currentVacancy) return;

    const card = document.querySelector(`.vacancy-card .vacancy-desc-link[data-vacancy-id="${CSS.escape(String(currentVacancy.id))}"]`)
      ?.closest('.vacancy-card');

    closeModal();

    if (card) {
      const applyButton = card.querySelector('.vacancy-btn');
      if (applyButton) {
        applyButton.click();
        return;
      }
    }

    // Fallback: если карточку не нашли — открываем модалку отклика вручную
    const vacancyModal = document.getElementById('vacancyModal');
    const vacancyTitleElem = document.getElementById('vacancyModalTitle');
    const vacancyPositionInput = document.getElementById('vacancyPositionInput');

    if (vacancyModal) {
      if (vacancyTitleElem) vacancyTitleElem.textContent = `Отклик: ${currentVacancy.title}`;
      if (vacancyPositionInput) vacancyPositionInput.value = currentVacancy.title;
      vacancyModal.style.display = 'flex';
      document.body.classList.add('consult-modal-open');
    }
  });
}