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

export async function queryLikesByUserWithPagination({
    userID,
    page = 1,
    pageSize = 10,
    sort = 'oldest',
} = {}) {
    page = Math.max(1, parseInt(page) || 1);
    pageSize = Math.max(1, parseInt(pageSize) || 10);
    const offset = (page - 1) * pageSize;
    const sortDirection = sort === 'newest' ? 'desc' : 'asc';

    const [likes] = await db.query(
        `
        select l.postID, p.title as postTitle, l.createdAt as issuedAt
        from likes l
        inner join posts p on p.id = l.postID
        where l.userID = ?
        order by l.createdAt ${sortDirection}, l.id ${sortDirection}
        limit ? offset ?
        `,
        [userID, pageSize, offset]
    );

    const [countResult] = await db.query(
        'select count(*) as total from likes where userID = ?',
        [userID]
    );
    const totalCount = countResult[0].total;

    return {
        likes,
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

        await db.query(
            `insert ignore into likes (postID, userID)
            values (?, ?)`,
            [postID, req.user.id]
        );

        return ok(res, { message: 'Post has been liked successfully' });
    } catch (err) {
        return internalServerError(res, err);
    }
}

export async function getLikeStatus(req, res) {
    try {
        const postID = await getValidatedPostID(req, res);
        if (!postID) return;

        const [rows] = await db.query(
            'select 1 from likes where postID = ? and userID = ?',
            [postID, req.user.id]
        );

        return ok(res, { liked: rows.length > 0 });
    } catch (err) {
        return internalServerError(res, err);
    }
}

export async function unlikePost(req, res) {
    try {
        const postID = await getValidatedPostID(req, res);
        if (!postID) return;

        await db.query('delete from likes where postID = ? and userID = ?', [
            postID,
            req.user.id,
        ]);

        return ok(res, { message: 'You removed your like from the post' });
    } catch (err) {
        return internalServerError(res, err);
    }
}
