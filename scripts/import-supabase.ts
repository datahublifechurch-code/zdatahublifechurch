/**
 * Supabase import pipeline.
 *
 * Mirrors the local SQLite importer but writes to Supabase:
 *   - Members → Postgres tables (via admin client)
 *   - Photos + QRs → Supabase Storage bucket
 *
 * Run with:  USE_SUPABASE=true npx tsx scripts/import-supabase.ts
 *
 * Requires the schema (supabase/schema.sql) to be applied first.
 */

import { config } from "dotenv";
config({ path: ".env.local" }); // load production creds before reading process.env
import { parse } from "csv-parse";
import { createReadStream, existsSync, readdirSync, readFileSync } from "node:fs";
import { join, basename, extname } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { PNG } from "pngjs";
import jsQR from "jsqr";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const DATA_DIR = process.env.CHURCH_DATA_DIR || "C:/Users/BELOVED/Downloads/DataHub Files";
const CSV = `${DATA_DIR}/DataHub-Members-Profile (1).csv`;
const PHOTOS_SRC = `${DATA_DIR}/DataHub Members Photos/DataHub Members Photos`;
const QR_SRC = `${DATA_DIR}/DataHub Members QR Code/DataHub Members QR Code`;
const BUCKET = "media";

const supabase = createClient(URL, SERVICE, { auth: { persistSession: false } });

// ---------- retry wrapper for flaky connections ----------
/**
 * Retry a Supabase operation with exponential backoff. The project API can be
 * briefly unavailable during provisioning or under load; this makes the import
 * resilient instead of aborting on the first transient `fetch failed`.
 */
async function withRetry<T>(label: string, fn: () => Promise<T>, attempts = 6): Promise<T> {
  let lastErr: unknown;
  for (let i = 1; i <= attempts; i++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      const msg = e instanceof Error ? e.message : String(e);
      const wait = Math.min(1500 * i, 8000);
      if (i < attempts) {
        process.stdout.write(`  [retry ${i}/${attempts - 1}] ${label} failed (${msg.slice(0, 60)}); waiting ${wait}ms…\r`);
        await new Promise((r) => setTimeout(r, wait));
      }
    }
  }
  throw lastErr;
}

// ---------- helpers (same as local importer) ----------
const nameKey = (n: string) =>
  n.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, "").replace(/\s+/g, " ").trim();

const clean = (s: string | undefined) => (s || "").replace(/\s+/g, " ").trim();

const parseDate = (raw: string | undefined): string | null => {
  if (!raw) return null;
  const m = raw.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return `${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
  const iso = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  return iso ? `${iso[1]}-${iso[2]}-${iso[3]}` : null;
};

const cleanPhone = (raw: string | undefined): string | null => {
  if (!raw) return null;
  const s = String(raw).trim();
  if (/e/i.test(s)) { const n = Number(s); if (!Number.isNaN(n)) return String(BigInt(Math.round(n))); }
  return s.replace(/[^\d+\s()-]/g, "").trim() || null;
};

const decodeQr = (path: string): string | null => {
  try {
    const png = PNG.sync.read(readFileSync(path));
    return jsQR(Uint8ClampedArray.from(png.data), png.width, png.height)?.data ?? null;
  } catch { return null; }
};

const indexImages = (dir: string) => {
  const map = new Map<string, string>();
  if (!existsSync(dir)) return map;
  for (const f of readdirSync(dir)) {
    if (!/\.jpe?g|png|webp|gif$/i.test(f)) continue;
    map.set(nameKey(basename(f, extname(f)).replace(/[_]+/g, " ")), join(dir, f));
  }
  return map;
};

// ---------- main ----------
async function main() {
  console.log("→ Connecting to Supabase:", URL);

  // Ensure bucket exists.
  console.log("→ Ensuring storage bucket...");
  await withRetry("list buckets", async () => {
    const { data: buckets } = await supabase.storage.listBuckets();
    if (!buckets?.find((b) => b.name === BUCKET)) {
      const { error } = await supabase.storage.createBucket(BUCKET, { public: true });
      if (error && !error.message.includes("already")) throw error;
      console.log("  Created 'media' bucket (public).");
    }
  });

  // Wipe existing data (idempotent re-run). Wrapped in retry.
  console.log("→ Clearing existing data...");
  const wipe = async (table: string) => {
    await withRetry(`clear ${table}`, async () => {
      await supabase.from(table).delete().neq("id", "00000000-0000-0000-0000-000000000000");
    });
  };
  // member_ministries has a composite key; clear by member_id neq sentinel.
  await withRetry("clear member_ministries", async () => {
    await supabase.from("member_ministries").delete().neq("member_id", "00000000-0000-0000-0000-000000000000");
  });
  for (const t of ["attendance_logs", "attendance_summaries", "events", "services", "members", "network_leaders", "ministries", "churches", "cities", "provinces", "countries", "users", "roles"]) {
    await wipe(t);
  }

  // Parse CSV.
  console.log("→ Parsing CSV...");
  const records = await new Promise<Record<string, string>[]>((resolve, reject) => {
    const out: Record<string, string>[] = [];
    createReadStream(CSV, "utf8")
      .pipe(parse({ columns: true, trim: true, skip_empty_lines: true }))
      .on("data", (r) => out.push(r))
      .on("end", () => resolve(out))
      .on("error", reject);
  });
  console.log(`  ${records.length} rows.`);

  // Index media.
  console.log("→ Indexing photos & QR...");
  const photos = indexImages(PHOTOS_SRC);
  const qrs = indexImages(QR_SRC);
  console.log(`  ${photos.size} photos, ${qrs.size} QRs.`);

  // Caches for hierarchy.
  const countries = new Map<string, string>();
  const provinces = new Map<string, string>();
  const cities = new Map<string, string>();
  const churches = new Map<string, string>();
  const leaders = new Map<string, string>();
  const ministries = new Map<string, string>();

  const upsert = async (table: string, row: Record<string, unknown>) => {
    await withRetry(`insert ${table}`, async () => {
      const { error } = await supabase.from(table).insert(row);
      if (error) throw new Error(`${table}: ${error.message}`);
    });
  };

  // Batch insert helper (chunks of 500).
  const batchInsert = async (table: string, rows: Record<string, unknown>[]) => {
    for (let i = 0; i < rows.length; i += 500) {
      await withRetry(`batch ${table} ${i}`, async () => {
        const { error } = await supabase.from(table).insert(rows.slice(i, i + 500));
        if (error) throw new Error(`${table} batch: ${error.message}`);
      });
    }
  };

  const ensureCountry = async (name: string) => {
    const k = name.toLowerCase();
    if (countries.has(k)) return countries.get(k)!;
    const id = crypto.randomUUID();
    await upsert("countries", { id, name });
    countries.set(k, id);
    return id;
  };
  const ensureProvince = async (countryId: string, name: string) => {
    const k = `${countryId}|${name.toLowerCase()}`;
    if (provinces.has(k)) return provinces.get(k)!;
    const id = crypto.randomUUID();
    await upsert("provinces", { id, country_id: countryId, name });
    provinces.set(k, id);
    return id;
  };
  const ensureCity = async (provinceId: string, name: string) => {
    const k = `${provinceId}|${name.toLowerCase()}`;
    if (cities.has(k)) return cities.get(k)!;
    const id = crypto.randomUUID();
    await upsert("cities", { id, province_id: provinceId, name });
    cities.set(k, id);
    return id;
  };
  const ensureChurch = async (
    countryId: string, provinceId: string, cityId: string,
    name: string, barangay: string | null, pastor: string | null,
  ) => {
    const k = `${countryId}|${provinceId}|${cityId}|${name.toLowerCase()}`;
    if (churches.has(k)) return churches.get(k)!;
    const id = crypto.randomUUID();
    const tz = /london|kent/i.test(name) ? "Europe/London" : "Asia/Manila";
    await upsert("churches", { id, name, country_id: countryId, province_id: provinceId, city_id: cityId, barangay, pastor_name: pastor, timezone: tz });
    churches.set(k, id);
    return id;
  };
  const ensureLeader = async (fullName: string, churchId: string | null, network: string | null) => {
    const k = nameKey(fullName);
    if (leaders.has(k)) return leaders.get(k)!;
    const id = crypto.randomUUID();
    await upsert("network_leaders", { id, full_name: fullName, church_id: churchId, network });
    leaders.set(k, id);
    return id;
  };
  const ensureMinistry = async (name: string) => {
    const k = nameKey(name);
    if (ministries.has(k)) return ministries.get(k)!;
    const id = crypto.randomUUID();
    await upsert("ministries", { id, name: name.trim() });
    ministries.set(k, id);
    return id;
  };

  console.log("→ Importing members (data first, media after)...");
  const memberRows: Record<string, unknown>[] = [];
  const ministryLinks: Record<string, unknown>[] = [];
  // Defer media uploads: collect the file refs + member id/slug, upload in
  // parallel AFTER the member rows exist. This keeps the bulk insert fast.
  const mediaJobs: { memberId: string; slug: string; kind: "photo" | "qr"; path: string; file: string }[] = [];

  for (const r of records) {
    const fullName = clean(r["Full Name"]) || "Unknown";
    const firstName = clean(r["Given Name"]) || fullName.split(/\s+/)[0]!;
    const lastName = clean(r["Last Name"]) || "";
    const memberCode = clean(r["Member ID"]) || null;

    const locCountry = clean(r["LifeChurch Location Country"]) || "Unknown";
    const locProvince = clean(r["LifeChurch Location Province | State | County"]) || locCountry;
    const locCity = clean(r["LifeChurch Location City | Municipal"]) || locCountry;
    const locName = clean(r["LifeChurch Location Name"]);
    const pastor = clean(r["LifeChurch Location Pastor | Leader (Members Profile) Lookup"]) || null;

    let churchId: string | null = null;
    if (locName) {
      const countryId = await ensureCountry(locCountry);
      const provinceId = await ensureProvince(countryId, locProvince || locCountry);
      const cityId = await ensureCity(provinceId, locCity || locProvince || locCountry);
      churchId = await ensureChurch(countryId, provinceId, cityId, locName, clean(r["LifeChurch Location Barangay | Town"]) || null, pastor);
    }

    const leaderName = clean(r["Network Leader"]);
    const network = clean(r["Network"]) || null;
    const networkLeaderId = leaderName ? await ensureLeader(leaderName, churchId, network) : null;

    const ministryList = (clean(r["Ministries Involved"]) || "").split(",").map((s) => s.trim()).filter(Boolean);

    const nk = nameKey(fullName);
    const slug = nk.replace(/\s+/g, "-");
    const id = crypto.randomUUID();

    memberRows.push({
      id, legacy_user_id: clean(r["🔒 UserID"]) || null, member_code: memberCode,
      first_name: firstName, last_name: lastName, full_name: fullName,
      email: clean(r["Email"]) || null, contact_number: cleanPhone(r["Contact Number"]),
      gender: clean(r["Gender"]) || null, nationality: clean(r["Nationality"]) || null,
      date_of_birth: parseDate(r["Date of Birth"]), blood_type: clean(r["Blood Type"]) || null,
      house_street: clean(r["House Number & Street Name"]) || null,
      barangay: clean(r["Barangay | Subdivision"]) || clean(r["LifeChurch Location Barangay | Town"]) || null,
      city: clean(r["City | Town"]) || null, province_state: clean(r["Province | State | County"]) || null,
      postal_zip: clean(r["Postal | ZIP Code"]) || null, country: clean(r["Country"]) || null,
      church_id: churchId, network, network_leader_id: networkLeaderId,
      lifegroup_leader: clean(r["LifeGroup Leader"]) || null,
      membership_status: clean(r["Membership Status"]) || null,
      occupation_status: clean(r["Occupation Status"]) || null,
      marital_status: clean(r["Marital Status"]) || null, spouse_name: clean(r["Spouse Name"]) || null,
      date_of_marriage: parseDate(r["Date of Marriage"]),
      school_name: clean(r["School Name"]) || null,
      date_joined: parseDate(r["Date Joined LifeChurch"]),
      registered_on: parseDate(r["Registered On"]),
      contact_blood_donation: /^yes$/i.test(clean(r["Are you willing to be contacted for blood donation or to help members going through a crisis?"])),
      contact_relief_campaigns: /^yes$/i.test(clean(r["Are you willing to be contacted for donation and relief campaigns?"])),
      receive_activity_info: /^yes$/i.test(clean(r["Would you like to receive information about church activities?"])),
      photo_url: null, qr_url: null, qr_payload: memberCode, // filled in after upload
      is_active: true, ministries_involved: ministryList.join(", "),
    });

    // Queue media jobs (uploaded in parallel later).
    const photo = photos.get(nk);
    if (photo) mediaJobs.push({ memberId: id, slug, kind: "photo", path: `photos/${slug}${extname(photo)}`, file: photo });
    const qr = qrs.get(nk);
    if (qr) mediaJobs.push({ memberId: id, slug, kind: "qr", path: `qr/${slug}${extname(qr)}`, file: qr });

    for (const m of ministryList) {
      const mid = await ensureMinistry(m);
      ministryLinks.push({ member_id: id, ministry_id: mid });
    }
  }

  // Bulk insert members + ministry links (fast).
  await batchInsert("members", memberRows);
  await batchInsert("member_ministries", ministryLinks);
  console.log(`  Inserted ${memberRows.length} members, ${ministryLinks.length} ministry links.`);

  // Upload media in parallel batches (8 concurrent), then patch URLs onto members.
  console.log(`→ Uploading ${mediaJobs.length} media files (8 concurrent)...`);
  let uploaded = 0;
  const CONCURRENCY = 8;
  for (let i = 0; i < mediaJobs.length; i += CONCURRENCY) {
    const batch = mediaJobs.slice(i, i + CONCURRENCY);
    await Promise.all(
      batch.map(async (job) => {
        try {
          const buf = readFileSync(job.file);
          const ct = /\.png$/i.test(job.file) ? "image/png" : "image/jpeg";
          await withRetry(`media ${job.slug}`, async () => {
            const { error } = await supabase.storage.from(BUCKET).upload(job.path, new Uint8Array(buf), { contentType: ct, upsert: true });
            if (error && !error.message.includes("already")) throw error;
          });
          const { data } = supabase.storage.from(BUCKET).getPublicUrl(job.path);
          // Patch the member row with the URL (and decode QR payload for qr jobs).
          if (job.kind === "photo") {
            await withRetry(`patch photo ${job.slug}`, () => supabase.from("members").update({ photo_url: data.publicUrl }).eq("id", job.memberId));
          } else {
            const payload = decodeQr(job.file) ?? null;
            await withRetry(`patch qr ${job.slug}`, () => supabase.from("members").update({ qr_url: data.publicUrl, qr_payload: payload }).eq("id", job.memberId));
          }
          uploaded++;
        } catch { /* skip unreadable */ }
      }),
    );
    process.stdout.write(`  media: ${uploaded}/${mediaJobs.length}\r`);
  }
  console.log(`  media: ${uploaded}/${mediaJobs.length} uploaded.`);

  // Seed roles + users + services.
  await seedAuth();
  await seedServices();

  console.log("\n✓ Supabase import complete.");
  console.log(`  Members: ${memberRows.length} | Media uploaded: ${uploaded}`);
}

async function seedAuth() {
  console.log("→ Seeding roles & users...");
  const bcrypt = (await import("bcryptjs")).default;
  const roles = [
    { key: "super_admin", name: "Super Admin", description: "Complete system administration", rank: 100 },
    { key: "data_admin", name: "Data Admin", description: "Imports, validation, QR generation", rank: 90 },
    { key: "senior_pastor_admin", name: "Senior Pastor Admin", description: "Worldwide dashboards & growth analytics", rank: 80 },
    { key: "church_admin", name: "Church Admin", description: "Manages an assigned church campus", rank: 70 },
    { key: "network_leader_admin", name: "Network Leader Admin", description: "Manages assigned disciples", rank: 60 },
    { key: "gate_keeper", name: "Gate Keeper", description: "QR scanning & attendance capture", rank: 40 },
    { key: "member", name: "Member", description: "Personal dashboard & QR access", rank: 20 },
  ];
  const roleRows = roles.map((r) => ({ id: crypto.randomUUID(), ...r }));
  await supabase.from("roles").insert(roleRows);

  const { data: churchRow } = await supabase.from("churches").select("id").ilike("name", "%MAIN%").limit(1).single();
  const { data: firstChurch } = !churchRow ? await supabase.from("churches").select("id").limit(1).single() : { data: null };
  const sampleChurch = churchRow?.id ?? firstChurch?.id ?? null;

  const roleId = (k: string) => roleRows.find((r) => r.key === k)!.id;
  const hash = (pw: string) => bcrypt.hashSync(pw, 10);
  const users = [
    { email: "admin@lifechurch.org", full_name: "Platform Administrator", role_key: "super_admin" },
    { email: "data@lifechurch.org", full_name: "Data Team", role_key: "data_admin" },
    { email: "pastor@lifechurch.org", full_name: "Senior Pastor", role_key: "senior_pastor_admin" },
    { email: "campus@lifechurch.org", full_name: "Campus Admin", role_key: "church_admin" },
    { email: "leader@lifechurch.org", full_name: "Network Leader", role_key: "network_leader_admin" },
    { email: "gate@lifechurch.org", full_name: "Gate Keeper", role_key: "gate_keeper" },
    { email: "member@lifechurch.org", full_name: "Sample Member", role_key: "member" },
  ];
  const userRows = users.map((u) => ({
    id: crypto.randomUUID(), email: u.email, password_hash: hash("church123"),
    full_name: u.full_name, role_id: roleId(u.role_key), church_id: sampleChurch, is_active: true,
  }));
  await supabase.from("users").insert(userRows);
  console.log("  Demo accounts created (password: church123).");
}

async function seedServices() {
  console.log("→ Seeding services...");
  const { data: churches } = await supabase.from("churches").select("id");
  const defaults = [
    { name: "Sunday Worship — 8:00 AM", day: 0, time: "08:00", cat: "Sunday Service" },
    { name: "Sunday Worship — 10:00 AM", day: 0, time: "10:00", cat: "Sunday Service" },
    { name: "Sunday Worship — 3:00 PM", day: 0, time: "15:00", cat: "Sunday Service" },
    { name: "Morning Watch", day: 1, time: "05:30", cat: "Prayer" },
    { name: "Prayer Power", day: 5, time: "19:00", cat: "Prayer" },
    { name: "Bible Study", day: 3, time: "19:00", cat: "Bible Study" },
    { name: "Youth Service", day: 6, time: "17:00", cat: "Youth" },
  ];
  const rows: Record<string, unknown>[] = [];
  for (const ch of churches ?? []) {
    for (const d of defaults) {
      rows.push({ id: crypto.randomUUID(), church_id: ch.id, name: d.name, day_of_week: d.day, start_time: d.time, category: d.cat, is_active: true });
    }
  }
  for (let i = 0; i < rows.length; i += 500) {
    await supabase.from("services").insert(rows.slice(i, i + 500));
  }
  console.log(`  ${rows.length} services seeded.`);
}

main().catch((e) => { console.error("IMPORT FAILED:", e.message); process.exit(1); });
