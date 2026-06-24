/**
 * One-time migration: paint_jobs.json → mechanic_db.work_orders
 * Run once: npx tsx migrate.ts
 */
import mysql from "mysql2/promise";
import fs from "fs";
import path from "path";
import { config as dotenvConfig } from "dotenv";

dotenvConfig();

const pool = mysql.createPool({
  host:     process.env.DB_HOST || "localhost",
  user:     process.env.DB_USER || "root",
  password: process.env.DB_PASS || "",
  database: process.env.DB_NAME || "mechanic_db",
});

const DATA_FILE = path.join(process.cwd(), "paint_jobs.json");

function toMysqlDatetime(iso: string | undefined): string | null {
  if (!iso) return null;
  return iso.replace("T", " ").replace(/\.\d+Z$/, "").replace("Z", "");
}

async function migrate() {
  if (!fs.existsSync(DATA_FILE)) {
    console.log("paint_jobs.json not found, nothing to migrate.");
    process.exit(0);
  }

  const jobs: any[] = JSON.parse(fs.readFileSync(DATA_FILE, "utf-8"));
  console.log(`Migrating ${jobs.length} records...`);

  // Check if already migrated (avoid duplicates)
  const [[{ count }]]: any = await pool.query("SELECT COUNT(*) AS count FROM work_orders");
  if (count > 0) {
    console.log(`work_orders already has ${count} rows. Skipping migration to avoid duplicates.`);
    console.log("Delete all rows from work_orders first if you want to re-migrate.");
    process.exit(0);
  }

  let inserted = 0;
  for (const job of jobs) {
    const vehicleId  = parseInt(job.carId) || 0;
    const vSnap      = job.carName || "";
    const complaint  = job.description || "";
    const status     = job.status || "QUEUED";
    const isPriority = job.priority ? 1 : 0;
    const reason     = job.priorityReason || null;
    const mechanic   = job.assignedMechanic || job.assignedPainter || null;
    const notes      = job.notes || null;
    const requestDate   = toMysqlDatetime(job.requestDate);
    const acceptedDate  = toMysqlDatetime(job.acceptedDate);
    const startTime     = toMysqlDatetime(job.startTime);
    const endTime       = toMysqlDatetime(job.endTime);
    const completedDate = toMysqlDatetime(job.completedDate);
    const durationSecs  = job.durationSeconds || null;
    const image         = job.image || null;
    const brand         = job.brand || null;
    const model         = job.model || null;
    const plateNo       = job.plateNo || null;

    // Build a richer vehicle_snapshot
    const parts = [brand, vSnap, model, plateNo ? `(${plateNo})` : null].filter(Boolean);
    const snapshot = parts.join(" ") || vSnap;

    await pool.execute(
      `INSERT INTO work_orders
         (customer_id, vehicle_snapshot, customer_snapshot,
          complaint, repair_type, status, is_priority, priority_reason,
          assigned_mechanic_name, repair_notes,
          request_date, accepted_date, start_time, end_time, completed_date, duration_seconds)
       VALUES (1, ?, '', ?, 'corrective_repair', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        snapshot, complaint,
        status, isPriority, reason,
        mechanic, notes,
        requestDate, acceptedDate, startTime, endTime, completedDate, durationSecs,
      ]
    );
    inserted++;
  }

  console.log(`✓ Migrated ${inserted} records into mechanic_db.work_orders`);
  await pool.end();
}

migrate().catch(err => {
  console.error("Migration failed:", err.message);
  process.exit(1);
});
