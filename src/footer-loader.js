document.addEventListener("DOMContentLoaded", function() {
  const placeholder = document.getElementById('footer-placeholder');
  if (placeholder) {
    fetch('/footer.html')
      .then(response => {
        if (!response.ok) throw new Error('Не удалось загрузить футер');
        return response.text();
      })
      .then(data => {
        placeholder.outerHTML = data; // Заменяет плейсхолдер на реальный HTML футера
      })
      .catch(error => console.error('Ошибка загрузки футера:', error));
  }
});