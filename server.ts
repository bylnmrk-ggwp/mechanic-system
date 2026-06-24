import express from "express";
import { createServer as createViteServer } from "vite";
import mysql from "mysql2/promise";
import { networkInterfaces } from "os";

// ── DB pool ──────────────────────────────────────────────────────────────────
const pool = mysql.createPool({
  host:     process.env.DB_HOST || "localhost",
  user:     process.env.DB_USER || "root",
  password: process.env.DB_PASS || "",
  database: process.env.DB_NAME || "mechanic_db",
  waitForConnections: true,
  connectionLimit: 10,
  timezone: '+08:00', // Philippine Time
});

// ── helpers ──────────────────────────────────────────────────────────────────
function formatDuration(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return `${h}h ${m}m ${s}s`;
}

async function logHistory(
  workOrderId: number,
  action: string,
  oldStatus: string | null,
  newStatus: string | null,
  details: string,
  changedBy = "System"
) {
  await pool.execute(
    `INSERT INTO work_order_history (work_order_id, action, old_status, new_status, details, changed_by)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [workOrderId, action, oldStatus, newStatus, details, changedBy]
  );
}

// ── normalize DB row → frontend WorkOrder shape ───────────────────────────────
function normalizeJob(row: any) {
  return {
    ...row,
    id:               String(row.id),
    carId:            String(row.vehicle_id || ""),
    carName:          row.vehicle_snapshot || "",
    brand:            row.brand_snapshot || "",
    model:            row.model_snapshot || "",
    plateNo:          row.plate_snapshot || "",
    image:            row.car_image || "",
    arrivalDate:      row.arrival_snapshot || "",
    description:      row.complaint || "",
    priority:         Boolean(row.is_priority),
    priorityReason:   row.priority_reason || "",
    assignedMechanic: row.assigned_mechanic_name || "",
    notes:            row.repair_notes || "",
    requestDate:      row.request_date,
    acceptedDate:     row.accepted_date,
    startTime:        row.start_time,
    endTime:          row.end_time,
    completedDate:    row.completed_date,
    durationSeconds:  row.duration_seconds || 0,
    duration:         row.duration_seconds ? formatDuration(row.duration_seconds) : undefined,
  };
}

// ── server ───────────────────────────────────────────────────────────────────
async function startServer() {
  const app = express();
  const PORT = parseInt(process.env.PORT || "3000", 10);
  app.use(express.json());

  // ── WORK ORDERS ────────────────────────────────────────────────────────────

  // GET /api/jobs
  app.get("/api/jobs", async (_req, res) => {
    try {
      const [rows] = await pool.query(
        `SELECT * FROM work_orders ORDER BY is_priority DESC, request_date ASC`
      );
      res.json((rows as any[]).map(normalizeJob));
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // POST /api/jobs
  app.post("/api/jobs", async (req, res) => {
    try {
      const b = req.body;
      const [result]: any = await pool.execute(
        `INSERT INTO work_orders
           (vehicle_id, vehicle_snapshot, complaint, repair_type, status, is_priority,
            request_date, car_image, brand_snapshot, model_snapshot, plate_snapshot, arrival_snapshot)
         VALUES (?, ?, ?, ?, 'QUEUED', FALSE, NOW(), ?, ?, ?, ?, ?)`,
        [
          b.carId        || "",
          b.carName      || "",
          b.description  || b.complaint || "",
          b.repairType   || "corrective_repair",
          b.image        || null,
          b.brand        || null,
          b.model        || null,
          b.plateNo      || null,
          b.arrivalDate  || null,
        ]
      );
      const id = result.insertId;
      await logHistory(id, "created", null, "QUEUED", `Work order created: ${b.description || b.complaint}`);
      const [[job]]: any = await pool.query(`SELECT * FROM work_orders WHERE id = ?`, [id]);
      res.json(normalizeJob(job));
    } catch (err: any) {
      console.error("POST /api/jobs error:", err.message);
      res.status(500).json({ error: err.message });
    }
  });

  // PUT /api/jobs/:id
  app.put("/api/jobs/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const [[existing]]: any = await pool.query(`SELECT * FROM work_orders WHERE id = ?`, [id]);
      if (!existing) return res.status(404).json({ error: "Job not found" });

      const b = req.body;
      const oldStatus = existing.status;

      const map: Record<string, string> = {
        status:                "status",
        is_priority:           "is_priority",
        priority:              "is_priority",
        priority_reason:       "priority_reason",
        priorityReason:        "priority_reason",
        assigned_mechanic_id:  "assigned_mechanic_id",
        assignedMechanic:      "assigned_mechanic_name",
        assigned_mechanic_name:"assigned_mechanic_name",
        complaint:             "complaint",
        description:           "complaint",
        diagnosis:             "diagnosis",
        repair_notes:          "repair_notes",
        notes:                 "repair_notes",
        internal_notes:        "internal_notes",
        accepted_date:         "accepted_date",
        acceptedDate:          "accepted_date",
        start_time:            "start_time",
        startTime:             "start_time",
        end_time:              "end_time",
        endTime:               "end_time",
        completed_date:        "completed_date",
        completedDate:         "completed_date",
        duration_seconds:      "duration_seconds",
        durationSeconds:       "duration_seconds",
        labor_total:           "labor_total",
        parts_total:           "parts_total",
        discount:              "discount",
        grand_total:           "grand_total",
        payment_status:        "payment_status",
      };

      const fields: string[] = [];
      const values: any[] = [];
      for (const [key, col] of Object.entries(map)) {
        if (b[key] !== undefined) {
          fields.push(`${col} = ?`);
          values.push(b[key]);
        }
      }

      if (fields.length) {
        values.push(id);
        await pool.execute(`UPDATE work_orders SET ${fields.join(", ")} WHERE id = ?`, values);
      }

      if (b.status && b.status !== oldStatus) {
        await logHistory(id, "status_changed", oldStatus, b.status,
          `Status changed from ${oldStatus} to ${b.status}`);
      }

      const [[updated]]: any = await pool.query(`SELECT * FROM work_orders WHERE id = ?`, [id]);
      res.json(normalizeJob(updated));
    } catch (err: any) {
      console.error("PUT /api/jobs/:id error:", err.message);
      res.status(500).json({ error: err.message });
    }
  });

  // ── MECHANICS ──────────────────────────────────────────────────────────────

  app.get("/api/mechanics", async (_req, res) => {
    try {
      const [rows] = await pool.query(
        `SELECT * FROM mechanics WHERE status = 'active' ORDER BY name ASC`
      );
      res.json(rows);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post("/api/mechanics", async (req, res) => {
    try {
      const { name, phone, email, specialization, labor_rate } = req.body;
      const [result]: any = await pool.execute(
        `INSERT INTO mechanics (name, phone, email, specialization, labor_rate) VALUES (?, ?, ?, ?, ?)`,
        [name, phone || null, email || null, specialization || null, labor_rate || 0]
      );
      const [[row]]: any = await pool.query(`SELECT * FROM mechanics WHERE id = ?`, [result.insertId]);
      res.json(row);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── PARTS INVENTORY ────────────────────────────────────────────────────────

  app.get("/api/parts", async (_req, res) => {
    try {
      const [rows] = await pool.query(
        `SELECT * FROM parts_inventory WHERE status = 'active' ORDER BY category, name`
      );
      res.json(rows);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post("/api/parts", async (req, res) => {
    try {
      const b = req.body;
      const [result]: any = await pool.execute(
        `INSERT INTO parts_inventory (part_number, name, category, brand, unit, cost_price, selling_price, stock_qty, min_stock, location)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [b.part_number || null, b.name, b.category || null, b.brand || null,
         b.unit || "pcs", b.cost_price || 0, b.selling_price || 0,
         b.stock_qty || 0, b.min_stock || 5, b.location || null]
      );
      const [[row]]: any = await pool.query(`SELECT * FROM parts_inventory WHERE id = ?`, [result.insertId]);
      res.json(row);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── WORK ORDER PARTS & LABOR ───────────────────────────────────────────────

  app.get("/api/jobs/:id/parts", async (req, res) => {
    try {
      const [rows] = await pool.query(
        `SELECT * FROM work_order_parts WHERE work_order_id = ?`, [req.params.id]
      );
      res.json(rows);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post("/api/jobs/:id/parts", async (req, res) => {
    try {
      const workOrderId = parseInt(req.params.id);
      const { part_id, part_name, part_number, quantity, unit_price } = req.body;
      await pool.execute(
        `INSERT INTO work_order_parts (work_order_id, part_id, part_name, part_number, quantity, unit_price)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [workOrderId, part_id || null, part_name, part_number || null, quantity || 1, unit_price || 0]
      );
      if (part_id) {
        await pool.execute(
          `UPDATE parts_inventory SET stock_qty = stock_qty - ? WHERE id = ?`,
          [quantity || 1, part_id]
        );
      }
      await recalcTotals(workOrderId);
      const [rows] = await pool.query(`SELECT * FROM work_order_parts WHERE work_order_id = ?`, [workOrderId]);
      res.json(rows);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get("/api/jobs/:id/labor", async (req, res) => {
    try {
      const [rows] = await pool.query(
        `SELECT * FROM work_order_labor WHERE work_order_id = ?`, [req.params.id]
      );
      res.json(rows);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post("/api/jobs/:id/labor", async (req, res) => {
    try {
      const workOrderId = parseInt(req.params.id);
      const { mechanic_id, description, hours, rate_per_hour } = req.body;
      await pool.execute(
        `INSERT INTO work_order_labor (work_order_id, mechanic_id, description, hours, rate_per_hour)
         VALUES (?, ?, ?, ?, ?)`,
        [workOrderId, mechanic_id || null, description, hours || 1, rate_per_hour || 0]
      );
      await recalcTotals(workOrderId);
      const [rows] = await pool.query(`SELECT * FROM work_order_labor WHERE work_order_id = ?`, [workOrderId]);
      res.json(rows);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── PAYMENTS ───────────────────────────────────────────────────────────────

  app.get("/api/jobs/:id/payments", async (req, res) => {
    try {
      const [rows] = await pool.query(
        `SELECT * FROM payments WHERE work_order_id = ? ORDER BY payment_date DESC`, [req.params.id]
      );
      res.json(rows);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post("/api/jobs/:id/payments", async (req, res) => {
    try {
      const workOrderId = parseInt(req.params.id);
      const { amount, method, reference_no, received_by, notes } = req.body;
      await pool.execute(
        `INSERT INTO payments (work_order_id, amount, method, reference_no, received_by, notes)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [workOrderId, amount, method || "cash", reference_no || null, received_by || null, notes || null]
      );
      const [[wo]]: any = await pool.query(`SELECT grand_total FROM work_orders WHERE id = ?`, [workOrderId]);
      const [[paid]]: any = await pool.query(
        `SELECT COALESCE(SUM(amount),0) AS total FROM payments WHERE work_order_id = ?`, [workOrderId]
      );
      const paymentStatus =
        paid.total >= wo.grand_total ? "paid" :
        paid.total > 0 ? "partial" : "unpaid";
      await pool.execute(`UPDATE work_orders SET payment_status = ? WHERE id = ?`, [paymentStatus, workOrderId]);
      res.json({ success: true, payment_status: paymentStatus });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── HISTORY ────────────────────────────────────────────────────────────────

  app.get("/api/jobs/:id/history", async (req, res) => {
    try {
      const [rows] = await pool.query(
        `SELECT * FROM work_order_history WHERE work_order_id = ? ORDER BY created_at DESC`,
        [req.params.id]
      );
      res.json(rows);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── STATS ──────────────────────────────────────────────────────────────────

  app.get("/api/stats", async (_req, res) => {
    try {
      const [[counts]]: any = await pool.query(`
        SELECT
          SUM(status IN ('QUEUED','PRIORITY'))  AS queued,
          SUM(status = 'ONGOING')               AS ongoing,
          SUM(status = 'COMPLETED')             AS completed,
          SUM(status = 'PRIORITY')              AS priority,
          SUM(status = 'CANCELLED')             AS cancelled,
          SUM(status = 'WAITING_PARTS')         AS waiting_parts,
          MIN(CASE WHEN status='COMPLETED' THEN duration_seconds END) AS fastest_seconds
        FROM work_orders
      `);
      res.json(counts);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── CARS (external mcars API) ──────────────────────────────────────────────
  app.get("/api/cars", async (_req, res) => {
    try {
      const response = await fetch(
        "https://admin.mcars.ph/api/inventory/get_car_data.php?token=016d689828ce07817c2ec4bd72396a9b"
      );
      const data: any = await response.json();
      const carsArray = Array.isArray(data) ? data : data.data || data.cars || [];
      const cars = carsArray.map((car: any) => ({
        id:           car.id || car.unit_id,
        name:         car.name || "",
        model:        car.body || car.model || "",
        year:         car.model || car.year || "",
        arrivalDate:  car.arrived_date || car.created_at || new Date().toISOString().split("T")[0],
        image:        car.image || "",
        brand:        car.brand || "",
        color:        car.color || "",
        price:        car.unit_price || car.price || "",
        status:       car.status || "available",
        variant:      car.variant || "",
        transmission: car.transmission || "",
        bodyType:     car.body || car.body_type || "sedan",
        term:         car.term || "",
        plateNo:      car.plate_no || "",
      }));
      res.json(cars);
    } catch {
      res.json([]);
    }
  });

  // ── Vite / static ──────────────────────────────────────────────────────────
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const { default: path } = await import("path");
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => res.sendFile(path.join(distPath, "index.html")));
  }

  app.listen(PORT, "0.0.0.0", () => {
    const nets = networkInterfaces();
    let networkIp = "";
    for (const iface of Object.values(nets) as any[]) {
      for (const addr of iface) {
        if (addr.family === "IPv4" && !addr.internal) {
          networkIp = addr.address;
          break;
        }
      }
      if (networkIp) break;
    }
    console.log(`  Local:   http://localhost:${PORT}`);
    if (networkIp) console.log(`  Network: http://${networkIp}:${PORT}`);
  });
}

// ── recalc totals ─────────────────────────────────────────────────────────────
async function recalcTotals(workOrderId: number) {
  const [[labor]]: any = await pool.query(
    `SELECT COALESCE(SUM(hours * rate_per_hour), 0) AS total FROM work_order_labor WHERE work_order_id = ?`,
    [workOrderId]
  );
  const [[parts]]: any = await pool.query(
    `SELECT COALESCE(SUM(quantity * unit_price), 0) AS total FROM work_order_parts WHERE work_order_id = ?`,
    [workOrderId]
  );
  const [[wo]]: any = await pool.query(`SELECT discount FROM work_orders WHERE id = ?`, [workOrderId]);
  const grand = labor.total + parts.total - (wo?.discount || 0);
  await pool.execute(
    `UPDATE work_orders SET labor_total = ?, parts_total = ?, grand_total = ? WHERE id = ?`,
    [labor.total, parts.total, grand, workOrderId]
  );
}

startServer();
