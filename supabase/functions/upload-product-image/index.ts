import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const GITHUB_TOKEN = Deno.env.get("GITHUB_TOKEN");
const GITHUB_OWNER = "thespaghettiincident666-cmd";
const GITHUB_REPO = "anoustore";
const RENDER_ORIGIN = "https://anoustore.onrender.com";
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

const corsHeaders = {
  "Access-Control-Allow-Origin": RENDER_ORIGIN,
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function isWebp(bytes: Uint8Array) {
  return bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée." }, 405);

  const origin = req.headers.get("origin");
  if (origin && origin !== RENDER_ORIGIN) return json({ error: "Origine non autorisée." }, 403);

  const authorization = req.headers.get("authorization") || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) return json({ error: "Connexion administrateur requise." }, 401);

  try {
    const publishableKeys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}");
    const publishableKey = publishableKeys.default || Deno.env.get("SUPABASE_ANON_KEY");
    if (!publishableKey) return json({ error: "Configuration Supabase manquante." }, 500);

    const supabase = createClient(SUPABASE_URL, publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authError } = await supabase.auth.getUser(match[1]);
    if (authError || !authData.user || authData.user.app_metadata?.role !== "admin") {
      return json({ error: "Accès réservé aux administrateurs Anou Store." }, 403);
    }

    if (!GITHUB_TOKEN) {
      return json({ error: "La liaison GitHub n'est pas encore configurée. Ajoute le secret GITHUB_TOKEN dans Supabase pour activer l'envoi direct." }, 503);
    }

    const body = await req.json();
    const imageBase64 = typeof body.imageBase64 === "string" ? body.imageBase64 : "";
    const contentType = String(body.contentType || "");
    const legacyId = body.legacyId == null ? "nouveau" : String(body.legacyId);

    if (contentType !== "image/webp" || !imageBase64 || imageBase64.length > Math.ceil(MAX_IMAGE_BYTES * 4 / 3) + 16) {
      return json({ error: "Image invalide ou trop volumineuse (4 Mo maximum en WebP)." }, 400);
    }

    let binary: string;
    try { binary = atob(imageBase64); } catch { return json({ error: "Encodage de l'image invalide." }, 400); }
    if (binary.length === 0 || binary.length > MAX_IMAGE_BYTES) {
      return json({ error: "Image trop volumineuse (4 Mo maximum)." }, 413);
    }

    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    if (!isWebp(bytes)) return json({ error: "Le fichier reçu n'est pas une image WebP valide." }, 400);

    const safeId = legacyId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40) || "nouveau";
    const filename = `${safeId}-${crypto.randomUUID()}.webp`;
    const repoPath = `product-images/perfums/${filename}`;
    const apiUrl = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${repoPath.split("/").map(encodeURIComponent).join("/")}`;

    const githubResponse = await fetch(apiUrl, {
      method: "PUT",
      headers: {
        "Authorization": `Bearer ${GITHUB_TOKEN}`,
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        message: `Add product image ${filename}`,
        branch: "main",
        content: btoa(binary),
      }),
    });

    if (!githubResponse.ok) {
      const details = await githubResponse.text();
      console.error("GitHub upload failed", githubResponse.status, details.slice(0, 500));
      return json({ error: "GitHub n'a pas accepté la photo (HTTP " + githubResponse.status + "). Vérifie les droits Contents du jeton GitHub." }, 502);
    }

    const result = await githubResponse.json();
    return json({
      ok: true,
      path: repoPath,
      image_url: `${RENDER_ORIGIN}/${repoPath}`,
      commit: result.commit?.sha || null,
    }, 201);
  } catch (error) {
    console.error("upload-product-image error", error);
    return json({ error: "Échec de l'envoi de la photo. Réessaie dans quelques instants." }, 500);
  }
});
