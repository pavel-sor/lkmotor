// ===== Модалка «Задать свой вопрос» (ЧАВО) =====
const faqModal = document.getElementById('faqQuestionModal');
const faqModalClose = document.getElementById('faqQuestionModalClose');
const faqForm = document.getElementById('faqQuestionForm');

document.querySelectorAll('.open-faq-question-modal').forEach(btn => {
  btn.addEventListener('click', () => {
    if (faqModal) faqModal.style.display = 'flex';
  });
});

faqModalClose?.addEventListener('click', () => {
  faqModal.style.display = 'none';
});

faqModal?.addEventListener('click', (e) => {
  if (e.target === faqModal) faqModal.style.display = 'none';
});

faqForm?.addEventListener('submit', async (e) => {
  e.preventDefault();

  const fd = new FormData(faqForm);
  const payload = {
    name: fd.get('name'),
    phone: fd.get('phone'),
    // Вопрос уходит в поле product, чтобы не менять схему БД
    product: 'Вопрос из ЧАВО: ' + (fd.get('question') || '').slice(0, 300),
    consent: fd.get('consent') === 'on',
    website_trap: fd.get('website_trap') || ''
  };

  const submitBtn = faqForm.querySelector('button[type="submit"]');
  submitBtn.disabled = true;

  try {
    const r = await fetch('/api/consultation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await r.json();

    if (r.ok && data.success) {
      faqForm.reset();
      faqModal.style.display = 'none';
      alert('Спасибо! Ваш вопрос отправлен, специалист свяжется с вами.');
    } else {
      alert(data.error || 'Не удалось отправить вопрос. Попробуйте позже.');
    }
  } catch (err) {
    console.error(err);
    alert('Ошибка сети. Попробуйте позже.');
  } finally {
    submitBtn.disabled = false;
  }
});