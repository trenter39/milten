import mysql from 'mysql2/promise';
import { drizzle } from 'drizzle-orm/mysql2';
import { DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD } from './conf.js';
import * as schema from '../db/schema.js';

const pool = mysql.createPool({
    host: DB_HOST,
    port: Number(DB_PORT),
    database: DB_NAME,
    user: DB_USER,
    password: DB_PASSWORD,
});

// Shared Drizzle connection for application database operations
const db = drizzle(pool, { schema, mode: 'default' });

export default db;
