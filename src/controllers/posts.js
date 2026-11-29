import db from '../config/db.js';
import { count, desc, eq, like, or } from 'drizzle-orm';
import { posts as postsTable } from '../db/schema.js';
import {
    validateID,
    ok,
    created,
    noContent,
    badRequest,
    notFound,
    internalServerError,
} from '../utils/httpResponses.js';
import { validateRequiredFields } from '../utils/fieldValidator.js';
import { hasRichTextText, sanitizeRichText } from '../utils/sanitizeRichText.js';

export async function fetchPost(id) {
    const result = await db.select().from(postsTable).where(eq(postsTable.id, id)).limit(1);
    if (!result.length) return null;
    result[0].content = sanitizeRichText(result[0].content);
    return result[0];
}

export async function fetchPosts({ mode = 'api' } = {}) {
    const result = await db
        .select()
        .from(postsTable)
        .orderBy(mode === 'frontend' ? desc(postsTable.createdAt) : postsTable.id);
    for (const post of result) {
        post.content = sanitizeRichText(post.content);
    }
    return result;
}

export async function getPost(req, res) {
    try {
        const id = validateID(req.params.postID);
        if (!id) return badRequest(res, 'Invalid ID');

        const post = await fetchPost(id);
        if (!post) return notFound(res, "Post wasn't found!");

        return ok(res, post);
    } catch (err) {
        internalServerError(res, err);
    }
}

export async function getPosts(req, res) {
    try {
        const posts = await fetchPosts();
        return ok(res, posts);
    } catch (err) {
        internalServerError(res, err);
    }
}

export async function getPostsTerm(req, res) {
    try {
        const searchTerm = req.query.term || req.query.q || null;
        const page = req.query.page || 1;

        const result = await queryPostsWithSearchAndPagination({
            term: searchTerm,
            page,
        });

        return ok(res, {
            posts: result.posts,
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

export async function createPost(req, res) {
    try {
        const missingFields = validateRequiredFields(req.body || {}, [
            'title',
            'content',
            'category',
        ]);

        if (missingFields) return badRequest(res, missingFields);

        const { title, category } = req.body;
        const content = sanitizeRichText(req.body.content);

        if (!hasRichTextText(content)) return badRequest(res, 'Content cannot be empty');

        const [insertedPost] = await db
            .insert(postsTable)
            .values({ title, content, category })
            .$returningId();
        const rows = await db
            .select()
            .from(postsTable)
            .where(eq(postsTable.id, insertedPost.id))
            .limit(1);

        const createdPost = rows[0];
        createdPost.createdAt = createdPost.createdAt.toISOString();
        createdPost.updatedAt = createdPost.updatedAt.toISOString();

        return created(res, createdPost);
    } catch (err) {
        return internalServerError(res, err);
    }
}

export async function updatePost(req, res) {
    try {
        const id = validateID(req.params.postID);
        if (!id) return badRequest(res, 'Invalid ID');

        const missingFields = validateRequiredFields(req.body || {}, [
            'title',
            'content',
            'category',
        ]);

        if (missingFields) return badRequest(res, missingFields);

        let { title, category } = req.body;
        const content = sanitizeRichText(req.body.content);

        if (!hasRichTextText(content)) return badRequest(res, 'Content cannot be empty');

        const rows = await db.select().from(postsTable).where(eq(postsTable.id, id)).limit(1);
        if (!rows.length) return notFound(res, 'Post not found!');

        await db.update(postsTable).set({ title, content, category }).where(eq(postsTable.id, id));

        const updated = await db.select().from(postsTable).where(eq(postsTable.id, id)).limit(1);

        const updatedPost = updated[0];
        updatedPost.createdAt = updatedPost.createdAt.toISOString();
        updatedPost.updatedAt = updatedPost.updatedAt.toISOString();

        return ok(res, updatedPost);
    } catch (err) {
        return internalServerError(res, err);
    }
}

export async function deletePost(req, res) {
    try {
        const id = validateID(req.params.postID);
        if (!id) return badRequest(res, 'Invalid ID');

        const rows = await db
            .select({ id: postsTable.id })
            .from(postsTable)
            .where(eq(postsTable.id, id));
        if (!rows.length) return notFound(res, "Post wasn't found!");

        await db.delete(postsTable).where(eq(postsTable.id, id));

        return noContent(res);
    } catch (err) {
        return internalServerError(res, err);
    }
}

export async function queryPostsWithSearchAndPagination({
    term = null,
    page = 1,
    pageSize = 10,
} = {}) {
    page = Math.max(1, parseInt(page) || 1);
    pageSize = Math.max(1, parseInt(pageSize) || 10);
    const offset = (page - 1) * pageSize;

    let whereClause;
    if (term && term.trim().length > 0) {
        const searchTerm = term.trim().substring(0, 255);
        const likeTerm = `%${searchTerm}%`;
        whereClause = or(
            like(postsTable.title, likeTerm),
            like(postsTable.content, likeTerm),
            like(postsTable.category, likeTerm)
        );
    }

    const postsQuery = db
        .select()
        .from(postsTable)
        .orderBy(desc(postsTable.createdAt))
        .limit(pageSize)
        .offset(offset);
    const countQuery = db.select({ total: count() }).from(postsTable);
    const [posts, countResult] = await Promise.all([
        whereClause ? postsQuery.where(whereClause) : postsQuery,
        whereClause ? countQuery.where(whereClause) : countQuery,
    ]);
    const totalCount = Number(countResult[0].total);
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

    return {
        posts,
        totalCount,
        page,
        pageSize,
        totalPages,
    };
}
