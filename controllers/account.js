import db from '../config/db.js';
import { and, eq, sql } from 'drizzle-orm';
import { comments, users } from '../db/schema.js';
import bcrypt from 'bcryptjs';
import { clearAuthCookie, createAuthToken, setAuthCookie } from './auth.js';
import {
    ok,
    noContent,
    badRequest,
    conflict,
    unauthorized,
    notFound,
    internalServerError,
} from '../utils/httpResponses.js';
import {
    validateRequiredFields,
    validateMaxLength,
    validateEmail,
    validatePassword,
} from '../utils/fieldValidator.js';
import { normalizeActivityVisibility } from '../utils/profileActivity.js';

async function getUserData(userID) {
    const rows = await db
        .select({
            id: users.id,
            firstName: users.firstName,
            lastName: users.lastName,
            email: users.email,
            role: users.role,
            createdAt: users.createdAt,
            privacySettings: users.privacySettings,
        })
        .from(users)
        .where(eq(users.id, userID))
        .limit(1);

    if (!rows.length) return null;
    const user = rows[0];

    return {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        role: user.role,
        createdAt: user.createdAt,
        activityVisibility: normalizeActivityVisibility(user),
    };
}

async function getUsersData() {
    const rows = await db
        .select({
            id: users.id,
            firstName: users.firstName,
            lastName: users.lastName,
            email: users.email,
            role: users.role,
        })
        .from(users)
        .orderBy(users.id);

    const userList = rows.map((user) => ({
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        role: user.role,
    }));

    return userList;
}

export async function renderAccount(req, res) {
    try {
        const userID = req.user?.id;
        if (!userID) return res.redirect('/login');

        const profile = await getUserData(userID);
        if (!profile) return notFound(res, 'User not found');

        let users = [];
        const isAdmin = profile.role === 'admin';
        if (isAdmin) {
            users = await getUsersData();
        }

        res.render('account', {
            title: 'Account - Milten',
            script: '<script type="module" src="/scripts/account.js"></script>',
            isAuthenticated: true,
            isAdmin,
            user: req.user || null,
            profile,
            users,
        });
    } catch (err) {
        return internalServerError(res, err);
    }
}

export async function updateProfile(req, res) {
    try {
        const missingFields = validateRequiredFields(req.body || {}, [
            'firstName',
            'lastName',
            'email',
        ]);
        if (missingFields) return badRequest(res, missingFields);

        const firstName = req.body.firstName.trim();
        const lastName = req.body.lastName.trim();
        const email = req.body.email.trim();
        const lengthError = validateMaxLength(
            { firstName, lastName, email },
            { firstName: 150, lastName: 150, email: 100 }
        );
        if (lengthError) return badRequest(res, lengthError);
        const emailError = validateEmail(email);
        if (emailError) return badRequest(res, emailError);

        const existing = await db
            .select({ id: users.id })
            .from(users)
            .where(and(eq(users.email, email), sql`${users.id} <> ${req.user.id}`))
            .limit(1);
        if (existing.length) return conflict(res, 'Email already exists');

        await db.update(users).set({ firstName, lastName, email }).where(eq(users.id, req.user.id));

        const profile = await getUserData(req.user.id);
        if (!profile) return notFound(res, 'User not found');

        setAuthCookie(res, createAuthToken(profile));
        return ok(res, { user: profile });
    } catch (err) {
        return internalServerError(res, err);
    }
}

export async function updateActivityVisibility(req, res) {
    try {
        const visibility = req.body || {};
        const visibilityKeys = ['likes', 'comments', 'bookmarks'];
        const values = [visibility.likes, visibility.comments, visibility.bookmarks];
        if (
            Object.keys(visibility).some((key) => !visibilityKeys.includes(key)) ||
            values.some((value) => typeof value !== 'boolean')
        ) {
            return badRequest(res, 'All activity visibility values must be booleans.');
        }

        const existingUsers = await db
            .select({ id: users.id })
            .from(users)
            .where(eq(users.id, req.user.id))
            .limit(1);
        if (!existingUsers.length) return notFound(res, 'User not found');

        await db
            .update(users)
            .set({
                privacySettings: sql`JSON_SET(
                    ${users.privacySettings},
                    '$.show_likes', ${visibility.likes},
                    '$.show_comments', ${visibility.comments},
                    '$.show_bookmarks', ${visibility.bookmarks}
                )`,
            })
            .where(eq(users.id, req.user.id));

        const activityVisibility = normalizeActivityVisibility({
            privacySettings: {
                show_likes: visibility.likes,
                show_comments: visibility.comments,
                show_bookmarks: visibility.bookmarks,
            },
        });

        return ok(res, {
            activityVisibility,
        });
    } catch (err) {
        return internalServerError(res, err);
    }
}

export async function updatePassword(req, res) {
    try {
        const missingFields = validateRequiredFields(req.body || {}, [
            'previousPassword',
            'password',
        ]);
        if (missingFields) return badRequest(res, missingFields);

        const previousPassword = req.body.previousPassword.trim();
        const password = req.body.password.trim();
        const passwordError = validatePassword(password);
        if (passwordError) return badRequest(res, passwordError);

        const currentUsers = await db
            .select({ passwordHash: users.passwordHash })
            .from(users)
            .where(eq(users.id, req.user.id))
            .limit(1);
        if (!currentUsers.length) return notFound(res, 'User not found');

        const validPreviousPassword = await bcrypt.compare(
            previousPassword,
            currentUsers[0].passwordHash
        );
        if (!validPreviousPassword) return unauthorized(res, 'Previous password is incorrect');

        const passwordHash = await bcrypt.hash(password, 12);
        const updated = await db
            .update(users)
            .set({ passwordHash })
            .where(eq(users.id, req.user.id));
        if (!updated[0].affectedRows) return notFound(res, 'User not found');

        return noContent(res);
    } catch (err) {
        return internalServerError(res, err);
    }
}

export async function deleteAccount(req, res) {
    try {
        const missingFields = validateRequiredFields(req.body || {}, ['previousPassword']);
        if (missingFields) return badRequest(res, missingFields);

        const currentUsers = await db
            .select({ passwordHash: users.passwordHash })
            .from(users)
            .where(eq(users.id, req.user.id))
            .limit(1);
        if (!currentUsers.length) return notFound(res, 'User not found');

        const validPassword = await bcrypt.compare(
            req.body.previousPassword.trim(),
            currentUsers[0].passwordHash
        );
        if (!validPassword) return unauthorized(res, 'Password is incorrect');

        const deleted = await db.transaction(async (tx) => {
            await tx.update(comments).set({ userId: null }).where(eq(comments.userId, req.user.id));
            const result = await tx.delete(users).where(eq(users.id, req.user.id));
            return result[0].affectedRows > 0;
        });
        if (!deleted) return notFound(res, 'User not found');

        clearAuthCookie(res);
        return noContent(res);
    } catch (err) {
        return internalServerError(res, err);
    }
}
