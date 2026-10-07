document.addEventListener('DOMContentLoaded', () => {
    const buttons = document.querySelectorAll('.about-tab-btn');
    const panes = document.querySelectorAll('.about-tab-pane');

    if (!buttons.length || !panes.length) return;

    buttons.forEach(btn => {
        btn.addEventListener('click', () => {
            buttons.forEach(b => b.classList.remove('active'));
            panes.forEach(p => p.classList.remove('active'));

            btn.classList.add('active');
            const targetId = btn.getAttribute('data-target');
            const targetPane = document.getElementById(targetId);
            
            if (targetPane) {
                targetPane.classList.add('active');
            }
        });
    });
});