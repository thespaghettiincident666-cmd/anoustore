import { mkdir, access, writeFile } from "node:fs/promises";
import path from "node:path";

// Mirror only distinct image paths referenced by active product rows; keep Supabase originals until every Render URL is verified.
const SUPABASE_URL = "https://tsipbzqgumnhtxkrrtfh.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_NFg8_nt9na3Nmfgov_noGw_xHM6eRPj";
const BUCKET_PREFIX = "/storage/v1/object/public/product-images/";
const ROOT = process.cwd();

async function getProducts() {
  const rows = [];
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const url = new URL("/rest/v1/products", SUPABASE_URL);
    url.searchParams.set("select", "image_url");
    url.searchParams.set("image_url", "not.is.null");
    url.searchParams.set("order", "image_url.asc");
    const response = await fetch(url, {
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        "Range-Unit": "items",
        Range: `${offset}-${offset + pageSize - 1}`
      }
    });
    if (!response.ok) throw new Error(`Supabase catalogue request failed: HTTP ${response.status}`);
    const page = await response.json();
    rows.push(...page);
    if (page.length < pageSize) break;
  }
  return rows;
}

function getStoragePath(value) {
  let url;
  try { url = new URL(value); } catch { return null; }
  if (url.hostname !== "tsipbzqgumnhtxkrrtfh.supabase.co" || !url.pathname.startsWith(BUCKET_PREFIX)) return null;
  let relative;
  try { relative = decodeURIComponent(url.pathname.slice(BUCKET_PREFIX.length)); } catch { return null; }
  const parts = relative.split("/");
  if (!relative || parts.some(part => !part || part === "." || part === "..")) return null;
  return parts.join("/");
}

async function exists(file) {
  try { await access(file); return true; } catch { return false; }
}

const products = await getProducts();
const paths = [...new Set(products.map(row => getStoragePath(row.image_url)).filter(Boolean))];
let downloaded = 0, skipped = 0, failed = 0, bytes = 0;

for (const relative of paths) {
  const destination = path.join(ROOT, "product-images", ...relative.split("/"));
  if (await exists(destination)) { skipped++; continue; }

  const sourceUrl = new URL(BUCKET_PREFIX + relative.split("/").map(encodeURIComponent).join("/"), SUPABASE_URL);
  try {
    const response = await fetch(sourceUrl);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length < 16 || buffer.subarray(0, 4).toString("ascii") !== "RIFF" || buffer.subarray(8, 12).toString("ascii") !== "WEBP") {
      throw new Error("Downloaded file is not a valid WebP image");
    }
    await mkdir(path.dirname(destination), { recursive: true });
    await writeFile(destination, buffer);
    downloaded++;
    bytes += buffer.length;
    console.log(`Mirrored ${relative} (${buffer.length} bytes)`);
  } catch (error) {
    failed++;
    console.error(`Could not mirror ${relative}: ${error.message}`);
  }
}

console.log(`Image mirror complete: ${downloaded} downloaded, ${skipped} already local, ${failed} failed; ${(bytes / 1024 / 1024).toFixed(2)} MB downloaded. ${products.length} product rows checked, ${paths.length} Supabase image paths found.`);
if (failed) console.warn("Some images remain on Supabase and will continue to use the safe fallback until a later sync succeeds.");
