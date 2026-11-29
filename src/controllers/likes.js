import db from '../config/db.js';
import { and, asc, count, desc, eq } from 'drizzle-orm';
import { likes, posts } from '../db/schema.js';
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

export async function queryLikesByUserWithPagination({
    userID,
    page = 1,
    pageSize = 10,
    sort = 'oldest',
} = {}) {
    page = Math.max(1, parseInt(page) || 1);
    pageSize = Math.max(1, parseInt(pageSize) || 10);
    const offset = (page - 1) * pageSize;
    const direction = sort === 'newest' ? desc : asc;
    const [likesResult, countResult] = await Promise.all([
        db
            .select({
                postId: likes.postId,
                postTitle: posts.title,
                issuedAt: likes.createdAt,
            })
            .from(likes)
            .innerJoin(posts, eq(posts.id, likes.postId))
            .where(eq(likes.userId, userID))
            .orderBy(direction(likes.createdAt), direction(likes.id))
            .limit(pageSize)
            .offset(offset),
        db.select({ total: count() }).from(likes).where(eq(likes.userId, userID)),
    ]);
    const totalCount = Number(countResult[0].total);

    return {
        likes: likesResult,
        totalCount,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
    };
}

export async function getLikesByUser(req, res) {
    try {
        const userID = validateID(req.params.userID);
        if (!userID) return badRequest(res, 'Invalid user ID');

        const visibility = await getActivityVisibility(userID);
        if (!visibility) return notFound(res, 'User not found');
        const isOwner = String(req.user?.id) === String(userID);
        if (!canViewProfileActivity(visibility, 'likes', isOwner)) {
            return forbidden(res, 'This user does not share their likes.');
        }

        const result = await queryLikesByUserWithPagination({
            userID,
            page: req.query.likes_page,
            pageSize: req.query.pageSize,
            sort: req.query.sort,
        });

        return ok(res, {
            likes: result.likes,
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

export async function likePost(req, res) {
    try {
        const postID = await getValidatedPostID(req, res);
        if (!postID) return;

        await db
            .insert(likes)
            .values({ postId: postID, userId: req.user.id })
            .onDuplicateKeyUpdate({ set: { postId } });

        return ok(res, { message: 'Post has been liked successfully' });
    } catch (err) {
        return internalServerError(res, err);
    }
}

export async function getLikeStatus(req, res) {
    try {
        const postID = await getValidatedPostID(req, res);
        if (!postID) return;

        const rows = await db
            .select({ id: likes.id })
            .from(likes)
            .where(and(eq(likes.postId, postID), eq(likes.userId, req.user.id)))
            .limit(1);

        return ok(res, { liked: rows.length > 0 });
    } catch (err) {
        return internalServerError(res, err);
    }
}

export async function unlikePost(req, res) {
    try {
        const postID = await getValidatedPostID(req, res);
        if (!postID) return;

        await db.delete(likes).where(and(eq(likes.postId, postID), eq(likes.userId, req.user.id)));

        return ok(res, { message: 'You removed your like from the post' });
    } catch (err) {
        return internalServerError(res, err);
    }
}
