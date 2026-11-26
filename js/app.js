/* -----------------------------------------------------------
 * APPLICATION STATE & LIVE SYNC CONTROLLER
 * ----------------------------------------------------------- */
let workers = [];
let lastUpdatedIso = BASELINE_ISO;
let isDemoMode = true;
let isSyncing = false;
let pollTimerId = null;

let barMode = 'stacked';
let doughnutMode = 'status';
let summaryView = 'sheet'; // 'sheet' | 'grouped'
let currentPage = 1;
const PAGE_SIZE = 20;

let agencyBarChart = null;
let breakdownDoughnutChart = null;

let activeWorkerId = null;
let draftDocs = null;
let draftUrl = '';
let draftSubType = null;

/* -----------------------------------------------------------
 * UTILITY HELPERS
 * ----------------------------------------------------------- */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatDate(iso, fallback = '—') {
    if (!iso) return fallback;
    const [y, m, d] = String(iso).split('-');
    const mIdx = parseInt(m, 10) - 1;
    if (!y || isNaN(mIdx) || mIdx < 0 || mIdx > 11) return iso;
    return `${String(parseInt(d, 10)).padStart(2, '0')} ${MONTHS[mIdx]} ${y}`;
}

function esc(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function normalizeUrl(url) {
    const t = (url || '').trim();
    if (!t) return '';
    return /^https?:\/\//i.test(t) ? t : `https://${t}`;
}

function hasLink(url) {
    return Boolean((url || '').trim());
}

function getAgencyMeta(code) {
    return AGENCIES.find(a => a.code === code) || { code, prefix: 'WRK', type: 'Sub-Contractor', group: 'MDO_SUB' };
}

function getProvider(url) {
    const t = (url || '').trim();
    const low = t.toLowerCase();
    if (!t) {
        return {
            type: 'none',
            tableLabel: 'Missing Link',
            badge: `<span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200"><i class="fa-solid fa-link-slash text-[10px]"></i> Missing Link</span>`
        };
    }
    if (low.includes('drive.google.com') || low.includes('docs.google.com')) {
        return {
            type: 'gdrive',
            tableLabel: 'Google Drive ↗',
            badge: `<span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200"><i class="fa-brands fa-google-drive text-[10px]"></i> Google Drive</span>`
        };
    }
    if (low.includes('onedrive.live.com') || low.includes('1drv.ms') || low.includes('sharepoint.com')) {
        return {
            type: 'onedrive',
            tableLabel: 'OneDrive ↗',
            badge: `<span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-sky-50 text-sky-700 border border-sky-200"><i class="fa-solid fa-cloud text-[10px]"></i> OneDrive</span>`
        };
    }
    return {
        type: 'web',
        tableLabel: 'Open Link ↗',
        badge: `<span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200"><i class="fa-solid fa-globe text-[10px]"></i> Web Link</span>`
    };
}

function getApplicableDocs(category, role, subType = null) {
    return REQUIRED_DOCS.filter(d => isDocApplicable(d, category, role, subType));
}

function getDocProgress(category, docsObj, role, subType = null) {
    const safeDocs = docsObj || {};
    const applicable = getApplicableDocs(category, role, subType).filter(d => safeDocs[d.key] !== 'N/A');
    let verified = 0;
    let flagged = 0;
    applicable.forEach(d => {
        const st = safeDocs[d.key] || 'Pending';
        if (st === 'Verified') verified++;
        else if (st === 'Flagged') flagged++;
    });
    return {
        total: applicable.length,
        verified,
        flagged,
        pct: applicable.length ? Math.round((verified / applicable.length) * 100) : 0
    };
}

function categoryBadge(category) {
    if (category === 'Official') {
        return `<span class="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-sky-50 text-sky-700 border border-sky-200 whitespace-nowrap">Official</span>`;
    }
    return `<span class="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-violet-50 text-violet-700 border border-violet-200 whitespace-nowrap">Non-Official</span>`;
}

function statusBadge(status) {
    if (status === 'Authorization Issued') {
        return `<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap"><span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>Authorization Issued</span>`;
    }
    if (status === 'Pending') {
        return `<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200 whitespace-nowrap"><span class="w-1.5 h-1.5 rounded-full bg-amber-500"></span>Pending</span>`;
    }
    if (status === 'Not Eligible') {
        return `<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap"><span class="w-1.5 h-1.5 rounded-full bg-rose-500"></span>Not Eligible</span>`;
    }
    return `<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-300 whitespace-nowrap"><span class="w-1.5 h-1.5 rounded-full bg-slate-500"></span>Doc Not Received</span>`;
}

function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).catch(() => {});
        return true;
    }
    try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        return ok;
    } catch (e) {
        return false;
    }
}

function showToast(msg, type = 'success') {
    const container = document.getElementById('toast-container');
    const el = document.createElement('div');
    const palette = {
        success: 'bg-emerald-600 border-emerald-700 text-white',
        warning: 'bg-amber-600 border-amber-700 text-white',
        error:   'bg-rose-600 border-rose-700 text-white',
        info:    'bg-navy-900 border-navy-800 text-white'
    };
    const icon = type === 'success'
        ? 'fa-circle-check'
        : (type === 'warning' || type === 'error' ? 'fa-triangle-exclamation' : 'fa-circle-info');
    el.className = `toast-enter pointer-events-auto flex items-center gap-2.5 px-4 py-3 rounded-xl border shadow-lg text-xs sm:text-sm font-medium ${palette[type] || palette.info}`;
    el.innerHTML = `<i class="fa-solid ${icon} shrink-0"></i><span>${esc(msg)}</span>`;
    container.appendChild(el);
    setTimeout(() => {
        el.style.opacity = '0';
        el.style.transition = 'opacity 0.25s ease';
        setTimeout(() => el.remove(), 260);
    }, 3800);
}

/* -----------------------------------------------------------
 * SYNC STATUS UI & BACKEND LOADING
 * ----------------------------------------------------------- */
function setSyncIndicator(state, detailText = '') {
    const pill = document.getElementById('sync-status-pill');
    const dot = document.getElementById('sync-status-dot');
    const label = document.getElementById('sync-status-text');
    const refreshIcon = document.getElementById('sync-refresh-icon');
    const banner = document.getElementById('backend-setup-banner');
    const seedBanner = document.getElementById('empty-sheet-banner');

    if (!pill || !dot || !label) return;

    if (refreshIcon) {
        refreshIcon.classList.toggle('fa-spin', state === 'syncing');
    }

    if (state === 'live') {
        pill.className = 'hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-[11px] font-semibold';
        dot.className = 'w-1.5 h-1.5 rounded-full bg-emerald-500';
        label.textContent = detailText || 'Live Sheet';
        if (banner) banner.classList.add('hidden');
    } else if (state === 'syncing') {
        pill.className = 'hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-sky-200 bg-sky-50 text-sky-700 text-[11px] font-semibold';
        dot.className = 'w-1.5 h-1.5 rounded-full bg-sky-500 animate-pulse';
        label.textContent = detailText || 'Syncing...';
    } else if (state === 'error') {
        pill.className = 'hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-[11px] font-semibold';
        dot.className = 'w-1.5 h-1.5 rounded-full bg-rose-500';
        label.textContent = detailText || 'Sync Error';
    } else {
        pill.className = 'hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 text-[11px] font-semibold';
        dot.className = 'w-1.5 h-1.5 rounded-full bg-amber-500';
        label.textContent = detailText || 'Demo Mode';
        if (banner) banner.classList.remove('hidden');
        if (seedBanner) seedBanner.classList.add('hidden');
    }
}

async function syncFromBackend(silent = false) {
    if (!MatsApi.isConfigured()) {
        isDemoMode = true;
        if (workers.length === 0) {
            workers = generateInitialWorkers();
            lastUpdatedIso = BASELINE_ISO;
        }
        setSyncIndicator('demo');
        syncAll();
        return;
    }

    if (isSyncing) return;
    isSyncing = true;
    setSyncIndicator('syncing', 'Syncing...');

    try {
        const res = await MatsApi.listWorkers();
        isDemoMode = false;
        workers = Array.isArray(res.workers) ? res.workers : [];
        lastUpdatedIso = res.lastUpdatedIso || BASELINE_ISO;
        MatsApi.saveCache(workers, lastUpdatedIso);

        const seedBanner = document.getElementById('empty-sheet-banner');
        if (seedBanner) {
            seedBanner.classList.toggle('hidden', workers.length > 0);
        }

        setSyncIndicator('live', 'Google Sheet');
        syncAll();
        if (!silent) {
            showToast(`Synced ${workers.length} records from Google Sheet.`, 'info');
        }
    } catch (err) {
        console.error('Sync failed:', err);
        if (err.code === 'UNAUTHORIZED' || err.code === 'AUTH_NOT_CONFIGURED') {
            handleUnauthorized(err.message);
            return;
        }
        setSyncIndicator('error', 'Offline / Error');
        if (!silent) {
            showToast(`Sync failed: ${err.message}`, 'error');
        }
        if (workers.length === 0) {
            const cached = MatsApi.loadCache();
            if (cached) {
                workers = cached.workers;
                lastUpdatedIso = cached.lastUpdatedIso || BASELINE_ISO;
            }
            syncAll();
        }
    } finally {
        isSyncing = false;
    }
}

function startPolling() {
    if (pollTimerId) clearInterval(pollTimerId);
    const interval = (window.MATS_CONFIG && window.MATS_CONFIG.POLL_INTERVAL_MS) || 60000;
    pollTimerId = setInterval(() => {
        if (!document.hidden && MatsApi.isConfigured() && getAuthToken() && !activeWorkerId) {
            syncFromBackend(true);
        }
    }, interval);
}

/* -----------------------------------------------------------
 * NAVIGATION
 * ----------------------------------------------------------- */
function switchTab(tab) {
    ['dashboard', 'workers', 'policy'].forEach(t => {
        document.getElementById(`view-${t}`).classList.add('hidden');
        document.getElementById(`tab-${t}`).className = 'px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-2 text-slate-600 hover:text-slate-900';
        document.getElementById(`mtab-${t}`).className = 'flex-1 whitespace-nowrap px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 text-center cursor-pointer';
    });

    document.getElementById(`view-${tab}`).classList.remove('hidden');
    document.getElementById(`tab-${tab}`).className = 'px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-2 bg-white text-slate-900 shadow-xs';
    document.getElementById(`mtab-${tab}`).className = 'flex-1 whitespace-nowrap px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 text-white text-center cursor-pointer';

    if (tab === 'dashboard') renderDashboard();
    if (tab === 'workers') renderWorkersTable();
}

function drillDownToRegister(agency, category = 'ALL') {
    document.getElementById('filter-search').value = '';
    document.getElementById('filter-agency').value = agency;
    document.getElementById('filter-category').value = category;
    document.getElementById('filter-status').value = 'ALL';
    document.getElementById('filter-link').value = 'ALL';
    document.getElementById('filter-doc-from').value = '';
    document.getElementById('filter-doc-to').value = '';
    currentPage = 1;
    switchTab('workers');
}

/* -----------------------------------------------------------
 * LIVE AGGREGATION & DASHBOARD RENDERING
 * ----------------------------------------------------------- */
function getLatestReviewDate(subset) {
    let latest = null;
    subset.forEach(w => {
        if (w.lastReviewedDate && (!latest || w.lastReviewedDate > latest)) {
            latest = w.lastReviewedDate;
        }
    });
    return latest;
}

function computeStats() {
    const total = workers.length;
    let official = 0, nonOfficial = 0;
    let authIssued = 0, authOfficial = 0, authNonOfficial = 0;
    let eligiblePending = 0, notEligible = 0, docNotReceived = 0;

    workers.forEach(w => {
        if (w.category === 'Official') official++;
        else nonOfficial++;

        if (w.status === 'Authorization Issued') {
            authIssued++;
            if (w.category === 'Official') authOfficial++;
            else authNonOfficial++;
        } else if (w.status === 'Pending') {
            eligiblePending++;
        } else if (w.status === 'Not Eligible') {
            notEligible++;
        } else {
            docNotReceived++;
        }
    });

    const docReceived = authIssued + eligiblePending + notEligible;
    const yetToAuth = eligiblePending + notEligible + docNotReceived;
    const authPct = total ? ((authIssued / total) * 100).toFixed(1) : '0.0';
    const docRecPct = total ? ((docReceived / total) * 100).toFixed(1) : '0.0';
    const notRecPct = total ? ((docNotReceived / total) * 100).toFixed(1) : '0.0';
    const overallLatestReview = getLatestReviewDate(workers);

    const mdoSubAgencies = AGENCIES.filter(a => a.group === 'MDO_SUB');
    const nmlAgencies = AGENCIES.filter(a => a.group === 'NML');

    const summarizeSubset = (subset) => {
        const rTotal = subset.length;
        const rAuth = subset.filter(w => w.status === 'Authorization Issued').length;
        const rElig = subset.filter(w => w.status === 'Pending').length;
        const rNotElig = subset.filter(w => w.status === 'Not Eligible').length;
        const rNotRec = subset.filter(w => w.status === 'Doc Not Received').length;
        const rDocRec = rAuth + rElig + rNotElig;
        return {
            total: rTotal,
            authIssued: rAuth,
            docReceived: rDocRec,
            eligiblePending: rElig,
            notEligible: rNotElig,
            docNotReceived: rNotRec,
            latestReviewDate: getLatestReviewDate(subset)
        };
    };

    const mdoSubWorkers = workers.filter(w => getAgencyMeta(w.agency).group === 'MDO_SUB');
    const mdoSubTotal = summarizeSubset(mdoSubWorkers);

    const sheetRows = [];
    mdoSubAgencies.forEach(ag => {
        ['Official', 'Non-Official'].forEach(cat => {
            const subset = workers.filter(w => w.agency === ag.code && w.category === cat);
            sheetRows.push({
                agency: ag.code,
                type: ag.type,
                category: cat,
                label: `${ag.code} ${cat.toUpperCase()}`,
                ...summarizeSubset(subset)
            });
        });
    });

    const mdoAgencyRows = mdoSubAgencies.map(ag => {
        const subset = workers.filter(w => w.agency === ag.code);
        const rOff = subset.filter(w => w.category === 'Official').length;
        return {
            agency: ag.code,
            type: ag.type,
            official: rOff,
            nonOfficial: subset.length - rOff,
            ...summarizeSubset(subset)
        };
    });

    const nmlRows = nmlAgencies.map(ag => {
        const subset = workers.filter(w => w.agency === ag.code);
        const rOff = subset.filter(w => w.category === 'Official').length;
        return {
            agency: ag.code,
            type: ag.type,
            official: rOff,
            nonOfficial: subset.length - rOff,
            ...summarizeSubset(subset)
        };
    });

    const nmlTotalCount = nmlRows.reduce((acc, r) => acc + r.total, 0);
    const nmlEmpCount = (nmlRows.find(r => r.agency === 'NML Employee') || { total: 0 }).total;
    const nmlConCount = (nmlRows.find(r => r.agency === 'NML (Contractor)') || { total: 0 }).total;

    const agencyRows = [...mdoAgencyRows, ...nmlRows];

    return {
        total, official, nonOfficial,
        authIssued, authOfficial, authNonOfficial,
        eligiblePending, notEligible, docNotReceived, docReceived, yetToAuth,
        authPct, docRecPct, notRecPct, overallLatestReview,
        mdoSubTotal, nmlTotalCount, nmlEmpCount, nmlConCount,
        sheetRows, mdoAgencyRows, nmlRows, agencyRows
    };
}

function renderDashboard() {
    const s = computeStats();

    const formattedUpdated = formatDate(lastUpdatedIso);
    document.getElementById('dash-last-updated').textContent = formattedUpdated;
    document.getElementById('table-last-updated').textContent = formattedUpdated;

    document.getElementById('kpi-total-workers').textContent = s.total;
    document.getElementById('kpi-official-count').textContent = s.official;
    document.getElementById('kpi-nonofficial-count').textContent = s.nonOfficial;
    document.getElementById('kpi-site-total-note').textContent = `${s.mdoSubTotal.total} Agencies • ${s.nmlTotalCount} NML (${s.nmlEmpCount} Emp + ${s.nmlConCount} Con)`;

    document.getElementById('kpi-auth-issued').textContent = s.authIssued;
    document.getElementById('kpi-auth-pct').textContent = `${s.authPct}%`;
    document.getElementById('kpi-auth-official').textContent = s.authOfficial;
    document.getElementById('kpi-auth-nonofficial').textContent = s.authNonOfficial;
    document.getElementById('kpi-auth-bar').style.width = `${s.authPct}%`;

    document.getElementById('kpi-eligible-pending').textContent = s.eligiblePending;
    document.getElementById('kpi-not-eligible').textContent = s.notEligible;
    document.getElementById('kpi-eligible-sub').textContent = s.eligiblePending;
    document.getElementById('kpi-not-eligible-sub').textContent = s.notEligible;
    document.getElementById('kpi-doc-received').textContent = s.docReceived;
    document.getElementById('kpi-doc-received-pct').textContent = `${s.docRecPct}%`;

    document.getElementById('kpi-doc-not-received').textContent = s.docNotReceived;
    document.getElementById('kpi-not-rec-pct').textContent = `${s.notRecPct}%`;
    document.getElementById('kpi-yet-to-auth').textContent = s.yetToAuth;

    document.getElementById('nav-pending-badge').textContent = s.yetToAuth;
    document.getElementById('mnav-pending-badge').textContent = s.yetToAuth;

    renderSummaryTable(s);
    renderCharts(s);
}

function setSummaryView(mode) {
    summaryView = mode;
    const sBtn = document.getElementById('btn-view-sheet');
    const gBtn = document.getElementById('btn-view-grouped');
    if (mode === 'sheet') {
        sBtn.className = 'px-3 py-1.5 rounded-lg text-xs font-semibold bg-white text-navy-900 shadow-2xs transition-all cursor-pointer';
        gBtn.className = 'px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-500 hover:text-navy-900 transition-all cursor-pointer';
    } else {
        gBtn.className = 'px-3 py-1.5 rounded-lg text-xs font-semibold bg-white text-navy-900 shadow-2xs transition-all cursor-pointer';
        sBtn.className = 'px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-500 hover:text-navy-900 transition-all cursor-pointer';
    }
    renderSummaryTable(computeStats());
}

function renderSummaryTable(s) {
    const tbody = document.getElementById('summary-table-body');
    const tfoot = document.getElementById('summary-table-foot');

    if (summaryView === 'sheet') {
        tbody.innerHTML = s.sheetRows.map(r => {
            const muted = r.total === 0 ? 'opacity-50' : '';
            return `
                <tr class="hover:bg-slate-50/80 transition-colors ${muted}">
                    <td class="py-3 px-5">
                        <div class="flex flex-wrap items-center gap-2">
                            <span class="font-semibold text-slate-900">${esc(r.agency)}</span>
                            ${categoryBadge(r.category)}
                        </div>
                    </td>
                    <td class="py-3 px-3 text-right font-semibold text-slate-900 tabular-nums">${r.total}</td>
                    <td class="py-3 px-3 text-right font-semibold ${r.authIssued > 0 ? 'text-emerald-600' : 'text-slate-400'} tabular-nums">${r.authIssued}</td>
                    <td class="py-3 px-3 text-right font-medium ${r.docReceived > 0 ? 'text-slate-800' : 'text-slate-400'} tabular-nums">${r.docReceived}</td>
                    <td class="py-3 px-3 text-right font-semibold ${r.eligiblePending > 0 ? 'text-amber-600' : 'text-slate-400'} tabular-nums">${r.eligiblePending}</td>
                    <td class="py-3 px-3 text-right font-semibold ${r.notEligible > 0 ? 'text-rose-600' : 'text-slate-400'} tabular-nums">${r.notEligible}</td>
                    <td class="py-3 px-3 text-right font-medium ${r.docNotReceived > 0 ? 'text-slate-700' : 'text-slate-400'} tabular-nums">${r.docNotReceived}</td>
                    <td class="py-3 px-3 text-xs text-slate-500 whitespace-nowrap">${formatDate(r.latestReviewDate)}</td>
                    <td class="py-3 px-5 text-right">
                        <button onclick="drillDownToRegister('${esc(r.agency)}', '${esc(r.category)}')"
                                class="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-900 hover:text-white hover:border-slate-900 transition-colors cursor-pointer whitespace-nowrap">
                            View →
                        </button>
                    </td>
                </tr>
            `;
        }).join('');
    } else {
        tbody.innerHTML = s.mdoAgencyRows.map(r => {
            return `
                <tr class="hover:bg-slate-50/80 transition-colors">
                    <td class="py-3.5 px-5">
                        <div class="font-semibold text-slate-900">${esc(r.agency)}</div>
                        <div class="text-[11px] text-slate-500 mt-0.5">
                            Official: <strong class="text-slate-700">${r.official}</strong> • Non-Official: <strong class="text-slate-700">${r.nonOfficial}</strong>
                        </div>
                    </td>
                    <td class="py-3.5 px-3 text-right font-semibold text-slate-900 tabular-nums">${r.total}</td>
                    <td class="py-3.5 px-3 text-right font-semibold ${r.authIssued > 0 ? 'text-emerald-600' : 'text-slate-400'} tabular-nums">${r.authIssued}</td>
                    <td class="py-3.5 px-3 text-right font-medium ${r.docReceived > 0 ? 'text-slate-800' : 'text-slate-400'} tabular-nums">${r.docReceived}</td>
                    <td class="py-3.5 px-3 text-right font-semibold ${r.eligiblePending > 0 ? 'text-amber-600' : 'text-slate-400'} tabular-nums">${r.eligiblePending}</td>
                    <td class="py-3.5 px-3 text-right font-semibold ${r.notEligible > 0 ? 'text-rose-600' : 'text-slate-400'} tabular-nums">${r.notEligible}</td>
                    <td class="py-3.5 px-3 text-right font-medium ${r.docNotReceived > 0 ? 'text-slate-700' : 'text-slate-400'} tabular-nums">${r.docNotReceived}</td>
                    <td class="py-3.5 px-3 text-xs text-slate-500 whitespace-nowrap">${formatDate(r.latestReviewDate)}</td>
                    <td class="py-3.5 px-5 text-right">
                        <button onclick="drillDownToRegister('${esc(r.agency)}', 'ALL')"
                                class="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-900 hover:text-white hover:border-slate-900 transition-colors cursor-pointer whitespace-nowrap">
                            View →
                        </button>
                    </td>
                </tr>
            `;
        }).join('');
    }

    const nmlRowsHtml = s.nmlRows.map(r => `
        <tr class="bg-white hover:bg-slate-50/80 border-t border-slate-100 transition-colors">
            <td class="py-3 px-5 font-semibold text-slate-900">${esc(r.agency)}</td>
            <td class="py-3 px-3 text-right font-semibold text-slate-900 tabular-nums">${r.total}</td>
            <td class="py-3 px-3 text-right font-semibold ${r.authIssued > 0 ? 'text-emerald-600' : 'text-slate-400'} tabular-nums">${r.authIssued}</td>
            <td class="py-3 px-3 text-right font-medium ${r.docReceived > 0 ? 'text-slate-800' : 'text-slate-400'} tabular-nums">${r.docReceived}</td>
            <td class="py-3 px-3 text-right font-semibold ${r.eligiblePending > 0 ? 'text-amber-600' : 'text-slate-400'} tabular-nums">${r.eligiblePending}</td>
            <td class="py-3 px-3 text-right font-semibold ${r.notEligible > 0 ? 'text-rose-600' : 'text-slate-400'} tabular-nums">${r.notEligible}</td>
            <td class="py-3 px-3 text-right font-medium ${r.docNotReceived > 0 ? 'text-slate-700' : 'text-slate-400'} tabular-nums">${r.docNotReceived}</td>
            <td class="py-3 px-3 text-xs text-slate-500 whitespace-nowrap">${formatDate(r.latestReviewDate)}</td>
            <td class="py-3 px-5 text-right">
                <button onclick="drillDownToRegister('${esc(r.agency)}', 'ALL')"
                        class="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-900 hover:text-white hover:border-slate-900 transition-colors cursor-pointer whitespace-nowrap">
                    View →
                </button>
            </td>
        </tr>
    `).join('');

    tfoot.innerHTML = `
        <tr class="bg-slate-100/80 border-t border-slate-200 font-bold text-slate-900">
            <td class="py-3 px-5">Sub-Total (Site Agencies)</td>
            <td class="py-3 px-3 text-right tabular-nums">${s.mdoSubTotal.total}</td>
            <td class="py-3 px-3 text-right text-emerald-700 tabular-nums">${s.mdoSubTotal.authIssued}</td>
            <td class="py-3 px-3 text-right text-slate-900 tabular-nums">${s.mdoSubTotal.docReceived}</td>
            <td class="py-3 px-3 text-right text-amber-700 tabular-nums">${s.mdoSubTotal.eligiblePending}</td>
            <td class="py-3 px-3 text-right text-rose-700 tabular-nums">${s.mdoSubTotal.notEligible}</td>
            <td class="py-3 px-3 text-right text-slate-700 tabular-nums">${s.mdoSubTotal.docNotReceived}</td>
            <td class="py-3 px-3 text-xs font-semibold text-slate-700 whitespace-nowrap">${formatDate(s.mdoSubTotal.latestReviewDate)}</td>
            <td class="py-3 px-5 text-right"></td>
        </tr>
        ${nmlRowsHtml}
        <tr class="bg-slate-900 text-white font-bold border-t border-slate-800">
            <td class="py-3.5 px-5">Grand Total Site Manpower</td>
            <td class="py-3.5 px-3 text-right text-base tabular-nums">${s.total}</td>
            <td class="py-3.5 px-3 text-right text-emerald-300 tabular-nums">${s.authIssued}</td>
            <td class="py-3.5 px-3 text-right text-white tabular-nums">${s.docReceived}</td>
            <td class="py-3.5 px-3 text-right text-amber-300 tabular-nums">${s.eligiblePending}</td>
            <td class="py-3.5 px-3 text-right text-rose-300 tabular-nums">${s.notEligible}</td>
            <td class="py-3.5 px-3 text-right text-slate-300 tabular-nums">${s.docNotReceived}</td>
            <td class="py-3.5 px-3 text-xs font-medium text-slate-300 whitespace-nowrap">${formatDate(s.overallLatestReview)}</td>
            <td class="py-3.5 px-5 text-right">
                <button onclick="drillDownToRegister('ALL', 'ALL')"
                        class="text-xs font-semibold text-slate-200 hover:text-white hover:underline cursor-pointer whitespace-nowrap">
                    All ${s.total} →
                </button>
            </td>
        </tr>
    `;
}

/* -----------------------------------------------------------
 * CHARTS (BAR + DOUGHNUT)
 * ----------------------------------------------------------- */
function setBarMode(mode) {
    barMode = mode;
    const stk = document.getElementById('btn-bar-stacked');
    const grp = document.getElementById('btn-bar-grouped');
    if (mode === 'stacked') {
        stk.className = 'px-3 py-1 rounded-md text-xs font-semibold bg-white text-navy-900 shadow-2xs transition-all cursor-pointer';
        grp.className = 'px-3 py-1 rounded-md text-xs font-semibold text-slate-500 hover:text-navy-900 transition-all cursor-pointer';
    } else {
        grp.className = 'px-3 py-1 rounded-md text-xs font-semibold bg-white text-navy-900 shadow-2xs transition-all cursor-pointer';
        stk.className = 'px-3 py-1 rounded-md text-xs font-semibold text-slate-500 hover:text-navy-900 transition-all cursor-pointer';
    }
    renderCharts(computeStats());
}

function setDoughnutMode(mode) {
    doughnutMode = mode;
    const stBtn = document.getElementById('btn-doughnut-status');
    const catBtn = document.getElementById('btn-doughnut-category');
    if (mode === 'status') {
        stBtn.className = 'px-2.5 py-1 rounded-md text-[11px] font-semibold bg-white text-navy-900 shadow-2xs transition-all cursor-pointer';
        catBtn.className = 'px-2.5 py-1 rounded-md text-[11px] font-semibold text-slate-500 hover:text-navy-900 transition-all cursor-pointer';
        document.getElementById('doughnut-subtitle').textContent = 'Distribution by Authorization Status';
    } else {
        catBtn.className = 'px-2.5 py-1 rounded-md text-[11px] font-semibold bg-white text-navy-900 shadow-2xs transition-all cursor-pointer';
        stBtn.className = 'px-2.5 py-1 rounded-md text-[11px] font-semibold text-slate-500 hover:text-navy-900 transition-all cursor-pointer';
        document.getElementById('doughnut-subtitle').textContent = 'Official vs. Non-Official Workforce Split';
    }
    renderCharts(computeStats());
}

function renderCharts(s) {
    try {
        if (typeof Chart === 'undefined') return;
        const dark = isDarkMode();
        const legendColor = dark ? '#cbd5e1' : '#475569';
        const tickColor = dark ? '#cbd5e1' : '#334155';
        const yTickColor = dark ? '#94a3b8' : '#475569';
        const gridColor = dark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(148, 163, 184, 0.16)';
        const tooltipBg = dark ? '#1e293b' : '#0f172a';
        const doughnutBorder = dark ? '#0f172a' : '#ffffff';

        const isStacked = barMode === 'stacked';
        const barCtx = document.getElementById('agencyBarChart').getContext('2d');
        if (agencyBarChart) agencyBarChart.destroy();

        agencyBarChart = new Chart(barCtx, {
            type: 'bar',
            data: {
                labels: s.agencyRows.map(r => r.agency),
                datasets: [
                    {
                        label: 'Authorization Issued',
                        data: s.agencyRows.map(r => r.authIssued),
                        backgroundColor: '#10b981',
                        hoverBackgroundColor: '#059669',
                        borderRadius: 4,
                        barPercentage: 0.72,
                        categoryPercentage: 0.7
                    },
                    {
                        label: 'Pending',
                        data: s.agencyRows.map(r => r.eligiblePending),
                        backgroundColor: '#f59e0b',
                        hoverBackgroundColor: '#d97706',
                        borderRadius: 4,
                        barPercentage: 0.72,
                        categoryPercentage: 0.7
                    },
                    {
                        label: 'Not Eligible',
                        data: s.agencyRows.map(r => r.notEligible),
                        backgroundColor: '#e11d48',
                        hoverBackgroundColor: '#be123c',
                        borderRadius: 4,
                        barPercentage: 0.72,
                        categoryPercentage: 0.7
                    },
                    {
                        label: 'Doc Not Received',
                        data: s.agencyRows.map(r => r.docNotReceived),
                        backgroundColor: dark ? '#64748b' : '#94a3b8',
                        hoverBackgroundColor: dark ? '#94a3b8' : '#64748b',
                        borderRadius: 4,
                        barPercentage: 0.72,
                        categoryPercentage: 0.7
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        position: 'top',
                        align: 'end',
                        labels: { usePointStyle: true, pointStyle: 'circle', boxWidth: 8, font: { family: 'Inter', size: 11, weight: '600' }, color: legendColor }
                    },
                    tooltip: { backgroundColor: tooltipBg, padding: 10, cornerRadius: 8 }
                },
                scales: {
                    x: { stacked: isStacked, grid: { display: false }, ticks: { font: { family: 'Inter', size: 11, weight: '700' }, color: tickColor } },
                    y: { stacked: isStacked, beginAtZero: true, grid: { color: gridColor }, ticks: { font: { family: 'Inter', size: 11 }, color: yTickColor } }
                }
            }
        });

        const dCtx = document.getElementById('breakdownDoughnutChart').getContext('2d');
        if (breakdownDoughnutChart) breakdownDoughnutChart.destroy();

        const footerEl = document.getElementById('doughnut-footer-stats');
        let labels, data, colors;

        if (doughnutMode === 'status') {
            labels = ['Authorization Issued', 'Pending', 'Not Eligible', 'Doc Not Received'];
            data = [s.authIssued, s.eligiblePending, s.notEligible, s.docNotReceived];
            colors = ['#10b981', '#f59e0b', '#e11d48', dark ? '#64748b' : '#94a3b8'];
            footerEl.className = 'mt-4 pt-3.5 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-2 text-center';
            footerEl.innerHTML = `
                <div class="p-2 rounded-lg bg-emerald-50 border border-emerald-200/70">
                    <div class="text-[10px] font-semibold text-emerald-800">Issued</div>
                    <div class="text-sm font-extrabold text-emerald-700 mt-0.5">${s.authIssued}</div>
                </div>
                <div class="p-2 rounded-lg bg-amber-50 border border-amber-200/70">
                    <div class="text-[10px] font-semibold text-amber-800">Pending</div>
                    <div class="text-sm font-extrabold text-amber-700 mt-0.5">${s.eligiblePending}</div>
                </div>
                <div class="p-2 rounded-lg bg-rose-50 border border-rose-200/70">
                    <div class="text-[10px] font-semibold text-rose-800">Not Elig.</div>
                    <div class="text-sm font-extrabold text-rose-700 mt-0.5">${s.notEligible}</div>
                </div>
                <div class="p-2 rounded-lg bg-slate-100 border border-slate-200">
                    <div class="text-[10px] font-semibold text-slate-700">Not Recd.</div>
                    <div class="text-sm font-extrabold text-slate-800 mt-0.5">${s.docNotReceived}</div>
                </div>
            `;
        } else {
            labels = ['Official', 'Non-Official'];
            data = [s.official, s.nonOfficial];
            colors = ['#0ea5e9', '#8b5cf6'];
            footerEl.className = 'mt-4 pt-3.5 border-t border-slate-100 grid grid-cols-2 gap-2 text-center';
            footerEl.innerHTML = `
                <div class="p-2.5 rounded-lg bg-sky-50 border border-sky-200/70">
                    <div class="text-[11px] font-semibold text-sky-800">Official</div>
                    <div class="text-sm font-extrabold text-navy-900 mt-0.5">${s.official} <span class="text-[11px] text-emerald-700 font-semibold">(${s.authOfficial} auth)</span></div>
                </div>
                <div class="p-2.5 rounded-lg bg-violet-50 border border-violet-200/70">
                    <div class="text-[11px] font-semibold text-violet-800">Non-Official</div>
                    <div class="text-sm font-extrabold text-navy-900 mt-0.5">${s.nonOfficial} <span class="text-[11px] text-emerald-700 font-semibold">(${s.authNonOfficial} auth)</span></div>
                </div>
            `;
        }

        breakdownDoughnutChart = new Chart(dCtx, {
            type: 'doughnut',
            data: {
                labels,
                datasets: [{
                    data,
                    backgroundColor: colors,
                    borderWidth: 3,
                    borderColor: doughnutBorder,
                    hoverOffset: 4
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: '66%',
                plugins: {
                    legend: {
                        position: 'bottom',
                        labels: { usePointStyle: true, pointStyle: 'circle', boxWidth: 8, padding: 12, font: { family: 'Inter', size: 11, weight: '600' }, color: legendColor }
                    },
                    tooltip: { backgroundColor: tooltipBg, padding: 10, cornerRadius: 8 }
                }
            }
        });
    } catch (err) {
        console.error('Chart rendering error:', err);
    }
}

/* -----------------------------------------------------------
 * EXPORT CSV (MANPOWER SUMMARY SHEET)
 * ----------------------------------------------------------- */
function exportManpowerCsv() {
    const s = computeStats();
    const lines = [
        [`Manpower Summary-Updated`, `Date: ${formatDate(lastUpdatedIso)}`],
        ['Agency / Category', 'Total', 'Authorization Issued', 'Doc. Received', 'Pending', 'Not Eligible', 'Doc. Not Received']
    ];

    s.sheetRows.forEach(r => {
        lines.push([r.label, r.total, r.authIssued, r.docReceived, r.eligiblePending, r.notEligible, r.docNotReceived]);
    });
    lines.push(['Sub-Total (MDO, Sub-Contractor, etc.)', s.mdoSubTotal.total, s.mdoSubTotal.authIssued, s.mdoSubTotal.docReceived, s.mdoSubTotal.eligiblePending, s.mdoSubTotal.notEligible, s.mdoSubTotal.docNotReceived]);
    s.nmlRows.forEach(r => {
        lines.push([r.agency, r.total, r.authIssued, r.docReceived, r.eligiblePending, r.notEligible, r.docNotReceived]);
    });
    lines.push(['Grand Total Site Manpower', s.total, s.authIssued, s.docReceived, s.eligiblePending, s.notEligible, s.docNotReceived]);

    const csv = lines.map(row => row.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `NTPC_MATS_Manpower_Summary_${lastUpdatedIso}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Manpower Summary CSV exported.', 'info');
}

/* -----------------------------------------------------------
 * WORKER REGISTER TABLE & PAGINATION
 * ----------------------------------------------------------- */
function getFilteredWorkers() {
    const q = document.getElementById('filter-search').value.trim().toLowerCase();
    const fAgency = document.getElementById('filter-agency').value;
    const fCat = document.getElementById('filter-category').value;
    const fStat = document.getElementById('filter-status').value;
    const fLink = document.getElementById('filter-link').value;
    const fDocFrom = document.getElementById('filter-doc-from').value;
    const fDocTo = document.getElementById('filter-doc-to').value;

    return workers.filter(w => {
        if (fAgency === 'MDO_SUB') {
            if (getAgencyMeta(w.agency).group !== 'MDO_SUB') return false;
        } else if (fAgency === 'NML_ALL') {
            if (getAgencyMeta(w.agency).group !== 'NML') return false;
        } else if (fAgency !== 'ALL' && w.agency !== fAgency) {
            return false;
        }
        if (fCat !== 'ALL' && w.category !== fCat) return false;
        if (fStat !== 'ALL' && w.status !== fStat) return false;
        const linked = hasLink(w.mergedPdfUrl);
        if (fLink === 'ATTACHED' && !linked) return false;
        if (fLink === 'NONE' && linked) return false;
        if (fDocFrom || fDocTo) {
            if (!w.docSubmittedDate) return false;
            if (fDocFrom && w.docSubmittedDate < fDocFrom) return false;
            if (fDocTo && w.docSubmittedDate > fDocTo) return false;
        }
        if (q && !`${w.name} ${w.id} ${w.role} ${w.agency} ${w.medicalNo || ''} ${w.vtcNo || ''} ${w.appointmentLetterNo || ''}`.toLowerCase().includes(q)) return false;
        return true;
    });
}

function onFilterChange() {
    currentPage = 1;
    renderWorkersTable();
}

function resetFilters() {
    document.getElementById('filter-search').value = '';
    document.getElementById('filter-agency').value = 'ALL';
    document.getElementById('filter-category').value = 'ALL';
    document.getElementById('filter-status').value = 'ALL';
    document.getElementById('filter-link').value = 'ALL';
    document.getElementById('filter-doc-from').value = '';
    document.getElementById('filter-doc-to').value = '';
    currentPage = 1;
    renderWorkersTable();
}

function changePage(delta) {
    const filtered = getFilteredWorkers();
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    currentPage = Math.min(totalPages, Math.max(1, currentPage + delta));
    renderWorkersTable();
}

function renderWorkersTable() {
    const filtered = getFilteredWorkers();
    const totalFiltered = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalFiltered / PAGE_SIZE));
    if (currentPage > totalPages) currentPage = totalPages;

    const startIdx = (currentPage - 1) * PAGE_SIZE;
    const endIdx = Math.min(totalFiltered, startIdx + PAGE_SIZE);
    const pageItems = filtered.slice(startIdx, endIdx);

    const showingText = totalFiltered === 0
        ? 'Showing 0 workers'
        : `Showing ${startIdx + 1}–${endIdx} of ${totalFiltered} workers`;

    document.getElementById('register-showing-pill').textContent = showingText;
    document.getElementById('pagination-info').textContent = showingText;
    document.getElementById('pagination-page-indicator').textContent = `Page ${currentPage} of ${totalPages}`;
    document.getElementById('btn-prev-page').disabled = currentPage <= 1;
    document.getElementById('btn-next-page').disabled = currentPage >= totalPages;

    const tbody = document.getElementById('workers-table-body');
    const empty = document.getElementById('workers-empty-state');
    const pagBar = document.getElementById('pagination-bar');

    if (totalFiltered === 0) {
        tbody.innerHTML = '';
        empty.classList.remove('hidden');
        pagBar.classList.add('hidden');
        return;
    }
    empty.classList.add('hidden');
    pagBar.classList.remove('hidden');

    tbody.innerHTML = pageItems.map(w => {
        const prog = getDocProgress(w.category, w.docs, w.role, w.subType);
        const prov = getProvider(w.mergedPdfUrl);
        const barColor = prog.flagged > 0 ? 'bg-rose-500' : (prog.verified === prog.total ? 'bg-emerald-500' : (prog.verified > 0 ? 'bg-amber-500' : 'bg-slate-300'));

        let linkHtml = '';
        if (prov.type !== 'none') {
            const href = normalizeUrl(w.mergedPdfUrl);
            const cls = prov.type === 'gdrive'
                ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                : (prov.type === 'onedrive'
                    ? 'bg-sky-50 hover:bg-sky-100 text-sky-700 border-sky-200'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200');
            linkHtml = `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer"
                           class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${cls}">
                           <span>${prov.tableLabel}</span>
                        </a>`;
        } else {
            linkHtml = `<button type="button" onclick="openReviewDrawer('${esc(w.id)}')"
                                class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition-colors cursor-pointer whitespace-nowrap">
                            <i class="fa-solid fa-link-slash text-[10px]"></i> Missing Link
                        </button>`;
        }

        const docSubDate = w.docSubmittedDate
            ? `<span class="text-xs font-medium text-slate-700">${formatDate(w.docSubmittedDate)}</span>`
            : `<span class="text-xs text-slate-400">—</span>`;

        const lastRev = w.lastReviewedDate
            ? `<span class="text-xs font-medium text-slate-700">${formatDate(w.lastReviewedDate)}</span>`
            : `<span class="text-xs text-slate-400">—</span>`;

        const authDate = w.authorizationGivenDate
            ? `<span class="text-xs font-semibold text-emerald-700">${formatDate(w.authorizationGivenDate)}</span>`
            : `<span class="text-xs text-slate-400">—</span>`;

        return `
            <tr class="hover:bg-slate-50/80 transition-colors">
                <td class="py-3 px-4">
                    <div class="font-semibold text-slate-900 whitespace-nowrap">${esc(w.name)}</div>
                    <div class="text-[11px] text-slate-500 mt-0.5 whitespace-nowrap">
                        <span class="font-mono font-medium text-slate-600">${esc(w.id)}</span> • ${esc(w.role)}
                    </div>
                </td>
                <td class="py-3 px-3 whitespace-nowrap">
                    <div class="text-xs font-semibold text-slate-900 mb-1">${esc(w.agency)}</div>
                    ${categoryBadge(w.category)}
                </td>
                <td class="py-3 px-3 whitespace-nowrap">${docSubDate}</td>
                <td class="py-3 px-3 whitespace-nowrap">${lastRev}</td>
                <td class="py-3 px-3 whitespace-nowrap">${authDate}</td>
                <td class="py-3 px-3">${statusBadge(w.status)}</td>
                <td class="py-3 px-3">${linkHtml}</td>
                <td class="py-3 px-3 min-w-[110px]">
                    <div class="text-[11px] font-semibold text-slate-700 mb-1">${prog.verified}/${prog.total} Verified</div>
                    <div class="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div class="h-full ${barColor} rounded-full" style="width: ${prog.pct}%"></div>
                    </div>
                </td>
                <td class="py-3 px-4 text-right">
                    <button onclick="openReviewDrawer('${esc(w.id)}')"
                            class="inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-semibold bg-white hover:bg-slate-900 text-slate-700 hover:text-white border border-slate-200 hover:border-slate-900 transition-colors cursor-pointer whitespace-nowrap">
                        Review
                    </button>
                </td>
            </tr>
        `;
    }).join('');
}

/* -----------------------------------------------------------
 * REVIEW DRAWER (SINGLE-LINK + AUDIT DATES + CHECKLIST)
 * ----------------------------------------------------------- */
function openReviewDrawer(workerId) {
    const w = workers.find(x => x.id === workerId);
    if (!w) return;

    activeWorkerId = workerId;
    draftDocs = { ...(w.docs || {}) };
    draftUrl = w.mergedPdfUrl || '';
    draftSubType = w.category === 'Non-Official'
        ? (w.subType || (isOperatorRole(w.role) ? 'Operator' : 'Non-Operator'))
        : null;

    document.getElementById('drawer-pdf-url').value = draftUrl;
    document.getElementById('drawer-submitted-date').value = w.docSubmittedDate || '';
    document.getElementById('drawer-auth-date').value = w.authorizationGivenDate || '';
    document.getElementById('drawer-medical-no').value = w.medicalNo || '';
    document.getElementById('drawer-medical-valid').value = w.medicalValidUpto || '';
    document.getElementById('drawer-vtc-no').value = w.vtcNo || '';
    document.getElementById('drawer-vtc-valid').value = w.vtcValidUpto || '';
    document.getElementById('drawer-app-letter-no').value = w.appointmentLetterNo || '';

    updateDrawerLinkUi(draftUrl);
    renderDrawer();

    document.getElementById('drawer-backdrop').classList.remove('hidden');
    const drawer = document.getElementById('review-drawer');
    drawer.classList.remove('drawer-closed');
    drawer.classList.add('drawer-open');
}

function closeReviewDrawer() {
    const drawer = document.getElementById('review-drawer');
    drawer.classList.remove('drawer-open');
    drawer.classList.add('drawer-closed');
    document.getElementById('drawer-backdrop').classList.add('hidden');
    activeWorkerId = null;
    draftDocs = null;
    draftUrl = '';
    draftSubType = null;
}

function handleDrawerUrlChange(val) {
    draftUrl = val.trim();
    updateDrawerLinkUi(draftUrl);
}

function updateDrawerLinkUi(url) {
    const prov = getProvider(url);
    document.getElementById('drawer-provider-badge').innerHTML = prov.badge;

    const openBtn = document.getElementById('drawer-open-link');
    const copyBtn = document.getElementById('drawer-copy-btn');

    if (prov.type !== 'none') {
        openBtn.href = normalizeUrl(url);
        openBtn.className = 'inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-navy-900 hover:bg-navy-800 text-white shadow-xs transition-colors cursor-pointer';
        copyBtn.disabled = false;
    } else {
        openBtn.href = '#';
        openBtn.className = 'inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-slate-200 text-slate-400 pointer-events-none';
        copyBtn.disabled = true;
    }
}

function copyDrawerLink() {
    const normalized = normalizeUrl(draftUrl);
    if (!normalized) return;
    if (copyText(normalized)) showToast('Merged PDF link copied to clipboard.', 'info');
}

function renderDrawer() {
    const w = workers.find(x => x.id === activeWorkerId);
    if (!w || !draftDocs) return;

    const prog = getDocProgress(w.category, draftDocs, w.role, draftSubType);

    document.getElementById('drawer-id').textContent = w.id;
    document.getElementById('drawer-agency-badge').innerHTML = `<span class="px-2 py-0.5 rounded-md text-xs font-semibold bg-slate-100 text-slate-700">${esc(w.agency)}</span>`;
    document.getElementById('drawer-category').innerHTML = categoryBadge(w.category);
    document.getElementById('drawer-status').innerHTML = statusBadge(w.status);
    document.getElementById('drawer-name').textContent = w.name;
    document.getElementById('drawer-role').textContent = w.role;

    document.getElementById('drawer-last-reviewed-display').textContent = formatDate(w.lastReviewedDate, 'Not Reviewed');
    document.getElementById('drawer-progress-pill').textContent = `${prog.verified}/${prog.total} Verified`;

    const subToggle = document.getElementById('drawer-subtype-toggle');
    if (w.category === 'Non-Official') {
        subToggle.classList.remove('hidden');
        const opBtn = document.getElementById('btn-subtype-operator');
        const nonOpBtn = document.getElementById('btn-subtype-nonop');
        if (draftSubType === 'Operator') {
            opBtn.className = 'px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-900 text-white shadow-2xs transition-all cursor-pointer';
            nonOpBtn.className = 'px-2 py-0.5 rounded-md text-[11px] font-semibold text-slate-500 hover:text-slate-900 transition-all cursor-pointer';
        } else {
            nonOpBtn.className = 'px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-900 text-white shadow-2xs transition-all cursor-pointer';
            opBtn.className = 'px-2 py-0.5 rounded-md text-[11px] font-semibold text-slate-500 hover:text-slate-900 transition-all cursor-pointer';
        }
    } else {
        subToggle.classList.add('hidden');
    }

    const categoryDocs = REQUIRED_DOCS.filter(d => isDocInCategory(d, w.category));
    const listEl = document.getElementById('drawer-checklist');
    listEl.innerHTML = categoryDocs.map((doc, idx) => {
        const isNotOperator = doc.applicability === 'non-official-operator' && draftSubType !== 'Operator';
        const st = isNotOperator ? 'N/A' : (draftDocs[doc.key] || 'Pending');

        if (isNotOperator) {
            return `
                <div class="px-4 py-3 flex items-center justify-between gap-3 bg-slate-50/70">
                    <span class="text-xs font-medium text-slate-400 line-through">${idx + 1}. ${doc.label}</span>
                    <span class="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200 shrink-0">Operator Only (N/A)</span>
                </div>
            `;
        }

        return `
            <div class="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-white">
                <span class="text-xs font-semibold text-navy-900">${idx + 1}. ${doc.label}</span>
                <div class="inline-flex items-center gap-1 shrink-0">
                    <button type="button" onclick="setDocStatus('${doc.key}', 'Verified')"
                            class="px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${st === 'Verified' ? 'bg-emerald-600 text-white shadow-2xs' : 'bg-slate-100 text-slate-600 hover:bg-emerald-50 hover:text-emerald-700'}">
                        Verified
                    </button>
                    <button type="button" onclick="setDocStatus('${doc.key}', 'Pending')"
                            class="px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${st === 'Pending' ? 'bg-amber-500 text-white shadow-2xs' : 'bg-slate-100 text-slate-600 hover:bg-amber-50 hover:text-amber-700'}">
                        Pending
                    </button>
                    <button type="button" onclick="setDocStatus('${doc.key}', 'Flagged')"
                            class="px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${st === 'Flagged' ? 'bg-rose-600 text-white shadow-2xs' : 'bg-slate-100 text-slate-600 hover:bg-rose-50 hover:text-rose-700'}">
                        Flagged
                    </button>
                </div>
            </div>
        `;
    }).join('');
}

function setDrawerSubType(subType) {
    if (!draftDocs) return;
    draftSubType = subType;
    if (subType !== 'Operator') {
        draftDocs.drivingLicense = 'N/A';
    } else if (draftDocs.drivingLicense === 'N/A') {
        draftDocs.drivingLicense = 'Pending';
    }
    renderDrawer();
}

function setDocStatus(key, val) {
    if (!draftDocs) return;
    draftDocs[key] = val;
    renderDrawer();
}

function markAllDocsVerified() {
    const w = workers.find(x => x.id === activeWorkerId);
    if (!w || !draftDocs) return;
    getApplicableDocs(w.category, w.role, draftSubType).forEach(d => {
        if (draftDocs[d.key] !== 'N/A') draftDocs[d.key] = 'Verified';
    });
    renderDrawer();
}

function setDrawerActionButtonsDisabled(disabled) {
    document.querySelectorAll('#drawer-action-buttons button').forEach(btn => {
        btn.disabled = disabled;
        btn.classList.toggle('opacity-60', disabled);
        btn.classList.toggle('cursor-wait', disabled);
    });
    const delBtn = document.getElementById('drawer-delete-btn');
    if (delBtn) delBtn.disabled = disabled;
}

async function saveWorkerStatus(newStatus) {
    const w = workers.find(x => x.id === activeWorkerId);
    if (!w || !draftDocs) return;

    const reviewedDate = getTodayIso();
    const submittedInput = document.getElementById('drawer-submitted-date').value;
    const authDateInput = document.getElementById('drawer-auth-date').value;

    const updatedWorker = {
        ...w,
        docs: { ...draftDocs },
        subType: w.category === 'Non-Official' ? draftSubType : null,
        mergedPdfUrl: draftUrl,
        medicalNo: document.getElementById('drawer-medical-no').value.trim(),
        medicalValidUpto: document.getElementById('drawer-medical-valid').value || null,
        vtcNo: document.getElementById('drawer-vtc-no').value.trim(),
        vtcValidUpto: document.getElementById('drawer-vtc-valid').value || null,
        appointmentLetterNo: document.getElementById('drawer-app-letter-no').value.trim(),
        status: newStatus,
        docSubmittedDate: (newStatus === 'Doc Not Received')
            ? (submittedInput || null)
            : (submittedInput || w.docSubmittedDate || reviewedDate),
        lastReviewedDate: reviewedDate,
        authorizationGivenDate: (newStatus === 'Authorization Issued')
            ? (authDateInput || reviewedDate)
            : null
    };

    if (MatsApi.isConfigured()) {
        setDrawerActionButtonsDisabled(true);
        setSyncIndicator('syncing', 'Saving...');
        try {
            const res = await MatsApi.updateWorker(updatedWorker);
            const idx = workers.findIndex(x => x.id === w.id);
            if (idx !== -1) workers[idx] = res.worker || updatedWorker;
            lastUpdatedIso = res.lastUpdatedIso || reviewedDate;
            MatsApi.saveCache(workers, lastUpdatedIso);
            setSyncIndicator('live', 'Google Sheet');
        } catch (err) {
            setSyncIndicator('error', 'Save Failed');
            setDrawerActionButtonsDisabled(false);
            if (err.code === 'UNAUTHORIZED' || err.code === 'AUTH_NOT_CONFIGURED') {
                handleUnauthorized(err.message);
            } else {
                showToast(`Could not save to Google Sheet: ${err.message}`, 'error');
            }
            return;
        }
        setDrawerActionButtonsDisabled(false);
    } else {
        Object.assign(w, updatedWorker);
        lastUpdatedIso = reviewedDate;
    }

    syncAll();
    closeReviewDrawer();

    const toastType = newStatus === 'Authorization Issued'
        ? 'success'
        : (newStatus === 'Pending' ? 'info' : 'warning');
    showToast(`${updatedWorker.name} updated to "${newStatus}" (${formatDate(reviewedDate)}).`, toastType);
}

async function deleteActiveWorker() {
    const w = workers.find(x => x.id === activeWorkerId);
    if (!w) return;
    if (!confirm(`Delete worker record "${w.name}" (${w.id})? This cannot be undone.`)) return;

    if (MatsApi.isConfigured()) {
        setDrawerActionButtonsDisabled(true);
        setSyncIndicator('syncing', 'Deleting...');
        try {
            const res = await MatsApi.deleteWorker(w.id);
            workers = workers.filter(x => x.id !== w.id);
            lastUpdatedIso = res.lastUpdatedIso || getTodayIso();
            MatsApi.saveCache(workers, lastUpdatedIso);
            setSyncIndicator('live', 'Google Sheet');
        } catch (err) {
            setSyncIndicator('error', 'Delete Failed');
            setDrawerActionButtonsDisabled(false);
            if (err.code === 'UNAUTHORIZED' || err.code === 'AUTH_NOT_CONFIGURED') {
                handleUnauthorized(err.message);
            } else {
                showToast(`Delete failed: ${err.message}`, 'error');
            }
            return;
        }
        setDrawerActionButtonsDisabled(false);
    } else {
        workers = workers.filter(x => x.id !== w.id);
        lastUpdatedIso = getTodayIso();
    }

    syncAll();
    closeReviewDrawer();
    showToast(`Deleted ${w.name} (${w.id}).`, 'info');
}

/* -----------------------------------------------------------
 * "+ ADD WORKER" MODAL
 * ----------------------------------------------------------- */
function openAddWorkerModal() {
    document.getElementById('add-worker-form').reset();
    toggleAddSubTypeField();
    updateAddModalLinkPreview('');
    const modal = document.getElementById('add-worker-modal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
}

function closeAddWorkerModal() {
    const modal = document.getElementById('add-worker-modal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
}

function updateAddModalLinkPreview(url) {
    const prov = getProvider(url);
    document.getElementById('add-provider-badge').innerHTML = prov.badge;
    const testLink = document.getElementById('add-test-link');
    if (prov.type !== 'none') {
        testLink.href = normalizeUrl(url);
        testLink.className = 'inline-flex items-center justify-center px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white border border-slate-900 transition-colors shrink-0 whitespace-nowrap cursor-pointer';
    } else {
        testLink.href = '#';
        testLink.className = 'inline-flex items-center justify-center px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-100 text-slate-400 border border-slate-200 pointer-events-none shrink-0 whitespace-nowrap';
    }
}

function toggleAddSubTypeField() {
    const selectedCat = document.querySelector('input[name="add-category"]:checked')?.value;
    const wrap = document.getElementById('add-subtype-wrapper');
    if (!wrap) return;
    if (selectedCat === 'Non-Official') {
        wrap.classList.remove('hidden');
    } else {
        wrap.classList.add('hidden');
    }
}

function syncSubTypeFromRole(roleVal) {
    const selectedCat = document.querySelector('input[name="add-category"]:checked')?.value;
    if (selectedCat !== 'Non-Official' || !roleVal.trim()) return;
    const targetVal = isOperatorRole(roleVal) ? 'Operator' : 'Non-Operator';
    const radio = document.querySelector(`input[name="add-subtype"][value="${targetVal}"]`);
    if (radio) radio.checked = true;
}

async function handleAddWorkerSubmit(e) {
    e.preventDefault();

    const name = document.getElementById('add-name').value.trim();
    const empId = document.getElementById('add-emp-id').value.trim();
    const agency = document.getElementById('add-agency').value;
    const category = document.querySelector('input[name="add-category"]:checked').value;
    const role = document.getElementById('add-role').value.trim();
    const subType = category === 'Non-Official'
        ? (document.querySelector('input[name="add-subtype"]:checked')?.value || (isOperatorRole(role) ? 'Operator' : 'Non-Operator'))
        : null;
    const status = document.getElementById('add-status').value;
    const mergedPdfUrl = document.getElementById('add-pdf-url').value.trim();
    const submittedInput = document.getElementById('add-submitted-date').value;
    const authDateInput = document.getElementById('add-auth-date').value;
    const medicalNo = document.getElementById('add-medical-no').value.trim();
    const medicalValidUpto = document.getElementById('add-medical-valid').value || null;
    const vtcNo = document.getElementById('add-vtc-no').value.trim();
    const vtcValidUpto = document.getElementById('add-vtc-valid').value || null;
    const appointmentLetterNo = document.getElementById('add-app-letter-no').value.trim();

    if (!name || !empId || !role) return;

    const isDuplicate = workers.some(w => w.id.toLowerCase() === empId.toLowerCase());
    if (isDuplicate) {
        showToast(`Employee ID "${empId}" already exists. Please enter a unique ID.`, 'warning');
        document.getElementById('add-emp-id').focus();
        return;
    }

    const docs = {};
    REQUIRED_DOCS.forEach(d => {
        if (!isDocApplicable(d, category, role, subType)) {
            docs[d.key] = 'N/A';
        } else if (status === 'Authorization Issued' || status === 'Pending') {
            docs[d.key] = 'Verified';
        } else if (status === 'Not Eligible') {
            docs[d.key] = d.key === 'formO' ? 'Flagged' : 'Pending';
        } else {
            docs[d.key] = 'Pending';
        }
    });

    const todayIso = getTodayIso();

    const newWorker = {
        id: empId,
        name,
        agency,
        category,
        subType,
        role,
        status,
        mergedPdfUrl,
        medicalNo,
        medicalValidUpto,
        vtcNo,
        vtcValidUpto,
        appointmentLetterNo,
        docSubmittedDate: submittedInput || (status === 'Doc Not Received' ? null : todayIso),
        lastReviewedDate: status === 'Doc Not Received' ? null : todayIso,
        authorizationGivenDate: authDateInput || (status === 'Authorization Issued' ? todayIso : null),
        docs
    };

    const submitBtn = document.getElementById('add-submit-btn');
    if (MatsApi.isConfigured()) {
        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = 'Saving...';
        }
        setSyncIndicator('syncing', 'Creating...');
        try {
            const res = await MatsApi.createWorker(newWorker);
            workers.unshift(res.worker || newWorker);
            lastUpdatedIso = res.lastUpdatedIso || todayIso;
            MatsApi.saveCache(workers, lastUpdatedIso);
            setSyncIndicator('live', 'Google Sheet');
        } catch (err) {
            setSyncIndicator('error', 'Save Failed');
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = 'Submit Request';
            }
            if (err.code === 'UNAUTHORIZED' || err.code === 'AUTH_NOT_CONFIGURED') {
                closeAddWorkerModal();
                handleUnauthorized(err.message);
            } else {
                showToast(`Could not create record: ${err.message}`, 'error');
            }
            return;
        }
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Submit Request';
        }
    } else {
        workers.unshift(newWorker);
        lastUpdatedIso = todayIso;
    }

    currentPage = 1;
    syncAll();
    closeAddWorkerModal();
    showToast(`Added ${name} (${empId}) under ${agency}.`, 'success');
}

/* -----------------------------------------------------------
 * DATABASE SEED HELPER
 * ----------------------------------------------------------- */
async function seedGoogleSheetBaseline(overwrite = false) {
    if (!MatsApi.isConfigured()) {
        showToast('Configure Apps Script Web App URL in js/config.js first.', 'warning');
        return;
    }
    if (overwrite && !confirm('Overwrite all existing rows in the Google Sheet with the 950 baseline workers?')) {
        return;
    }

    setSyncIndicator('syncing', 'Seeding...');

    try {
        const baseline = generateInitialWorkers();
        const result = await MatsApi.seedWorkers(baseline, overwrite);
        showToast(`Seeded ${result.count} baseline records into Google Sheets.`, 'success');
        await syncFromBackend(true);
    } catch (err) {
        if (err.code === 'UNAUTHORIZED' || err.code === 'AUTH_NOT_CONFIGURED') {
            handleUnauthorized(err.message);
            return;
        }
        setSyncIndicator('error', 'Seed Failed');
        showToast(`Seed failed: ${err.message}`, 'error');
    }
}

/* -----------------------------------------------------------
 * AUTHENTICATION & SESSION GATE
 * ----------------------------------------------------------- */
function setLoginError(message = '') {
    const el = document.getElementById('login-error');
    if (!el) return;
    if (!message) {
        el.textContent = '';
        el.classList.add('hidden');
    } else {
        el.textContent = message;
        el.classList.remove('hidden');
    }
}

function setLoginSubmitting(submitting, labelText = 'Sign In') {
    const btn = document.getElementById('login-submit-btn');
    if (!btn) return;
    btn.disabled = submitting;
    btn.innerHTML = submitting
        ? `<i class="fa-solid fa-spinner fa-spin text-xs"></i><span>${esc(labelText)}</span>`
        : `<i class="fa-solid fa-right-to-bracket text-xs"></i><span>${esc(labelText)}</span>`;
}

function toggleLoginPasswordVisibility() {
    const input = document.getElementById('login-password');
    const eye = document.getElementById('login-password-eye');
    if (!input || !eye) return;
    const isPassword = input.type === 'password';
    input.type = isPassword ? 'text' : 'password';
    eye.classList.toggle('fa-eye', !isPassword);
    eye.classList.toggle('fa-eye-slash', isPassword);
}

function showLoginScreen(errorMsg = '') {
    if (pollTimerId) {
        clearInterval(pollTimerId);
        pollTimerId = null;
    }
    closeReviewDrawer();
    closeAddWorkerModal();
    workers = [];

    const shell = document.getElementById('app-shell');
    const loginScreen = document.getElementById('login-screen');
    if (shell) shell.classList.add('hidden');
    if (loginScreen) loginScreen.classList.remove('hidden');

    setLoginSubmitting(false, 'Sign In');
    setLoginError(errorMsg);

    const pwInput = document.getElementById('login-password');
    if (pwInput) pwInput.value = '';
    const idInput = document.getElementById('login-id');
    if (idInput) idInput.focus();
}

function showAppShell() {
    const loginScreen = document.getElementById('login-screen');
    const shell = document.getElementById('app-shell');
    if (loginScreen) loginScreen.classList.add('hidden');
    if (shell) shell.classList.remove('hidden');
}

function handleUnauthorized(message = 'Session expired. Please sign in again.') {
    clearAuthSession();
    MatsApi.clearCache();
    showLoginScreen(message);
}

function logout() {
    clearAuthSession();
    MatsApi.clearCache();
    showLoginScreen('');
    showToast('Signed out.', 'info');
}

async function handleLoginSubmit(e) {
    e.preventDefault();
    setLoginError('');

    const loginId = (document.getElementById('login-id')?.value || '').trim();
    const password = document.getElementById('login-password')?.value || '';

    if (!loginId || !password) {
        setLoginError('Please enter both Login ID and Password.');
        return;
    }

    if (!MatsApi.isConfigured()) {
        setLoginError('Backend URL is not configured in js/config.js.');
        return;
    }

    setLoginSubmitting(true, 'Signing in...');
    try {
        const res = await MatsApi.login(loginId, password);
        saveAuthSession({
            token: res.token,
            loginId: res.loginId || loginId,
            expiresAt: res.expiresAt
        });
        setLoginError('');
        showAppShell();
        await syncFromBackend(true);
        startPolling();
        showToast(`Signed in as ${res.loginId || loginId}.`, 'success');
    } catch (err) {
        if (err.message && err.message.indexOf('Unsupported action: login') !== -1) {
            setLoginError('Backend needs update: Paste the latest backend/Code.gs into Google Apps Script and deploy a new Web app version.');
        } else {
            setLoginError(err.message || 'Sign in failed.');
        }
    } finally {
        setLoginSubmitting(false, 'Sign In');
    }
}

/* -----------------------------------------------------------
 * THEME SWITCHING & INITIALIZATION
 * ----------------------------------------------------------- */
function isDarkMode() {
    return document.documentElement.classList.contains('dark');
}

function applyTheme(dark, persist = true) {
    document.documentElement.classList.toggle('dark', dark);
    [
        ['theme-icon-moon', 'theme-icon-sun'],
        ['login-theme-icon-moon', 'login-theme-icon-sun']
    ].forEach(([moonId, sunId]) => {
        const moon = document.getElementById(moonId);
        const sun = document.getElementById(sunId);
        if (moon && sun) {
            moon.classList.toggle('hidden', dark);
            sun.classList.toggle('hidden', !dark);
        }
    });
    if (persist) {
        try {
            localStorage.setItem(STORAGE_KEYS.THEME, dark ? 'dark' : 'light');
        } catch (e) { /* ignore storage errors */ }
    }
}

function toggleTheme() {
    applyTheme(!isDarkMode(), true);
    if (workers.length > 0) {
        renderCharts(computeStats());
    }
}

function initTheme() {
    let saved = null;
    try {
        saved = localStorage.getItem(STORAGE_KEYS.THEME);
    } catch (e) { /* ignore storage errors */ }
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    applyTheme(saved ? saved === 'dark' : prefersDark, false);
}

function syncAll() {
    renderDashboard();
    renderWorkersTable();
}

window.addEventListener('DOMContentLoaded', async () => {
    initTheme();

    if (!MatsApi.isConfigured()) {
        showLoginScreen('Backend URL is not configured in js/config.js.');
        return;
    }

    const session = getAuthSession();
    if (!session || !session.token) {
        showLoginScreen('');
        return;
    }

    setLoginSubmitting(true, 'Verifying session...');
    try {
        await MatsApi.verifySession();
        showAppShell();
        const cached = MatsApi.loadCache();
        if (cached) {
            workers = cached.workers;
            lastUpdatedIso = cached.lastUpdatedIso || BASELINE_ISO;
            syncAll();
        }
        await syncFromBackend(true);
        startPolling();
    } catch (err) {
        if (err.code === 'UNAUTHORIZED' || err.code === 'AUTH_NOT_CONFIGURED') {
            handleUnauthorized(err.message);
        } else {
            const cached = MatsApi.loadCache();
            if (cached && session.expiresAt && session.expiresAt > Date.now()) {
                showAppShell();
                workers = cached.workers;
                lastUpdatedIso = cached.lastUpdatedIso || BASELINE_ISO;
                setSyncIndicator('error', 'Offline / Error');
                syncAll();
                startPolling();
            } else {
                showLoginScreen('Unable to reach backend to verify session. Please sign in again.');
            }
        }
    } finally {
        setLoginSubmitting(false, 'Sign In');
    }
});
