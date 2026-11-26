/**
 * PBNW-CMP MATS — Mine Authorization Tracking System
 * Google Apps Script Backend (Google Sheets Database + JSON REST API)
 *
 * Deployment Instructions:
 * 1. Open your Google Sheet -> Extensions -> Apps Script.
 * 2. Paste this file into Code.gs (and optionally update appsscript.json).
 * 3. Run `setupSheets` once from the editor (or via the "MATS Database" menu in Sheets).
 * 4. Set your Login ID & Password via "MATS Database -> Set Login ID & Password"
 *    (or in the `Config` sheet rows `loginId` and `loginPassword`).
 * 5. Click Deploy -> New deployment -> Web app:
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 6. Copy the Web App URL (ends in /exec) into js/config.js.
 */

const SHEET_WORKERS = 'Workers';
const SHEET_AUDIT = 'AuditLog';
const SHEET_CONFIG = 'Config';

const WORKER_HEADERS = [
  'id',
  'name',
  'agency',
  'category',
  'subType',
  'role',
  'status',
  'mergedPdfUrl',
  'medicalNo',
  'medicalValidUpto',
  'vtcNo',
  'vtcValidUpto',
  'appointmentLetterNo',
  'docSubmittedDate',
  'lastReviewedDate',
  'authorizationGivenDate',
  'formA',
  'appointmentLetter',
  'formO',
  'educationDoc',
  'vtc',
  'drivingLicense',
  'updatedAt'
];

const AUDIT_HEADERS = [
  'timestamp',
  'action',
  'workerId',
  'workerName',
  'agency',
  'previousStatus',
  'newStatus',
  'details'
];

const DATE_FIELDS = new Set([
  'medicalValidUpto',
  'vtcValidUpto',
  'docSubmittedDate',
  'lastReviewedDate',
  'authorizationGivenDate'
]);

const DOC_KEYS = [
  'formA',
  'appointmentLetter',
  'formO',
  'educationDoc',
  'vtc',
  'drivingLicense'
];

const BASELINE_ISO = '2026-10-14';
const DEFAULT_TIMEZONE = 'Asia/Kolkata';
const AUTH_TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const SCRIPT_PROP_AUTH_SECRET = 'MATS_AUTH_SECRET';

/**
 * Adds a custom menu inside Google Sheets for easy setup.
 */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('MATS Database')
    .addItem('Setup / Verify Sheets', 'setupSheetsUi_')
    .addItem('Set Login ID & Password', 'setLoginCredentialsUi_')
    .addItem('Deployment Instructions', 'showDeployHelp_')
    .addToUi();
}

function setupSheetsUi_() {
  setupSheets();
  SpreadsheetApp.getUi().alert(
    'MATS Database Ready',
    'Workers, AuditLog, and Config sheets are initialized.\n\nNext: Use "MATS Database -> Set Login ID & Password" to set your website login credentials, then deploy as a Web app.',
    SpreadsheetApp.getUi().ButtonSet.OK
  );
}

function setLoginCredentialsUi_() {
  setupSheets();
  const ui = SpreadsheetApp.getUi();
  const config = getConfigMap_();

  const idPrompt = ui.prompt(
    'Set Website Login ID',
    'Enter the single Login ID used to access the MATS website:' +
      (config.loginId ? '\n(Current Login ID: ' + config.loginId + ')' : ''),
    ui.ButtonSet.OK_CANCEL
  );
  if (idPrompt.getSelectedButton() !== ui.Button.OK) return;
  const newId = String(idPrompt.getResponseText() || '').trim();
  if (!newId) {
    ui.alert('Login ID cannot be empty.');
    return;
  }

  const pwPrompt = ui.prompt(
    'Set Website Password',
    'Enter the Password for Login ID "' + newId + '":',
    ui.ButtonSet.OK_CANCEL
  );
  if (pwPrompt.getSelectedButton() !== ui.Button.OK) return;
  const newPassword = String(pwPrompt.getResponseText() || '');
  if (!newPassword.trim()) {
    ui.alert('Password cannot be empty.');
    return;
  }

  setConfigValue_('loginId', newId);
  setConfigValue_('loginPassword', newPassword);
  ui.alert(
    'Credentials Saved',
    'Login ID "' + newId + '" and its Password have been saved to the Config sheet.\nAll previously signed-in sessions are automatically invalidated.',
    ui.ButtonSet.OK
  );
}

function showDeployHelp_() {
  SpreadsheetApp.getUi().alert(
    'Web App Deployment',
    '1. In Apps Script, click Deploy -> New deployment.\n' +
    '2. Select type: Web app.\n' +
    '3. Execute as: Me.\n' +
    '4. Who has access: Anyone.\n' +
    '5. Copy the Web App URL ending in /exec into js/config.js.\n' +
    '6. Set your Login ID & Password via "MATS Database -> Set Login ID & Password" (or Config sheet rows "loginId" and "loginPassword").',
    SpreadsheetApp.getUi().ButtonSet.OK
  );
}

/**
 * Ensures Workers, AuditLog, and Config sheets exist with proper headers & formatting.
 */
function setupSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  // 1. Workers sheet
  let workersSheet = ss.getSheetByName(SHEET_WORKERS);
  if (!workersSheet) {
    workersSheet = ss.insertSheet(SHEET_WORKERS);
  }
  ensureHeaders_(workersSheet, WORKER_HEADERS, '#0f172a', '#ffffff');
  workersSheet.setFrozenRows(1);

  // 2. AuditLog sheet
  let auditSheet = ss.getSheetByName(SHEET_AUDIT);
  if (!auditSheet) {
    auditSheet = ss.insertSheet(SHEET_AUDIT);
  }
  ensureHeaders_(auditSheet, AUDIT_HEADERS, '#1e293b', '#ffffff');
  auditSheet.setFrozenRows(1);

  // 3. Config sheet
  let configSheet = ss.getSheetByName(SHEET_CONFIG);
  if (!configSheet) {
    configSheet = ss.insertSheet(SHEET_CONFIG);
    configSheet.getRange(1, 1, 1, 2)
      .setValues([['key', 'value']])
      .setFontWeight('bold')
      .setBackground('#0f172a')
      .setFontColor('#ffffff');
    configSheet.getRange(2, 1, 5, 2)
      .setNumberFormat('@')
      .setValues([
        ['lastUpdatedIso', BASELINE_ISO],
        ['schemaVersion', '1.0.0'],
        ['siteName', 'PBNW-CMP MATS'],
        ['loginId', ''],
        ['loginPassword', '']
      ]);
    configSheet.setFrozenRows(1);
  } else {
    ensureConfigKey_(configSheet, 'lastUpdatedIso', BASELINE_ISO);
    ensureConfigKey_(configSheet, 'schemaVersion', '1.0.0');
    ensureConfigKey_(configSheet, 'siteName', 'PBNW-CMP MATS');
    ensureConfigKey_(configSheet, 'loginId', '');
    ensureConfigKey_(configSheet, 'loginPassword', '');
  }

  return { workersSheet, auditSheet, configSheet };
}

function ensureConfigKey_(configSheet, key, defaultValue) {
  const lastRow = configSheet.getLastRow();
  if (lastRow >= 2) {
    const keys = configSheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < keys.length; i++) {
      if (String(keys[i][0] || '').trim() === key) return;
    }
  }
  configSheet.appendRow([key, String(defaultValue)]);
  configSheet.getRange(configSheet.getLastRow(), 1, 1, 2).setNumberFormat('@');
}

function ensureHeaders_(sheet, headers, bg, fg) {
  const lastCol = sheet.getLastColumn();
  let needsHeader = sheet.getLastRow() === 0 || lastCol < headers.length;
  if (!needsHeader) {
    const existing = sheet.getRange(1, 1, 1, headers.length).getValues()[0];
    needsHeader = headers.some((h, i) => String(existing[i] || '').trim() !== h);
  }
  if (needsHeader) {
    sheet.getRange(1, 1, 1, headers.length)
      .setValues([headers])
      .setFontWeight('bold')
      .setBackground(bg)
      .setFontColor(fg);
  }
}

/**
 * HTTP GET handler
 * Supports:
 * - ?action=ping (public health check; returns no worker data)
 * - ?action=list&token=... (authenticated)
 * - ?action=audit&limit=100&token=... (authenticated)
 */
function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    const action = String(params.action || 'list').toLowerCase();
    const { workersSheet, auditSheet } = setupSheets();
    const config = getConfigMap_();

    if (action === 'ping') {
      return jsonResponse_({
        ok: true,
        service: config.siteName || 'PBNW-CMP MATS',
        schemaVersion: config.schemaVersion || '1.0.0',
        authRequired: true
      });
    }

    const auth = verifyAuthToken_(params.token, config);
    if (!auth.ok) {
      return jsonResponse_(auth);
    }

    if (action === 'audit') {
      const limit = Math.min(500, Math.max(1, parseInt(params.limit || '100', 10) || 100));
      const logs = readAuditLogs_(auditSheet, limit);
      return jsonResponse_({ ok: true, logs: logs });
    }

    // Default: list all workers
    const workers = readAllWorkers_(workersSheet);
    return jsonResponse_({
      ok: true,
      workers: workers,
      lastUpdatedIso: config.lastUpdatedIso || BASELINE_ISO,
      serverTime: new Date().toISOString()
    });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message || String(err) });
  }
}

/**
 * HTTP POST handler
 * Note: Browser sends Content-Type: text/plain;charset=utf-8 to avoid CORS preflight
 * (Google Apps Script does not expose doOptions). Body is still JSON.
 *
 * Actions:
 * - login:  { action: 'login', loginId: '...', password: '...' }
 * - verify: { action: 'verify', token: '...' }
 * - list:   { action: 'list', token: '...' }
 * - audit:  { action: 'audit', token: '...', limit?: 100 }
 * - create: { action: 'create', token: '...', worker: {...} }
 * - update: { action: 'update', token: '...', worker: {...} }
 * - delete: { action: 'delete', token: '...', id: '...' }
 * - seed:   { action: 'seed', token: '...', workers: [...], overwrite?: false }
 */
function doPost(e) {
  try {
    const rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const payload = JSON.parse(rawBody);
    const action = String(payload.action || '').toLowerCase();

    const { workersSheet, auditSheet } = setupSheets();
    const config = getConfigMap_();

    if (action === 'login') {
      return handleLogin_(payload.loginId, payload.password, config);
    }

    const auth = verifyAuthToken_(payload.token, config);
    if (!auth.ok) {
      return jsonResponse_(auth);
    }

    if (action === 'verify') {
      return jsonResponse_({
        ok: true,
        loginId: auth.loginId,
        expiresAt: auth.expiresAt
      });
    }

    if (action === 'list') {
      const workers = readAllWorkers_(workersSheet);
      return jsonResponse_({
        ok: true,
        workers: workers,
        lastUpdatedIso: config.lastUpdatedIso || BASELINE_ISO,
        serverTime: new Date().toISOString()
      });
    }

    if (action === 'audit') {
      const limit = Math.min(500, Math.max(1, parseInt(payload.limit || '100', 10) || 100));
      const logs = readAuditLogs_(auditSheet, limit);
      return jsonResponse_({ ok: true, logs: logs });
    }

    const lock = LockService.getScriptLock();
    try {
      lock.waitLock(30000);
    } catch (lockErr) {
      return jsonResponse_({ ok: false, error: 'Server busy. Please retry in a moment.' });
    }

    try {
      if (action === 'create') {
        return handleCreateWorker_(workersSheet, auditSheet, payload.worker);
      }

      if (action === 'update') {
        return handleUpdateWorker_(workersSheet, auditSheet, payload.worker);
      }

      if (action === 'delete') {
        return handleDeleteWorker_(workersSheet, auditSheet, payload.id);
      }

      if (action === 'seed') {
        return handleSeedWorkers_(workersSheet, auditSheet, payload.workers, Boolean(payload.overwrite));
      }

      return jsonResponse_({ ok: false, error: 'Unsupported action: ' + action });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message || String(err) });
  }
}

/* ---------------------------------------------------------------------------
 * AUTHENTICATION & SIGNED SESSION TOKENS
 * ------------------------------------------------------------------------- */

function handleLogin_(inputId, inputPassword, config) {
  const configuredId = String(config.loginId || '').trim();
  const configuredPassword = String(config.loginPassword || '');
  if (!configuredId || !configuredPassword) {
    return jsonResponse_({
      ok: false,
      code: 'AUTH_NOT_CONFIGURED',
      error: 'Login credentials are not configured yet in the Google Sheet Config tab.'
    });
  }

  const providedId = String(inputId || '').trim();
  const providedPassword = String(inputPassword || '');

  const idMatches = constantTimeEquals_(providedId, configuredId);
  const passwordMatches = constantTimeEquals_(providedPassword, configuredPassword);
  if (!idMatches || !passwordMatches) {
    return jsonResponse_({
      ok: false,
      code: 'INVALID_CREDENTIALS',
      error: 'Invalid Login ID or Password.'
    });
  }

  const session = createAuthToken_(configuredId, config);
  return jsonResponse_({
    ok: true,
    token: session.token,
    loginId: configuredId,
    expiresAt: session.expiresAt
  });
}

function getAuthSecret_() {
  const props = PropertiesService.getScriptProperties();
  let secret = props.getProperty(SCRIPT_PROP_AUTH_SECRET);
  if (!secret) {
    secret = Utilities.getUuid() + '-' + Utilities.getUuid();
    props.setProperty(SCRIPT_PROP_AUTH_SECRET, secret);
  }
  return secret;
}

function getCredentialVersion_(config) {
  const raw = String(config.loginId || '').trim() + '\n' + String(config.loginPassword || '');
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, raw, Utilities.Charset.UTF_8);
  return digest.map(b => ('0' + ((b + 256) % 256).toString(16)).slice(-2)).join('').slice(0, 16);
}

function createAuthToken_(loginId, config) {
  const expiresAt = Date.now() + AUTH_TOKEN_TTL_MS;
  const payload = {
    sub: loginId,
    exp: expiresAt,
    ver: getCredentialVersion_(config)
  };
  const encodedPayload = Utilities.base64EncodeWebSafe(JSON.stringify(payload));
  const sigBytes = Utilities.computeHmacSha256Signature(encodedPayload, getAuthSecret_());
  const encodedSig = Utilities.base64EncodeWebSafe(sigBytes);
  return {
    token: encodedPayload + '.' + encodedSig,
    expiresAt: expiresAt
  };
}

function verifyAuthToken_(token, config) {
  const configuredId = String(config.loginId || '').trim();
  const configuredPassword = String(config.loginPassword || '');
  if (!configuredId || !configuredPassword) {
    return {
      ok: false,
      code: 'AUTH_NOT_CONFIGURED',
      error: 'Login credentials are not configured yet in the Google Sheet Config tab.'
    };
  }

  const rawToken = String(token || '').trim();
  const parts = rawToken.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return {
      ok: false,
      code: 'UNAUTHORIZED',
      error: 'Authentication required. Please sign in.'
    };
  }

  const expectedSigBytes = Utilities.computeHmacSha256Signature(parts[0], getAuthSecret_());
  const expectedSig = Utilities.base64EncodeWebSafe(expectedSigBytes);
  if (!constantTimeEquals_(parts[1], expectedSig)) {
    return {
      ok: false,
      code: 'UNAUTHORIZED',
      error: 'Invalid session. Please sign in again.'
    };
  }

  let payload;
  try {
    const jsonStr = Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString('UTF-8');
    payload = JSON.parse(jsonStr);
  } catch (e) {
    return {
      ok: false,
      code: 'UNAUTHORIZED',
      error: 'Invalid session token. Please sign in again.'
    };
  }

  if (!payload || typeof payload.exp !== 'number' || payload.exp <= Date.now()) {
    return {
      ok: false,
      code: 'UNAUTHORIZED',
      error: 'Session expired. Please sign in again.'
    };
  }

  if (payload.sub !== configuredId || payload.ver !== getCredentialVersion_(config)) {
    return {
      ok: false,
      code: 'UNAUTHORIZED',
      error: 'Session invalidated. Please sign in again.'
    };
  }

  return {
    ok: true,
    loginId: payload.sub,
    expiresAt: payload.exp
  };
}

function constantTimeEquals_(a, b) {
  const s1 = String(a || '');
  const s2 = String(b || '');
  let diff = s1.length ^ s2.length;
  const len = Math.max(s1.length, s2.length);
  for (let i = 0; i < len; i++) {
    const c1 = i < s1.length ? s1.charCodeAt(i) : 0;
    const c2 = i < s2.length ? s2.charCodeAt(i) : 0;
    diff |= (c1 ^ c2);
  }
  return diff === 0;
}

/* ---------------------------------------------------------------------------
 * CRUD & SEED HANDLERS
 * ------------------------------------------------------------------------- */

function handleCreateWorker_(workersSheet, auditSheet, input) {
  if (!input || !input.id || !input.name) {
    return jsonResponse_({ ok: false, error: 'Worker id and name are required.' });
  }

  const normalized = normalizeWorkerObject_(input);
  const existingRow = findWorkerRowById_(workersSheet, normalized.id);
  if (existingRow !== -1) {
    return jsonResponse_({
      ok: false,
      code: 'DUPLICATE_ID',
      error: 'Employee ID "' + normalized.id + '" already exists.'
    });
  }

  const rowValues = workerToRow_(normalized);
  if (workersSheet.getLastRow() < 2) {
    workersSheet.appendRow(rowValues);
    formatTextRow_(workersSheet, 2);
  } else {
    workersSheet.insertRowBefore(2);
    const range = workersSheet.getRange(2, 1, 1, WORKER_HEADERS.length);
    range.setNumberFormat('@');
    range.setValues([rowValues]);
  }

  const todayIso = getTodayIso_();
  setConfigValue_('lastUpdatedIso', todayIso);
  appendAuditLog_(auditSheet, 'CREATE', normalized.id, normalized.name, normalized.agency, '', normalized.status, 'Created new worker authorization record');

  return jsonResponse_({
    ok: true,
    worker: normalized,
    lastUpdatedIso: todayIso
  });
}

function handleUpdateWorker_(workersSheet, auditSheet, input) {
  if (!input || !input.id) {
    return jsonResponse_({ ok: false, error: 'Worker id is required for update.' });
  }

  const rowIndex = findWorkerRowById_(workersSheet, input.id);
  if (rowIndex === -1) {
    return jsonResponse_({
      ok: false,
      code: 'NOT_FOUND',
      error: 'Worker ID "' + input.id + '" not found in sheet.'
    });
  }

  const prevRow = workersSheet.getRange(rowIndex, 1, 1, WORKER_HEADERS.length).getValues()[0];
  const prevWorker = rowToWorker_(prevRow);
  const normalized = normalizeWorkerObject_(input);
  const nextRow = workerToRow_(normalized);

  const range = workersSheet.getRange(rowIndex, 1, 1, WORKER_HEADERS.length);
  range.setNumberFormat('@');
  range.setValues([nextRow]);

  const todayIso = getTodayIso_();
  setConfigValue_('lastUpdatedIso', todayIso);
  appendAuditLog_(
    auditSheet,
    'UPDATE',
    normalized.id,
    normalized.name,
    normalized.agency,
    prevWorker.status,
    normalized.status,
    'Updated checklist/reference details'
  );

  return jsonResponse_({
    ok: true,
    worker: normalized,
    lastUpdatedIso: todayIso
  });
}

function handleDeleteWorker_(workersSheet, auditSheet, workerId) {
  if (!workerId) {
    return jsonResponse_({ ok: false, error: 'Worker id is required for delete.' });
  }

  const rowIndex = findWorkerRowById_(workersSheet, workerId);
  if (rowIndex === -1) {
    return jsonResponse_({ ok: false, error: 'Worker ID "' + workerId + '" not found.' });
  }

  const prevRow = workersSheet.getRange(rowIndex, 1, 1, WORKER_HEADERS.length).getValues()[0];
  const prevWorker = rowToWorker_(prevRow);

  workersSheet.deleteRow(rowIndex);

  const todayIso = getTodayIso_();
  setConfigValue_('lastUpdatedIso', todayIso);
  appendAuditLog_(
    auditSheet,
    'DELETE',
    prevWorker.id,
    prevWorker.name,
    prevWorker.agency,
    prevWorker.status,
    'DELETED',
    'Removed worker record'
  );

  return jsonResponse_({
    ok: true,
    id: prevWorker.id,
    lastUpdatedIso: todayIso
  });
}

function handleSeedWorkers_(workersSheet, auditSheet, workerList, overwrite) {
  if (!Array.isArray(workerList) || workerList.length === 0) {
    return jsonResponse_({ ok: false, error: 'Seed payload must contain a non-empty workers array.' });
  }

  const existingCount = Math.max(0, workersSheet.getLastRow() - 1);
  if (existingCount > 0 && !overwrite) {
    return jsonResponse_({
      ok: false,
      code: 'ALREADY_SEEDED',
      error: 'Sheet already has ' + existingCount + ' workers. Enable overwrite to replace.'
    });
  }

  if (existingCount > 0) {
    workersSheet.getRange(2, 1, existingCount, WORKER_HEADERS.length).clearContent();
  }

  const rows = workerList.map(w => workerToRow_(normalizeWorkerObject_(w)));
  const targetRange = workersSheet.getRange(2, 1, rows.length, WORKER_HEADERS.length);
  targetRange.setNumberFormat('@');
  targetRange.setValues(rows);

  const updatedIso = existingCount === 0 ? BASELINE_ISO : getTodayIso_();
  setConfigValue_('lastUpdatedIso', updatedIso);
  appendAuditLog_(
    auditSheet,
    overwrite ? 'RESEED' : 'SEED',
    'BATCH',
    rows.length + ' Workers',
    'ALL',
    '',
    'INITIALIZED',
    'Populated ' + rows.length + ' baseline worker records'
  );

  return jsonResponse_({
    ok: true,
    count: rows.length,
    lastUpdatedIso: updatedIso
  });
}

/* ---------------------------------------------------------------------------
 * DATA MAPPING & SHEET HELPERS
 * ------------------------------------------------------------------------- */

function readAllWorkers_(workersSheet) {
  const lastRow = workersSheet.getLastRow();
  if (lastRow < 2) return [];
  const values = workersSheet.getRange(2, 1, lastRow - 1, WORKER_HEADERS.length).getValues();
  const tz = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
  const list = [];
  for (let i = 0; i < values.length; i++) {
    const row = values[i];
    if (!String(row[0] || '').trim()) continue;
    list.push(rowToWorker_(row, tz));
  }
  return list;
}

function findWorkerRowById_(workersSheet, workerId) {
  const lastRow = workersSheet.getLastRow();
  if (lastRow < 2) return -1;
  const target = String(workerId || '').trim().toLowerCase();
  const ids = workersSheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0] || '').trim().toLowerCase() === target) {
      return i + 2;
    }
  }
  return -1;
}

function normalizeWorkerObject_(w) {
  const docs = {};
  const srcDocs = w.docs || {};
  DOC_KEYS.forEach(k => {
    docs[k] = String(srcDocs[k] || w[k] || 'Pending');
  });

  return {
    id: String(w.id || '').trim(),
    name: String(w.name || '').trim(),
    agency: String(w.agency || '').trim(),
    category: String(w.category || 'Non-Official').trim(),
    subType: w.category === 'Non-Official' ? (w.subType || null) : null,
    role: String(w.role || '').trim(),
    status: String(w.status || 'Doc Not Received').trim(),
    mergedPdfUrl: String(w.mergedPdfUrl || '').trim(),
    medicalNo: String(w.medicalNo || '').trim(),
    medicalValidUpto: normalizeIsoDate_(w.medicalValidUpto),
    vtcNo: String(w.vtcNo || '').trim(),
    vtcValidUpto: normalizeIsoDate_(w.vtcValidUpto),
    appointmentLetterNo: String(w.appointmentLetterNo || '').trim(),
    docSubmittedDate: normalizeIsoDate_(w.docSubmittedDate),
    lastReviewedDate: normalizeIsoDate_(w.lastReviewedDate),
    authorizationGivenDate: normalizeIsoDate_(w.authorizationGivenDate),
    docs: docs,
    updatedAt: formatLocalTimestamp_()
  };
}

function workerToRow_(w) {
  return [
    w.id,
    w.name,
    w.agency,
    w.category,
    w.subType || '',
    w.role,
    w.status,
    w.mergedPdfUrl || '',
    w.medicalNo || '',
    w.medicalValidUpto || '',
    w.vtcNo || '',
    w.vtcValidUpto || '',
    w.appointmentLetterNo || '',
    w.docSubmittedDate || '',
    w.lastReviewedDate || '',
    w.authorizationGivenDate || '',
    w.docs.formA || 'Pending',
    w.docs.appointmentLetter || 'Pending',
    w.docs.formO || 'Pending',
    w.docs.educationDoc || 'N/A',
    w.docs.vtc || 'N/A',
    w.docs.drivingLicense || 'N/A',
    w.updatedAt || formatLocalTimestamp_()
  ];
}

function rowToWorker_(row, tz) {
  const timezone = tz || SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
  const cell = (idx) => {
    const val = row[idx];
    if (val === null || val === undefined) return '';
    if (val instanceof Date) {
      return Utilities.formatDate(val, timezone, 'yyyy-MM-dd');
    }
    return String(val).trim();
  };

  const category = cell(3) || 'Non-Official';
  const subTypeRaw = cell(4);

  return {
    id: cell(0),
    name: cell(1),
    agency: cell(2),
    category: category,
    subType: category === 'Non-Official' ? (subTypeRaw || null) : null,
    role: cell(5),
    status: cell(6) || 'Doc Not Received',
    mergedPdfUrl: cell(7),
    medicalNo: cell(8),
    medicalValidUpto: normalizeIsoDate_(cell(9), timezone),
    vtcNo: cell(10),
    vtcValidUpto: normalizeIsoDate_(cell(11), timezone),
    appointmentLetterNo: cell(12),
    docSubmittedDate: normalizeIsoDate_(cell(13), timezone),
    lastReviewedDate: normalizeIsoDate_(cell(14), timezone),
    authorizationGivenDate: normalizeIsoDate_(cell(15), timezone),
    docs: {
      formA: cell(16) || 'Pending',
      appointmentLetter: cell(17) || 'Pending',
      formO: cell(18) || 'Pending',
      educationDoc: cell(19) || 'N/A',
      vtc: cell(20) || 'N/A',
      drivingLicense: cell(21) || 'N/A'
    },
    updatedAt: cell(22) || ''
  };
}

function normalizeIsoDate_(val, tz) {
  if (val === null || val === undefined || val === '') return null;
  if (val instanceof Date) {
    const timezone = tz || SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
    return Utilities.formatDate(val, timezone, 'yyyy-MM-dd');
  }
  const s = String(val).trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const parsed = new Date(s);
  if (!isNaN(parsed.getTime())) {
    const timezone = tz || SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
    return Utilities.formatDate(parsed, timezone, 'yyyy-MM-dd');
  }
  return s;
}

function formatTextRow_(sheet, rowIdx) {
  sheet.getRange(rowIdx, 1, 1, WORKER_HEADERS.length).setNumberFormat('@');
}

function getTodayIso_() {
  return Utilities.formatDate(new Date(), DEFAULT_TIMEZONE, 'yyyy-MM-dd');
}

function formatLocalTimestamp_(date) {
  return Utilities.formatDate(date || new Date(), DEFAULT_TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
}

function getConfigMap_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_CONFIG);
  const map = {};
  if (!sheet || sheet.getLastRow() < 2) return map;
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues();
  rows.forEach(([k, v]) => {
    const key = String(k || '').trim();
    if (key) {
      map[key] = (v instanceof Date)
        ? Utilities.formatDate(v, ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd')
        : String(v === null || v === undefined ? '' : v).trim();
    }
  });
  return map;
}

function setConfigValue_(key, value) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_CONFIG);
  if (!sheet) return;
  const lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    const keys = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < keys.length; i++) {
      if (String(keys[i][0] || '').trim() === key) {
        const cell = sheet.getRange(i + 2, 2);
        cell.setNumberFormat('@');
        cell.setValue(String(value));
        return;
      }
    }
  }
  sheet.appendRow([key, String(value)]);
  sheet.getRange(sheet.getLastRow(), 1, 1, 2).setNumberFormat('@');
}

function appendAuditLog_(auditSheet, action, workerId, workerName, agency, prevStatus, newStatus, details) {
  const row = [
    formatLocalTimestamp_(),
    action,
    workerId || '',
    workerName || '',
    agency || '',
    prevStatus || '',
    newStatus || '',
    details || ''
  ];
  if (auditSheet.getLastRow() < 2) {
    auditSheet.appendRow(row);
    auditSheet.getRange(2, 1, 1, AUDIT_HEADERS.length).setNumberFormat('@');
  } else {
    auditSheet.insertRowBefore(2);
    const range = auditSheet.getRange(2, 1, 1, AUDIT_HEADERS.length);
    range.setNumberFormat('@');
    range.setValues([row]);
  }
}

function readAuditLogs_(auditSheet, limit) {
  const lastRow = auditSheet.getLastRow();
  if (lastRow < 2) return [];
  const count = Math.min(limit, lastRow - 1);
  const rows = auditSheet.getRange(2, 1, count, AUDIT_HEADERS.length).getValues();
  return rows.map(r => ({
    timestamp: String(r[0] || ''),
    action: String(r[1] || ''),
    workerId: String(r[2] || ''),
    workerName: String(r[3] || ''),
    agency: String(r[4] || ''),
    previousStatus: String(r[5] || ''),
    newStatus: String(r[6] || ''),
    details: String(r[7] || '')
  }));
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
