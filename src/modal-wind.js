// ========================================
// УПРАВЛЕНИЕ МОДАЛЬНЫМИ ОКНАМИ — modal-wind.js
// ========================================

// Список всех модальных окон на странице — чтобы понимать, когда снимать класс с body
const ALL_MODAL_IDS = ['consultModal', 'vacancyModal', 'vacancyDescModal', 'serviceModal', 'supplyModal'];

function anyModalOpen() {
  return ALL_MODAL_IDS.some(id => {
    const el = document.getElementById(id);
    return el && el.style.display === 'flex';
  });
}

function syncBodyScrollLock() {
  if (anyModalOpen()) {
    document.body.classList.add('consult-modal-open');
  } else {
    document.body.classList.remove('consult-modal-open');
  }
}

// ========================================
// 1. МОДАЛЬНОЕ ОКНО КОНСУЛЬТАЦИИ
// ========================================
document.addEventListener('DOMContentLoaded', () => {
  const consultBtn = document.querySelector('.hero-consult-btn');
  const consultModal = document.getElementById('consultModal');
  const closeBtn = document.getElementById('consultModalClose');
  const consultForm = document.getElementById('consultModalForm');
  const phoneInput = document.getElementById('consultPhone');

  if (!consultBtn || !consultModal) return;

  // Открытие модального окна по клику на кнопку «Консультация»
  consultBtn.addEventListener('click', (e) => {
    e.preventDefault();
    consultModal.style.display = 'flex';
    syncBodyScrollLock();
  });

  // Функция закрытия
  function closeModal() {
    consultModal.style.display = 'none';
    syncBodyScrollLock();
  }

  // Закрытие по крестику
  closeBtn?.addEventListener('click', closeModal);

  // Закрытие по клику вне модального окна (на фон)
  consultModal.addEventListener('click', (e) => {
    if (e.target === consultModal) closeModal();
  });

  // Закрытие по клавише Esc — только если модалка реально открыта
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && consultModal.style.display === 'flex') closeModal();
  });

  // Маска телефона (+7 и 10 цифр)
  if (phoneInput) {
    phoneInput.addEventListener('focus', () => {
      if (!phoneInput.value.startsWith('+7')) {
        phoneInput.value = '+7 ';
      }
    });

    phoneInput.addEventListener('input', () => {
      let digits = phoneInput.value.replace(/\D/g, '');
      if (digits.startsWith('7')) {
        digits = digits.substring(1);
      }
      digits = digits.substring(0, 10);

      let formatted = '+7';
      if (digits.length > 0) formatted += ' (' + digits.substring(0, 3);
      if (digits.length >= 3) formatted += ') ' + digits.substring(3, 6);
      if (digits.length >= 6) formatted += '-' + digits.substring(6, 8);
      if (digits.length >= 8) formatted += '-' + digits.substring(8, 10);

      phoneInput.value = formatted;
    });
  }

  // Обработка отправки формы консультации
  if (consultForm) {
    consultForm.addEventListener('submit', async (e) => {
      e.preventDefault();

      const submitBtn = consultForm.querySelector('button[type="submit"]');
      const name = document.getElementById('consultName').value.trim();
      const rawPhone = phoneInput ? phoneInput.value.replace(/\D/g, '') : '';
      const product = document.getElementById('consultProduct').value;
      const trapValue = consultForm.querySelector('input[name="website_trap"]')?.value || '';

      // === Проверка согласия ===
      const consentInput = consultForm.querySelector('input[name="consent"]');
      if (consentInput && !consentInput.checked) {
        alert('Пожалуйста, подтвердите согласие на обработку персональных данных.');
        return;
      }

      if (!name) {
        alert('Пожалуйста, укажите ваше имя.');
        return;
      }

      if (rawPhone.length !== 11 || !rawPhone.startsWith('7')) {
        alert('Пожалуйста, введите корректный номер телефона (ровно 10 цифр после +7).');
        return;
      }

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Отправка...';
      }

      try {
        const res = await fetch('/api/consultation', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name,
            phone: phoneInput.value,
            product,
            website_trap: trapValue,
            consent: true
          })
        });

        const data = await res.json();

        if (!res.ok) {
          alert(`❌ Ошибка: ${data.error || 'Не удалось отправить заявку'}`);
          return;
        }

        alert(`✅ Спасибо, ${name}!\nВаша заявка на консультацию принята. Менеджер свяжется с вами по номеру ${phoneInput.value} в течение 15 минут.`);
        consultForm.reset();
        closeModal();
      } catch (err) {
        alert('ТЕХНИЧЕСКАЯ ОШИБКА: ' + err.message);
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = '<i class="fas fa-paper-plane"></i> Запросить консультацию';
        }
      }
    });
  }
});

// ========================================
// 2. МОДАЛЬНОЕ ОКНО ОТКЛИКА НА ВАКАНСИЮ
// ========================================
document.addEventListener('DOMContentLoaded', () => {
  // ВАЖНО: кнопки .vacancy-btn рендерятся динамически в vacancies.js,
  // поэтому используем делегирование кликов, а не querySelectorAll на старте
  const vacancyModal = document.getElementById('vacancyModal');
  const closeBtn = document.getElementById('vacancyModalClose');
  const vacancyForm = document.getElementById('vacancyModalForm');
  const vacancyTitleElem = document.getElementById('vacancyModalTitle');
  const vacancyPositionInput = document.getElementById('vacancyPositionInput');
  const vacancyPhoneInput = document.getElementById('vacancyPhone');

  if (!vacancyModal) return;

  function closeVacancyModal() {
    vacancyModal.style.display = 'none';
    syncBodyScrollLock();
  }

  // Делегирование: ловим клики по .vacancy-btn в любом месте документа,
  // в том числе по динамически отрисованным карточкам вакансий
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.vacancy-btn');
    if (!btn) return;

    e.preventDefault();

    const card = btn.closest('.vacancy-card');
    const title = card ? card.querySelector('.vacancy-title')?.textContent.trim() : 'Вакансия';

    if (vacancyTitleElem) vacancyTitleElem.textContent = `Отклик: ${title}`;
    if (vacancyPositionInput) vacancyPositionInput.value = title || 'Вакансия';

    vacancyModal.style.display = 'flex';
    syncBodyScrollLock();
  });

  closeBtn?.addEventListener('click', closeVacancyModal);
  vacancyModal.addEventListener('click', (e) => {
    if (e.target === vacancyModal) closeVacancyModal();
  });

  // Esc — только если модалка реально открыта
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && vacancyModal.style.display === 'flex') closeVacancyModal();
  });

  // Маска телефона для формы вакансий
  if (vacancyPhoneInput) {
    vacancyPhoneInput.addEventListener('focus', () => {
      if (!vacancyPhoneInput.value.startsWith('+7')) {
        vacancyPhoneInput.value = '+7 ';
      }
    });

    vacancyPhoneInput.addEventListener('input', () => {
      let digits = vacancyPhoneInput.value.replace(/\D/g, '');
      if (digits.startsWith('7')) {
        digits = digits.substring(1);
      }
      digits = digits.substring(0, 10);

      let formatted = '+7';
      if (digits.length > 0) formatted += ' (' + digits.substring(0, 3);
      if (digits.length >= 3) formatted += ') ' + digits.substring(3, 6);
      if (digits.length >= 6) formatted += '-' + digits.substring(6, 8);
      if (digits.length >= 8) formatted += '-' + digits.substring(8, 10);

      vacancyPhoneInput.value = formatted;
    });
  }

  if (vacancyForm) {
    vacancyForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const submitBtn = vacancyForm.querySelector('button[type="submit"]');
      const name = document.getElementById('vacancyName').value.trim();
      const rawPhone = vacancyPhoneInput ? vacancyPhoneInput.value.replace(/\D/g, '') : '';
      const position = vacancyPositionInput.value;
      const comment = document.getElementById('vacancyComment').value.trim();
      const trapVacancy = vacancyForm.querySelector('input[name="website_trap"]')?.value || '';

      // === Проверка согласия ===
      const consentInput = vacancyForm.querySelector('input[name="consent"]');
      if (consentInput && !consentInput.checked) {
        alert('Пожалуйста, подтвердите согласие на обработку персональных данных.');
        return;
      }

      if (!name) {
        alert('Пожалуйста, укажите ваше имя.');
        return;
      }

      if (rawPhone.length !== 11 || !rawPhone.startsWith('7')) {
        alert('Пожалуйста, введите корректный номер телефона (ровно 10 цифр после +7).');
        return;
      }

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Отправка...';
      }

      try {
        const res = await fetch('/api/consultation', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name,
            phone: vacancyPhoneInput.value,
            product: `Вакансия: ${position} | Комментарий: ${comment}`,
            website_trap: trapVacancy,
            consent: true
          })
        });

        const data = await res.json();
        if (!res.ok) {
          alert(`❌ Ошибка: ${data.error || 'Не удалось отправить отклик'}`);
          return;
        }

        alert(`✅ Спасибо, ${name}!\nВаш отклик на вакансию «${position}» успешно отправлен. Мы свяжемся с вами в ближайшее время.`);
        vacancyForm.reset();
        closeVacancyModal();
      } catch (err) {
        alert('❌ Ошибка сети при отправке отклика. Пожалуйста, позвоните нам: +7 (846) 300-20-20');
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = '<i class="fas fa-paper-plane"></i> Отправить отклик';
        }
      }
    });
  }
});