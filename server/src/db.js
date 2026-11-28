import mysql from 'mysql2/promise';
import { config } from './config.js';

export const pool = mysql.createPool({
  ...config.db,
  waitForConnections: true,
  queueLimit: 0,
  timezone: 'Z',
  dateStrings: true,
  charset: 'utf8mb4',
});

// Ensure MySQL evaluates CURRENT_TIMESTAMP / NOW in UTC on every pooled connection.
pool.pool.on('connection', (connection) => {
  connection.query("SET time_zone = '+00:00'");
});

export async function query(sql, params = []) {
  const [rows] = await pool.execute(sql, params);
  return rows;
}

export async function one(sql, params = []) {
  const rows = await query(sql, params);
  return rows[0] || null;
}

export async function closePool() {
  await pool.end();
}
