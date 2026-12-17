/* ============================================================
   Study Planner account sync

   The planner keeps its state in localStorage under "study-planner:v2".
   This file connects that local copy with the CodeVent Labs accounts
   API, so a signed-in account saves the plan in the cloud and gets it
   back on every device.

   On the planner page the app bundle is loaded by this file, after the
   cloud copy has been checked. That way the planner starts from the
   merged plan and never writes an old local copy over a newer one.

   Rules:
   - The last save wins. A local change stamps cvl_planner_local_v1 and
     is pushed after a short pause. If the cloud copy is newer, it is
     written into localStorage before the planner starts.
   - When signed out, the planner still works locally. The pill in the
     corner points to account.html to sign in.
   ============================================================ */

(function () {
    const PLANNER_KEY = 'study-planner:v2';
    const META_KEY = 'cvl_planner_local_v1';
    const APP_SRC = 'assets/index-D7vwaEw2.js';

    let ready = false;
    let hooked = false;
    let applying = false;
    let aborted = false;
    let baseline = null;
    let timer = null;
    let saving = false;
    let pending = false;
    let status = 'idle';

    function readRaw() {
        try { return localStorage.getItem(PLANNER_KEY); } catch { return null; }
    }

    function readLocal() {
        try {
            const raw = readRaw();
            if (!raw) return null;
            const value = JSON.parse(raw);
            if (!value || typeof value !== 'object') return null;
            if (!Array.isArray(value.items) || !Array.isArray(value.subjects)) return null;
            return value;
        } catch {
            return null;
        }
    }

    function writeLocal(data) {
        applying = true;
        try {
            localStorage.setItem(PLANNER_KEY, JSON.stringify(data));
        } catch { /* a full or blocked store: nothing to do */ }
        applying = false;
    }

    function readMeta() {
        try { return Number(localStorage.getItem(META_KEY)) || 0; } catch { return 0; }
    }

    function writeMeta(value) {
        try { localStorage.setItem(META_KEY, String(value || 0)); } catch { /* ignore */ }
    }

    function isEmpty(data) {
        if (!data) return true;
        const items = Array.isArray(data.items) ? data.items : [];
        const log = Array.isArray(data.log) ? data.log : [];
        return items.length === 0 && log.length === 0;
    }

    function same(a, b) {
        return JSON.stringify(a) === JSON.stringify(b);
    }

    function setPill(state, text) {
        status = state;
        const pill = document.getElementById('cvlSyncPill');
        if (!pill) return;
        pill.dataset.state = state;
        const label = pill.querySelector('.cvl-sync-text');
        if (label) label.textContent = text;
    }

    function timeText(timestamp) {
        if (!timestamp) return '';
        try {
            return new Date(timestamp).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
        } catch {
            return '';
        }
    }

    async function saveNow() {
        if (saving) {
            pending = true;
            return;
        }
        const data = readLocal();
        if (!data || typeof CLOUD === 'undefined' || !CLOUD.hasToken()) {
            setPill('signed-out', 'Sign in to sync');
            return;
        }
        saving = true;
        setPill('saving', 'Saving…');
        try {
            const result = await CLOUD.savePlanner(data);
            const stamp = result.updatedAt || Date.now();
            writeMeta(stamp);
            setPill('saved', 'Saved ' + timeText(stamp));
        } catch (err) {
            if (err && err.status === 401) {
                CLOUD.forget();
                setPill('signed-out', 'Sign in to sync');
            } else {
                setPill('error', 'Not saved · Retry');
            }
        } finally {
            saving = false;
            if (pending) {
                pending = false;
                saveNow();
            }
        }
    }

    function scheduleSave() {
        if (!ready) return;
        clearTimeout(timer);
        timer = setTimeout(saveNow, 700);
    }

    /* Wrap Storage.setItem so every planner save is noticed. The planner
       writes the same document on its first render; that write matches
       the baseline and is not sent back to the server. */
    function hookStorage() {
        if (hooked) return;
        hooked = true;
        baseline = readRaw();
        const original = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
            original.call(this, key, value);
            if (this !== localStorage || key !== PLANNER_KEY || applying) return;
            const next = String(value);
            if (baseline !== null && next === baseline) return;
            baseline = next;
            if (!ready) return;
            writeMeta(Date.now());
            setPill('saving', 'Saving…');
            scheduleSave();
        };
    }

    /* Pull, compare and push once. Used on account.html after sign-in
       and on the planner page before the app bundle starts. */
    async function syncNow() {
        const local = readLocal();
        const remote = await CLOUD.getPlanner();
        if (aborted) return { data: local, savedAt: 0 };
        const remoteData = remote && remote.data ? remote.data : null;
        const remoteAt = Number(remote && remote.updatedAt) || 0;

        if (remoteData && remoteAt) {
            if (!local || isEmpty(local)) {
                writeLocal(remoteData);
                writeMeta(remoteAt);
                return { data: remoteData, savedAt: remoteAt, pulled: true };
            }
            if (readMeta() > remoteAt) {
                const result = await CLOUD.savePlanner(local);
                const stamp = result.updatedAt || Date.now();
                writeMeta(stamp);
                return { data: local, savedAt: stamp, pushed: true };
            }
            if (!same(local, remoteData)) {
                writeLocal(remoteData);
                writeMeta(remoteAt);
                return { data: remoteData, savedAt: remoteAt, pulled: true };
            }
            writeMeta(remoteAt);
            return { data: local, savedAt: remoteAt };
        }

        if (local && !isEmpty(local)) {
            const result = await CLOUD.savePlanner(local);
            const stamp = result.updatedAt || Date.now();
            writeMeta(stamp);
            return { data: local, savedAt: stamp, pushed: true };
        }
        return { data: local, savedAt: 0 };
    }

    function stats() {
        const data = readLocal() || { items: [], subjects: [], log: [] };
        const items = Array.isArray(data.items) ? data.items : [];
        return {
            sessions: items.filter(item => item && item.kind === 'session').length,
            tests: items.filter(item => item && item.kind === 'test').length,
            subjects: Array.isArray(data.subjects) ? data.subjects.length : 0,
            log: Array.isArray(data.log) ? data.log.length : 0,
            hasPlan: !isEmpty(data),
            savedAt: readMeta(),
        };
    }

    function loadApp() {
        const script = document.createElement('script');
        script.type = 'module';
        script.crossOrigin = '';
        script.src = APP_SRC;
        document.head.appendChild(script);
    }

    function withTimeout(promise, ms) {
        let handle;
        return Promise.race([
            promise,
            new Promise((_, reject) => {
                handle = setTimeout(() => {
                    aborted = true;
                    reject(Object.assign(new Error('timeout'), { timeout: true }));
                }, ms);
            }),
        ]).finally(() => clearTimeout(handle));
    }

    /* Planner page: check the cloud copy, then start the planner app. */
    async function bootPlanner() {
        if (typeof CLOUD === 'undefined') {
            setPill('error', 'Sync unavailable');
            loadApp();
            return;
        }
        if (!CLOUD.hasToken()) {
            setPill('signed-out', 'Sign in to sync');
            ready = true;
            hookStorage();
            loadApp();
            return;
        }

        setPill('checking', 'Checking sync…');
        let outcome = null;
        try {
            outcome = await withTimeout(syncNow(), 5000);
        } catch (err) {
            if (err && err.status === 401) {
                CLOUD.forget();
                setPill('signed-out', 'Sign in to sync');
            } else {
                setPill('error', 'Offline · Retry');
            }
            ready = true;
            hookStorage();
            loadApp();
            return;
        }
        ready = true;
        hookStorage();
        loadApp();
        setPill('saved', outcome && outcome.savedAt ? 'Saved ' + timeText(outcome.savedAt) : 'Signed in');
    }

    window.PLANNER_SYNC = {
        syncNow,
        stats,
        saveNow,
        PLANNER_KEY,
        META_KEY,
    };

    function start() {
        if (document.getElementById('root') && document.getElementById('cvlSyncPill')) {
            bootPlanner();
        }
        /* account.html and admin.html do not load the planner app; they
           only use PLANNER_SYNC from this file. */
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start);
    } else {
        start();
    }
})();
