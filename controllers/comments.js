import db from '../config/db.js';
import { and, asc, count, desc, eq, sql } from 'drizzle-orm';
import { comments, posts, users } from '../db/schema.js';
import {
    validateID,
    ok,
    created,
    noContent,
    badRequest,
    forbidden,
    notFound,
    internalServerError,
} from '../utils/httpResponses.js';
import { hasRichTextText, sanitizeRichText } from '../utils/sanitizeRichText.js';

const commentFields = {
    id: comments.id,
    postId: comments.postId,
    content: comments.content,
    createdAt: comments.createdAt,
    updatedAt: comments.updatedAt,
    userId: comments.userId,
    author: sql`coalesce(nullif(trim(concat_ws(' ', ${users.firstName}, ${users.lastName})), ''), 'Deleted account')`.as(
        'author'
    ),
};

export async function fetchComments(postID) {
    const result = await db
        .select(commentFields)
        .from(comments)
        .leftJoin(users, eq(users.id, comments.userId))
        .where(eq(comments.postId, postID))
        .orderBy(desc(comments.createdAt));
    if (!result.length) return null;

    return result.map((comment) => ({ ...comment, content: sanitizeRichText(comment.content) }));
}

export async function queryCommentsWithPagination({ postID, page = 1, pageSize = 10 } = {}) {
    page = Math.max(1, parseInt(page) || 1);
    pageSize = Math.max(1, parseInt(pageSize) || 10);
    const offset = (page - 1) * pageSize;

    const [commentsResult, countResult] = await Promise.all([
        db
            .select(commentFields)
            .from(comments)
            .leftJoin(users, eq(users.id, comments.userId))
            .where(eq(comments.postId, postID))
            .orderBy(desc(comments.createdAt))
            .limit(pageSize)
            .offset(offset),
        db.select({ total: count() }).from(comments).where(eq(comments.postId, postID)),
    ]);
    const totalCount = Number(countResult[0].total);
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

    return {
        comments: commentsResult.map((comment) => ({
            ...comment,
            content: sanitizeRichText(comment.content),
        })),
        totalCount,
        page,
        pageSize,
        totalPages,
    };
}

export async function fetchCommentsByUser(userID) {
    const result = await db
        .select({ ...commentFields, postTitle: posts.title })
        .from(comments)
        .leftJoin(posts, eq(posts.id, comments.postId))
        .leftJoin(users, eq(users.id, comments.userId))
        .where(eq(comments.userId, userID))
        .orderBy(desc(comments.createdAt));
    if (!result.length) return [];

    return result.map((comment) => ({ ...comment, content: sanitizeRichText(comment.content) }));
}

export async function queryCommentsByUserWithPagination({
    userID,
    page = 1,
    pageSize = 5,
    sort = 'newest',
} = {}) {
    page = Math.max(1, parseInt(page) || 1);
    pageSize = Math.max(1, parseInt(pageSize) || 10);
    const offset = (page - 1) * pageSize;
    const direction = sort === 'oldest' ? asc : desc;
    const [commentsResult, countResult] = await Promise.all([
        db
            .select({ ...commentFields, postTitle: posts.title })
            .from(comments)
            .leftJoin(posts, eq(posts.id, comments.postId))
            .leftJoin(users, eq(users.id, comments.userId))
            .where(eq(comments.userId, userID))
            .orderBy(direction(comments.createdAt), direction(comments.id))
            .limit(pageSize)
            .offset(offset),
        db.select({ total: count() }).from(comments).where(eq(comments.userId, userID)),
    ]);
    const totalCount = Number(countResult[0].total);
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

    return {
        comments: commentsResult.map((comment) => ({
            ...comment,
            content: sanitizeRichText(comment.content),
        })),
        totalCount,
        page,
        pageSize,
        totalPages,
    };
}

export async function getComment(req, res) {
    try {
        const postID = validateID(req.params.postID);
        const commentID = validateID(req.params.commentID);
        if (!postID || !commentID) return badRequest(res, 'Invalid ID');

        const rows = await db
            .select(commentFields)
            .from(comments)
            .leftJoin(users, eq(users.id, comments.userId))
            .where(and(eq(comments.postId, postID), eq(comments.id, commentID)))
            .limit(1);

        if (!rows.length) return notFound(res, "Comment wasn't found!");

        return ok(res, { ...rows[0], content: sanitizeRichText(rows[0].content) });
    } catch (err) {
        return internalServerError(res, err);
    }
}

export async function getComments(req, res) {
    try {
        const postID = validateID(req.params.postID);
        if (!postID) return badRequest(res, 'Invalid ID');

        const result = await queryCommentsWithPagination({
            postID,
            page: req.query.comments_page,
            pageSize: req.query.pageSize,
        });

        if (!result.totalCount) return notFound(res, "Comments weren't found!");

        return ok(res, {
            comments: result.comments,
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

export async function createComment(req, res) {
    try {
        const postID = validateID(req.params.postID);
        if (!postID) return badRequest(res, 'Invalid ID');

        const { content } = req.body || {};
        const safeContent = sanitizeRichText(content);
        if (!hasRichTextText(safeContent)) {
            return badRequest(res, 'Comment content is required.');
        }

        const userID = req.user.id;

        const checkRows = await db
            .select({ id: posts.id })
            .from(posts)
            .where(eq(posts.id, postID))
            .limit(1);

        if (!checkRows.length) return notFound(res, "Post wasn't found!");

        const [insertedComment] = await db
            .insert(comments)
            .values({ postId: postID, content: safeContent, userId: userID })
            .$returningId();
        const rows = await db
            .select(commentFields)
            .from(comments)
            .leftJoin(users, eq(users.id, comments.userId))
            .where(eq(comments.id, insertedComment.id))
            .limit(1);

        const createdComment = rows[0];
        createdComment.content = sanitizeRichText(createdComment.content);
        createdComment.createdAt = createdComment.createdAt.toISOString();
        createdComment.updatedAt = createdComment.updatedAt.toISOString();

        return created(res, createdComment);
    } catch (err) {
        return internalServerError(res, err);
    }
}

export async function updateComment(req, res) {
    try {
        const postID = validateID(req.params.postID);
        const commentID = validateID(req.params.commentID);
        if (!postID || !commentID) return badRequest(res, 'Invalid ID');

        const { content } = req.body || {};
        const safeContent = sanitizeRichText(content);
        if (!hasRichTextText(safeContent)) {
            return badRequest(res, 'Comment content is required.');
        }

        const selectRows = await db
            .select()
            .from(comments)
            .where(eq(comments.id, commentID))
            .limit(1);

        if (!selectRows.length) return notFound(res, "Comment wasn't found!");

        const currentComment = selectRows[0];
        if (currentComment.postId !== postID)
            return badRequest(res, "Comment doesn't belong to the specified post!");

        const commentUserID = currentComment.userId != null ? currentComment.userId : undefined;
        if (commentUserID !== req.user.id)
            return forbidden(res, 'You can only edit your own comments.');

        await db.update(comments).set({ content: safeContent }).where(eq(comments.id, commentID));

        const updated = await db
            .select(commentFields)
            .from(comments)
            .leftJoin(users, eq(users.id, comments.userId))
            .where(eq(comments.id, commentID))
            .limit(1);

        const updatedComment = updated[0];
        updatedComment.content = sanitizeRichText(updatedComment.content);
        updatedComment.createdAt = updatedComment.createdAt.toISOString();
        updatedComment.updatedAt = updatedComment.updatedAt.toISOString();

        return ok(res, updatedComment);
    } catch (err) {
        return internalServerError(res, err);
    }
}

export async function deleteComment(req, res) {
    try {
        const postID = validateID(req.params.postID);
        const commentID = validateID(req.params.commentID);
        if (!postID || !commentID) return badRequest(res, 'Invalid ID');

        const checkResult = await db
            .select({ postId: comments.postId, userId: comments.userId })
            .from(comments)
            .where(eq(comments.id, commentID))
            .limit(1);

        if (!checkResult.length) return notFound(res, "Comment wasn't found!");

        const comment = checkResult[0];
        if (comment.postId !== postID)
            return badRequest(res, "Comment doesn't belong to the specified post!");

        const isOwner = comment.userId != null && comment.userId === req.user.id;
        const isAdmin = req.user.role === 'admin';
        if (!isOwner && !isAdmin) {
            return forbidden(
                res,
                'You can only delete your own comments. Administrators may delete any comment.'
            );
        }

        await db.delete(comments).where(eq(comments.id, commentID));

        return noContent(res);
    } catch (err) {
        return internalServerError(res, err);
    }
}
