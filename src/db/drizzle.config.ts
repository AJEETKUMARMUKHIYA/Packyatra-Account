import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config();

const sqlHost = process.env['SQL_HOST'] || 'localhost';
const sqlDbName = process.env['SQL_DB_NAME'] || 'packyatra';
const user = process.env['SQL_ADMIN_USER'] || 'postgres';
const password = process.env['SQL_ADMIN_PASSWORD'] || 'postgres';

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: {
    host: sqlHost,
    user,
    password,
    database: sqlDbName,
    ssl: false,
  },
  verbose: true,
});
