/* ============================================================
   CodeVent Labs — cloud accounts client

   Talks to the small accounts API in cloud/worker.js (Cloudflare
   Worker + D1). The site itself stays a static GitHub Pages site;
   only accounts and progress live in the cloud.

   The session token is an opaque random string stored in
   localStorage and sent as `Authorization: Bearer …`. No cookies are
   used, so the cross-origin call from courses.labs.cosmospark.org
   works without third-party cookie rules.

   This copy is shared with the Study Planner site. It adds the
   /api/planner routes so the planner can save its document to the
   same account.

   Changing servers means changing CLOUD_API and nothing else.
   ============================================================ */

const CLOUD_API = 'https://codevent-labs-accounts-u0ia1p.freebuff.site';

/* Same key script.js uses for the local (guest) game state. */
const CVL_STORAGE_KEY = 'cvl_courses_v1';

const CLOUD = (() => {
    const TOKEN_KEY = 'cvl_session_v1';
    const USER_KEY = 'cvl_user_v1';

    function read(key) {
        try { return localStorage.getItem(key); } catch { return null; }
    }
    function write(key, value) {
        try {
            if (value === null) localStorage.removeItem(key);
            else localStorage.setItem(key, value);
        } catch { /* private mode: keep the session in memory only */ }
    }

    let token = read(TOKEN_KEY);
    let user = null;
    try { user = JSON.parse(read(USER_KEY) || 'null'); } catch { user = null; }

    let configCache = null;

    async function request(path, options) {
        const opts = options || {};
        const headers = { 'Content-Type': 'application/json' };
        if (token) headers.Authorization = 'Bearer ' + token;

        let response;
        try {
            response = await fetch(CLOUD_API + path, {
                method: opts.method || 'GET',
                headers,
                body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
            });
        } catch {
            const offline = new Error('Could not reach the CodeVent Labs servers. Check your connection and try again.');
            offline.offline = true;
            throw offline;
        }

        let data = null;
        try { data = await response.json(); } catch { data = null; }

        if (!response.ok) {
            const error = new Error((data && data.error) || 'Something went wrong. Please try again.');
            error.status = response.status;
            error.field = data && data.field;
            throw error;
        }
        return data || {};
    }

    function remember(nextToken, nextUser) {
        token = nextToken || null;
        write(TOKEN_KEY, token);
        user = nextUser || null;
        write(USER_KEY, user ? JSON.stringify(user) : null);
    }

    /* The daily goal follows the account: the later date wins, and on the
       same date the higher XP count and the reward flag are kept, so two
       devices never lose today's progress or pay the reward twice. The
       goal streak follows the same rule. */
    function mergeDaily(a, b) {
        const clean = (d) => {
            if (!d || typeof d !== 'object') return null;
            if (typeof d.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d.date)) return null;
            const xp = Math.max(0, Math.floor(Number(d.xp) || 0));
            const streak = Math.min(10000, Math.max(0, Math.floor(Number(d.streak) || 0)));
            return { date: d.date, xp, done: d.done === true, streak };
        };
        const localD = clean(a);
        const remoteD = clean(b);
        if (!localD) return remoteD || { date: '', xp: 0, done: false, streak: 0 };
        if (!remoteD) return localD;
        if (localD.date > remoteD.date) return localD;
        if (remoteD.date > localD.date) return remoteD;
        return {
            date: localD.date,
            xp: Math.max(localD.xp, remoteD.xp),
            done: localD.done || remoteD.done,
            streak: Math.max(localD.streak, remoteD.streak),
        };
    }

    /* Union of lesson ids, best-of for the counters. Used when a guest
       with progress on this device signs in for the first time.

       An admin adjustment (adminAt moved forward on the server) wins: the
       account's hearts, gems and XP are taken as they are, so a gift or a
       penalty is not merged back away by this device's older copy. */
    function mergeProgress(local, remote) {
        const base = Object.assign({
            course: 'python', xp: 0, gems: 500, hearts: 5, heartsAt: 0,
            streak: 0, lastActive: null, completed: {}, adminAt: 0,
            unlocked: [], scores: {}, paid: false, paidAt: 0,
            daily: { date: '', xp: 0, done: false, streak: 0 },
        }, remote || {});
        if (!local) return base;

        const completed = {};
        const courseIds = new Set([
            ...Object.keys(base.completed || {}),
            ...Object.keys(local.completed || {}),
        ]);
        courseIds.forEach(courseId => {
            const ids = new Set([...(base.completed[courseId] || []), ...(local.completed[courseId] || [])]);
            if (ids.size) completed[courseId] = Array.from(ids);
        });

        /* Best accuracy per lesson, so a replay never lowers the record a
           teacher sees. */
        const scores = {};
        const allScores = Object.assign({}, base.scores || {}, local.scores || {});
        Object.keys(allScores).forEach(id => {
            const a = (base.scores || {})[id] || {};
            const b = (local.scores || {})[id] || {};
            scores[id] = (Number(b.acc) || 0) > (Number(a.acc) || 0) ? b : a;
        });

        const best = (a, b) => Math.max(Number(a) || 0, Number(b) || 0);
        const adminChanged = Number(base.adminAt || 0) > Number(local.adminAt || 0);
        return {
            /* EDU mode reads both: the server decides the role, this page
               only displays the result. */
            edu: base.edu === true || local.edu === true,
            unlocked: Array.isArray(base.unlocked) ? base.unlocked : [],
            scores,
            /* Paid access only ever comes from the server, so clearing it in
               the browser never unlocks the paid units by itself. */
            paid: base.paid === true,
            paidAt: Number(base.paidAt) || 0,
            course: base.course || local.course || 'python',
            xp: adminChanged ? base.xp : best(base.xp, local.xp),
            gems: adminChanged ? base.gems : best(base.gems, local.gems),
            hearts: adminChanged ? base.hearts : best(base.hearts, local.hearts),
            heartsAt: adminChanged
                ? (base.heartsAt || 0)
                : (base.heartsAt || local.heartsAt || 0),
            adminAt: best(base.adminAt, local.adminAt),
            streak: best(base.streak, local.streak),
            lastActive: base.lastActive || local.lastActive || null,
            daily: mergeDaily(local.daily, base.daily),
            completed,
        };
    }

    /* Which extras this deployment has configured: social sign-in
       providers and email sending. Cached for the life of the page. */
    async function loadConfig() {
        if (!configCache) configCache = await request('/api/config');
        return configCache;
    }

    return {
        mergeProgress,
        config: loadConfig,
        apiBase: CLOUD_API,
        get user() { return user; },
        hasToken() { return !!token; },
        cachedUser() { return user; },

        async signup(name, email, password, state) {
            const data = await request('/api/signup', {
                method: 'POST',
                body: { name, email, password, state },
            });
            remember(data.token, data.user);
            return data;
        },

        async login(email, password) {
            const data = await request('/api/login', {
                method: 'POST',
                body: { email, password },
            });
            remember(data.token, data.user);
            return data;
        },

        async logout() {
            try { await request('/api/logout', { method: 'POST' }); } catch { /* sign out locally anyway */ }
            remember(null, null);
        },

        async me() {
            const data = await request('/api/me');
            if (data.user) remember(token, data.user);
            return data;
        },

        async saveProgress(state) {
            const data = await request('/api/progress', { method: 'PUT', body: { state } });
            return data;
        },

        /* Study Planner: the saved plan for the signed-in account. */
        async getPlanner() {
            return request('/api/planner');
        },

        async savePlanner(data) {
            return request('/api/planner', { method: 'PUT', body: { data } });
        },

        /* EDU mode. Joining a class is a student action; the other three
           are for a teacher or the owner. */
        async joinClass(code) {
            return request('/api/edu/join', { method: 'POST', body: { code } });
        },

        async classmates() {
            return request('/api/classmates');
        },

        async teacherOverview(options) {
            const opts = options || {};
            const params = new URLSearchParams();
            if (opts.teacherId) params.set('teacherId', opts.teacherId);
            if (opts.classId) params.set('classId', opts.classId);
            const query = params.toString() ? '?' + params.toString() : '';
            return request('/api/teacher/overview' + query);
        },

        /* Several classes per teacher, each with its own code and
           leaderboard. */
        async teacherClasses() {
            return request('/api/teacher/classes');
        },

        async createClass(name) {
            return request('/api/teacher/classes', { method: 'POST', body: { name } });
        },

        async renameClass(classId, name) {
            return request('/api/teacher/classes/rename', {
                method: 'POST',
                body: { classId, name },
            });
        },

        async moveStudent(studentId, classId) {
            return request('/api/teacher/classes/move', {
                method: 'POST',
                body: { studentId, classId },
            });
        },

        async classLeaderboard(classId) {
            const query = classId ? '?classId=' + encodeURIComponent(classId) : '';
            return request('/api/teacher/leaderboard' + query);
        },

        /* ---------- Assignments ---------- */
        async teacherAssignments(classId) {
            const query = classId ? '?classId=' + encodeURIComponent(classId) : '';
            return request('/api/teacher/assignments' + query);
        },

        async createAssignment(payload) {
            return request('/api/teacher/assignments', { method: 'POST', body: payload });
        },

        async updateAssignment(payload) {
            return request('/api/teacher/assignments/update', { method: 'POST', body: payload });
        },

        async deleteAssignment(assignmentId) {
            return request('/api/teacher/assignments/delete', {
                method: 'POST',
                body: { assignmentId },
            });
        },

        /* The signed-in student's assignments for their class. */
        async myAssignments() {
            return request('/api/assignments');
        },

        /* Finish classwork in the classroom, or tick one task in a
           planner task list. */
        async completeAssignment(assignmentId, done, taskIndex) {
            const body = { assignmentId, done: done !== false };
            if (taskIndex !== undefined) body.taskIndex = taskIndex;
            return request('/api/assignments/complete', { method: 'POST', body });
        },

        /* A student's short note and link for one finished assignment. */
        async saveAssignmentNote(assignmentId, note, link) {
            return request('/api/assignments/note', {
                method: 'POST',
                body: { assignmentId, note, link },
            });
        },

        /* ---------- Class announcements ---------- */
        async teacherAnnouncements(classId) {
            const query = classId ? '?classId=' + encodeURIComponent(classId) : '';
            return request('/api/teacher/announcements' + query);
        },

        async createAnnouncement(classId, body) {
            return request('/api/teacher/announcements', {
                method: 'POST',
                body: { classId, body },
            });
        },

        async deleteAnnouncement(announcementId) {
            return request('/api/teacher/announcements/delete', {
                method: 'POST',
                body: { announcementId },
            });
        },

        async myAnnouncements() {
            return request('/api/announcements');
        },

        /* ---------- Certificates ---------- */
        /* A teacher gives a certificate to one student in their class. */
        async teacherIssueCertificate(studentId) {
            return request('/api/teacher/certificate', {
                method: 'POST',
                body: { studentId },
            });
        },

        /* Owner-only: a certificate for any learner. */
        async adminIssueCertificate(userId) {
            return request('/api/admin/certificate', {
                method: 'POST',
                body: { userId },
            });
        },

        /* The signed-in learner's certificates. */
        async myCertificates() {
            return request('/api/certificates');
        },

        /* One certificate by id, for the certificate page. */
        async certificate(id) {
            return request('/api/certificate?id=' + encodeURIComponent(id));
        },

        async teacherUnlock(studentId, lessonId, locked) {
            return request('/api/teacher/unlock', {
                method: 'POST',
                body: { studentId, lessonId, locked: locked === true },
            });
        },

        async teacherCode(classId) {
            return request('/api/teacher/code', {
                method: 'POST',
                body: classId ? { classId } : {},
            });
        },

        /* ---------- Live Quiz ---------- */
        async liveCreate(payload) {
            return request('/api/live/create', { method: 'POST', body: payload });
        },

        async liveHost(gameId) {
            return request('/api/live/host?gameId=' + encodeURIComponent(gameId));
        },

        async liveControl(gameId, action) {
            return request('/api/live/control', {
                method: 'POST',
                body: { gameId, action },
            });
        },

        async liveJoin(code, name) {
            return request('/api/live/join', { method: 'POST', body: { code, name } });
        },

        async liveState(gameId, playerId) {
            return request('/api/live/state?gameId=' + encodeURIComponent(gameId)
                + '&playerId=' + encodeURIComponent(playerId));
        },

        async liveAnswer(gameId, playerId, qIndex, choice) {
            return request('/api/live/answer', {
                method: 'POST',
                body: { gameId, playerId, qIndex, choice },
            });
        },

        /* Owner-only: learner, student or teacher, with the teacher a
           student belongs to. */
        async adminSetRole(userId, role, teacherId) {
            return request('/api/admin/role', {
                method: 'POST',
                body: { userId, role, teacherId: teacherId || null },
            });
        },

        /* Used after a social sign-in or a password reset hands the page
           a token in the URL fragment. */
        setToken(nextToken) { remember(nextToken, null); },

        async forgotPassword(email) {
            return request('/api/password/forgot', { method: 'POST', body: { email } });
        },

        async resetPassword(resetToken, password) {
            const data = await request('/api/password/reset', {
                method: 'POST',
                body: { token: resetToken, password },
            });
            remember(data.token, data.user);
            return data;
        },

        async verifyEmail(verifyToken) {
            return request('/api/verify', { method: 'POST', body: { token: verifyToken } });
        },

        async resendVerification() {
            return request('/api/verify/resend', { method: 'POST' });
        },

        /* The owner's dashboard. The Worker answers 401 when signed out and
           403 for any account that is not on its admin list. */
        async adminOverview() {
            return request('/api/admin/overview');
        },

        /* Owner-only: give or take hearts, gems or XP on one account.
           The Worker clamps the result and saves it as authoritative. */
        async adminGrant(userId, changes) {
            return request('/api/admin/grant', {
                method: 'POST',
                body: Object.assign({ userId }, changes || {}),
            });
        },

        /* ---------- Messages from the owner ---------- */

        /* Owner-only: send one message to one account. */
        async adminSendMessage(userId, body) {
            return request('/api/admin/message', {
                method: 'POST',
                body: { userId, body },
            });
        },

        /* Owner-only: every sent message and reply, newest first. */
        async adminMessages() {
            return request('/api/admin/messages');
        },

        /* Unread messages for the signed-in account (replies, for the owner). */
        async messages() {
            return request('/api/messages');
        },

        async markMessagesRead(ids) {
            return request('/api/messages/read', { method: 'POST', body: { ids } });
        },

        /* Reply to the owner; the owner passes the account's userId. */
        async replyMessage(body, userId) {
            const payload = userId ? { body, userId } : { body };
            return request('/api/messages/reply', { method: 'POST', body: payload });
        },

        /* Owner-only: mark an account as paid (or take that away), which
           unlocks the units behind the Buy button on the course map. */
        async adminSetPaid(userId, paid) {
            return request('/api/admin/grant', {
                method: 'POST',
                body: { userId, paid: paid === true },
            });
        },

        oauthUrl(provider) {
            return CLOUD_API + '/api/oauth/' + encodeURIComponent(provider)
                + '/start?origin=' + encodeURIComponent(location.origin);
        },

        forget() { remember(null, null); },
    };
})();
