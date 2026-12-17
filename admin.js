/* ============================================================
   CodeVent Labs Study Planner — admin dashboard (admin.html)

   Owner-only. The page asks the Worker for /api/admin/overview with the
   signed-in session; the Worker has the final say and answers

     401  nobody is signed in
     403  signed in, but not an admin account
     200  the owner: accounts, study plan totals and plan summaries

   The same CodeVent Labs account works on the courses site and here.
   Nothing here is a secret — the data only arrives over an authorised
   request, so the gate is the server's, not this file's.
   ============================================================ */

const loadingEl = document.getElementById('adminLoading');
const deniedEl = document.getElementById('adminDenied');
const panelEl = document.getElementById('adminPanel');
const errorEl = document.getElementById('adminError');

const deniedTitle = document.getElementById('deniedTitle');
const deniedText = document.getElementById('deniedText');
const deniedAction = document.getElementById('deniedAction');

const statsEl = document.getElementById('adminStats');
const rowsEl = document.getElementById('adminRows');
const emptyEl = document.getElementById('adminEmpty');
const countEl = document.getElementById('adminCount');
const subEl = document.getElementById('adminSub');
const footEl = document.getElementById('adminFoot');
const searchEl = document.getElementById('adminSearch');
const refreshBtn = document.getElementById('adminRefresh');

const messagesEl = document.getElementById('adminMessages');
const messagesEmptyEl = document.getElementById('adminMessagesEmpty');
const messagesRefreshBtn = document.getElementById('adminMessagesRefresh');
const composeModal = document.getElementById('composeModal');
const composeTo = document.getElementById('composeTo');
const composeForm = document.getElementById('composeForm');
const composeText = document.getElementById('composeText');
const composeError = document.getElementById('composeError');
const composeSend = document.getElementById('composeSend');
const composeClose = document.getElementById('composeClose');
const composeCancel = document.getElementById('composeCancel');

let everyone = [];
let teachers = [];
let joinedThisWeek = 0;
let busy = false;
let allMessages = [];
let composeUser = null;
let composeBusy = false;

function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
}

function formatDate(timestamp, withTime) {
    if (!timestamp) return '—';
    try {
        return new Date(timestamp).toLocaleDateString(undefined, {
            month: 'short', day: 'numeric', year: 'numeric',
            ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}),
        });
    } catch {
        return '—';
    }
}

function showError(message) {
    errorEl.textContent = message;
    errorEl.hidden = false;
}

function hideError() {
    errorEl.hidden = true;
    errorEl.textContent = '';
}

function showDenied(kind) {
    loadingEl.hidden = true;
    panelEl.classList.add('hidden');
    deniedEl.classList.remove('hidden');

    if (kind === 'signed-out') {
        deniedTitle.textContent = 'Sign in first';
        deniedText.textContent = 'This page belongs to the site owner. Sign in with that account to see it.';
        deniedAction.textContent = 'SIGN IN';
        deniedAction.href = 'account.html';
    } else {
        deniedTitle.textContent = 'Admins only';
        deniedText.textContent = 'The account you are signed in with is not the site owner’s, so there is nothing to show here.';
        deniedAction.textContent = 'GO TO YOUR ACCOUNT';
        deniedAction.href = 'account.html';
    }
    hydrateIcons(deniedEl);
    window.scrollTo({ top: 0 });
}

/* ---------- Overview numbers ---------- */
const CARDS = [
    ['users', 'accounts', 'Accounts'],
    ['shield-check', 'verified', 'Email confirmed'],
    ['user', 'teachers', 'Teachers'],
    ['users', 'students', 'Students'],
    ['cloud-check', 'plannerUsers', 'Accounts with a plan'],
    ['book', 'plannerSessions', 'Planned sessions'],
    ['check', 'plannerTests', 'Planned tests'],
    ['user-plus', 'newThisWeek', 'Joined this week'],
];

function renderStats(totals) {
    statsEl.innerHTML = '';
    CARDS.forEach(([icon, key, label]) => {
        const cell = el('div', 'account-stat');
        const iconWrap = el('span', 'account-stat-icon');
        iconWrap.appendChild(iconEl(icon));
        cell.appendChild(iconWrap);
        cell.appendChild(el('b', '', String(totals[key] || 0)));
        cell.appendChild(el('span', '', label));
        statsEl.appendChild(cell);
    });
}

/* ---------- Accounts table ---------- */
function renderRows() {
    const term = searchEl.value.trim().toLowerCase();
    const shown = term
        ? everyone.filter(user =>
            (user.name || '').toLowerCase().includes(term) ||
            (user.email || '').toLowerCase().includes(term))
        : everyone;

    rowsEl.innerHTML = '';
    shown.forEach(user => {
        const row = el('tr');

        const who = el('td');
        who.appendChild(el('span', 'admin-name', user.name || 'Learner'));
        who.appendChild(el('span', 'admin-email', user.email || ''));

        const joined = el('td', 'admin-date', formatDate(user.createdAt));

        const plan = el('td');
        if (user.plannerUpdatedAt) {
            plan.appendChild(el('span', 'admin-name',
                `${user.plannerSessions || 0} session${user.plannerSessions === 1 ? '' : 's'}`));
            plan.appendChild(el('span', 'admin-email',
                `${user.plannerTests || 0} test${user.plannerTests === 1 ? '' : 's'}`));
        } else {
            plan.appendChild(el('span', 'admin-email', 'No plan saved'));
        }

        const subjects = el('td', 'num', String(user.plannerSubjects || 0));
        const saved = el('td', 'admin-date', formatDate(user.plannerUpdatedAt, true));

        const edu = eduCell(user);

        const status = el('td');
        const chip = el('span', 'badge' + (user.emailVerified ? ' good' : ''));
        chip.appendChild(iconEl(user.emailVerified ? 'check' : 'mail'));
        chip.appendChild(el('span', '', user.emailVerified ? 'CONFIRMED' : 'UNCONFIRMED'));
        status.appendChild(chip);

        const actions = grantCell(user);

        [who, joined, plan, subjects, saved, status, edu, actions]
            .forEach(cell => row.appendChild(cell));
        rowsEl.appendChild(row);
    });

    emptyEl.hidden = shown.length > 0;
    countEl.textContent = term
        ? `${shown.length} of ${everyone.length} account${everyone.length === 1 ? '' : 's'}`
        : `${everyone.length} account${everyone.length === 1 ? '' : 's'}`;
}

/* ---------- Give and take ----------
   Every button is a small delta the Worker applies and clamps. The row is
   rebuilt from the answer, so what the page shows is what got saved. */
function grantButton(user, label, title, changes) {
    const button = el('button', 'grant-btn', label);
    button.type = 'button';
    button.title = title;
    button.setAttribute('aria-label', title + ' for ' + (user.name || user.email));
    button.addEventListener('click', () => grant(user, changes));
    return button;
}

function grantGroup(title, buttons) {
    const wrap = el('div', 'grant-group');
    wrap.appendChild(el('span', 'grant-title', title));
    buttons.forEach(button => wrap.appendChild(button));
    return wrap;
}

function grantCell(user) {
    const cell = el('td', 'admin-grant');
    cell.appendChild(grantGroup('♥', [
        grantButton(user, '−', 'Take one heart', { hearts: -1 }),
        grantButton(user, '+', 'Give one heart', { hearts: 1 }),
        grantButton(user, 'FULL', 'Refill to five hearts', { refill: true }),
    ]));
    cell.appendChild(grantGroup('◆', [
        grantButton(user, '−10', 'Take 10 gems', { gems: -10 }),
        grantButton(user, '+10', 'Give 10 gems', { gems: 10 }),
    ]));
    cell.appendChild(grantGroup('XP', [
        grantButton(user, '−50', 'Take 50 XP', { xp: -50 }),
        grantButton(user, '+50', 'Give 50 XP', { xp: 50 }),
    ]));
    cell.appendChild(grantGroup('PAY', user.paid
        ? [grantButton(user, 'REVOKE', 'Take paid access away', { paid: false })]
        : [grantButton(user, 'PAID', 'Mark as paid and unlock the paid units', { paid: true })]));
    cell.appendChild(grantGroup('✉', [messageButton(user)]));
    return cell;
}

function messageButton(user) {
    const button = el('button', 'grant-btn grant-msg', 'MESSAGE');
    button.type = 'button';
    button.title = 'Send a message to ' + (user.name || user.email);
    button.setAttribute('aria-label', button.title);
    button.addEventListener('click', () => openCompose(user));
    return button;
}

/* ---------- Messages ---------- */
function renderMessages() {
    if (!messagesEl) return;
    messagesEl.innerHTML = '';
    allMessages.forEach(item => {
        const fresh = item.sender === 'user' && !item.readAt;
        const card = el('div', 'admin-msg' + (fresh ? ' unread' : ''));

        const head = el('div', 'admin-msg-head');
        head.appendChild(el('span', 'admin-msg-who', item.userName || 'Learner'));
        head.appendChild(el('span', 'admin-msg-email', item.userEmail || ''));
        head.appendChild(el('span', 'badge' + (item.sender === 'user' ? ' good' : ''),
            item.sender === 'user' ? (fresh ? 'NEW REPLY' : 'REPLY') : 'SENT'));
        card.appendChild(head);

        card.appendChild(el('p', 'admin-msg-body', item.body));

        const foot = el('div', 'admin-msg-foot');
        foot.appendChild(el('span', 'admin-date', formatDate(item.createdAt, true)));
        if (item.sender === 'user') {
            const reply = el('button', 'grant-btn grant-msg', 'REPLY');
            reply.type = 'button';
            reply.title = 'Reply to ' + (item.userName || 'this account');
            reply.addEventListener('click', () => openCompose({
                id: item.userId, name: item.userName, email: item.userEmail,
            }));
            foot.appendChild(reply);
        }
        card.appendChild(foot);
        messagesEl.appendChild(card);
    });
    if (messagesEmptyEl) messagesEmptyEl.hidden = allMessages.length > 0;
}

async function loadMessages() {
    if (!messagesEl) return;
    try {
        const data = await CLOUD.adminMessages();
        allMessages = Array.isArray(data.messages) ? data.messages : [];
        renderMessages();
    } catch {
        /* the accounts table still works if this list cannot load */
    }
}

function openCompose(user) {
    if (!composeModal || !user) return;
    composeUser = user;
    composeTo.textContent = 'To ' + (user.name || 'Learner')
        + (user.email ? ' · ' + user.email : '');
    composeText.value = '';
    composeError.hidden = true;
    composeError.textContent = '';
    composeSend.disabled = false;
    composeSend.textContent = 'SEND';
    composeModal.classList.remove('hidden');
    setTimeout(() => composeText.focus(), 30);
}

function closeCompose() {
    if (!composeModal) return;
    composeModal.classList.add('hidden');
    composeUser = null;
}

if (composeForm) {
    composeForm.addEventListener('submit', async event => {
        event.preventDefault();
        if (!composeUser || composeBusy) return;
        const text = composeText.value.trim();
        if (!text) {
            composeError.textContent = 'Write a message first.';
            composeError.hidden = false;
            composeText.focus();
            return;
        }
        composeBusy = true;
        composeSend.disabled = true;
        composeSend.textContent = 'SENDING…';
        composeError.hidden = true;
        try {
            const sentTo = composeUser;
            await CLOUD.adminSendMessage(sentTo.id, text);
            closeCompose();
            await loadMessages();
            subEl.textContent = 'Message sent to ' + (sentTo.name || sentTo.email)
                + ' · ' + formatDate(Date.now(), true);
        } catch (err) {
            composeError.textContent = err.message || 'Could not send that message.';
            composeError.hidden = false;
            composeSend.disabled = false;
            composeSend.textContent = 'SEND';
        } finally {
            composeBusy = false;
        }
    });
    composeClose.addEventListener('click', closeCompose);
    composeCancel.addEventListener('click', closeCompose);
    composeModal.addEventListener('click', event => {
        if (event.target === composeModal) closeCompose();
    });
}

/* ---------- EDU role ---------- */
const ROLE_LABELS = [
    ['learner', 'Learner'],
    ['student', 'Student'],
    ['teacher', 'Teacher (classroom)'],
];

function eduCell(user) {
    const cell = el('td', 'admin-edu');

    const role = el('select', 'admin-role-select');
    role.setAttribute('aria-label', 'Role for ' + (user.name || user.email));
    ROLE_LABELS.forEach(([value, label]) => {
        const option = el('option', '', label);
        option.value = value;
        if ((user.role || 'learner') === value) option.selected = true;
        role.appendChild(option);
    });
    role.addEventListener('change', () => setRole(user, role.value, user.teacherId));
    cell.appendChild(role);

    if (user.role === 'student') {
        const picker = el('select', 'admin-teacher-select');
        picker.setAttribute('aria-label', 'Teacher for ' + (user.name || user.email));
        const none = el('option', '', 'No teacher yet');
        none.value = '';
        picker.appendChild(none);
        teachers.forEach(teacher => {
            const option = el('option', '', teacher.name + (teacher.classCode ? ' · ' + teacher.classCode : ''));
            option.value = teacher.id;
            if (user.teacherId === teacher.id) option.selected = true;
            picker.appendChild(option);
        });
        picker.addEventListener('change', () => setRole(user, 'student', picker.value || null));
        cell.appendChild(picker);
    }

    if (user.role === 'teacher' && user.classCode) {
        cell.appendChild(el('span', 'admin-code', 'Code ' + user.classCode));
    }
    if (user.role === 'student' && user.teacherName) {
        cell.appendChild(el('span', 'admin-code', 'of ' + user.teacherName));
    }
    return cell;
}

async function setRole(user, role, teacherId) {
    if (busy) return;
    busy = true;
    hideError();
    try {
        const data = await CLOUD.adminSetRole(user.id, role, teacherId);
        const saved = data.user || {};
        user.role = saved.role || role;
        user.teacherId = saved.teacherId || null;
        user.teacherName = saved.teacherName || null;
        user.classCode = saved.classCode || null;
        if (user.role === 'teacher' && !teachers.some(t => t.id === user.id)) {
            teachers.push({ id: user.id, name: user.name, email: user.email, classCode: user.classCode });
        }
        renderStats(recomputeTotals());
        renderRows();
    } catch (err) {
        showError(err.message || 'Could not change that role.');
    } finally {
        busy = false;
        hydrateIcons(document);
    }
}

/* Totals after an adjustment, so the cards never disagree with the rows. */
function recomputeTotals() {
    const totals = {
        accounts: everyone.length, verified: 0, learners: 0, paid: 0, lessons: 0,
        xp: 0, gems: 0, hearts: 0, newThisWeek: joinedThisWeek,
        teachers: 0, students: 0, plannerUsers: 0, plannerSessions: 0, plannerTests: 0,
    };
    everyone.forEach(user => {
        if (user.emailVerified) totals.verified += 1;
        if (user.role === 'teacher') totals.teachers += 1;
        if (user.role === 'student') totals.students += 1;
        if (user.lessons) totals.learners += 1;
        if (user.paid) totals.paid += 1;
        totals.lessons += Number(user.lessons) || 0;
        totals.xp += Number(user.xp) || 0;
        totals.gems += Number(user.gems) || 0;
        totals.hearts += user.hearts === undefined ? 5 : Number(user.hearts) || 0;
        if (user.plannerUpdatedAt) totals.plannerUsers += 1;
        totals.plannerSessions += Number(user.plannerSessions) || 0;
        totals.plannerTests += Number(user.plannerTests) || 0;
    });
    return totals;
}

async function grant(user, changes) {
    if (busy) return;
    busy = true;
    hideError();
    rowsEl.querySelectorAll('.grant-btn').forEach(button => { button.disabled = true; });
    try {
        const data = await CLOUD.adminGrant(user.id, changes);
        const saved = data.user || {};
        user.hearts = saved.hearts;
        user.gems = saved.gems;
        user.xp = saved.xp;
        if (changes.paid !== undefined) {
            user.paid = saved.paid === true;
            user.paidAt = saved.paidAt || 0;
        }
        renderStats(recomputeTotals());
        renderRows();
    } catch (err) {
        showError(err.message || 'Could not update that account.');
        hydrateIcons(document);
    } finally {
        busy = false;
        rowsEl.querySelectorAll('.grant-btn').forEach(button => { button.disabled = false; });
    }
}

/* ---------- Load ---------- */
function showPanel(data) {
    hideError();
    everyone = Array.isArray(data.users) ? data.users : [];
    teachers = Array.isArray(data.teachers) ? data.teachers : [];
    joinedThisWeek = Number((data.totals || {}).newThisWeek) || 0;

    loadingEl.hidden = true;
    deniedEl.classList.add('hidden');
    panelEl.classList.remove('hidden');

    renderStats(data.totals || {});
    renderRows();
    renderMessages();

    subEl.textContent = 'Signed in as ' + data.admin
        + ' · updated ' + formatDate(data.generatedAt || Date.now(), true);
    footEl.textContent = 'Passwords and sessions are never part of this page; '
        + 'accounts with no saved plan simply show “No plan saved”.';

    hydrateIcons(panelEl);
    window.scrollTo({ top: 0 });
}

async function load() {
    hideError();
    refreshBtn.disabled = true;
    loadingEl.hidden = false;

    if (!CLOUD.hasToken()) {
        CLOUD.forget();
        showDenied('signed-out');
        refreshBtn.disabled = false;
        return;
    }

    try {
        const [data, messagesData] = await Promise.all([
            CLOUD.adminOverview(),
            CLOUD.adminMessages().catch(() => ({ messages: [] })),
        ]);
        allMessages = Array.isArray(messagesData.messages) ? messagesData.messages : [];
        showPanel(data);
    } catch (err) {
        if (err.status === 401) {
            CLOUD.forget();
            showDenied('signed-out');
        } else if (err.status === 403) {
            showDenied('not-admin');
        } else {
            loadingEl.hidden = true;
            panelEl.classList.add('hidden');
            deniedEl.classList.add('hidden');
            showError(err.message || 'Could not load the dashboard. Try again in a moment.');
        }
    } finally {
        refreshBtn.disabled = false;
        hydrateIcons(document);
    }
}

refreshBtn.addEventListener('click', load);
searchEl.addEventListener('input', renderRows);
if (messagesRefreshBtn) messagesRefreshBtn.addEventListener('click', loadMessages);

hydrateIcons();
load();
