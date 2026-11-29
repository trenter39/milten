import { sql } from 'drizzle-orm';
import {
    datetime,
    foreignKey,
    index,
    int,
    json,
    mysqlEnum,
    mysqlTable,
    text,
    uniqueIndex,
    varchar,
} from 'drizzle-orm/mysql-core';

const timestamps = () => ({
    createdAt: datetime('created_at', { mode: 'date' })
        .notNull()
        .default(sql`CURRENT_TIMESTAMP`),
    updatedAt: datetime('updated_at', { mode: 'date' })
        .notNull()
        .default(sql`CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`),
});

export const users = mysqlTable(
    'users',
    {
        id: int('id').autoincrement().primaryKey(),
        email: varchar('email', { length: 100 }).notNull(),
        passwordHash: varchar('password_hash', { length: 255 }).notNull(),
        ...timestamps(),
        firstName: varchar('first_name', { length: 150 }).notNull(),
        lastName: varchar('last_name', { length: 150 }).notNull(),
        role: mysqlEnum('role', ['user', 'admin']),
        privacySettings: json('privacy_settings')
            .notNull()
            .default(sql`(JSON_OBJECT('show_likes', 1, 'show_comments', 1, 'show_bookmarks', 1))`),
    },
    (table) => [uniqueIndex('username').on(table.email)]
);

export const posts = mysqlTable('posts', {
    id: int('id').autoincrement().primaryKey(),
    title: varchar('title', { length: 255 }),
    content: text('content'),
    category: varchar('category', { length: 100 }),
    ...timestamps(),
});

export const comments = mysqlTable(
    'comments',
    {
        id: int('id').autoincrement().primaryKey(),
        postId: int('post_id').notNull(),
        content: text('content').notNull(),
        ...timestamps(),
        userId: int('user_id'),
    },
    (table) => [
        index('post_id').on(table.postId),
        foreignKey({
            name: 'comments_ibfk_1',
            columns: [table.postId],
            foreignColumns: [posts.id],
        }).onDelete('cascade'),
    ]
);

export const likes = mysqlTable(
    'likes',
    {
        id: int('id').autoincrement().primaryKey(),
        postId: int('post_id').notNull(),
        userId: int('user_id').notNull(),
        createdAt: datetime('created_at', { mode: 'date' })
            .notNull()
            .default(sql`CURRENT_TIMESTAMP`),
    },
    (table) => [
        uniqueIndex('unique_user_like').on(table.userId, table.postId),
        foreignKey({
            name: 'fk_likes_post',
            columns: [table.postId],
            foreignColumns: [posts.id],
        }).onDelete('cascade'),
        foreignKey({
            name: 'fk_likes_user',
            columns: [table.userId],
            foreignColumns: [users.id],
        }).onDelete('cascade'),
    ]
);

export const bookmarks = mysqlTable(
    'bookmarks',
    {
        id: int('id').autoincrement().primaryKey(),
        postId: int('post_id').notNull(),
        userId: int('user_id').notNull(),
        createdAt: datetime('created_at', { mode: 'date' })
            .notNull()
            .default(sql`CURRENT_TIMESTAMP`),
    },
    (table) => [
        uniqueIndex('unique_user_bookmark').on(table.userId, table.postId),
        foreignKey({
            name: 'fk_bookmarks_post',
            columns: [table.postId],
            foreignColumns: [posts.id],
        }).onDelete('cascade'),
        foreignKey({
            name: 'fk_bookmarks_user',
            columns: [table.userId],
            foreignColumns: [users.id],
        }).onDelete('cascade'),
    ]
);
