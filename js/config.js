/**
 * PBNW-CMP MATS Frontend Configuration
 *
 * After deploying backend/Code.gs as a Google Apps Script Web App:
 * Paste your Web App URL (ending in /exec) into APPS_SCRIPT_URL below
 * and commit to GitHub so all users automatically connect to the live Google Sheet.
 */
window.MATS_CONFIG = {
    APPS_SCRIPT_URL: 'https://script.google.com/macros/s/AKfycbwI4Kcg2OdFR-kbDEkYxXJBPNK7O6lUt8YTPVTPymSA7iCwKnm0iqG9I4oAszoOizBZ/exec',
    POLL_INTERVAL_MS: 60000
};

const STORAGE_KEYS = {
    API_URL: 'ntpc_mats_api_url',
    AUTH_SESSION: 'ntpc_mats_auth_session_v1',
    THEME: 'ntpc_mats_theme',
    CACHE: 'ntpc_mats_workers_cache_v1'
};

function getConfiguredApiUrl() {
    try {
        const override = localStorage.getItem(STORAGE_KEYS.API_URL);
        if (override && override.trim()) return override.trim();
    } catch (e) { /* ignore storage errors */ }
    return (window.MATS_CONFIG && window.MATS_CONFIG.APPS_SCRIPT_URL || '').trim();
}

function getAuthSession() {
    try {
        const raw = sessionStorage.getItem(STORAGE_KEYS.AUTH_SESSION);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (parsed && parsed.token) return parsed;
    } catch (e) { /* ignore storage errors */ }
    return null;
}

function getAuthToken() {
    const session = getAuthSession();
    return session && session.token ? String(session.token) : '';
}

function saveAuthSession(session) {
    try {
        if (session && session.token) {
            sessionStorage.setItem(STORAGE_KEYS.AUTH_SESSION, JSON.stringify(session));
        } else {
            sessionStorage.removeItem(STORAGE_KEYS.AUTH_SESSION);
        }
    } catch (e) { /* ignore storage errors */ }
}

function clearAuthSession() {
    try {
        sessionStorage.removeItem(STORAGE_KEYS.AUTH_SESSION);
    } catch (e) { /* ignore storage errors */ }
}
