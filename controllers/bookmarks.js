import db from '../config/db.js';
import {
    validateID,
    ok,
    badRequest,
    forbidden,
    notFound,
    internalServerError,
} from '../utils/httpResponses.js';
import { canViewProfileActivity, getActivityVisibility } from '../utils/profileActivity.js';

async function getValidatedPostID(req, res) {
    const postID = validateID(req.params.postID);
    if (!postID) {
        badRequest(res, 'Invalid ID');
        return null;
    }

    const [rows] = await db.query('select 1 from posts where id = ?', [postID]);
    if (!rows.length) {
        notFound(res, "Post wasn't found!");
        return null;
    }

    return postID;
}

export async function queryBookmarksByUserWithPagination({
    userID,
    page = 1,
    pageSize = 10,
    sort = 'oldest',
} = {}) {
    page = Math.max(1, parseInt(page) || 1);
    pageSize = Math.max(1, parseInt(pageSize) || 10);
    const offset = (page - 1) * pageSize;
    const sortDirection = sort === 'newest' ? 'desc' : 'asc';

    const [bookmarks] = await db.query(
        `
        select b.postID, p.title as postTitle, b.createdAt as issuedAt
        from bookmarks b
        inner join posts p on p.id = b.postID
        where b.userID = ?
        order by b.createdAt ${sortDirection}, b.id ${sortDirection}
        limit ? offset ?
        `,
        [userID, pageSize, offset]
    );

    const [countResult] = await db.query(
        'select count(*) as total from bookmarks where userID = ?',
        [userID]
    );
    const totalCount = countResult[0].total;

    return {
        bookmarks,
        totalCount,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
    };
}

export async function getBookmarksByUser(req, res) {
    try {
        const userID = validateID(req.params.userID);
        if (!userID) return badRequest(res, 'Invalid user ID');

        const visibility = await getActivityVisibility(userID);
        if (!visibility) return notFound(res, 'User not found');
        const isOwner = String(req.user?.id) === String(userID);
        if (!canViewProfileActivity(visibility, 'bookmarks', isOwner)) {
            return forbidden(res, 'This user does not share their bookmarks.');
        }

        const result = await queryBookmarksByUserWithPagination({
            userID,
            page: req.query.bookmarks_page,
            pageSize: req.query.pageSize,
            sort: req.query.sort,
        });

        return ok(res, {
            bookmarks: result.bookmarks,
            pagination: {
                page: result.page,
                pageSize: result.pageSize,
                totalCount: result.totalCount,
                totalPages: result.totalPages,
            },
        });
    } catch (err) {
        return internalServerError(res, err);
    }
}

export async function queryBookmarksByPostWithPagination({
    postID,
    page = 1,
    pageSize = 10,
    sort = 'oldest',
} = {}) {
    page = Math.max(1, parseInt(page) || 1);
    pageSize = Math.max(1, parseInt(pageSize) || 10);
    const offset = (page - 1) * pageSize;
    const sortDirection = sort === 'newest' ? 'desc' : 'asc';

    const [bookmarks] = await db.query(
        `
        select b.postID, p.title as postTitle, b.createdAt as issuedAt
        from bookmarks b
        inner join posts p on p.id = b.postID
        where b.postID = ?
        order by b.createdAt ${sortDirection}, b.id ${sortDirection}
        limit ? offset ?
        `,
        [postID, pageSize, offset]
    );

    const [countResult] = await db.query(
        'select count(*) as total from bookmarks where postID = ?',
        [postID]
    );
    const totalCount = countResult[0].total;

    return {
        bookmarks,
        totalCount,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
    };
}

export async function getBookmarksByPost(req, res) {
    try {
        const postID = validateID(req.params.postID);
        if (!postID) return badRequest(res, 'Invalid post ID');

        const [posts] = await db.query('select 1 from posts where id = ?', [postID]);
        if (!posts.length) return notFound(res, 'Post not found');

        const result = await queryBookmarksByPostWithPagination({});
    } catch (err) {
        return internalServerError(res, err);
    }
}

export async function bookmarkPost(req, res) {
    try {
        const postID = await getValidatedPostID(req, res);
        if (!postID) return;

        await db.query(
            `insert ignore into bookmarks (postID, userID)
            values (?, ?)`,
            [postID, req.user.id]
        );

        return ok(res, { message: 'Post has been bookmarked successfully' });
    } catch (err) {
        return internalServerError(res, err);
    }
}

export async function getBookmarkStatus(req, res) {
    try {
        const postID = await getValidatedPostID(req, res);
        if (!postID) return;

        const [rows] = await db.query('select 1 from bookmarks where postID = ? and userID = ?', [
            postID,
            req.user.id,
        ]);

        return ok(res, { bookmarked: rows.length > 0 });
    } catch (err) {
        return internalServerError(res, err);
    }
}

export async function unbookmarkPost(req, res) {
    try {
        const postID = await getValidatedPostID(req, res);
        if (!postID) return;

        await db.query('delete from bookmarks where postID = ? and userID = ?', [
            postID,
            req.user.id,
        ]);

        return ok(res, { message: 'You removed your bookmark from the post' });
    } catch (err) {
        return internalServerError(res, err);
    }
}
