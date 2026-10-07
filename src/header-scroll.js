document.addEventListener('DOMContentLoaded', () => {
    const header = document.querySelector('header');
    const newsSection = document.querySelector('.news-section');

    if (!header) return;

    const updateHeaderBackground = () => {
        // Если мы находимся на странице с секцией новостей, проверяем её положение
        if (newsSection) {
            const newsRect = newsSection.getBoundingClientRect();
            // Хедер меняет цвет, как только доходим до новостей или прокрутили страницу ниже 60px
            if (newsRect.top <= 60 || window.scrollY > 60) {
                header.classList.add('scrolled');
            } else {
                header.classList.remove('scrolled');
            }
        } else {
            // Для страниц без секции новостей (например, если шапка просто прокручена)
            if (window.scrollY > 60) {
                header.classList.add('scrolled');
            } else {
                header.classList.remove('scrolled');
            }
        }
    };

    // Слушаем обычный скролл
    window.addEventListener('scroll', updateHeaderBackground);

    // Перехватываем клики по якорным ссылкам, чтобы хедер обновлял цвет мгновенно
    document.querySelectorAll('a[href^="#"]').forEach(anchor => {
        anchor.addEventListener('click', () => {
            // Даем небольшой таймаут на завершение скролла браузером
            setTimeout(updateHeaderBackground, 50);
            setTimeout(updateHeaderBackground, 300); // контрольная проверка по окончании анимации скролла
        });
    });
    
    // Проверяем положение сразу при загрузке страницы
    updateHeaderBackground();
});