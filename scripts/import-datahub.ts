/**
 * Data-hub import pipeline.
 *
 * Loads the real church data into the local SQLite database:
 *   1. Parses the DataHub members CSV (quoted-field safe via csv-parse).
 *   2. Cleans & normalizes values.
 *   3. Builds the org hierarchy: Country → Province → City → Church campus.
 *   4. Seeds network leaders, ministries, members, member↔ministry links.
 *   5. Matches the supplied photo + QR image folders to members by normalized
 *      full name and copies them into /public/static so they're web-served.
 *   6. Seeds RBAC roles + demo auth accounts.
 *
 * Idempotent: re-running truncates the data tables and re-imports.
 *
 * Run with:  npx tsx scripts/import-datahub.ts
 */

import { parse } from "csv-parse";
import { createReadStream, existsSync, mkdirSync, readdirSync, copyFileSync, readFileSync } from "node:fs";
import { join, basename, extname } from "node:path";
import { PNG } from "pngjs";
import jsQR from "jsqr";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { getDb } from "../src/lib/db";
import { SCHEMA_SQL } from "../src/lib/db/schema";

const DATA_DIR = "C:/Users/BELOVED/Downloads/DataHub Files";
const CSV = `${DATA_DIR}/DataHub-Members-Profile (1).csv`;
const PHOTOS_SRC = `${DATA_DIR}/DataHub Members Photos/DataHub Members Photos`;
const QR_SRC = `${DATA_DIR}/DataHub Members QR Code/DataHub Members QR Code`;
const STATIC = `${process.cwd()}/public/static`;
const PHOTOS_OUT = `${STATIC}/photos`;
const QR_OUT = `${STATIC}/qr`;

// ---------------------------------------------------------------------------
// Normalization helpers
// ---------------------------------------------------------------------------

/** Collapse to a stable key for name-matching: lowercase, strip accents/punct. */
function nameKey(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Title-ish case for names while preserving all-caps initials. */
function cleanText(s: string | undefined): string {
  if (!s) return "";
  return s.replace(/\s+/g, " ").trim();
}

/** Try several date formats from the export into ISO yyyy-mm-dd. */
function parseDate(raw: string | undefined): string | null {
  if (!raw) return null;
  const s = raw.trim();
  // Format like "19/10/1994, 0:00:00" or "19/10/1994"
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) {
    const [, d, mo, y] = m;
    return `${y}-${mo!.padStart(2, "0")}-${d!.padStart(2, "0")}`;
  }
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  return null;
}

/** Phone numbers came in as scientific notation sometimes (4.47413E+11). */
function cleanPhone(raw: string | undefined): string | null {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;
  // Recover E-notation into a full digit string.
  if (/e/i.test(s)) {
    const n = Number(s);
    if (!Number.isNaN(n)) return String(BigInt(Math.round(n)));
  }
  // Strip stray chars but keep + and spaces.
  return s.replace(/[^\d+\s()-]/g, "").trim() || null;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  console.log("→ Applying schema...");
  const db = getDb();
  db.exec(SCHEMA_SQL);

  // Idempotent wipe of data tables (keep schema).
  console.log("→ Clearing existing data...");
  db.exec(`
    DELETE FROM audit_logs; DELETE FROM attendance_summaries; DELETE FROM attendance_logs;
    DELETE FROM events; DELETE FROM services;
    DELETE FROM member_ministries; DELETE FROM members;
    DELETE FROM network_leaders; DELETE FROM ministries;
    DELETE FROM churches; DELETE FROM cities; DELETE FROM provinces; DELETE FROM countries;
    DELETE FROM users; DELETE FROM roles;
  `);

  // ---- Parse CSV ----------------------------------------------------------
  console.log("→ Parsing CSV...");
  const records: Record<string, string>[] = await new Promise((resolve, reject) => {
    const out: Record<string, string>[] = [];
    createReadStream(CSV, "utf8")
      .pipe(parse({ columns: true, trim: true, skip_empty_lines: true }))
      .on("data", (r) => out.push(r))
      .on("end", () => resolve(out))
      .on("error", reject);
  });
  console.log(`  ${records.length} member rows parsed.`);

  // ---- Org hierarchy caches ----------------------------------------------
  const countryCache = new Map<string, string>();
  const provinceCache = new Map<string, string>();
  const cityCache = new Map<string, string>();
  const churchCache = new Map<string, string>();
  const leaderCache = new Map<string, string>();
  const ministryCache = new Map<string, string>();

  const ensureCountry = (name: string): string => {
    const key = name.toLowerCase();
    if (countryCache.has(key)) return countryCache.get(key)!;
    const id = randomUUID();
    db.prepare("INSERT INTO countries (id, name) VALUES (?,?)").run(id, name);
    countryCache.set(key, id);
    return id;
  };
  const ensureProvince = (countryId: string, name: string): string => {
    const key = `${countryId}|${name.toLowerCase()}`;
    if (provinceCache.has(key)) return provinceCache.get(key)!;
    const id = randomUUID();
    db.prepare("INSERT INTO provinces (id, country_id, name) VALUES (?,?,?)").run(id, countryId, name);
    provinceCache.set(key, id);
    return id;
  };
  const ensureCity = (provinceId: string, name: string): string => {
    const key = `${provinceId}|${name.toLowerCase()}`;
    if (cityCache.has(key)) return cityCache.get(key)!;
    const id = randomUUID();
    db.prepare("INSERT INTO cities (id, province_id, name) VALUES (?,?,?)").run(id, provinceId, name);
    cityCache.set(key, id);
    return id;
  };
  const ensureChurch = (
    countryId: string,
    provinceId: string,
    cityId: string,
    name: string,
    barangay: string | null,
    pastor: string | null,
  ): string => {
    const key = `${countryId}|${provinceId}|${cityId}|${name.toLowerCase()}`;
    if (churchCache.has(key)) return churchCache.get(key)!;
    const id = randomUUID();
    db.prepare(
      `INSERT INTO churches (id, name, country_id, province_id, city_id, barangay, pastor_name, timezone)
       VALUES (?,?,?,?,?,?,?,?)`,
    ).run(
      id,
      name,
      countryId,
      provinceId,
      cityId,
      barangay,
      pastor,
      // UK campuses live in a different timezone than PH.
      name.toLowerCase().includes("london") || name.toLowerCase().includes("kent")
        ? "Europe/London"
        : "Asia/Manila",
    );
    churchCache.set(key, id);
    return id;
  };
  const ensureLeader = (fullName: string, churchId: string | null, network: string | null): string => {
    const key = nameKey(fullName);
    if (leaderCache.has(key)) return leaderCache.get(key)!;
    const id = randomUUID();
    db.prepare(
      "INSERT INTO network_leaders (id, full_name, church_id, network) VALUES (?,?,?,?)",
    ).run(id, fullName, churchId, network);
    leaderCache.set(key, id);
    return id;
  };
  const ensureMinistry = (name: string): string => {
    const key = nameKey(name);
    if (ministryCache.has(key)) return ministryCache.get(key)!;
    const id = randomUUID();
    db.prepare("INSERT INTO ministries (id, name) VALUES (?,?)").run(id, name.trim());
    ministryCache.set(key, id);
    return id;
  };

  // ---- Build index of photo/QR files by name key -------------------------
  console.log("→ Indexing photos & QR images...");
  const photoIndex = indexImages(PHOTOS_SRC);
  const qrIndex = indexImages(QR_SRC);
  console.log(`  ${photoIndex.size} photos, ${qrIndex.size} QR codes indexed.`);
  mkdirSync(PHOTOS_OUT, { recursive: true });
  mkdirSync(QR_OUT, { recursive: true });

  // ---- Insert members -----------------------------------------------------
  console.log("→ Importing members...");
  const insertMember = db.prepare(`
    INSERT INTO members
      (id, legacy_user_id, member_code, first_name, last_name, full_name, email, contact_number,
       gender, nationality, date_of_birth, blood_type, house_street, barangay, city, province_state,
       postal_zip, country, church_id, network, network_leader_id, lifegroup_leader,
       membership_status, occupation_status, marital_status, spouse_name, date_of_marriage,
       school_name, date_joined, registered_on, contact_blood_donation, contact_relief_campaigns,
       receive_activity_info, photo_url, qr_url, qr_payload, is_active, ministries_involved)
    VALUES (@id,@legacy_user_id,@member_code,@first_name,@last_name,@full_name,@email,@contact_number,
       @gender,@nationality,@date_of_birth,@blood_type,@house_street,@barangay,@city,@province_state,
       @postal_zip,@country,@church_id,@network,@network_leader_id,@lifegroup_leader,
       @membership_status,@occupation_status,@marital_status,@spouse_name,@date_of_marriage,
       @school_name,@date_joined,@registered_on,@contact_blood_donation,@contact_relief_campaigns,
       @receive_activity_info,@photo_url,@qr_url,@qr_payload,@is_active,@ministries_involved)
  `);
  const insertMemberMinistry = db.prepare(
    "INSERT OR IGNORE INTO member_ministries (member_id, ministry_id) VALUES (?,?)",
  );

  const stats = {
    members: 0,
    withPhoto: 0,
    withQr: 0,
    withoutChurch: 0,
    photosUnmatched: 0,
    qrUnmatched: 0,
  };
  const usedPhotoKeys = new Set<string>();
  const usedQrKeys = new Set<string>();

  const tx = db.transaction(() => {
    for (const r of records) {
      const fullName = cleanText(r["Full Name"]) || "Unknown";
      const firstName = cleanText(r["Given Name"]) || fullName.split(/\s+/)[0]! || "";
      const lastName = cleanText(r["Last Name"]) || "";
      const memberCode = cleanText(r["Member ID"]) || null;

      // Church hierarchy
      const locCountry = cleanText(r["LifeChurch Location Country"]) || "Unknown";
      const locProvince = cleanText(r["LifeChurch Location Province | State | County"]) || locCountry;
      const locCity = cleanText(r["LifeChurch Location City | Municipal"]) || locCountry;
      const locName = cleanText(r["LifeChurch Location Name"]);
      const pastor = cleanText(r["LifeChurch Location Pastor | Leader (Members Profile) Lookup"]) || null;

      let churchId: string | null = null;
      if (locName) {
        const countryId = ensureCountry(locCountry);
        const provinceId = ensureProvince(countryId, locProvince || locCountry);
        const cityId = ensureCity(provinceId, locCity || locProvince || locCountry);
        churchId = ensureChurch(countryId, provinceId, cityId, locName, cleanText(r["LifeChurch Location Barangay | Town"]) || null, pastor);
      } else {
        stats.withoutChurch++;
      }

      // Network leader
      const leaderName = cleanText(r["Network Leader"]);
      const network = cleanText(r["Network"]) || null;
      let networkLeaderId: string | null = null;
      if (leaderName) networkLeaderId = ensureLeader(leaderName, churchId, network);

      // Ministries
      const ministryList = (cleanText(r["Ministries Involved"]) || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      // Match media by name key.
      const nk = nameKey(fullName);
      const photo = photoIndex.get(nk);
      const qr = qrIndex.get(nk);
      let photoUrl: string | null = null;
      let qrUrl: string | null = null;
      let qrPayload: string | null = null;
      // URL-safe slug (no spaces) so the path is robust everywhere.
      const slug = nk.replace(/\s+/g, "-");
      if (photo) {
        const safe = `${slug}${extname(photo)}`;
        copyFileSync(photo, join(PHOTOS_OUT, safe));
        photoUrl = `/static/photos/${safe}`;
        usedPhotoKeys.add(nk);
        stats.withPhoto++;
      }
      if (qr) {
        const safe = `${slug}${extname(qr)}`;
        copyFileSync(qr, join(QR_OUT, safe));
        qrUrl = `/static/qr/${safe}`;
        // Decode the REAL payload (a DataHub URL with UserID) so scanning the
        // physical QR resolves to this member.
        qrPayload = decodeQr(qr);
        usedQrKeys.add(nk);
        stats.withQr++;
      }

      const id = randomUUID();
      insertMember.run({
        id,
        legacy_user_id: cleanText(r["🔒 UserID"]) || null,
        member_code: memberCode,
        first_name: firstName,
        last_name: lastName,
        full_name: fullName,
        email: cleanText(r["Email"]) || null,
        contact_number: cleanPhone(r["Contact Number"]),
        gender: cleanText(r["Gender"]) || null,
        nationality: cleanText(r["Nationality"]) || null,
        date_of_birth: parseDate(r["Date of Birth"]),
        blood_type: cleanText(r["Blood Type"]) || null,
        house_street: cleanText(r["House Number & Street Name"]) || null,
        barangay: cleanText(r["Barangay | Subdivision"]) || cleanText(r["LifeChurch Location Barangay | Town"]) || null,
        city: cleanText(r["City | Town"]) || null,
        province_state: cleanText(r["Province | State | County"]) || null,
        postal_zip: cleanText(r["Postal | ZIP Code"]) || null,
        country: cleanText(r["Country"]) || null,
        church_id: churchId,
        network,
        network_leader_id: networkLeaderId,
        lifegroup_leader: cleanText(r["LifeGroup Leader"]) || null,
        membership_status: cleanText(r["Membership Status"]) || null,
        occupation_status: cleanText(r["Occupation Status"]) || null,
        marital_status: cleanText(r["Marital Status"]) || null,
        spouse_name: cleanText(r["Spouse Name"]) || null,
        date_of_marriage: parseDate(r["Date of Marriage"]),
        school_name: cleanText(r["School Name"]) || null,
        date_joined: parseDate(r["Date Joined LifeChurch"]),
        registered_on: parseDate(r["Registered On"]),
        contact_blood_donation: /^yes$/i.test(cleanText(r["Are you willing to be contacted for blood donation or to help members going through a crisis?"])) ? 1 : 0,
        contact_relief_campaigns: /^yes$/i.test(cleanText(r["Are you willing to be contacted for donation and relief campaigns?"])) ? 1 : 0,
        receive_activity_info: /^yes$/i.test(cleanText(r["Would you like to receive information about church activities?"])) ? 1 : 0,
        photo_url: photoUrl,
        qr_url: qrUrl,
        // Real QR payload if decoded; otherwise fall back to member code so the
        // member can still be found via the displayed/generated QR.
        qr_payload: qrPayload ?? memberCode,
        is_active: 1,
        ministries_involved: ministryList.join(", "),
      });

      for (const m of ministryList) {
        const mid = ensureMinistry(m);
        insertMemberMinistry.run(id, mid);
      }
      stats.members++;
    }

    // Count unmatched media files for the report.
    for (const k of photoIndex.keys()) if (!usedPhotoKeys.has(k)) stats.photosUnmatched++;
    for (const k of qrIndex.keys()) if (!usedQrKeys.has(k)) stats.qrUnmatched++;
  });
  tx();

  // ---- Seed roles + demo users -------------------------------------------
  console.log("→ Seeding roles & demo accounts...");
  seedAuth(db);

  // ---- Seed default services for each church -----------------------------
  console.log("→ Seeding default services per church...");
  seedDefaultServices(db);

  // ---- Report -------------------------------------------------------------
  const churchCount = (db.prepare("SELECT COUNT(*) n FROM churches").get() as { n: number }).n;
  const countryCount = (db.prepare("SELECT COUNT(*) n FROM countries").get() as { n: number }).n;
  const leaderCount = (db.prepare("SELECT COUNT(*) n FROM network_leaders").get() as { n: number }).n;
  const ministryCount = (db.prepare("SELECT COUNT(*) n FROM ministries").get() as { n: number }).n;

  console.log("\n✓ Import complete.");
  console.log("────────────────────────────────────────");
  console.log(`  Members:           ${stats.members}`);
  console.log(`  Churches:          ${churchCount}`);
  console.log(`  Countries:         ${countryCount}`);
  console.log(`  Network leaders:   ${leaderCount}`);
  console.log(`  Ministries:        ${ministryCount}`);
  console.log(`  Members w/ photo:  ${stats.withPhoto}  (${(stats.withPhoto / stats.members * 100).toFixed(1)}%)`);
  console.log(`  Members w/ QR:     ${stats.withQr}  (${(stats.withQr / stats.members * 100).toFixed(1)}%)`);
  console.log(`  Members w/o church:${stats.withoutChurch}`);
  console.log(`  Unmatched photos:  ${stats.photosUnmatched}`);
  console.log(`  Unmatched QR:      ${stats.qrUnmatched}`);
  console.log("────────────────────────────────────────");
}

/** Build a map of normalized-name → absolute file path for an image folder. */
function indexImages(dir: string): Map<string, string> {
  const map = new Map<string, string>();
  if (!existsSync(dir)) return map;
  for (const file of readdirSync(dir)) {
    const ext = extname(file).toLowerCase();
    if (![".jpg", ".jpeg", ".png", ".webp", ".gif"].includes(ext)) continue;
    // Filename is "First Last.ext" or "First_Last.ext" → normalize same way.
    const stem = basename(file, ext).replace(/[_]+/g, " ");
    map.set(nameKey(stem), join(dir, file));
  }
  return map;
}

/** Decode the payload encoded in a QR PNG. Returns null if unreadable. */
function decodeQr(filePath: string): string | null {
  try {
    const png = PNG.sync.read(readFileSync(filePath));
    const code = jsQR(Uint8ClampedArray.from(png.data), png.width, png.height);
    return code?.data ?? null;
  } catch {
    return null;
  }
}

/** Extract the UserID param from a DataHub QR URL, for matching. */
function userIdFromQrPayload(payload: string | null): string | null {
  if (!payload) return null;
  const m = payload.match(/[?&]UserID=([^&]+)/i);
  return m ? decodeURIComponent(m[1]!) : null;
}

// ---------------------------------------------------------------------------
// Auth seeding
// ---------------------------------------------------------------------------

function seedAuth(db: ReturnType<typeof getDb>) {
  const roles: { key: string; name: string; description: string; rank: number }[] = [
    { key: "super_admin", name: "Super Admin", description: "Complete system administration", rank: 100 },
    { key: "data_admin", name: "Data Admin", description: "Imports, validation, QR generation", rank: 90 },
    { key: "senior_pastor_admin", name: "Senior Pastor Admin", description: "Worldwide dashboards & growth analytics", rank: 80 },
    { key: "church_admin", name: "Church Admin", description: "Manages an assigned church campus", rank: 70 },
    { key: "network_leader_admin", name: "Network Leader Admin", description: "Manages assigned disciples", rank: 60 },
    { key: "gate_keeper", name: "Gate Keeper", description: "QR scanning & attendance capture", rank: 40 },
    { key: "member", name: "Member", description: "Personal dashboard & QR access", rank: 20 },
  ];
  const insRole = db.prepare("INSERT INTO roles (id,key,name,description,rank) VALUES (?,?,?,?,?)");
  for (const r of roles) insRole.run(randomUUID(), r.key, r.name, r.description, r.rank);

  const insUser = db.prepare(
    `INSERT INTO users (id,email,password_hash,full_name,role_id,church_id,is_active)
     VALUES (?,?,?,?,?,?,1)`,
  );
  const hash = (pw: string) => bcrypt.hashSync(pw, 10);

  // Demo accounts — one per role. Passwords are in the README.
  const churchRow = db.prepare("SELECT id FROM churches ORDER BY name LIMIT 1").get() as { id: string } | undefined;
  const mainChurch = db.prepare("SELECT id FROM churches WHERE name LIKE '%MAIN%' ORDER BY name LIMIT 1").get() as { id: string } | undefined;
  const sampleChurch = mainChurch?.id ?? churchRow?.id ?? null;

  const roleByKey = (k: string) =>
    (db.prepare("SELECT id FROM roles WHERE key=?").get(k) as { id: string }).id;

  insUser.run(randomUUID(), "admin@lifechurch.org", hash("church123"), "Platform Administrator", roleByKey("super_admin"), null);
  insUser.run(randomUUID(), "data@lifechurch.org", hash("church123"), "Data Team", roleByKey("data_admin"), null);
  insUser.run(randomUUID(), "pastor@lifechurch.org", hash("church123"), "Senior Pastor", roleByKey("senior_pastor_admin"), null);
  insUser.run(randomUUID(), "campus@lifechurch.org", hash("church123"), "Campus Admin", roleByKey("church_admin"), sampleChurch);
  insUser.run(randomUUID(), "leader@lifechurch.org", hash("church123"), "Network Leader", roleByKey("network_leader_admin"), sampleChurch);
  insUser.run(randomUUID(), "gate@lifechurch.org", hash("church123"), "Gate Keeper", roleByKey("gate_keeper"), sampleChurch);
  insUser.run(randomUUID(), "member@lifechurch.org", hash("church123"), "Sample Member", roleByKey("member"), sampleChurch);

  console.log("  Demo accounts created (password: church123).");
}

// ---------------------------------------------------------------------------
// Default services per church (so attendance has somewhere to land)
// ---------------------------------------------------------------------------

function seedDefaultServices(db: ReturnType<typeof getDb>) {
  const churches = db.prepare("SELECT id, name FROM churches").all() as { id: string; name: string }[];
  const ins = db.prepare(
    "INSERT INTO services (id,church_id,name,day_of_week,start_time,category,is_active) VALUES (?,?,?,?,?,?,1)",
  );
  // A representative weekly schedule; churches can edit later. day 0 = Sunday.
  const defaults: { name: string; day: number; time: string; cat: string }[] = [
    { name: "Sunday Worship — 8:00 AM", day: 0, time: "08:00", cat: "Sunday Service" },
    { name: "Sunday Worship — 10:00 AM", day: 0, time: "10:00", cat: "Sunday Service" },
    { name: "Sunday Worship — 3:00 PM", day: 0, time: "15:00", cat: "Sunday Service" },
    { name: "Morning Watch", day: 1, time: "05:30", cat: "Prayer" },
    { name: "Prayer Power", day: 5, time: "19:00", cat: "Prayer" },
    { name: "Bible Study", day: 3, time: "19:00", cat: "Bible Study" },
    { name: "Youth Service", day: 6, time: "17:00", cat: "Youth" },
  ];
  for (const ch of churches) {
    for (const d of defaults) {
      ins.run(randomUUID(), ch.id, d.name, d.day, d.time, d.cat);
    }
  }
  console.log(`  Default services seeded for ${churches.length} churches.`);
}

main().catch((e) => {
  console.error("IMPORT FAILED:", e);
  process.exit(1);
});
