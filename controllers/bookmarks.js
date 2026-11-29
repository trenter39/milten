import db from '../config/db.js';
import { and, asc, count, desc, eq } from 'drizzle-orm';
import { bookmarks, posts } from '../db/schema.js';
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

    const rows = await db.select({ id: posts.id }).from(posts).where(eq(posts.id, postID)).limit(1);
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
    const direction = sort === 'newest' ? desc : asc;
    const [bookmarksResult, countResult] = await Promise.all([
        db
            .select({
                postId: bookmarks.postId,
                postTitle: posts.title,
                issuedAt: bookmarks.createdAt,
            })
            .from(bookmarks)
            .innerJoin(posts, eq(posts.id, bookmarks.postId))
            .where(eq(bookmarks.userId, userID))
            .orderBy(direction(bookmarks.createdAt), direction(bookmarks.id))
            .limit(pageSize)
            .offset(offset),
        db.select({ total: count() }).from(bookmarks).where(eq(bookmarks.userId, userID)),
    ]);
    const totalCount = Number(countResult[0].total);

    return {
        bookmarks: bookmarksResult,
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
    const direction = sort === 'newest' ? desc : asc;
    const [bookmarksResult, countResult] = await Promise.all([
        db
            .select({
                postId: bookmarks.postId,
                postTitle: posts.title,
                issuedAt: bookmarks.createdAt,
            })
            .from(bookmarks)
            .innerJoin(posts, eq(posts.id, bookmarks.postId))
            .where(eq(bookmarks.postId, postID))
            .orderBy(direction(bookmarks.createdAt), direction(bookmarks.id))
            .limit(pageSize)
            .offset(offset),
        db.select({ total: count() }).from(bookmarks).where(eq(bookmarks.postId, postID)),
    ]);
    const totalCount = Number(countResult[0].total);

    return {
        bookmarks: bookmarksResult,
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

        const postRows = await db
            .select({ id: posts.id })
            .from(posts)
            .where(eq(posts.id, postID))
            .limit(1);
        if (!postRows.length) return notFound(res, 'Post not found');

        const result = await queryBookmarksByPostWithPagination({
            postID,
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

export async function bookmarkPost(req, res) {
    try {
        const postID = await getValidatedPostID(req, res);
        if (!postID) return;

        await db
            .insert(bookmarks)
            .values({ postId: postID, userId: req.user.id })
            .onDuplicateKeyUpdate({ set: { postId } });

        return ok(res, { message: 'Post has been bookmarked successfully' });
    } catch (err) {
        return internalServerError(res, err);
    }
}

export async function getBookmarkStatus(req, res) {
    try {
        const postID = await getValidatedPostID(req, res);
        if (!postID) return;

        const rows = await db
            .select({ id: bookmarks.id })
            .from(bookmarks)
            .where(and(eq(bookmarks.postId, postID), eq(bookmarks.userId, req.user.id)))
            .limit(1);

        return ok(res, { bookmarked: rows.length > 0 });
    } catch (err) {
        return internalServerError(res, err);
    }
}

export async function unbookmarkPost(req, res) {
    try {
        const postID = await getValidatedPostID(req, res);
        if (!postID) return;

        await db
            .delete(bookmarks)
            .where(and(eq(bookmarks.postId, postID), eq(bookmarks.userId, req.user.id)));

        return ok(res, { message: 'You removed your bookmark from the post' });
    } catch (err) {
        return internalServerError(res, err);
    }
}
