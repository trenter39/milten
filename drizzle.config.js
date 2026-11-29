import { defineConfig } from 'drizzle-kit';
import { DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD } from './src/config/conf.js';

export default defineConfig({
    schema: './src/db/schema.js',
    out: './drizzle',
    dialect: 'mysql',
    dbCredentials: {
        host: DB_HOST,
        port: Number(DB_PORT),
        user: DB_USER,
        password: DB_PASSWORD,
        database: DB_NAME,
    },
});
