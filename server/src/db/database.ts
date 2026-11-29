import sqlite3 from 'sqlite3';
import { open, Database } from 'sqlite';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';

dotenv.config();

let dbInstance: Database | null = null;

export async function getDb(): Promise<Database> {
  if (dbInstance) {
    return dbInstance;
  }

  const dbPath = process.env.DB_PATH || path.resolve(__dirname, '../../jutarghor.db');
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  dbInstance = await open({
    filename: dbPath,
    driver: sqlite3.Database,
  });

  // Enable foreign keys
  await dbInstance.run('PRAGMA foreign_keys = ON;');

  // Run schema migrations
  let schemaPath = path.resolve(__dirname, './schema.sql');
  if (!fs.existsSync(schemaPath)) schemaPath = path.resolve(__dirname, '../../src/db/schema.sql');
  if (!fs.existsSync(schemaPath)) schemaPath = path.resolve(process.cwd(), 'src/db/schema.sql');
  if (!fs.existsSync(schemaPath)) schemaPath = path.resolve(process.cwd(), 'server/src/db/schema.sql');

  if (fs.existsSync(schemaPath)) {
    const schemaSql = fs.readFileSync(schemaPath, 'utf8');
    await dbInstance.exec(schemaSql);
  }

  // Auto-seed default data and admin if database is newly initialized
  try {
    const userCount = await dbInstance.get('SELECT COUNT(*) as count FROM users');
    if (!userCount || userCount.count === 0) {
      const { seed } = await import('./seed');
      await seed();
    }
  } catch (seedErr) {
    console.warn('Initial seed verification notice:', seedErr);
  }

  return dbInstance;
}

export async function closeDb(): Promise<void> {
  if (dbInstance) {
    await dbInstance.close();
    dbInstance = null;
  }
}
