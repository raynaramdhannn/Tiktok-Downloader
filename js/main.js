lucide.createIcons();

/* ── Globals ── */
let currentMedia = { video: "", audio: "" };
const API_BASE = "https://chocomilk.amira.us.kg/v1/download/tiktok?url=";
const CORS_PROXY = "https://corsproxy.io/?";
const FALLBACK_PROXY = "https://api.allorigins.win/raw?url=";

const $ = (id) => document.getElementById(id);

/* ── State management ── */
function showOnly(stateId) {
  ["loading-state", "error-state", "result-state"].forEach((id) => {
    const el = $(id);
    el.classList.add("hidden");
    el.classList.remove("flex");
  });
  if (stateId) {
    const t = $(stateId);
    t.classList.remove("hidden");
    if (stateId === "loading-state") t.classList.add("flex");
  }
}

/* ── Error ── */
function setError(msg) {
  $("error-msg").textContent =
    msg || "Terjadi kesalahan. Periksa URL dan coba lagi.";
  showOnly("error-state");
  const inp = $("url-input");
  inp.style.transition = "border-color .15s ease";
  inp.style.borderColor = "rgba(248,113,113,.6)";
  setTimeout(() => (inp.style.borderColor = ""), 900);
}

/* ── Toast (success / fallback) ── */
function showToast(type, msg) {
  const t = $("dl-toast");
  t.innerHTML = "";
  t.className =
    "mt-4 flex items-center gap-2.5 text-xs font-medium px-4 py-2.5 rounded-xl border animate-slide-down";

  if (type === "success") {
    // Checkmark circle icon inline SVG
    t.innerHTML = `
          <span class="flex-shrink-0 w-5 h-5 rounded-full bg-emerald-100 flex items-center justify-center">
            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="#10b981" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="20 6 9 17 4 12"/>
            </svg>
          </span>
          <span>${msg}</span>`;
    t.classList.add(
      "bg-emerald-50/80",
      "border-emerald-200/60",
      "text-emerald-700",
      "backdrop-blur",
    );
  } else {
    t.innerHTML = `
          <span class="flex-shrink-0">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#f59e0b" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><circle cx="12" cy="16" r=".5" fill="#f59e0b"/>
            </svg>
          </span>
          <span>${msg}</span>`;
    t.classList.add(
      "bg-amber-50/80",
      "border-amber-200/55",
      "text-amber-700",
      "backdrop-blur",
    );
  }
  t.style.display = "flex";
}

function hideToast() {
  const t = $("dl-toast");
  t.style.display = "none";
  t.innerHTML = "";
}

/* ── Duration formatter ── */
function formatDuration(raw) {
  if (!raw) return null;
  if (typeof raw === "string" && raw.includes(":")) return raw;
  const s = parseInt(raw, 10);
  if (isNaN(s)) return String(raw);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/* ─────────────────────────────────────────
       FETCH VIDEO
    ───────────────────────────────────────── */
async function handleFetch() {
  const rawUrl = $("url-input").value.trim();

  if (!rawUrl) {
    setError("Tempel URL TikTok terlebih dahulu.");
    return;
  }
  if (!/tiktok\.com|vm\.tiktok|vt\.tiktok/.test(rawUrl)) {
    setError(
      "Bukan URL TikTok yang valid. Pastikan link yang dimasukkan benar.",
    );
    return;
  }

  showOnly("loading-state");
  $("fetch-btn").disabled = true;
  $("url-input").disabled = true;
  $("fetch-btn-text").textContent = "Fetching…";

  try {
    const endpoint =
      CORS_PROXY + encodeURIComponent(API_BASE + encodeURIComponent(rawUrl));
    const res = await fetch(endpoint);
    if (!res.ok) throw new Error(`Server error ${res.status}`);

    const json = await res.json();
    if (!json?.data) throw new Error("Respons tidak valid dari server.");

    const meta = json.data.metadata || {};
    const media = json.data.media || {};

    currentMedia.video = media.video || "";
    currentMedia.audio = media.audio || "";

    $("result-thumb").src =
      meta.thumbnail ||
      "https://placehold.co/800x450/e0e7ff/4f46e5?text=No+Thumbnail";
    $("result-title").textContent = meta.title || "Untitled TikTok Video";

    const dur = formatDuration(meta.duration);
    if (dur) {
      $("result-duration").textContent = dur;
      $("result-duration").classList.remove("hidden");
    } else {
      $("result-duration").classList.add("hidden");
    }

    $("btn-video").disabled = !currentMedia.video;
    $("btn-audio").disabled = !currentMedia.audio;

    hideToast();
    showOnly("result-state");
    lucide.createIcons();

    if (window.innerWidth < 640) {
      setTimeout(
        () =>
          $("result-state").scrollIntoView({
            behavior: "smooth",
            block: "nearest",
          }),
        150,
      );
    }
  } catch (err) {
    console.error("[Fetch]", err);
    setError(err.message || "Gagal mengambil data. Coba lagi.");
  } finally {
    $("fetch-btn").disabled = false;
    $("url-input").disabled = false;
    $("fetch-btn-text").textContent = "Fetch Video";
  }
}

/* ─────────────────────────────────────────
       FORCE DOWNLOAD  (3-stage strategy)
    ───────────────────────────────────────── */
async function forceDownload(url, filename, btnEl) {
  if (!url) {
    showToast("warn", "URL unduhan tidak tersedia.");
    return;
  }

  const origHTML = btnEl.innerHTML;
  btnEl.disabled = true;
  btnEl.innerHTML = `
        <svg class="spinner" xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
        </svg>
        <span>Downloading…</span>`;

  hideToast();
  let blobUrl = null;

  try {
    let blob = null;

    /* Strategy 1: Direct Blob */
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`Status ${r.status}`);
      blob = await r.blob();
    } catch {
      /* Strategy 2: allorigins proxy */
      try {
        const r2 = await fetch(FALLBACK_PROXY + encodeURIComponent(url));
        if (!r2.ok) throw new Error(`Proxy ${r2.status}`);
        blob = await r2.blob();
      } catch {
        blob = null;
      }
    }

    if (blob && blob.size > 0) {
      blobUrl = URL.createObjectURL(blob);
      const a = Object.assign(document.createElement("a"), {
        href: blobUrl,
        download: filename,
      });
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      /* ✅ Success toast with green checkmark */
      showToast("success", "Unduhan berhasil dimulai!");
    } else {
      throw new Error("Blob tidak tersedia.");
    }
  } catch {
    /* Strategy 3: Native anchor fallback */
    showToast("warn", "Mengalihkan ke unduhan sistem…");
    const a = Object.assign(document.createElement("a"), {
      href: url + (url.includes("?") ? "&dl=1" : "?dl=1"),
      target: "_blank",
      rel: "noopener noreferrer",
    });
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } finally {
    if (blobUrl) setTimeout(() => URL.revokeObjectURL(blobUrl), 9000);
    btnEl.disabled = false;
    btnEl.innerHTML = origHTML;
    lucide.createIcons();
  }
}

/* ── Enter key ── */
$("url-input").addEventListener("keydown", (e) => {
  if (e.key === "Enter") handleFetch();
});
