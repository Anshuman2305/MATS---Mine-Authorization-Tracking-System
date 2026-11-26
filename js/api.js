/**
 * Google Apps Script HTTP Client for PBNW-CMP MATS
 *
 * Uses CORS-safe GET requests and text/plain POST requests (no OPTIONS preflight)
 * so GitHub Pages can talk directly to script.google.com Web Apps.
 */
const MatsApi = (() => {
    async function requestGet(action, params = {}, customUrl = null) {
        const baseUrl = (customUrl || getConfiguredApiUrl()).trim();
        if (!baseUrl) {
            throw new Error('Apps Script Web App URL is not configured.');
        }

        const url = new URL(baseUrl);
        url.searchParams.set('action', action);
        Object.entries(params).forEach(([k, v]) => {
            if (v !== undefined && v !== null && v !== '') {
                url.searchParams.set(k, String(v));
            }
        });
        url.searchParams.set('_ts', String(Date.now()));

        const res = await fetch(url.toString(), {
            method: 'GET',
            redirect: 'follow'
        });
        if (!res.ok) {
            throw new Error(`HTTP ${res.status} ${res.statusText}`);
        }
        const data = await res.json();
        if (!data.ok) {
            const err = new Error(data.error || 'Unknown backend error');
            err.code = data.code || 'BACKEND_ERROR';
            throw err;
        }
        return data;
    }

    async function requestPost(action, body = {}, customUrl = null) {
        const baseUrl = (customUrl || getConfiguredApiUrl()).trim();
        if (!baseUrl) {
            throw new Error('Apps Script Web App URL is not configured.');
        }

        const payload = {
            action,
            ...body
        };
        if (action !== 'login' && !payload.token) {
            payload.token = getAuthToken();
        }

        const res = await fetch(baseUrl, {
            method: 'POST',
            redirect: 'follow',
            headers: {
                'Content-Type': 'text/plain;charset=utf-8'
            },
            body: JSON.stringify(payload)
        });

        if (!res.ok) {
            throw new Error(`HTTP ${res.status} ${res.statusText}`);
        }
        const data = await res.json();
        if (!data.ok) {
            const err = new Error(data.error || 'Unknown backend error');
            err.code = data.code || 'BACKEND_ERROR';
            throw err;
        }
        return data;
    }

    function saveCache(workers, lastUpdatedIso) {
        try {
            sessionStorage.setItem(
                STORAGE_KEYS.CACHE,
                JSON.stringify({ workers, lastUpdatedIso, cachedAt: Date.now() })
            );
        } catch (e) { /* ignore quota errors */ }
    }

    function loadCache() {
        try {
            const raw = sessionStorage.getItem(STORAGE_KEYS.CACHE);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed.workers)) return parsed;
        } catch (e) { /* ignore */ }
        return null;
    }

    function clearCache() {
        try {
            sessionStorage.removeItem(STORAGE_KEYS.CACHE);
            localStorage.removeItem(STORAGE_KEYS.CACHE);
        } catch (e) { /* ignore */ }
    }

    return {
        isConfigured() {
            return Boolean(getConfiguredApiUrl());
        },
        ping(customUrl = null) {
            return requestGet('ping', {}, customUrl);
        },
        login(loginId, password) {
            return requestPost('login', { loginId, password });
        },
        verifySession() {
            return requestPost('verify', {});
        },
        listWorkers() {
            return requestPost('list', {});
        },
        fetchAuditLogs(limit = 50) {
            return requestPost('audit', { limit });
        },
        createWorker(worker) {
            return requestPost('create', { worker });
        },
        updateWorker(worker) {
            return requestPost('update', { worker });
        },
        deleteWorker(id) {
            return requestPost('delete', { id });
        },
        seedWorkers(workers, overwrite = false) {
            return requestPost('seed', { workers, overwrite });
        },
        saveCache,
        loadCache,
        clearCache
    };
})();
