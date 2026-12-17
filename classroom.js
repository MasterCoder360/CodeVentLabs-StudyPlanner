/* ============================================================
   CodeVent Labs Classroom home (classroom.html)

   One page for every role, like Google Classroom:

     Teacher (set by the owner on admin.html)
       classes, class code, stream, classwork, people, planner
     Student (joined with a class code)
       stream, classwork, people, planner
     Learner
       join a class with a code, plus the planner

   The same CodeVent Labs account works on the courses site, the
   classroom and the Study Planner. Nothing secret is kept here; the
   Worker checks every request.
   ============================================================ */

const signedOutEl = document.getElementById('classroomSignedOut');
const loadingEl = document.getElementById('classroomLoading');
const errorEl = document.getElementById('classroomError');
const appEl = document.getElementById('classroomApp');
const panelsEl = document.getElementById('crPanels');

let me = null;
let user = null;
let role = 'learner';
let admin = false;
let roleInfo = {};
let currentTab = 'stream';
let selectedClassId = null;
let creatingClass = false;

let teacherClassList = [];
let teacherOverview = null;
let teacherAnnouncements = [];
let teacherAssignments = [];
let teacherBoard = [];
let editingAssignment = null;

let studentAnnouncements = [];
let studentAssignments = [];
let peopleData = { class: null, teacher: null, classmates: [] };

/* ---------- Small helpers ---------- */
function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
}

function button(label, cls, onClick) {
    const b = el('button', cls || 'btn-secondary', label);
    b.type = 'button';
    if (onClick) b.addEventListener('click', onClick);
    return b;
}

function link(label, href, cls) {
    const a = el('a', cls || 'btn-secondary', label);
    a.href = href;
    return a;
}

function showError(message) {
    errorEl.textContent = message;
    errorEl.classList.remove('hidden');
}

function hideError() {
    errorEl.classList.add('hidden');
    errorEl.textContent = '';
}

function formatDate(timestamp, withTime) {
    if (!timestamp) return '';
    try {
        return new Date(timestamp).toLocaleDateString(undefined, {
            month: 'short', day: 'numeric', year: 'numeric',
            ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}),
        });
    } catch {
        return '';
    }
}

function lessonTitle(id) {
    const found = (typeof LESSON_CATALOG !== 'undefined' ? LESSON_CATALOG : []).find(item => item.id === id);
    return found ? found.title : id;
}

function dueInfo(row) {
    if (!row.dueAt) return { text: 'No due date', cls: '' };
    let date;
    try {
        date = new Date(row.dueAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    } catch {
        return { text: 'No due date', cls: '' };
    }
    if (row.done) return { text: 'Done · ' + date, cls: ' done' };
    if (row.dueAt < Date.now()) return { text: 'Past due · ' + date, cls: ' late' };
    return { text: 'Due ' + date, cls: '' };
}

function showSignedOut() {
    appEl.classList.add('hidden');
    loadingEl.classList.add('hidden');
    signedOutEl.classList.remove('hidden');
    hydrateIcons(signedOutEl);
}

function avatar() {
    const wrap = el('span', 'cr-avatar');
    wrap.appendChild(iconEl('user'));
    return wrap;
}

function plannerStatsGrid() {
    const stats = window.PLANNER_SYNC
        ? window.PLANNER_SYNC.stats()
        : { sessions: 0, tests: 0, subjects: 0, log: 0, savedAt: 0 };
    const grid = el('div', 'cr-planner-stats');
    [
        ['book', stats.sessions, 'Sessions'],
        ['check', stats.tests, 'Tests'],
        ['shapes', stats.subjects, 'Subjects'],
        ['zap', stats.log, 'Focus logs'],
    ].forEach(([icon, value, label]) => {
        const cell = el('div', 'cr-mini-stat');
        const iconWrap = el('span', '');
        iconWrap.appendChild(iconEl(icon));
        cell.appendChild(iconWrap);
        cell.appendChild(el('b', '', String(value || 0)));
        cell.appendChild(el('span', '', label));
        grid.appendChild(cell);
    });
    return grid;
}

function buildPlannerCard(withFrame) {
    const card = el('div', 'cr-card');
    const head = el('div', 'cr-card-head');
    const text = el('div');
    text.appendChild(el('h2', '', 'Study Planner'));
    text.appendChild(el('p', 'cr-subtext',
        'Plan sessions for each test, track readiness and subjects, and save the plan to your account.'));
    head.appendChild(text);
    card.appendChild(head);
    card.appendChild(plannerStatsGrid());
    const actions = el('div', 'cr-planner-head-actions');
    actions.appendChild(link('OPEN FULL PLANNER', 'planner.html', 'btn-primary cr-btn-small'));
    actions.appendChild(link('ACCOUNT', 'account.html', 'btn-secondary cr-btn-small'));
    card.appendChild(actions);
    if (withFrame) {
        const frame = document.createElement('iframe');
        frame.className = 'cr-planner-frame';
        frame.title = 'Study Planner';
        frame.loading = 'lazy';
        frame.src = 'planner.html?embed=1&v=3';
        card.appendChild(frame);
    }
    return card;
}

/* ---------- Tabs ---------- */
const TABS = [
    ['stream', 'Stream'],
    ['classwork', 'Classwork'],
    ['people', 'People'],
    ['planner', 'Planner'],
];

function renderTabs(onChange) {
    const bar = el('div', 'cr-tabs');
    TABS.forEach(([key, label]) => {
        const tab = button(label, 'cr-tab' + (currentTab === key ? ' active' : ''), () => {
            if (currentTab === key) return;
            currentTab = key;
            onChange();
        });
        bar.appendChild(tab);
    });
    return bar;
}

/* ============================================================
   TEACHER MODE
   ============================================================ */
async function loadTeacher(reloadAll) {
    hideError();
    try {
        if (reloadAll || !teacherClassList.length) {
            const classesData = await CLOUD.teacherClasses();
            teacherClassList = classesData.classes || [];
        }
        if (!selectedClassId || !teacherClassList.some(c => c.id === selectedClassId)) {
            selectedClassId = teacherClassList.length ? teacherClassList[0].id : null;
        }
        if (!selectedClassId) {
            teacherOverview = null;
            teacherAnnouncements = [];
            teacherAssignments = [];
            teacherBoard = [];
            renderTeacher();
            return;
        }
        const [overview, announcements, assignments, board] = await Promise.all([
            CLOUD.teacherOverview({ classId: selectedClassId }),
            CLOUD.teacherAnnouncements(selectedClassId),
            CLOUD.teacherAssignments(selectedClassId),
            CLOUD.classLeaderboard(selectedClassId),
        ]);
        teacherOverview = overview;
        teacherAnnouncements = announcements.announcements || [];
        teacherAssignments = assignments.assignments || [];
        teacherBoard = board.leaderboard || [];
        if (Array.isArray(overview.classes) && overview.classes.length) {
            teacherClassList = overview.classes;
        }
        renderTeacher();
    } catch (err) {
        handleLoadError(err);
    }
}

async function refreshTeacherClasswork() {
    try {
        const [assignments, overview] = await Promise.all([
            CLOUD.teacherAssignments(selectedClassId),
            CLOUD.teacherOverview({ classId: selectedClassId }),
        ]);
        teacherAssignments = assignments.assignments || [];
        teacherOverview = overview;
        renderTeacher();
    } catch (err) {
        showError(err.message || 'Could not load the classwork.');
    }
}

async function refreshTeacherStream() {
    try {
        const announcements = await CLOUD.teacherAnnouncements(selectedClassId);
        teacherAnnouncements = announcements.announcements || [];
        renderTeacher();
    } catch (err) {
        showError(err.message || 'Could not load the stream.');
    }
}

function renderTeacher() {
    panelsEl.innerHTML = '';
    const selected = teacherClassList.find(c => c.id === selectedClassId) || null;

    /* ----- Classes card ----- */
    const classesCard = el('div', 'cr-card');
    const classesHead = el('div', 'cr-card-head');
    const classesTitle = el('div');
    classesTitle.appendChild(el('h2', '', 'Your classes'));
    classesTitle.appendChild(el('p', 'cr-subtext', 'Each class has its own code, students, stream and classwork.'));
    classesHead.appendChild(classesTitle);
    classesHead.appendChild(button('+ NEW CLASS', 'btn-secondary cr-btn-small', () => {
        creatingClass = !creatingClass;
        renderTeacher();
    }));
    classesCard.appendChild(classesHead);

    const cardsRow = el('div', 'cr-class-cards');
    teacherClassList.forEach(cls => {
        const card = button('', 'cr-class-card' + (cls.id === selectedClassId ? ' active' : ''), () => {
            if (selectedClassId === cls.id) return;
            selectedClassId = cls.id;
            currentTab = 'stream';
            editingAssignment = null;
            loadTeacher(false);
        });
        card.appendChild(el('strong', '', cls.name));
        card.appendChild(el('span', '',
            `${cls.students || 0} student${cls.students === 1 ? '' : 's'} · code ${cls.code}`));
        cardsRow.appendChild(card);
    });
    if (!teacherClassList.length) {
        cardsRow.appendChild(el('p', 'cr-empty', 'No classes yet. Make your first class to get a code for students.'));
    }
    classesCard.appendChild(cardsRow);

    if (creatingClass || !teacherClassList.length) {
        const form = el('div', 'cr-inline-form');
        const input = document.createElement('input');
        input.className = 'cr-input';
        input.maxLength = 40;
        input.placeholder = 'Class name, e.g. Year 9 Python';
        input.value = '';
        const create = button('CREATE CLASS', 'btn-primary cr-btn-small', async () => {
            const name = input.value.trim();
            if (!name) {
                showError('Give the class a name.');
                input.focus();
                return;
            }
            create.disabled = true;
            create.textContent = 'CREATING…';
            try {
                const data = await CLOUD.createClass(name);
                creatingClass = false;
                selectedClassId = data.class ? data.class.id : null;
                currentTab = 'stream';
                await loadTeacher(true);
            } catch (err) {
                showError(err.message || 'Could not make that class.');
                create.disabled = false;
                create.textContent = 'CREATE CLASS';
            }
        });
        form.appendChild(input);
        form.appendChild(create);
        classesCard.appendChild(form);
    }
    panelsEl.appendChild(classesCard);

    if (!selected) {
        panelsEl.appendChild(buildPlannerCard(true));
        hydrateIcons(panelsEl);
        return;
    }

    /* ----- Class banner ----- */
    const banner = el('div', 'cr-banner');
    const bannerText = el('div');
    bannerText.appendChild(el('h2', '', selected.name));
    bannerText.appendChild(el('p', '',
        `Teacher: ${(teacherOverview && teacherOverview.teacher && teacherOverview.teacher.name) || user.name || 'You'}`));
    banner.appendChild(bannerText);

    const codeBox = el('div', 'cr-code-box');
    codeBox.appendChild(el('span', '', 'Class code'));
    codeBox.appendChild(el('strong', 'cr-code', selected.code || '—'));
    const copyBtn = button('COPY', '', async () => {
        try {
            await navigator.clipboard.writeText(selected.code || '');
            copyBtn.textContent = 'COPIED';
            setTimeout(() => { copyBtn.textContent = 'COPY'; }, 1400);
        } catch {
            copyBtn.textContent = 'SELECT CODE';
        }
    });
    codeBox.appendChild(copyBtn);
    const newCodeBtn = button('NEW CODE', '', async () => {
        if (!window.confirm('Make a new class code? The old code stops working.')) return;
        newCodeBtn.disabled = true;
        newCodeBtn.textContent = '…';
        try {
            const data = await CLOUD.teacherCode(selectedClassId);
            selected.code = data.classCode;
            if (teacherOverview) teacherOverview.classCode = data.classCode;
            renderTeacher();
        } catch (err) {
            showError(err.message || 'Could not make a new code.');
            newCodeBtn.disabled = false;
            newCodeBtn.textContent = 'NEW CODE';
        }
    });
    codeBox.appendChild(newCodeBtn);
    banner.appendChild(codeBox);
    panelsEl.appendChild(banner);

    panelsEl.appendChild(renderTabs(renderTeacher));

    const body = el('div', 'cr-tab-body');
    if (currentTab === 'stream') body.appendChild(teacherStream());
    else if (currentTab === 'classwork') body.appendChild(teacherClasswork());
    else if (currentTab === 'people') body.appendChild(teacherPeople());
    else body.appendChild(buildPlannerCard(true));
    panelsEl.appendChild(body);

    hydrateIcons(panelsEl);
}

function teacherStream() {
    const wrap = el('div');

    const composeCard = el('div', 'cr-card');
    composeCard.appendChild(el('h3', '', 'Share something with your class'));
    const form = el('div', 'cr-compose');
    const text = document.createElement('textarea');
    text.className = 'cr-textarea';
    text.maxLength = 300;
    text.placeholder = 'Write an announcement for every student in this class…';
    const actions = el('div', 'cr-compose-actions');
    const post = button('POST', 'btn-primary cr-btn-small', async () => {
        const message = text.value.trim();
        if (!message) {
            showError('Type a message first.');
            text.focus();
            return;
        }
        post.disabled = true;
        post.textContent = 'POSTING…';
        hideError();
        try {
            await CLOUD.createAnnouncement(selectedClassId, message);
            text.value = '';
            await refreshTeacherStream();
        } catch (err) {
            showError(err.message || 'Could not post that message.');
            post.disabled = false;
            post.textContent = 'POST';
        }
    });
    actions.appendChild(post);
    form.appendChild(text);
    form.appendChild(actions);
    composeCard.appendChild(form);
    wrap.appendChild(composeCard);

    if (!teacherAnnouncements.length) {
        const empty = el('div', 'cr-card');
        empty.appendChild(el('p', 'cr-empty', 'No announcements yet. Post one to start the stream.'));
        wrap.appendChild(empty);
        return wrap;
    }

    teacherAnnouncements.forEach(item => {
        const card = el('div', 'cr-post');
        const head = el('div', 'cr-post-head');
        head.appendChild(avatar());
        const who = el('div');
        who.appendChild(el('div', 'cr-post-who', (user && user.name) || 'Teacher'));
        who.appendChild(el('div', 'cr-post-when', formatDate(item.createdAt, true)));
        head.appendChild(who);
        card.appendChild(head);
        card.appendChild(el('p', 'cr-post-body', item.body));
        const foot = el('div', 'cr-post-foot');
        foot.appendChild(button('DELETE', 'btn-secondary cr-btn-small cr-btn-danger', async () => {
            if (!window.confirm('Delete this announcement?')) return;
            try {
                await CLOUD.deleteAnnouncement(item.id);
                await refreshTeacherStream();
            } catch (err) {
                showError(err.message || 'Could not delete that announcement.');
            }
        }));
        card.appendChild(foot);
        wrap.appendChild(card);
    });
    return wrap;
}

function lessonPicker(selectedIds) {
    const picker = el('div', 'cr-picker');
    const chosen = new Set(selectedIds || []);
    const units = new Map();
    (typeof LESSON_CATALOG !== 'undefined' ? LESSON_CATALOG : []).forEach(lesson => {
        if (!units.has(lesson.unit)) units.set(lesson.unit, []);
        units.get(lesson.unit).push(lesson);
    });
    units.forEach((lessons, unit) => {
        const group = el('div', 'cr-picker-group');
        group.appendChild(el('div', 'cr-picker-title', 'Unit ' + unit));
        lessons.forEach(lesson => {
            const label = el('label', 'cr-check');
            const box = document.createElement('input');
            box.type = 'checkbox';
            box.value = lesson.id;
            box.checked = chosen.has(lesson.id);
            label.appendChild(box);
            label.appendChild(el('span', '', lesson.title));
            group.appendChild(label);
        });
        picker.appendChild(group);
    });
    return picker;
}

function teacherClasswork() {
    const wrap = el('div');
    const editing = editingAssignment;
    const card = el('div', 'cr-card');
    card.appendChild(el('h2', '', editing ? 'Edit classwork' : 'Give classwork'));
    card.appendChild(el('p', 'cr-subtext',
        'Pick lessons from the CodeVent Labs courses, or make a planner task checklist. Students can finish both inside the classroom.'));

    const form = el('div', 'cr-assign-form');
    const titleField = el('div', 'cr-field cr-title-field');
    const titleLabel = el('label', '', 'Title');
    const titleInput = document.createElement('input');
    titleInput.className = 'cr-input';
    titleInput.maxLength = 80;
    titleInput.placeholder = 'Unit 1 practice';
    titleInput.value = editing ? editing.title : '';
    titleField.appendChild(titleLabel);
    titleField.appendChild(titleInput);

    const kindField = el('div', 'cr-field');
    kindField.appendChild(el('label', '', 'Type'));
    const kindSelect = document.createElement('select');
    kindSelect.className = 'cr-select';
    [
        ['classwork', 'Lessons from Courses'],
        ['planner', 'Planner task checklist'],
    ].forEach(([value, label]) => {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = label;
        kindSelect.appendChild(option);
    });
    kindSelect.value = editing && editing.kind === 'planner' ? 'planner' : 'classwork';
    kindField.appendChild(kindSelect);

    const dueField = el('div', 'cr-field');
    dueField.appendChild(el('label', '', 'Due date (optional)'));
    const dueInput = document.createElement('input');
    dueInput.className = 'cr-input';
    dueInput.type = 'date';
    if (editing && editing.dueAt) {
        try {
            const d = new Date(editing.dueAt);
            dueInput.value = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
        } catch { dueInput.value = ''; }
    }
    dueField.appendChild(dueInput);

    const notesField = el('div', 'cr-field cr-full');
    notesField.appendChild(el('label', '', 'Instructions (optional)'));
    const notesInput = document.createElement('textarea');
    notesInput.className = 'cr-textarea';
    notesInput.maxLength = 600;
    notesInput.rows = 2;
    notesInput.placeholder = 'Finish these before Friday.';
    notesInput.value = editing ? (editing.notes || '') : '';
    notesField.appendChild(notesInput);

    const pickerField = el('div', 'cr-field cr-full');
    pickerField.appendChild(el('label', '', 'Lessons'));
    pickerField.appendChild(lessonPicker(editing ? editing.lessonIds : []));

    const tasksField = el('div', 'cr-field cr-full');
    tasksField.appendChild(el('label', '', 'Planner tasks (one per line)'));
    const tasksInput = document.createElement('textarea');
    tasksInput.className = 'cr-textarea';
    tasksInput.rows = 4;
    tasksInput.placeholder = 'Make a study plan for the test\nStudy 20 minutes a day\nReview your notes';
    tasksInput.value = editing && Array.isArray(editing.tasks) ? editing.tasks.join('\n') : '';
    tasksField.appendChild(tasksInput);

    function syncKindFields() {
        const planner = kindSelect.value === 'planner';
        pickerField.hidden = planner;
        tasksField.hidden = !planner;
    }
    kindSelect.addEventListener('change', syncKindFields);
    syncKindFields();

    const actionsField = el('div', 'cr-full cr-assign-actions');
    const saveBtn = button(editing ? 'SAVE CHANGES' : 'GIVE CLASSWORK', 'btn-primary cr-btn-small', async () => {
        const title = titleInput.value.trim();
        const kind = kindSelect.value === 'planner' ? 'planner' : 'classwork';
        const checked = kind === 'planner'
            ? []
            : Array.from(form.querySelectorAll('.cr-picker input[type="checkbox"]:checked')).map(box => box.value);
        const tasks = kind === 'planner'
            ? tasksInput.value.split('\n').map(line => line.trim()).filter(Boolean)
            : [];
        if (!title) {
            showError('Give the classwork a title.');
            titleInput.focus();
            return;
        }
        if (kind === 'planner' && !tasks.length) {
            showError('Add at least one planner task.');
            tasksInput.focus();
            return;
        }
        if (kind === 'classwork' && !checked.length) {
            showError('Pick at least one lesson.');
            return;
        }
        const dueAt = dueInput.value ? new Date(dueInput.value + 'T23:59:00').getTime() : 0;
        saveBtn.disabled = true;
        saveBtn.textContent = 'SAVING…';
        hideError();
        try {
            if (editing) {
                await CLOUD.updateAssignment({
                    assignmentId: editing.id,
                    classId: selectedClassId,
                    title,
                    kind,
                    notes: notesInput.value,
                    lessonIds: checked,
                    tasks,
                    dueAt,
                });
                editingAssignment = null;
            } else {
                await CLOUD.createAssignment({
                    classId: selectedClassId,
                    title,
                    kind,
                    notes: notesInput.value,
                    lessonIds: checked,
                    tasks,
                    dueAt,
                });
            }
            await refreshTeacherClasswork();
        } catch (err) {
            showError(err.message || 'Could not save that classwork.');
            saveBtn.disabled = false;
            saveBtn.textContent = editing ? 'SAVE CHANGES' : 'GIVE CLASSWORK';
        }
    });
    actionsField.appendChild(saveBtn);
    if (editing) {
        actionsField.appendChild(button('CANCEL EDIT', 'btn-secondary cr-btn-small', () => {
            editingAssignment = null;
            renderTeacher();
        }));
    }

    form.appendChild(titleField);
    form.appendChild(kindField);
    form.appendChild(dueField);
    form.appendChild(notesField);
    form.appendChild(pickerField);
    form.appendChild(tasksField);
    form.appendChild(actionsField);
    card.appendChild(form);
    wrap.appendChild(card);

    if (!teacherAssignments.length) {
        const empty = el('div', 'cr-card');
        empty.appendChild(el('p', 'cr-empty', 'No classwork yet. Give the class its first assignment above.'));
        wrap.appendChild(empty);
        return wrap;
    }

    teacherAssignments.forEach(row => {
        const item = el('div', 'cr-assign-card');
        const head = el('div', 'cr-assign-head');
        const info = el('div');
        info.appendChild(el('div', 'cr-assign-title', row.title));
        info.appendChild(el('div', 'cr-type-tag', row.kind === 'planner' ? 'PLANNER TASKS' : 'LESSONS FROM COURSES'));
        const due = dueInfo(row);
        info.appendChild(el('div', 'cr-due' + due.cls, due.text));
        head.appendChild(info);
        const actions = el('div', 'cr-assign-actions');
        actions.appendChild(button('EDIT', 'btn-secondary cr-btn-small', () => {
            editingAssignment = row;
            currentTab = 'classwork';
            renderTeacher();
        }));
        actions.appendChild(button('DELETE', 'btn-secondary cr-btn-small cr-btn-danger', async () => {
            if (!window.confirm('Delete this classwork? Student notes for it are removed too.')) return;
            try {
                await CLOUD.deleteAssignment(row.id);
                if (editingAssignment && editingAssignment.id === row.id) editingAssignment = null;
                await refreshTeacherClasswork();
            } catch (err) {
                showError(err.message || 'Could not delete that classwork.');
            }
        }));
        head.appendChild(actions);
        item.appendChild(head);

        if (row.notes) item.appendChild(el('p', 'cr-notes', row.notes));

        const lessons = el('ul', 'cr-lessons');
        if (row.kind === 'planner') {
            (row.tasks || []).forEach((task, index) => {
                const li = el('li');
                const number = el('span', 'cr-task-num', String(index + 1));
                li.appendChild(number);
                li.appendChild(el('span', 'cr-lesson-title', task));
                lessons.appendChild(li);
            });
        } else {
            (row.lessonIds || []).forEach(id => {
                const li = el('li');
                const ic = document.createElement('span');
                ic.appendChild(iconEl('book'));
                li.appendChild(ic);
                li.appendChild(el('span', 'cr-lesson-title', lessonTitle(id)));
                lessons.appendChild(li);
            });
        }
        item.appendChild(lessons);

        const students = row.students || [];
        const total = students.length;
        const pct = total ? Math.round((row.doneCount / total) * 100) : 0;
        const bar = el('div', 'cr-progress-bar');
        const fill = el('span', '');
        fill.style.width = pct + '%';
        bar.appendChild(fill);
        item.appendChild(bar);
        item.appendChild(el('p', 'cr-progress-text',
            total
                ? `${row.doneCount || 0} of ${total} student${total === 1 ? '' : 's'} finished`
                : 'No students in this class yet.'));

        if (students.length) {
            const list = el('div', 'cr-student-progress');
            students.forEach(student => {
                const line = el('div', 'cr-student-row');
                line.appendChild(el('strong', '', student.name || 'Student'));
                let statusText;
                if (student.complete) {
                    statusText = row.kind === 'planner'
                        ? 'DONE · CLASSROOM'
                        : (student.source === 'courses' ? 'DONE · COURSES' : 'DONE · CLASSROOM');
                } else if (row.kind === 'planner') {
                    statusText = `${student.done} of ${student.total} tasks`;
                } else {
                    statusText = `${student.done} of ${student.total} lessons`;
                }
                const status = el('span', student.complete ? 'ok' : '', statusText);
                line.appendChild(status);
                if (student.note || student.link) {
                    const note = el('div', 'cr-note-box');
                    if (student.note) note.appendChild(document.createTextNode(student.note + ' '));
                    if (student.link) {
                        const a = el('a', '', 'Open link');
                        a.href = student.link;
                        a.target = '_blank';
                        a.rel = 'noopener noreferrer';
                        note.appendChild(a);
                    }
                    line.appendChild(note);
                }
                list.appendChild(line);
            });
            item.appendChild(list);
        }
        wrap.appendChild(item);
    });
    return wrap;
}

function teacherPeople() {
    const wrap = el('div');
    const students = (teacherOverview && teacherOverview.students) || [];

    const peopleCard = el('div', 'cr-card');
    const head = el('div', 'cr-card-head');
    const title = el('div');
    title.appendChild(el('h2', '', 'Students'));
    title.appendChild(el('p', 'cr-subtext',
        `${students.length} student${students.length === 1 ? '' : 's'} in this class. The study plan shows how each student uses the planner.`));
    head.appendChild(title);
    peopleCard.appendChild(head);

    if (!students.length) {
        peopleCard.appendChild(el('p', 'cr-empty',
            'No students yet. Share the class code; students type it on the Classroom page to join.'));
    } else {
        const grid = el('div', 'cr-people-grid');
        students.forEach(student => {
            const card = el('div', 'cr-person');
            const personHead = el('div', 'cr-person-head');
            personHead.appendChild(avatar());
            const who = el('div');
            who.appendChild(el('div', 'cr-person-name', student.name || 'Student'));
            who.appendChild(el('div', 'cr-person-email', student.email || ''));
            personHead.appendChild(who);
            card.appendChild(personHead);
            const stats = el('div', 'cr-person-stats');
            [
                [student.lessons || 0, 'Lessons'],
                [student.accuracy === null || student.accuracy === undefined ? '—' : student.accuracy + '%', 'Accuracy'],
                [student.plannerSessions || 0, 'Sessions'],
            ].forEach(([value, label]) => {
                const cell = el('div', 'cr-mini-stat');
                cell.appendChild(el('b', '', String(value)));
                cell.appendChild(el('span', '', label));
                stats.appendChild(cell);
            });
            card.appendChild(stats);
            const foot = el('div', 'cr-person-foot');
            foot.appendChild(el('span', '', student.plannerTests
                ? `${student.plannerTests} test${student.plannerTests === 1 ? '' : 's'} planned`
                : 'No tests planned'));
            foot.appendChild(el('span', '', student.plannerUpdatedAt
                ? 'Plan saved ' + formatDate(student.plannerUpdatedAt)
                : 'No plan saved'));
            card.appendChild(foot);
            grid.appendChild(card);
        });
        peopleCard.appendChild(grid);
    }
    wrap.appendChild(peopleCard);

    if (teacherBoard.length) {
        const boardCard = el('div', 'cr-card');
        boardCard.appendChild(el('h2', '', 'Class leaderboard'));
        boardCard.appendChild(el('p', 'cr-subtext', 'Ranked by XP in the CodeVent Labs courses.'));
        const list = el('ol', 'cr-board');
        teacherBoard.forEach(entry => {
            const li = el('li');
            li.appendChild(el('span', 'cr-board-rank', String(entry.rank)));
            li.appendChild(el('span', 'cr-board-name', entry.name || 'Student'));
            li.appendChild(el('span', 'cr-board-xp',
                `${entry.xp || 0} XP · ${entry.lessons || 0} lesson${entry.lessons === 1 ? '' : 's'}`));
            list.appendChild(li);
        });
        boardCard.appendChild(list);
        wrap.appendChild(boardCard);
    }
    return wrap;
}

/* ============================================================
   STUDENT MODE
   ============================================================ */
async function loadStudent() {
    hideError();
    try {
        const [announcements, assignments, people] = await Promise.all([
            CLOUD.myAnnouncements(),
            CLOUD.myAssignments(),
            CLOUD.classmates().catch(() => ({ class: null, teacher: null, classmates: [] })),
        ]);
        studentAnnouncements = announcements.announcements || [];
        studentAssignments = assignments.assignments || [];
        peopleData = {
            class: people.class || null,
            teacher: people.teacher || null,
            classmates: people.classmates || [],
        };
        renderStudent();
    } catch (err) {
        handleLoadError(err);
    }
}

async function refreshStudentClasswork() {
    try {
        const assignments = await CLOUD.myAssignments();
        studentAssignments = assignments.assignments || [];
        renderStudent();
    } catch (err) {
        showError(err.message || 'Could not load your classwork.');
    }
}

function joinClassCard() {
    const card = el('div', 'cr-card');
    card.appendChild(el('h2', '', 'Join a class'));
    card.appendChild(el('p', 'cr-subtext', 'Type the class code your teacher gave you. You then see the class stream and classwork.'));
    const form = el('div', 'cr-inline-form');
    const input = document.createElement('input');
    input.className = 'cr-input';
    input.maxLength = 10;
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.placeholder = 'e.g. K7M2PQ';
    input.style.textTransform = 'uppercase';
    const join = button('JOIN', 'btn-primary cr-btn-small', async () => {
        const code = input.value.trim().toUpperCase();
        if (!code) {
            showError('Type the class code your teacher gave you.');
            input.focus();
            return;
        }
        join.disabled = true;
        join.textContent = 'JOINING…';
        hideError();
        try {
            await CLOUD.joinClass(code);
            loadingEl.classList.remove('hidden');
            loadingEl.textContent = 'Joined! Opening your class…';
            location.reload();
        } catch (err) {
            showError(err.message || 'Could not join that class.');
            join.disabled = false;
            join.textContent = 'JOIN';
        }
    });
    input.addEventListener('keydown', event => {
        if (event.key === 'Enter') join.click();
    });
    form.appendChild(input);
    form.appendChild(join);
    card.appendChild(form);
    return card;
}

function renderStudent() {
    panelsEl.innerHTML = '';

    if (!roleInfo.classId) {
        panelsEl.appendChild(joinClassCard());
        panelsEl.appendChild(buildPlannerCard(true));
        hydrateIcons(panelsEl);
        return;
    }

    const className = roleInfo.className || (peopleData.class && peopleData.class.name) || 'Your class';
    const teacherName = roleInfo.teacherName || (peopleData.teacher && peopleData.teacher.name) || '';

    const banner = el('div', 'cr-banner');
    const bannerText = el('div');
    bannerText.appendChild(el('h2', '', className));
    bannerText.appendChild(el('p', '', teacherName ? `Teacher: ${teacherName}` : 'You are in this class.'));
    banner.appendChild(bannerText);
    const badge = el('div', 'cr-code-box');
    badge.appendChild(el('span', '', 'Student'));
    banner.appendChild(badge);
    panelsEl.appendChild(banner);

    panelsEl.appendChild(renderTabs(renderStudent));
    const body = el('div', 'cr-tab-body');
    if (currentTab === 'stream') body.appendChild(studentStream());
    else if (currentTab === 'classwork') body.appendChild(studentClasswork());
    else if (currentTab === 'people') body.appendChild(studentPeople());
    else body.appendChild(buildPlannerCard(true));
    panelsEl.appendChild(body);
    hydrateIcons(panelsEl);
}

function studentStream() {
    const wrap = el('div');
    if (!studentAnnouncements.length) {
        const empty = el('div', 'cr-card');
        empty.appendChild(el('p', 'cr-empty', 'No announcements yet. Your teacher will post them here.'));
        wrap.appendChild(empty);
        return wrap;
    }
    studentAnnouncements.forEach(item => {
        const card = el('div', 'cr-post');
        const head = el('div', 'cr-post-head');
        head.appendChild(avatar());
        const who = el('div');
        who.appendChild(el('div', 'cr-post-who', item.teacherName || 'Teacher'));
        who.appendChild(el('div', 'cr-post-when', formatDate(item.createdAt, true)));
        head.appendChild(who);
        card.appendChild(head);
        card.appendChild(el('p', 'cr-post-body', item.body));
        wrap.appendChild(card);
    });
    return wrap;
}

function studentClasswork() {
    const wrap = el('div');
    if (!studentAssignments.length) {
        const empty = el('div', 'cr-card');
        empty.appendChild(el('p', 'cr-empty', 'No classwork yet. Your teacher will add it here.'));
        wrap.appendChild(empty);
        return wrap;
    }

    studentAssignments.forEach(row => {
        const isPlanner = row.kind === 'planner';
        const item = el('div', 'cr-assign-card');
        const head = el('div', 'cr-assign-head');
        const info = el('div');
        info.appendChild(el('div', 'cr-assign-title', row.title));
        info.appendChild(el('div', 'cr-type-tag', isPlanner ? 'PLANNER TASKS' : 'LESSONS FROM COURSES'));
        const due = dueInfo(row);
        info.appendChild(el('div', 'cr-due' + due.cls, due.text));
        head.appendChild(info);
        head.appendChild(el('span', 'badge' + (row.done ? ' good' : ''),
            row.done ? 'DONE' : `${row.doneCount} of ${row.total}`));
        item.appendChild(head);

        if (row.notes) item.appendChild(el('p', 'cr-notes', row.notes));

        const pct = row.done ? 100 : (row.total ? Math.round((row.doneCount / row.total) * 100) : 0);

        if (isPlanner) {
            const doneTasks = Array.isArray(row.doneTasks) ? row.doneTasks : [];
            const tasks = el('ul', 'cr-lessons cr-task-list');
            (row.tasks || []).forEach((task, index) => {
                const done = doneTasks.includes(index);
                const li = el('li', done ? 'done' : '');
                const ic = document.createElement('span');
                ic.appendChild(iconEl(done ? 'check' : 'book'));
                li.appendChild(ic);
                li.appendChild(el('span', 'cr-lesson-title', task));
                const tick = button(done ? 'UNDO' : 'MARK DONE', 'cr-task-btn' + (done ? '' : ' primary'), async () => {
                    tick.disabled = true;
                    hideError();
                    try {
                        await CLOUD.completeAssignment(row.id, !done, index);
                        await refreshStudentClasswork();
                    } catch (err) {
                        showError(err.message || 'Could not save that task.');
                        tick.disabled = false;
                    }
                });
                li.appendChild(tick);
                tasks.appendChild(li);
            });
            item.appendChild(tasks);
            const bar = el('div', 'cr-progress-bar');
            const fill = el('span', '');
            fill.style.width = pct + '%';
            bar.appendChild(fill);
            item.appendChild(bar);
            if (!row.done) {
                item.appendChild(el('p', 'cr-progress-text',
                    `${row.doneCount} of ${row.total} tasks done. Tick each task here in the classroom.`));
            }
        } else {
            const doneIds = Array.isArray(row.doneIds) ? row.doneIds : [];
            const lessons = el('ul', 'cr-lessons');
            (row.lessonIds || []).forEach(id => {
                const done = doneIds.includes(id);
                const li = el('li', done ? 'done' : '');
                const ic = document.createElement('span');
                ic.appendChild(iconEl(done ? 'check' : 'book'));
                li.appendChild(ic);
                li.appendChild(el('span', 'cr-lesson-title', lessonTitle(id)));
                li.appendChild(el('span', 'cr-lesson-mark', done ? 'DONE' : 'TO DO'));
                lessons.appendChild(li);
            });
            item.appendChild(lessons);
            const bar = el('div', 'cr-progress-bar');
            const fill = el('span', '');
            fill.style.width = pct + '%';
            bar.appendChild(fill);
            item.appendChild(bar);

            const work = el('div', 'cr-work-box');
            if (row.done) {
                work.appendChild(el('div', 'cr-work-status done',
                    row.source === 'courses' ? '✓ Done on Courses' : '✓ Done in Classroom'));
                if (row.source === 'classroom') {
                    work.appendChild(button('MARK AS NOT DONE', 'btn-secondary cr-btn-small', async () => {
                        if (!window.confirm('Mark this classwork as not done?')) return;
                        hideError();
                        try {
                            await CLOUD.completeAssignment(row.id, false);
                            await refreshStudentClasswork();
                        } catch (err) {
                            showError(err.message || 'Could not change your classwork.');
                        }
                    }));
                }
            } else {
                work.appendChild(el('p', 'cr-progress-text',
                    `${row.doneCount} of ${row.total} lessons done. You can finish here in Classroom or on Courses.`));
                const rowEl = el('div', 'cr-inline-form cr-work-actions');
                const doneBtn = button('MARK AS DONE', 'btn-primary cr-btn-small', async () => {
                    doneBtn.disabled = true;
                    doneBtn.textContent = 'SAVING…';
                    hideError();
                    try {
                        await CLOUD.completeAssignment(row.id, true);
                        await refreshStudentClasswork();
                    } catch (err) {
                        showError(err.message || 'Could not mark that work done.');
                        doneBtn.disabled = false;
                        doneBtn.textContent = 'MARK AS DONE';
                    }
                });
                rowEl.appendChild(doneBtn);
                rowEl.appendChild(link('OPEN COURSES', 'https://courses.labs.cosmospark.org/', 'btn-secondary cr-btn-small'));
                work.appendChild(rowEl);
            }
            item.appendChild(work);
        }

        if (row.done) {
            const form = el('div', 'cr-note-form');
            form.appendChild(el('strong', '', 'Finished! Add a note or a link for your teacher (optional).'));
            const saved = el('div', 'cr-note-box');
            const hasSaved = !!(row.note || row.link);
            saved.hidden = !hasSaved;
            if (hasSaved) {
                if (row.note) saved.appendChild(document.createTextNode(row.note + ' '));
                if (row.link) {
                    const a = el('a', '', 'Open your link');
                    a.href = row.link;
                    a.target = '_blank';
                    a.rel = 'noopener noreferrer';
                    saved.appendChild(a);
                }
            }
            form.appendChild(saved);
            const noteInput = document.createElement('textarea');
            noteInput.className = 'cr-textarea';
            noteInput.maxLength = 300;
            noteInput.rows = 2;
            noteInput.placeholder = 'What did you learn, or what was hard? (optional)';
            noteInput.value = row.note || '';
            form.appendChild(noteInput);
            const rowEl = el('div', 'cr-inline-form');
            const linkInput = document.createElement('input');
            linkInput.className = 'cr-input';
            linkInput.type = 'url';
            linkInput.maxLength = 400;
            linkInput.placeholder = 'Link to your work (optional)';
            linkInput.value = row.link || '';
            const saveNote = button('SAVE NOTE', 'btn-secondary cr-btn-small', async () => {
                saveNote.disabled = true;
                saveNote.textContent = 'SAVING…';
                hideError();
                try {
                    const data = await CLOUD.saveAssignmentNote(row.id, noteInput.value.trim(), linkInput.value.trim());
                    row.note = data.note || '';
                    row.link = data.link || '';
                    await refreshStudentClasswork();
                } catch (err) {
                    showError(err.message || 'Could not save your note.');
                    saveNote.disabled = false;
                    saveNote.textContent = 'SAVE NOTE';
                }
            });
            rowEl.appendChild(linkInput);
            rowEl.appendChild(saveNote);
            form.appendChild(rowEl);
            item.appendChild(form);
        }
        wrap.appendChild(item);
    });
    return wrap;
}

function studentPeople() {
    const wrap = el('div');
    const card = el('div', 'cr-card');
    card.appendChild(el('h2', '', 'Your class'));
    card.appendChild(el('p', 'cr-subtext', 'Teacher and classmates in this class.'));
    const grid = el('div', 'cr-people-grid');
    grid.style.marginTop = '12px';

    const teacher = peopleData.teacher;
    if (teacher) {
        const person = el('div', 'cr-person');
        const head = el('div', 'cr-person-head');
        head.appendChild(avatar());
        const who = el('div');
        who.appendChild(el('div', 'cr-person-name', teacher.name || 'Teacher'));
        who.appendChild(el('div', 'cr-person-email', 'Teacher'));
        head.appendChild(who);
        person.appendChild(head);
        grid.appendChild(person);
    }

    (peopleData.classmates || []).forEach(mate => {
        const person = el('div', 'cr-person');
        const head = el('div', 'cr-person-head');
        head.appendChild(avatar());
        const who = el('div');
        who.appendChild(el('div', 'cr-person-name', mate.name || 'Student'));
        who.appendChild(el('div', 'cr-person-email', 'Classmate'));
        head.appendChild(who);
        person.appendChild(head);
        grid.appendChild(person);
    });

    card.appendChild(grid);
    if (!teacher && !(peopleData.classmates || []).length) {
        card.appendChild(el('p', 'cr-empty', 'No one else is in this class yet.'));
    }
    wrap.appendChild(card);
    return wrap;
}

/* ============================================================
   LEARNER / OWNER HOME
   ============================================================ */
function renderLearner() {
    panelsEl.innerHTML = '';
    const grid = el('div', 'cr-home-grid');

    if (admin) {
        const adminCard = el('div', 'cr-card');
        adminCard.appendChild(el('h2', '', 'Admin tools'));
        adminCard.appendChild(el('p', 'cr-subtext',
            'You are the site owner. In Admin, set an account to Teacher under Mode / role to turn on teacher mode and a class. Set an account to Student and pick a teacher to put it in a class.'));
        const actions = el('div', 'cr-planner-head-actions');
        actions.appendChild(link('OPEN ADMIN', 'admin.html', 'btn-primary cr-btn-small'));
        adminCard.appendChild(actions);
        grid.appendChild(adminCard);
    } else {
        grid.appendChild(joinClassCard());
        const infoCard = el('div', 'cr-card');
        infoCard.appendChild(el('h2', '', 'How the classroom works'));
        infoCard.appendChild(el('p', 'cr-subtext',
            'A teacher sets a class code. Type it on this page to join. You then see announcements, classwork and classmates here. Your Study Planner stays in the Planner tab.'));
        const actions = el('div', 'cr-planner-head-actions');
        actions.appendChild(link('OPEN PLANNER', 'planner.html', 'btn-secondary cr-btn-small'));
        actions.appendChild(link('YOUR ACCOUNT', 'account.html', 'btn-secondary cr-btn-small'));
        infoCard.appendChild(actions);
        grid.appendChild(infoCard);
    }
    panelsEl.appendChild(grid);
    panelsEl.appendChild(buildPlannerCard(true));
    hydrateIcons(panelsEl);
}

/* ============================================================
   LOAD
   ============================================================ */
function handleLoadError(err) {
    if (err && err.status === 401) {
        CLOUD.forget();
        showSignedOut();
        return;
    }
    showError((err && err.message) || 'Could not load the classroom. Try again in a moment.');
}

function renderHeader() {
    document.getElementById('crGreeting').textContent = 'Hi, ' + ((user && user.name) || 'there');
    const names = { learner: 'LEARNER', student: 'STUDENT', teacher: 'TEACHER' };
    let label = names[role] || 'LEARNER';
    if (admin && role !== 'teacher') label = 'OWNER / ADMIN';
    document.getElementById('crRoleBadge').textContent = label;
    let sub;
    if (role === 'teacher') sub = 'Teacher mode: run your classes, post to the stream and give classwork.';
    else if (role === 'student') sub = 'Your class stream, classwork, classmates and study plan.';
    else if (admin) sub = 'Owner account: use Admin to turn on teacher mode and classes.';
    else sub = 'Join a class with a code, and open your Study Planner.';
    document.getElementById('crSub').textContent = sub;
    document.getElementById('crAdminLink').hidden = !admin;
    hydrateIcons(appEl);
}

async function init() {
    hydrateIcons();
    if (!CLOUD.hasToken()) {
        showSignedOut();
        return;
    }
    loadingEl.classList.remove('hidden');
    try {
        const data = await CLOUD.me();
        me = data;
        user = data.user || {};
        role = data.role || user.role || 'learner';
        admin = data.admin === true;
        roleInfo = {
            role,
            classId: data.classId || null,
            className: data.className || null,
            teacherName: data.teacherName || null,
            classCode: data.classCode || null,
        };
        loadingEl.classList.add('hidden');
        appEl.classList.remove('hidden');
        renderHeader();
        if (role === 'teacher') await loadTeacher(true);
        else if (role === 'student') await loadStudent();
        else renderLearner();
        hydrateIcons(appEl);
    } catch (err) {
        loadingEl.classList.add('hidden');
        if (err && err.status === 401) {
            CLOUD.forget();
            showSignedOut();
        } else {
            showError((err && err.message) || 'Could not load your classroom.');
        }
    }
}

init();
