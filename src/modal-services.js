// ========================================
// УПРАВЛЕНИЕ МОДАЛЬНЫМИ ОКНАМИ УСЛУГ — modal-services.js
// ========================================

document.addEventListener('DOMContentLoaded', () => {
  // Универсальная функция инициализации модального окна
  function setupServiceModal(modalId, btnClass, defaultServiceTitle) {
    const modal = document.getElementById(modalId);
    if (!modal) return;

    const closeBtn = modal.querySelector('.consult-modal-close');
    const form = modal.querySelector('form');
    const btns = document.querySelectorAll(btnClass);
    const titleElem = modal.querySelector('.consult-title');
    const phoneInput = form?.querySelector('input[name="phone"]');

    function openModal() {
      if (titleElem) titleElem.textContent = defaultServiceTitle;
      modal.style.display = 'flex';
      document.body.classList.add('consult-modal-open');
    }

    function closeModal() {
      modal.style.display = 'none';
      document.body.classList.remove('consult-modal-open');
    }

    btns.forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        openModal();
      });
    });

    closeBtn?.addEventListener('click', closeModal);
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeModal();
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

    // Обработка отправки формы
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();

        const submitBtn = form.querySelector('button[type="submit"]');
        // === Проверка согласия на обработку ПДн ===
        const consentInput = form.querySelector('input[name="consent"]');
        if (consentInput && !consentInput.checked) {
          alert('Пожалуйста, подтвердите согласие на обработку персональных данных.');
          return;
        }
        const nameInput = form.querySelector('input[name="name"]');
        const emailInput = form.querySelector('input[name="email"]');
        const trapValue = form.querySelector('input[name="website_trap"]')?.value || '';

        const name = nameInput ? nameInput.value.trim() : '';
        const rawPhone = phoneInput ? phoneInput.value.replace(/\D/g, '') : '';
        const email = emailInput ? emailInput.value.trim() : '';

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
              email,
              product: defaultServiceTitle,
              website_trap: trapValue,
              consent: true
            })
          });

          const data = await res.json();

          if (!res.ok) {
            alert(`❌ Ошибка: ${data.error || 'Не удалось отправить заявку'}`);
            return;
          }

          alert(`✅ Спасибо, ${name}!\nВаша заявка на «${defaultServiceTitle}» успешно принята. Мы свяжемся с вами в течение 15 минут.`);
          form.reset();
          closeModal();
        } catch (err) {
          alert('ТЕХНИЧЕСКАЯ ОШИБКА: ' + err.message);
        } finally {
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = '<i class="fas fa-paper-plane"></i> Отправить заявку';
          }
        }
      });
    }
  }

  // Инициализация окна для Перевозки
  setupServiceModal('serviceModal', '.open-consult-modal', 'Перевозка опасного груза');

  // Инициализация окна для Поставки
  setupServiceModal('supplyModal', '.open-supply-modal', 'Поставка нефтепродуктов');
});