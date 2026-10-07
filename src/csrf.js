// ========================================
// CSRF-токен для fetch-запросов
// ========================================

export function getCsrfToken() {
  const match = document.cookie.match(/(?:^|; )csrf_token=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : '';
}

export function csrfHeaders(extra = {}) {
  return {
    ...extra,
    'X-CSRF-Token': getCsrfToken()
  };
}