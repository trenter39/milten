import { formatDate } from './dateFormatter.js';

const section = document.getElementById('comment-section');
const postId = section.dataset.postId;
const interactionBlock = document.getElementById('interaction-block');
const interactionLoginPrompt = document.getElementById('interaction-login-prompt');
const shareButton = document.getElementById('share-button');
const shareFeedback = document.getElementById('share-feedback');
const deletePostButton = document.getElementById('delete-post-button');
const isAuthenticated = interactionBlock.dataset.authenticated === 'true';
const form = document.getElementById('comment-form');
const commentList = section.querySelectorAll('.comment-block');
let commentEditor;

function api(path, options = {}) {
    const url = `/api/posts/${postId}/comments${path}`;
    return fetch(url, {
        ...options,
        credentials: 'include',
        headers: {
            'Content-Type': 'application/json',
            ...(options.headers || {}),
        },
    });
}

function interactionApi(type, options = {}) {
    return fetch(`/api/posts/${postId}/${type}`, {
        ...options,
        credentials: 'include',
        headers: {
            'Content-Type': 'application/json',
            ...(options.headers || {}),
        },
    });
}

async function setupInteraction(
    buttonId,
    type,
    stateKey,
    inactiveAriaLabel,
    activeAriaLabel,
    inactiveIcon,
    activeIcon
) {
    const button = document.getElementById(buttonId);
    if (!button) return;
    const icon = button.querySelector('img');

    if (!isAuthenticated) {
        button.disabled = false;
        button.removeAttribute('aria-busy');
        button.addEventListener('click', () => {
            shareFeedback.hidden = true;
            interactionLoginPrompt.hidden = false;
        });
        return;
    }

    let active = false;
    let available = false;

    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    try {
        const res = await interactionApi(type, { method: 'GET' });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
            available = true;
            active = Boolean(data[stateKey]);
            icon.src = active ? activeIcon : inactiveIcon;
            button.setAttribute('aria-pressed', String(active));
            button.setAttribute('aria-label', active ? activeAriaLabel : inactiveAriaLabel);
        }
    } catch (_) {
        console.error('Hard to fetch the status of interaction');
    } finally {
        button.removeAttribute('aria-busy');
        button.disabled = !available;
    }

    button.addEventListener('click', async () => {
        button.disabled = true;
        try {
            const res = await interactionApi(type, { method: active ? 'DELETE' : 'POST' });
            const data = await res.json().catch(() => ({}));

            if (!res.ok) {
                alert(data.error || `Failed to update ${type}.`);
                return;
            }

            active = !active;
            icon.src = active ? activeIcon : inactiveIcon;
            button.setAttribute('aria-pressed', String(active));
            button.setAttribute('aria-label', active ? activeAriaLabel : inactiveAriaLabel);
        } catch (_) {
            alert(`Failed to update ${type}.`);
        } finally {
            button.disabled = false;
        }
    });
}

setupInteraction(
    'like-button',
    'likes',
    'liked',
    'Like post',
    'Unlike post',
    '/icons/heart-unfilled.svg',
    '/icons/heart-filled.svg'
);
setupInteraction(
    'bookmark-button',
    'bookmarks',
    'bookmarked',
    'Bookmark post',
    'Remove bookmark',
    '/icons/bookmark-unfilled.svg',
    '/icons/bookmark-filled.svg'
);

shareButton.addEventListener('click', async () => {
    interactionLoginPrompt.hidden = true;
    shareFeedback.hidden = false;
    try {
        await navigator.clipboard.writeText(window.location.href);
        shareFeedback.textContent = 'Link copied to clipboard.';
    } catch (error) {
        console.error('Failed to copy post link to clipboard.', error);
        shareFeedback.textContent =
            'Unable to copy the link. Please copy it from your browser address bar.';
    }
});

if (deletePostButton) {
    deletePostButton.addEventListener('click', () => {
        showConfirmationModal({
            title: 'Delete post?',
            desc: 'All of its content will be removed. Do you want to delete this?',
            onConfirm: async () => {
                try {
                    const res = await fetch(`/api/posts/${postId}`, {
                        method: 'DELETE',
                        credentials: 'include',
                    });
                    if (res.ok) {
                        window.location.href = '/';
                    } else {
                        const data = await res.json().catch(() => ({}));
                        alert(data.error || 'Failed to delete post.');
                    }
                } catch (error) {
                    console.error('Failed to delete post.', error);
                    alert('Error deleting post.');
                }
            },
        });
    });
}

if (form) {
    const trigger = form.querySelector('#comment-trigger');
    const editorArea = form.querySelector('#comment-editor-area');
    const editorElement = form.querySelector('#comment-editor');
    const contentInput = form.querySelector('input[name="content"]');
    const cancelButton = form.querySelector('.comment-cancel-button');

    function openCommentEditor() {
        if (!commentEditor) {
            commentEditor = window.createRichTextEditor({
                editorElement,
                contentInput,
            });
        }

        editorArea.hidden = false;
        trigger.hidden = true;
        trigger.setAttribute('aria-expanded', 'true');
        commentEditor.focus();
    }

    function closeCommentEditor() {
        if (commentEditor) commentEditor.clear();
        editorArea.hidden = true;
        trigger.hidden = false;
        trigger.setAttribute('aria-expanded', 'false');
        trigger.focus();
    }

    trigger.addEventListener('click', openCommentEditor);
    cancelButton.addEventListener('click', closeCommentEditor);

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!commentEditor) return;

        commentEditor.sync();
        if (commentEditor.isEmpty()) {
            alert('Comment content is required.');
            commentEditor.focus();
            return;
        }

        const btn = form.querySelector('#send-comment-button');
        if (btn) btn.disabled = true;

        try {
            const res = await api('', {
                method: 'POST',
                body: JSON.stringify({ content: contentInput.value }),
            });
            const data = await res.json().catch(() => ({}));

            if (res.ok) {
                appendComment(data);
                const noComment = document.getElementById('no-comment-paragraph');
                if (noComment) noComment.remove();
                closeCommentEditor();
            } else {
                alert(data.error || 'Failed to post comment.');
            }
        } catch (_) {
            alert('Failed to post comment.');
        } finally {
            if (btn) btn.disabled = false;
        }
    });
}

function appendComment(comment) {
    const block = document.createElement('div');
    block.className = 'comment-block';
    block.dataset.commentId = comment.id;
    block.dataset.commentUserId = comment.userId || '';
    const date = comment.createdAt ? formatDate(comment.createdAt) : '';
    block.innerHTML = `
        <div class="comment-header">
            <div class="comment-author-info">
                <h3>${escapeHtml(comment.author)}</h3>
                <span class="comment-time">${escapeHtml(date)}</span>
            </div>
            <div class="comment-header-actions">
                <div class="menu-wrapper">
                    <button class="menu-button" aria-label="Comment options">⋯</button>
                    <div class="menu" role="menu">
                        <button type="button" class="comment-edit-btn" role="menuitem">Edit</button>
                        <button type="button" class="comment-delete-btn" role="menuitem">Delete</button>
                    </div>
                </div>
            </div>
        </div>
        <div class="comment-content"></div>
    `;
    block.querySelector('.comment-content').innerHTML = comment.content;
    const insertRef =
        form ||
        section.querySelector('#comment-login-prompt') ||
        section.querySelector('#comments-section');
    insertRef.insertAdjacentElement('afterend', block);
    block.querySelector('.comment-edit-btn').addEventListener('click', () => editComment(block));
    block
        .querySelector('.comment-delete-btn')
        .addEventListener('click', () => deleteComment(block));
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function editComment(block) {
    const commentId = block.dataset.commentId;
    const contentEl = block.querySelector('.comment-content');
    const menuButton = block.querySelector('.menu-button');
    const menuButtonWasHidden = menuButton?.hidden;
    const originalContent = contentEl.innerHTML;

    const formWrap = document.createElement('div');
    formWrap.className = 'comment-edit-form';
    const editorElement = document.createElement('div');
    editorElement.className = 'comment-edit-editor';
    const contentInput = document.createElement('input');
    contentInput.type = 'hidden';
    contentInput.name = 'content';
    formWrap.append(editorElement, contentInput);
    const editor = window.createRichTextEditor({
        editorElement,
        contentInput,
        initialContent: originalContent,
    });

    const actions = document.createElement('div');
    actions.className = 'comment-edit-actions';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.textContent = 'Cancel';
    cancelBtn.className = 'comment-cancel-button';

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.textContent = 'Save';
    saveBtn.className = 'comment-save-button';

    function cleanup() {
        formWrap.remove();
        contentEl.style.display = '';
        if (menuButton) menuButton.hidden = menuButtonWasHidden;
    }

    saveBtn.addEventListener('click', async () => {
        editor.sync();
        const newContent = contentInput.value;
        if (newContent === originalContent) {
            cleanup();
            return;
        }
        if (editor.isEmpty()) {
            alert('Comment content is required.');
            editor.focus();
            return;
        }

        saveBtn.disabled = true;
        try {
            const res = await api(`/${commentId}`, {
                method: 'PUT',
                body: JSON.stringify({ content: newContent }),
            });
            if (res.ok) {
                const data = await res.json().catch(() => ({}));
                contentEl.innerHTML = data.content || newContent;
                cleanup();
            } else {
                const data = await res.json().catch(() => ({}));
                alert(data.error || 'Failed to update comment.');
            }
        } catch (_) {
            alert('Failed to update comment.');
        } finally {
            saveBtn.disabled = false;
        }
    });

    cancelBtn.addEventListener('click', cleanup);

    actions.append(cancelBtn, saveBtn);
    formWrap.append(actions);
    contentEl.style.display = 'none';
    if (menuButton) menuButton.hidden = true;
    contentEl.after(formWrap);
}

function showConfirmationModal({ title, desc, onConfirm }) {
    if (!document.getElementById('modal-confirm')) {
        const modal = document.createElement('div');
        modal.id = 'modal-confirm';
        modal.className = 'modal-confirm-overlay';
        modal.innerHTML = `
            <div
                class="modal-confirm-window"
                role="dialog"
                aria-modal="true"
                aria-labelledby="modal-confirm-title"
                aria-describedby="modal-confirm-desc"
            >
                <button class="modal-confirm-close" type="button" aria-label="Close dialog">&times;</button>
                <h2 class="modal-confirm-title" id="modal-confirm-title"></h2>
                <p class="modal-confirm-desc" id="modal-confirm-desc"></p>
                <div class="modal-confirm-actions">
                    <button class="modal-cancel-btn" type="button">Cancel</button>
                    <button class="modal-delete-btn" type="button">Delete</button>
                </div>
            </div>
        `;
        modal.style.display = 'none';
        document.body.appendChild(modal);
    }

    const modal = document.getElementById('modal-confirm');
    const modalOpener = document.activeElement;
    modal.querySelector('.modal-confirm-title').textContent = title;
    modal.querySelector('.modal-confirm-desc').textContent = desc;
    modal.style.display = 'flex';
    const cancelBtn = modal.querySelector('.modal-cancel-btn');
    const closeBtn = modal.querySelector('.modal-confirm-close');
    const deleteBtn = modal.querySelector('.modal-delete-btn');

    function cleanup() {
        modal.style.display = 'none';
        cancelBtn.removeEventListener('click', onCancel);
        closeBtn.removeEventListener('click', onCancel);
        deleteBtn.removeEventListener('click', onConfirmClick);
        modalOpener?.focus();
    }
    function onCancel() {
        cleanup();
    }
    async function onConfirmClick() {
        await onConfirm();
        cleanup();
    }
    cancelBtn.addEventListener('click', onCancel);
    closeBtn.addEventListener('click', onCancel);
    deleteBtn.addEventListener('click', onConfirmClick);
    closeBtn.focus();
}

function deleteComment(block) {
    const commentId = block.dataset.commentId;
    showConfirmationModal({
        title: 'Delete comment?',
        desc: 'All of its content will be removed. Do you want to delete this?',
        onConfirm: async () => {
            try {
                const res = await api(`/${commentId}`, { method: 'DELETE' });
                if (res.ok) {
                    block.remove();
                    const remaining = section.querySelectorAll('.comment-block');
                    const noComment = document.getElementById('no-comment-paragraph');
                    if (remaining.length === 0 && !noComment) {
                        const p = document.createElement('p');
                        p.id = 'no-comment-paragraph';
                        p.textContent = 'No comments yet. Be the first to start the conversation!';
                        section.appendChild(p);
                    }
                } else {
                    const data = await res.json().catch(() => ({}));
                    alert(data.error || 'Failed to delete comment.');
                }
            } catch (_) {
                alert('Failed to delete comment.');
            }
        },
    });
}

commentList.forEach((block) => {
    block.querySelectorAll('.comment-edit-btn').forEach((btn) => {
        btn.addEventListener('click', () => editComment(block));
    });
    block.querySelectorAll('.comment-delete-btn').forEach((btn) => {
        btn.addEventListener('click', () => deleteComment(block));
    });
});

section.addEventListener('click', (e) => {
    if (e.target.closest('.menu-button')) {
        e.stopPropagation();
        const button = e.target.closest('.menu-button');
        const menu = button.nextElementSibling;

        document.querySelectorAll('.menu.open').forEach((m) => {
            if (m !== menu) {
                m.classList.remove('open');
            }
        });

        menu.classList.toggle('open');
    }
});

document.addEventListener('click', (e) => {
    if (!e.target.closest('.menu-wrapper')) {
        document.querySelectorAll('.menu.open').forEach((menu) => {
            menu.classList.remove('open');
        });
    }
});

document.addEventListener('click', (e) => {
    if (
        e.target.closest('.menu a') ||
        (e.target.closest('.menu button') && !e.target.closest('.menu-button'))
    ) {
        const menu = e.target.closest('.menu');
        if (menu) {
            menu.classList.remove('open');
        }
    }
});
