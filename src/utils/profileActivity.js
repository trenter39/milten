import db from '../config/db.js';
import { eq } from 'drizzle-orm';
import { users } from '../db/schema.js';

export function normalizeActivityVisibility(row) {
    let privacySettings = row.privacySettings ?? row.privacy_settings;
    if (typeof privacySettings === 'string') {
        privacySettings = JSON.parse(privacySettings);
    }

    if (!privacySettings || typeof privacySettings !== 'object' || Array.isArray(privacySettings)) {
        throw new TypeError('User privacy_settings must be a JSON object.');
    }

    const keys = ['show_likes', 'show_comments', 'show_bookmarks'];
    const values = keys.map((key) => privacySettings[key]);
    if (values.some((value) => ![true, false, 1, 0].includes(value))) {
        throw new TypeError('User privacy_settings is missing a valid activity preference.');
    }

    const [likes, comments, bookmarks] = values.map(Boolean);
    return {
        activity: likes && comments && bookmarks,
        likes,
        comments,
        bookmarks,
    };
}

export async function getActivityVisibility(userID) {
    const rows = await db
        .select({ privacySettings: users.privacySettings })
        .from(users)
        .where(eq(users.id, userID))
        .limit(1);

    return rows.length ? normalizeActivityVisibility(rows[0]) : null;
}

export function canViewProfileActivity(visibility, activity, isOwner) {
    return isOwner || visibility[activity];
}
