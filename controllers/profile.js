import db from '../config/db.js';
import { queryCommentsByUserWithPagination } from './comments.js';
import { ok, badRequest, notFound, internalServerError } from '../utils/httpResponses.js';
import { richTextToPlainText } from '../utils/sanitizeRichText.js';
import { canViewProfileActivity, normalizeActivityVisibility } from '../utils/profileActivity.js';

function parseProfileID(value) {
    if (!/^\d+$/.test(String(value))) return null;

    const userID = Number(value);
    return Number.isSafeInteger(userID) && userID > 0 ? userID : null;
}

async function getPublicProfile(userID) {
    const [rows] = await db.query(
        `select id, first_name, last_name, email, createdAt,
            privacy_settings
        from users
        where id = ? limit 1`,
        [userID]
    );

    if (!rows.length) return null;
    const user = rows[0];

    return {
        id: user.id,
        firstName: user.first_name,
        lastName: user.last_name,
        email: user.email,
        createdAt: user.createdAt,
        activityVisibility: normalizeActivityVisibility(user),
    };
}

async function getProfilePageData(userID, req, sort) {
    const profile = await getPublicProfile(userID);
    if (!profile) return null;

    const isOwner = String(req.user?.id) === String(userID);
    const commentsVisible = canViewProfileActivity(profile.activityVisibility, 'comments', isOwner);
    const commentsResult = commentsVisible
        ? await queryCommentsByUserWithPagination({
              userID,
              page: req.query.comments_page,
              pageSize: req.query.pageSize,
              sort,
          })
        : {
              comments: [],
              totalCount: 0,
              page: 1,
              pageSize: 10,
              totalPages: 1,
          };

    const comments = commentsResult.comments.map((comment) => ({
        ...comment,
        preview: richTextToPlainText(comment.content).slice(0, 150),
    }));

    return { profile, comments, pagination: commentsResult };
}

export async function getProfile(req, res) {
    try {
        const userID = parseProfileID(req.params.userID);
        if (!userID) return badRequest(res, 'Invalid user ID');

        const profileData = await getProfilePageData(userID, req, req.query.sort);
        if (!profileData) return notFound(res, 'User not found');

        return ok(res, {
            profile: profileData.profile,
            comments: profileData.comments,
            pagination: {
                page: profileData.pagination.page,
                pageSize: profileData.pagination.pageSize,
                totalCount: profileData.pagination.totalCount,
                totalPages: profileData.pagination.totalPages,
            },
        });
    } catch (err) {
        return internalServerError(res, err);
    }
}

export async function renderProfile(req, res) {
    try {
        const userID = parseProfileID(req.params.userID);
        if (!userID) return res.status(400).send('Invalid user ID');

        const profile = await getPublicProfile(userID);
        if (!profile) return res.status(404).send('User not found');

        const isAuthenticated = !!req.user;
        const isAdmin = req.user?.role === 'admin';

        return res.render('profile', {
            title: `${profile.firstName} ${profile.lastName} - Profile - Milten`,
            isAuthenticated,
            isAdmin,
            script: '<script type="module" src="/scripts/profileActivity.js"></script>',
            user: req.user || null,
            profile,
        });
    } catch (err) {
        console.error(err);
        return res.status(500).send('Error loading profile!');
    }
}
