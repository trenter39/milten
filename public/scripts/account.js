import { formatDate } from './dateFormatter.js';

async function getErrorMessage(response, fallback) {
    try {
        const body = await response.json();
        return body?.error || fallback;
    } catch (_) {
        return fallback;
    }
}

function setFormError(element, message) {
    element.textContent = message || '';
    element.style.display = message ? 'block' : 'none';
}

function escapeHtml(text) {
    const element = document.createElement('div');
    element.textContent = text;
    return element.innerHTML;
}

const accountActions = document.querySelector('.account-actions');
const profileData = {
    firstName: accountActions.dataset.firstName,
    lastName: accountActions.dataset.lastName,
    email: accountActions.dataset.email,
};

const accountActivity = document.getElementById('account-activity');
if (accountActivity) {
    const userID = accountActivity.dataset.userId;
    const tabs = Array.from(accountActivity.querySelectorAll('[data-activity-tab]'));
    const sortControl = accountActivity.querySelector('.activity-sort-control');
    const sortTrigger = document.getElementById('account-activity-sort-trigger');
    const sortLabel = document.getElementById('account-activity-sort-label');
    const sortOptions = document.getElementById('account-activity-sort-options');
    const sortOptionButtons = Array.from(sortOptions.querySelectorAll('[data-sort-option]'));
    const panel = document.getElementById('account-activity-panel');
    const status = document.getElementById('account-activity-status');
    const list = document.getElementById('account-activity-list');
    const pagination = document.getElementById('account-activity-pagination');
    const activityConfig = {
        likes: { path: `/api/users/${userID}/likes`, listKey: 'likes', pageKey: 'likes_page' },
        comments: { path: `/api/users/${userID}`, listKey: 'comments', pageKey: 'comments_page' },
        bookmarks: {
            path: `/api/users/${userID}/bookmarks`,
            listKey: 'bookmarks',
            pageKey: 'bookmarks_page',
        },
    };
    let activeTab = 'comments';
    let activePage = 1;
    let activeSort = 'newest';
    let requestSequence = 0;

    function setSortMenuOpen(isOpen) {
        sortTrigger.setAttribute('aria-expanded', String(isOpen));
        sortOptions.hidden = !isOpen;
    }

    function renderActivityItem(item) {
        const card = document.createElement('article');
        card.className = 'comment-row';

        const title = document.createElement('a');
        title.className = 'comment-post-title';
        title.href = `/post/${encodeURIComponent(item.postID)}`;
        title.textContent = item.postTitle;
        const header = document.createElement('div');
        header.className = 'comment-post-header';
        header.append(title);

        const issuedAt = activeTab === 'comments' ? item.createdAt : item.issuedAt;
        const time = document.createElement('div');
        time.className = 'comment-time';
        time.dataset.time = issuedAt;
        time.textContent = formatDate(issuedAt);
        header.append(time);

        if (activeTab === 'comments') {
            const preview = document.createElement('div');
            preview.className = 'comment-preview';
            preview.textContent = "- '" + item.preview + "'";
            card.append(preview);
        }

        card.append(header);
        return card;
    }

    function createPageButton(label, page, { current = false } = {}) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = current ? 'pagination-current' : 'pagination-link';
        button.textContent = label;
        button.disabled = current;
        if (current) button.setAttribute('aria-current', 'page');
        if (!current) button.dataset.page = String(page);
        return button;
    }

    function renderPagination(page, totalPages) {
        pagination.replaceChildren();
        pagination.hidden = totalPages <= 1;
        if (totalPages <= 1) return;

        if (page > 1) pagination.append(createPageButton('Previous', page - 1));
        let pages;
        if (totalPages <= 7) {
            pages = Array.from({ length: totalPages }, (_, index) => index + 1);
        } else if (page <= 3) {
            pages = [1, 2, 3, 4, '...', totalPages];
        } else if (page >= totalPages - 2) {
            pages = [1, '...', totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
        } else {
            pages = [1, '...', page - 1, page, page + 1, '...', totalPages];
        }

        for (const value of pages) {
            if (value === '...') {
                const ellipsis = document.createElement('span');
                ellipsis.className = 'pagination-ellipsis';
                ellipsis.textContent = value;
                pagination.append(ellipsis);
            } else {
                pagination.append(
                    createPageButton(String(value), value, { current: value === page })
                );
            }
        }
        if (page < totalPages) pagination.append(createPageButton('Next', page + 1));
    }

    async function loadActivity() {
        const requestID = ++requestSequence;
        const config = activityConfig[activeTab];
        const query = new URLSearchParams({
            [config.pageKey]: String(activePage),
            pageSize: '5',
            sort: activeSort,
        });

        status.hidden = false;
        status.setAttribute('role', 'status');
        status.textContent = 'Loading activity...';
        list.replaceChildren();
        pagination.hidden = true;

        try {
            const response = await fetch(`${config.path}?${query}`);
            if (!response.ok) {
                throw new Error(await getErrorMessage(response, 'Could not load activity.'));
            }
            const data = await response.json();
            if (requestID !== requestSequence) return;

            if (!data || typeof data !== 'object') {
                throw new Error('The activity response was incomplete.');
            }
            const items = data[config.listKey];
            const pageInfo = data.pagination;
            if (
                !Array.isArray(items) ||
                !pageInfo ||
                !Number.isInteger(pageInfo.page) ||
                pageInfo.page < 1 ||
                !Number.isInteger(pageInfo.totalPages) ||
                pageInfo.totalPages < 1 ||
                items.some(
                    (item) =>
                        !item ||
                        item.postID === undefined ||
                        item.postID === null ||
                        typeof item.postTitle !== 'string' ||
                        typeof (activeTab === 'comments' ? item.createdAt : item.issuedAt) !==
                            'string' ||
                        (activeTab === 'comments' && typeof item.preview !== 'string')
                )
            ) {
                throw new Error('The activity response was incomplete.');
            }

            status.hidden = true;
            if (items.length) {
                for (const item of items) list.append(renderActivityItem(item));
            } else {
                const emptyMessage = document.createElement('p');
                emptyMessage.className = 'no-comments-profile';
                emptyMessage.textContent = {
                    likes: "You haven't liked any posts yet.",
                    comments: "You haven't written any comments yet.",
                    bookmarks: "You haven't bookmarked any posts yet.",
                }[activeTab];
                list.append(emptyMessage);
            }
            panel.setAttribute('aria-labelledby', `activity-tab-${activeTab}`);
            renderPagination(pageInfo.page, pageInfo.totalPages);
        } catch (err) {
            if (requestID !== requestSequence) return;
            console.error(err);
            status.hidden = false;
            status.setAttribute('role', 'alert');
            status.textContent = err instanceof Error ? err.message : 'Could not load activity.';
        }
    }

    for (const tab of tabs) {
        tab.addEventListener('click', () => {
            activeTab = tab.dataset.activityTab;
            activePage = 1;
            for (const activityTab of tabs) {
                activityTab.setAttribute(
                    'aria-selected',
                    String(activityTab.dataset.activityTab === activeTab)
                );
            }
            panel.setAttribute('aria-labelledby', `activity-tab-${activeTab}`);
            loadActivity();
        });
    }

    sortTrigger.addEventListener('click', () => {
        setSortMenuOpen(sortOptions.hidden);
    });

    sortOptions.addEventListener('click', (event) => {
        const option = event.target.closest('[data-sort-option]');
        if (!option) return;

        const nextSort = option.dataset.sortOption;
        sortLabel.textContent = option.textContent.trim();
        for (const sortOption of sortOptionButtons) {
            sortOption.setAttribute(
                'aria-checked',
                String(sortOption.dataset.sortOption === nextSort)
            );
        }
        setSortMenuOpen(false);
        sortTrigger.focus();

        if (nextSort !== activeSort) {
            activeSort = nextSort;
            activePage = 1;
            loadActivity();
        }
    });

    sortControl.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && !sortOptions.hidden) {
            setSortMenuOpen(false);
            sortTrigger.focus();
        }
    });

    document.addEventListener('click', (event) => {
        if (!sortControl.contains(event.target)) setSortMenuOpen(false);
    });

    pagination.addEventListener('click', (event) => {
        const button = event.target.closest('[data-page]');
        if (!button) return;
        activePage = Number(button.dataset.page);
        loadActivity();
    });

    loadActivity();
}

const accountModal = document.getElementById('account-modal');
const accountModalTitle = document.getElementById('account-modal-title');
const accountModalDesc = document.getElementById('account-modal-desc');
const accountModalBody = document.getElementById('account-modal-body');
const accountModalError = document.getElementById('account-modal-error');
const accountModalCancel = document.getElementById('account-modal-cancel');
const accountModalConfirm = document.getElementById('account-modal-confirm');
let accountModalAction = null;

function closeAccountModal() {
    accountModal.style.display = 'none';
    accountModalBody.innerHTML = '';
    accountModalAction = null;
    setFormError(accountModalError, '');
}

function openAccountModal({ title, desc, body = '', confirmText, action }) {
    accountModalTitle.textContent = title;
    accountModalDesc.textContent = desc;
    accountModalBody.innerHTML = body;
    accountModalConfirm.textContent = confirmText;
    accountModalAction = action;
    setFormError(accountModalError, '');
    accountModal.style.display = 'flex';
}

accountModalCancel.addEventListener('click', closeAccountModal);

accountModalConfirm.addEventListener('click', async () => {
    if (!accountModalAction) return;
    accountModalConfirm.disabled = true;
    setFormError(accountModalError, '');
    try {
        await accountModalAction();
    } catch (err) {
        console.error(err);
        setFormError(accountModalError, 'Network error. Please try again.');
    } finally {
        accountModalConfirm.disabled = false;
    }
});

document.getElementById('account-edit-profile').addEventListener('click', () => {
    openAccountModal({
        title: 'Edit profile',
        desc: 'Update your account information',
        confirmText: 'Save',
        body: `
            <label for="modal-first-name">First name</label>
            <input id="modal-first-name" type="text" value="${escapeHtml(profileData.firstName)}" required>
            <label for="modal-last-name">Last name</label>
            <input id="modal-last-name" type="text" value="${escapeHtml(profileData.lastName)}" required>
            <label for="modal-email">Email address</label>
            <input id="modal-email" type="email" value="${escapeHtml(profileData.email)}" required>
        `,
        action: async () => {
            const firstName = document.getElementById('modal-first-name').value.trim();
            const lastName = document.getElementById('modal-last-name').value.trim();
            const email = document.getElementById('modal-email').value.trim();
            const response = await fetch('/api/auth/me/profile', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ firstName, lastName, email }),
            });
            if (!response.ok) {
                setFormError(
                    accountModalError,
                    await getErrorMessage(response, 'Profile update failed.')
                );
                return;
            }
            window.location.reload();
        },
    });
});

document.getElementById('account-change-password').addEventListener('click', () => {
    openAccountModal({
        title: 'Change password',
        desc: 'Enter your previous password and choose a new one',
        confirmText: 'Change',
        body: `
            <label for="modal-previous-password">Previous password</label>
            <input id="modal-previous-password" type="password" required>
            <label for="modal-new-password">New password</label>
            <input id="modal-new-password" type="password" required>
        `,
        action: async () => {
            const previousPassword = document.getElementById('modal-previous-password').value;
            const password = document.getElementById('modal-new-password').value;
            const response = await fetch('/api/auth/me/password', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ previousPassword, password }),
            });
            if (!response.ok) {
                setFormError(
                    accountModalError,
                    await getErrorMessage(response, 'Password update failed.')
                );
                return;
            }
            closeAccountModal();
        },
    });
});

const logoutBtn = document.getElementById('account-logout');
if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
        try {
            await fetch('/api/auth/logout', { method: 'POST' });
        } catch (err) {
            console.error(err);
        } finally {
            window.location.href = '/';
        }
    });
}

const deleteBtn = document.getElementById('account-delete');
if (deleteBtn) {
    deleteBtn.addEventListener('click', async () => {
        openAccountModal({
            title: 'Delete account?',
            desc: 'Enter your current password to delete your account. Your comments will remain anonymous.',
            confirmText: 'Delete',
            body: `
                <label for="modal-delete-password">Current password</label>
                <input id="modal-delete-password" type="password" required>
            `,
            action: async () => {
                const previousPassword = document
                    .getElementById('modal-delete-password')
                    .value.trim();
                if (!previousPassword) {
                    setFormError(accountModalError, 'Current password is required.');
                    return;
                }
                const response = await fetch('/api/auth/me', {
                    method: 'DELETE',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ previousPassword }),
                });
                if (!response.ok) {
                    setFormError(
                        accountModalError,
                        await getErrorMessage(response, 'Account deletion failed.')
                    );
                    return;
                }
                window.location.href = '/';
            },
        });
    });
}

const usersTable = document.getElementById('admin-users');
if (usersTable) {
    usersTable.addEventListener('click', async (e) => {
        if (e.target.classList.contains('delete-user-btn')) {
            const btn = e.target;
            const userId = btn.dataset.id;
            const row = btn.closest('tr');
            const original = row.innerHTML;

            if (btn.dataset.self === 'true') return;

            row.innerHTML = `
                <td colspan="4">
                    <div class="confirm-delete">
                        <button class="confirm-delete-user">Yes, I want to delete user</button>
                        <button class="cancel-delete-user">No, I don't want to delete user</button>
                    </div>
                </td>
            `;

            row.querySelector('.confirm-delete-user').addEventListener('click', async () => {
                try {
                    const res = await fetch(`/api/admin/users/${userId}`, { method: 'DELETE' });
                    if (res.ok) {
                        row.remove();
                    } else {
                        alert('Failed to delete user');
                        row.innerHTML = original;
                    }
                } catch (err) {
                    console.error(err);
                    alert('Error deleting user');
                    row.innerHTML = original;
                }
            });

            row.querySelector('.cancel-delete-user').addEventListener('click', () => {
                row.innerHTML = original;
            });
        }
    });
}

document.querySelectorAll('.comment-time').forEach((element) => {
    const timeDate = element.dataset.time;
    if (timeDate) element.textContent = formatDate(timeDate);
});

const creationDate = document.getElementById('profile-creation-date');
if (creationDate && creationDate.dataset.time) {
    creationDate.textContent = formatDate(creationDate.dataset.time);
}
