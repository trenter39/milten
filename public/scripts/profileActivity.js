import { formatDate } from './dateFormatter.js';

async function getErrorMessage(response, fallback) {
    try {
        const body = await response.json();
        return body?.error || fallback;
    } catch (_) {
        return fallback;
    }
}

export function initializeProfileActivity(root) {
    const userID = root.dataset.userId;
    const tabs = Array.from(root.querySelectorAll('[data-activity-tab]'));
    const sortControl = root.querySelector('.activity-sort-control');
    const sortTrigger = root.querySelector('[data-activity-sort-trigger]');
    const sortLabel = root.querySelector('[data-activity-sort-label]');
    const sortOptions = root.querySelector('[data-activity-sort-options]');
    const sortOptionButtons = Array.from(sortOptions.querySelectorAll('[data-sort-option]'));
    const panel = root.querySelector('[data-activity-panel]');
    const status = root.querySelector('[data-activity-status]');
    const list = root.querySelector('[data-activity-list]');
    const showMoreButton = root.querySelector('[data-activity-show-more]');
    const activityConfig = {
        likes: { path: `/api/users/${userID}/likes`, listKey: 'likes', pageKey: 'likes_page' },
        comments: { path: `/api/users/${userID}`, listKey: 'comments', pageKey: 'comments_page' },
        bookmarks: {
            path: `/api/users/${userID}/bookmarks`,
            listKey: 'bookmarks',
            pageKey: 'bookmarks_page',
        },
    };
    const activityIconNames = { likes: 'heart', comments: 'comment', bookmarks: 'bookmark' };
    let activeTab =
        tabs.find((tab) => tab.getAttribute('aria-selected') === 'true')?.dataset.activityTab ||
        tabs[0]?.dataset.activityTab;
    if (!activeTab) return;

    let activePage = 0;
    let activeSort = 'newest';
    let requestSequence = 0;
    panel.setAttribute(
        'aria-labelledby',
        tabs.find((tab) => tab.dataset.activityTab === activeTab).id
    );

    function updateActivityTabs() {
        for (const tab of tabs) {
            const isSelected = tab.dataset.activityTab === activeTab;
            tab.setAttribute('aria-selected', String(isSelected));
            const icon = tab.querySelector('img');
            const iconState = isSelected ? 'filled' : 'unfilled';
            icon.src = `/icons/${activityIconNames[tab.dataset.activityTab]}-${iconState}.svg`;
        }
    }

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
            preview.textContent = `${item.preview}`;
            card.append(preview);
        }

        card.append(header);
        return card;
    }

    async function loadActivity({ append = false } = {}) {
        const requestID = ++requestSequence;
        const config = activityConfig[activeTab];
        const requestedPage = append ? activePage + 1 : 1;
        const query = new URLSearchParams({
            [config.pageKey]: String(requestedPage),
            pageSize: '8',
            sort: activeSort,
        });

        status.setAttribute('role', 'status');
        if (append) {
            status.hidden = true;
            root.classList.remove('activity-status-visible');
            showMoreButton.disabled = true;
            showMoreButton.setAttribute('aria-busy', 'true');
            showMoreButton.textContent = 'Loading...';
        } else {
            activePage = 0;
            root.classList.add('activity-status-visible');
            status.hidden = false;
            status.textContent = 'Loading activity...';
            list.replaceChildren();
            showMoreButton.hidden = true;
            showMoreButton.disabled = false;
            showMoreButton.removeAttribute('aria-busy');
            showMoreButton.textContent = 'Show more';
        }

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
            root.classList.remove('activity-status-visible');
            if (items.length) {
                for (const item of items) list.append(renderActivityItem(item));
            } else if (!append) {
                const emptyMessage = document.createElement('p');
                emptyMessage.className = 'no-comments-profile';
                emptyMessage.textContent =
                    root.dataset.activityOwner === 'true'
                        ? {
                              likes: "You haven't liked any posts yet.",
                              comments: "You haven't written any comments yet.",
                              bookmarks: "You haven't bookmarked any posts yet.",
                          }[activeTab]
                        : {
                              likes: "This user hasn't liked any posts yet.",
                              comments: "This user hasn't written any comments yet.",
                              bookmarks: "This user hasn't bookmarked any posts yet.",
                          }[activeTab];
                list.append(emptyMessage);
            }
            activePage = pageInfo.page;
            showMoreButton.hidden = !items.length || pageInfo.page >= pageInfo.totalPages;
            showMoreButton.disabled = false;
            showMoreButton.removeAttribute('aria-busy');
            showMoreButton.textContent = 'Show more';
            panel.setAttribute(
                'aria-labelledby',
                tabs.find((tab) => tab.dataset.activityTab === activeTab).id
            );
        } catch (err) {
            if (requestID !== requestSequence) return;
            console.error(err);
            status.hidden = false;
            status.setAttribute('role', 'alert');
            status.textContent = err instanceof Error ? err.message : 'Could not load activity.';
            root.classList.add('activity-status-visible');
            if (append) {
                showMoreButton.disabled = false;
                showMoreButton.removeAttribute('aria-busy');
                showMoreButton.textContent = 'Show more';
            }
        }
    }

    updateActivityTabs();
    for (const tab of tabs) {
        tab.addEventListener('click', () => {
            activeTab = tab.dataset.activityTab;
            activePage = 0;
            updateActivityTabs();
            panel.setAttribute('aria-labelledby', tab.id);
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
            activePage = 0;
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

    showMoreButton.addEventListener('click', () => loadActivity({ append: true }));
    loadActivity();
}

const profileActivity = document.getElementById('profile-activity');
if (profileActivity) initializeProfileActivity(profileActivity);
