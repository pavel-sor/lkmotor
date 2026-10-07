import { csrfHeaders } from '/src/csrf.js';

document.addEventListener('DOMContentLoaded', async () => {
    try {
        const res = await fetch('/api/me');
        if (!res.ok) {
            window.location.href = 'admin/login.html';
            return;
        }
        const currentUser = await res.json();

        const daysLeft = calculateDaysLeft(currentUser.contractEndDate);

        if (currentUser.role === 'client' && daysLeft < 0) {
            lockCabinetAccess(currentUser);
            return;
        }

        initUserProfile(currentUser, daysLeft);
        initCatalog(currentUser);
        initOrderAction(currentUser);
        initAuthButton(currentUser);
        initNavigation();
        initRenewalButtons(currentUser);

        if (currentUser.role === 'client' && daysLeft <= 30 && daysLeft >= 0) {
            checkDailyExpiryNotification(currentUser, daysLeft);
        }
    } catch (e) {
        window.location.href = 'admin/login.html';
    }
});

function calculateDaysLeft(endDateStr) {
    if (!endDateStr) return 999;
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const [y, m, d] = endDateStr.split('-').map(Number);
    const end = new Date(y, m - 1, d);
    end.setHours(0, 0, 0, 0);

    const diffMs = end.getTime() - today.getTime();
    return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

function formatDateRu(dateStr) {
    if (!dateStr) return '—';
    const [y, m, d] = dateStr.split('-');
    return `${d}.${m}.${y}`;
}

function lockCabinetAccess(user) {
    const lockOverlay = document.getElementById('contractExpiredOverlay');
    if (!lockOverlay) return;

    lockOverlay.style.display = 'flex';
    document.body.style.overflow = 'hidden';

    document.getElementById('lockContractNumber').textContent = user.contractNumber || 'Б/Н';
    document.getElementById('lockEndDate').textContent = formatDateRu(user.contractEndDate);
    document.getElementById('lockManagerName').textContent = user.managerName || 'Дежурный менеджер';

    const phone = user.managerPhone || '+7 (939) 701-44-09';
    document.getElementById('lockManagerPhoneText').textContent = phone;
    document.getElementById('lockManagerPhoneBtn').href = `tel:${phone.replace(/[^0-9+]/g, '')}`;

    document.getElementById('btnRequestRenewalLock')?.addEventListener('click', () => {
        handleRenewalRequest(user);
    });

    document.getElementById('btnLockLogout')?.addEventListener('click', async () => {
        try {
            await fetch('/api/logout', {
                method: 'POST',
                headers: csrfHeaders()
            });
        } catch (e) { }
        window.location.href = 'admin/login.html';
    });
}

function checkDailyExpiryNotification(user, daysLeft) {
    const todayKey = new Date().toISOString().split('T')[0];
    const storageKey = `expiry_notice_date_${user.username}`;
    const lastNotifiedDate = localStorage.getItem(storageKey);

    const topBanner = document.getElementById('topExpiryNoticeBanner');
    if (topBanner) {
        topBanner.style.display = 'flex';
        document.getElementById('bannerDaysLeft').textContent = `${daysLeft} дн.`;
        document.getElementById('bannerEndDate').textContent = formatDateRu(user.contractEndDate);
    }

    if (lastNotifiedDate !== todayKey) {
        const modal = document.getElementById('expiryWarningModal');
        if (modal) {
            document.getElementById('warnContractNum').textContent = user.contractNumber || 'Б/Н';
            document.getElementById('warnDaysLeft').textContent = `${daysLeft} дн.`;
            document.getElementById('warnEndDate').textContent = formatDateRu(user.contractEndDate);
            modal.style.display = 'flex';

            document.getElementById('btnModalClose').addEventListener('click', () => {
                modal.style.display = 'none';
                localStorage.setItem(storageKey, todayKey);
            });

            document.getElementById('btnModalExtend').addEventListener('click', () => {
                modal.style.display = 'none';
                localStorage.setItem(storageKey, todayKey);
                handleRenewalRequest(user);
            });
        }
    }
}

async function handleRenewalRequest(user) {
    const confirmed = confirm(
        `Отправить заявку на продление доступа по договору ${user.contractNumber || 'Б/Н'}?\n\n` +
        `Заявка уйдёт в офис, менеджер ${user.managerName || 'дежурный'} (${user.managerPhone || '—'}) свяжется с вами.`
    );

    if (!confirmed) return;

    const btn = event?.target;
    const originalText = btn ? btn.innerHTML : '';
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Отправка...';
    }

    try {
        const res = await fetch('/api/renewal-request', {
            method: 'POST',
            headers: csrfHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ comment: '' })
        });

        const data = await res.json();

        if (!res.ok) {
            alert(`❌ Ошибка: ${data.error || 'Не удалось отправить заявку'}`);
            return;
        }

        alert(
            `✅ Заявка на продление №${data.requestId} отправлена!\n\n` +
            `Менеджер ${user.managerName || ''} (${user.managerPhone || '—'}) свяжется с вами в ближайшее время.`
        );
        showToast('✅ Заявка отправлена менеджеру');
    } catch (err) {
        alert('❌ Ошибка сети. Пожалуйста, позвоните нам: +7 (846) 300-20-20');
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = originalText;
        }
    }
}

function initRenewalButtons(user) {
    document.getElementById('btnBannerExtend')?.addEventListener('click', () => handleRenewalRequest(user));
    document.getElementById('navExtendBtn')?.addEventListener('click', () => handleRenewalRequest(user));
}

function initUserProfile(user, daysLeft) {
    const userCompanyName = document.getElementById('userCompanyName');
    const userEmailBadge = document.getElementById('userEmailBadge');

    const companyName = user.company || user.username;
    if (userCompanyName) userCompanyName.textContent = companyName;
    if (userEmailBadge && user.email) userEmailBadge.textContent = user.email;

    const dashContract = document.getElementById('dashContract');
    const dashContractStatus = document.getElementById('dashContractStatus');
    const dashContractPeriod = document.getElementById('dashContractPeriod');
    const dashManager = document.getElementById('dashManager');
    const dashManagerPhone = document.getElementById('dashManagerPhone');
    const dashProductType = document.getElementById('dashProductType');

    const productText = Array.isArray(user.productTypes) && user.productTypes.length > 0
        ? user.productTypes.join(', ')
        : 'По спецификации';

    if (dashContract) dashContract.textContent = user.contractNumber || '№ Не указан';
    if (dashProductType) dashProductType.textContent = productText;
    if (dashManager) dashManager.textContent = user.managerName || 'Дежурный менеджер';
    if (dashManagerPhone) dashManagerPhone.textContent = user.managerPhone || '—';

    if (dashContractPeriod) {
        dashContractPeriod.innerHTML = `${formatDateRu(user.contractStartDate)} — <strong>${formatDateRu(user.contractEndDate)}</strong>`;
    }

    if (dashContractStatus) {
        if (daysLeft <= 30) {
            dashContractStatus.textContent = `Истекает (${daysLeft} дн.)`;
            dashContractStatus.style.background = '#fef3c7';
            dashContractStatus.style.color = '#b45309';
        } else {
            dashContractStatus.textContent = 'Действует';
            dashContractStatus.style.background = '';
            dashContractStatus.style.color = '';
        }
    }

    document.getElementById('infoCompany').textContent = companyName;
    document.getElementById('infoEmail').textContent = user.email || 'Не указан';

    const infoClientPhone = document.getElementById('infoClientPhone');
    if (infoClientPhone) infoClientPhone.textContent = user.phone || 'Не указан';

    document.getElementById('infoContract').textContent = user.contractNumber || 'Не оформлен';
    document.getElementById('infoContractDates').textContent = `с ${formatDateRu(user.contractStartDate)} по ${formatDateRu(user.contractEndDate)}`;
    document.getElementById('infoProduct').textContent = productText;
    document.getElementById('infoManager').textContent = `${user.managerName || 'Отдел логистики'} (${user.managerPhone || '—'})`;
    document.getElementById('infoAddress').textContent = user.deliveryAddress || 'Самовывоз / Уточняется';

    const bottomCallBtn = document.getElementById('bottomCallBtn');
    if (bottomCallBtn && user.managerPhone) {
        bottomCallBtn.href = `tel:${user.managerPhone.replace(/[^0-9+]/g, '')}`;
    }
}

const allProductsCatalog = [
    { name: 'СУГ (пропан-бутан)', desc: 'Сжиженный газ для АГЗС и предприятий.', icon: 'fa-gas-pump', status: 'В наличии' },
    { name: 'СПБТ ГОСТ Р 52087-2018', desc: 'Смесь пропана и бутана технических фракций.', icon: 'fa-fire-flame-simple', status: 'В наличии' },
    { name: 'ПБА (пропан-бутан автомобильный)', desc: 'Автомобильный сжиженный газ повышенной очистки.', icon: 'fa-gas-pump', status: 'В наличии' },
    { name: 'Дизельное топливо Евро-5', desc: 'Летнее / Зимнее топливо прямым наливом.', icon: 'fa-truck-droplet', status: 'В наличии' },
    { name: 'Бензин АИ-92', desc: 'Регулярное высокооктановое моторное топливо.', icon: 'fa-charging-station', status: 'В наличии' },
    { name: 'Бензин АИ-95', desc: 'Премиальное высокооктановое моторное топливо.', icon: 'fa-charging-station', status: 'В наличии' },
    { name: 'Мазут топочный М-100', desc: 'Топливный мазут для котельных и ТЭЦ.', icon: 'fa-oil-can', status: 'Под заказ' },
    { name: 'Битум дорожный БНД 60/90', desc: 'Вяжущий нефтяной дорожный битум.', icon: 'fa-road', status: 'В наличии' },
    { name: 'Газовый конденсат', desc: 'Стабильный/нестабильный газовый конденсат.', icon: 'fa-flask', status: 'Под заказ' }
];

function initCatalog(user) {
    const catalogContainer = document.getElementById('catalog');
    if (!catalogContainer) return;

    catalogContainer.innerHTML = '';

    const allowedProducts = Array.isArray(user.productTypes) ? user.productTypes : [];

    const userProducts = allProductsCatalog.filter(prod =>
        allowedProducts.some(allowed => allowed.toLowerCase() === prod.name.toLowerCase())
    );

    if (userProducts.length === 0) {
        catalogContainer.innerHTML = `
            <div class="catalog-empty">
                <i class="fas fa-info-circle"></i>
                <div>По вашему договору не назначены виды продукции. Обратитесь к вашему персональному менеджеру.</div>
            </div>
        `;
        return;
    }

    userProducts.forEach(prod => {
        const card = document.createElement('div');
        card.className = 'product-card';
        card.innerHTML = `
            <div class="icon"><i class="fas ${prod.icon}"></i></div>
            <div class="name">${prod.name}</div>
            <div class="desc">${prod.desc}</div>
            <div class="status-tag by-contract">✓ По вашему договору</div>
            <button type="button" class="btn-add" data-name="${prod.name}">
                <i class="fas fa-check"></i> Выбрать для заявки
            </button>
        `;
        catalogContainer.appendChild(card);
    });

    catalogContainer.addEventListener('click', (e) => {
        const btn = e.target.closest('.btn-add');
        if (!btn) return;

        const prodName = btn.getAttribute('data-name');
        const productInput = document.getElementById('orderProductInput');
        const volumeInput = document.getElementById('orderVolumeInput');

        if (productInput) {
            productInput.value = prodName;
        }
        if (volumeInput) {
            volumeInput.focus();
        }

        showToast(`Выбрано: ${prodName}`);
        document.getElementById('orderSection')?.scrollIntoView({ behavior: 'smooth' });
    });
}

function initOrderAction(currentUser) {
    const btnSendOrder = document.getElementById('btnSendOrder');
    const productInput = document.getElementById('orderProductInput');
    const volumeInput = document.getElementById('orderVolumeInput');
    const unitInput = document.getElementById('orderUnitInput');
    const commentInput = document.getElementById('orderCommentInput');

    if (!btnSendOrder) return;

    btnSendOrder.addEventListener('click', async () => {
        const productText = productInput ? productInput.value.trim() : '';
        const volumeText = volumeInput ? volumeInput.value.trim() : '';
        const unitText = unitInput ? unitInput.value : 'тонн';
        const commentText = commentInput ? commentInput.value.trim() : '';

        // Жёсткая валидация
        if (!productText) {
            alert('Пожалуйста, выберите продукцию (нажмите «Выбрать для заявки» в каталоге).');
            document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
            return;
        }

        if (!volumeText) {
            alert('Пожалуйста, укажите объём поставки.');
            volumeInput?.focus();
            return;
        }

        const volumeNum = parseFloat(volumeText.replace(',', '.'));
        if (isNaN(volumeNum) || volumeNum <= 0) {
            alert('Объём должен быть числом больше 0.');
            volumeInput?.focus();
            return;
        }

        const confirmed = confirm(
            `Отправить заявку на поставку продукции?\n\n` +
            `• Продукция: ${productText}\n` +
            `• Объём: ${volumeNum} ${unitText}\n` +
            `• Комментарий: ${commentText || '—'}\n` +
            `• Договор: ${currentUser.contractNumber || 'Б/Н'}\n` +
            `• Срок договора: до ${formatDateRu(currentUser.contractEndDate)}\n` +
            `• Адрес доставки: ${currentUser.deliveryAddress || 'Не указан'}\n` +
            `• Менеджер: ${currentUser.managerName || 'Дежурный'} (${currentUser.managerPhone || '—'})`
        );

        if (!confirmed) return;

        const originalText = btnSendOrder.innerHTML;
        btnSendOrder.disabled = true;
        btnSendOrder.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Отправка...';

        try {
            const res = await fetch('/api/orders', {
                method: 'POST',
                headers: csrfHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify({
                    product: productText,
                    volume: String(volumeNum),
                    unit: unitText,
                    comment: commentText
                })
            });
            const data = await res.json();

            if (!res.ok) {
                alert(`❌ Ошибка: ${data.error || 'Не удалось отправить заявку'}`);
                return;
            }

            // Очистка
            if (productInput) productInput.value = '';
            if (volumeInput) volumeInput.value = '';
            if (commentInput) commentInput.value = '';
            if (unitInput) unitInput.value = 'тонн';

            alert(
                `✅ Заявка №${data.orderId} успешно зарегистрирована!\n\n` +
                `Менеджер ${currentUser.managerName || ''} (${currentUser.managerPhone || '—'}) свяжется с вами по номеру ${currentUser.phone || ''}.`
            );
            showToast(`✅ Заявка №${data.orderId} отправлена`);
        } catch (err) {
            alert('❌ Ошибка сети при отправке заявки');
        } finally {
            btnSendOrder.disabled = false;
            btnSendOrder.innerHTML = originalText;
        }
    });
}

function initAuthButton(user) {
    const headerLoginBtn = document.getElementById('headerLoginBtn');
    const authBtnText = document.getElementById('authBtnText');
    const authBtnIcon = document.getElementById('authBtnIcon');

    if (headerLoginBtn && user) {
        if (authBtnText) authBtnText.textContent = 'Выйти';
        if (authBtnIcon) authBtnIcon.className = 'fas fa-sign-out-alt';

        headerLoginBtn.addEventListener('click', async (e) => {
            e.preventDefault();
            try {
                await fetch('/api/logout', {
                    method: 'POST',
                    headers: csrfHeaders()
                });
            } catch (err) { }
            window.location.href = 'admin/login.html';
        });
    }
}

function initNavigation() {
    document.getElementById('navCatalogBtn')?.addEventListener('click', () => {
        document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
    });
    document.getElementById('navOrderBtn')?.addEventListener('click', () => {
        document.getElementById('orderSection')?.scrollIntoView({ behavior: 'smooth' });
    });
}

function showToast(msg) {
    const toast = document.getElementById('toast');
    if (!toast) return;

    toast.textContent = msg;
    toast.classList.add('show');
    setTimeout(() => {
        toast.classList.remove('show');
    }, 3200);
}