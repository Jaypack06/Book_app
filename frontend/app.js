/* Dog-Ear frontend — vanilla JS, no framework.
 *
 * Flow: scan a cover -> crop it -> identify the book -> confirm ->
 * the cover folds into a badge -> post about it.
 */

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

function esc(text) {
  return String(text ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

async function api(path, options = {}) {
  const resp = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!resp.ok) throw new Error(`${resp.status} ${resp.statusText}`);
  return resp.json();
}

function timeAgo(iso) {
  const secs = (Date.now() - new Date(iso)) / 1000;
  if (secs < 3600) return `${Math.max(1, Math.round(secs / 60))} min ago`;
  if (secs < 86400) return `${Math.round(secs / 3600)} hours ago`;
  return `${Math.round(secs / 86400)} days ago`;
}

function tokensFor(pages) {
  return Math.max(1, Math.round((pages || 0) / 10));
}

/* ================= Views ================= */

const views = $$(".view");
const navLinks = $$("[data-view]");

function showView(id, push = true) {
  views.forEach((v) => v.classList.toggle("is-active", v.id === id));
  navLinks.forEach((l) => l.classList.toggle("is-active", l.dataset.view === id));
  window.scrollTo(0, 0);
  if (push) history.pushState(null, "", `#${id}`);
  if (id === "feed") loadFeed();
  if (id === "profile") loadProfile();
}

navLinks.forEach((l) =>
  l.addEventListener("click", (e) => {
    e.preventDefault();
    showView(l.dataset.view);
  })
);
addEventListener("popstate", () => {
  const id = location.hash.slice(1) || "feed";
  if (document.getElementById(id)) showView(id, false);
});

/* ================= Feed ================= */

function coverBadgeHTML(url, gold = false) {
  if (!url) return `<span class="stamp stamp--gold" aria-hidden="true">★</span>`;
  return `<span class="cover-badge${gold ? " cover-badge--gold" : ""}" aria-hidden="true">
            <img src="${esc(url)}" alt="">
          </span>`;
}

function postHTML(post) {
  const initials = post.user.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  const cover = post.cover_url
    ? `<img class="cover-img" src="${esc(post.cover_url)}" alt="Cover of ${esc(post.title)}">`
    : `<div class="cover cover--placeholder" role="img" aria-label="Book cover"></div>`;
  const badge = post.badge
    ? `<div class="post__badge">${coverBadgeHTML(post.cover_url, true)}
         <p>Earned <strong>${esc(post.badge)}</strong></p></div>`
    : "";
  return `
  <article class="post">
    <header class="post__head">
      <div class="avatar" aria-hidden="true">${esc(initials)}</div>
      <div>
        <p class="post__user">${esc(post.user)}</p>
        <p class="post__meta">Finished a book · ${timeAgo(post.created_at)}</p>
      </div>
    </header>
    <div class="post__body">
      ${cover}
      <div class="post__info">
        <h2 class="post__title">${esc(post.title)}</h2>
        <p class="post__author">${esc(post.author)}</p>
        <dl class="stats">
          <div><dt>Pages</dt><dd>${post.pages}</dd></div>
          <div><dt>Tokens</dt><dd>+${post.tokens}</dd></div>
        </dl>
      </div>
    </div>
    ${post.note ? `<p class="post__note">${esc(post.note)}</p>` : ""}
    ${badge}
    <footer class="post__actions">
      <button class="action" data-cheer="${post.id}">Cheer <span>${post.cheers}</span></button>
      <button class="action" data-addlist="${esc(post.title)}">Add to my list</button>
    </footer>
  </article>`;
}

async function loadFeed() {
  try {
    const posts = await api("/api/feed");
    $("#feed-list").innerHTML = posts.map(postHTML).join("");
    $("#feed-empty").hidden = posts.length > 0;
    $$("[data-cheer]").forEach((btn) =>
      btn.addEventListener("click", async () => {
        const { cheers } = await api(`/api/posts/${btn.dataset.cheer}/cheer`, { method: "POST" });
        btn.querySelector("span").textContent = cheers;
      })
    );
    $$("[data-addlist]").forEach((btn) =>
      btn.addEventListener("click", () => {
        showView("log");
        switchTab("search");
        $("#search-q").value = btn.dataset.addlist;
        $("#search-form").requestSubmit();
      })
    );
  } catch {
    $("#feed-list").innerHTML = `<p class="empty">Couldn't load the feed. Is the backend running?</p>`;
  }
}

/* ================= Profile ================= */

let profileData = null;

async function loadProfile() {
  try {
    const [profile, books] = await Promise.all([api("/api/profile"), api("/api/books")]);
    profileData = profile;
    $("#profile-title").textContent = profile.name;
    $("#profile-handle").textContent = `@${profile.handle}`;
    $("#profile-avatar").textContent =
      profile.name.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase() || "YO";
    $("#stat-books").textContent = profile.stats.books;
    $("#stat-pages").textContent = profile.stats.pages.toLocaleString();
    $("#stat-tokens").textContent = profile.stats.tokens.toLocaleString();
    $("#stat-streak").textContent = `${profile.stats.streak} day${profile.stats.streak === 1 ? "" : "s"}`;
    $("#nav-tokens").textContent = `${profile.stats.tokens.toLocaleString()} tokens`;

    $("#cover-badges").innerHTML = books.map((b) => `
      <li class="badge">
        <button type="button" data-book="${b.id}" aria-label="Cover badge for ${esc(b.title)}">
          ${coverBadgeHTML(b.cover_url)}
        </button>
        <span class="badge__name">${esc(b.title)}</span>
      </li>`).join("");
    $("#cover-badges-empty").hidden = books.length > 0;

    $("#achievement-badges").innerHTML = profile.badges.map((b) => `
      <li class="badge${b.earned ? "" : " badge--locked"}">
        <span class="stamp ${b.earned ? "stamp--gold" : ""}" aria-hidden="true">${b.earned ? "★" : "?"}</span>
        <span class="badge__name">${esc(b.name)}</span>
        ${b.earned ? "" : `<span class="badge__progress">${b.progress}/${b.target}</span>`}
      </li>`).join("");

    $("#shelf").innerHTML = books.slice(0, 8).map((b) =>
      b.cover_url
        ? `<li><img class="cover-img" src="${esc(b.cover_url)}" alt="Cover of ${esc(b.title)}"></li>`
        : `<li class="cover cover--placeholder" aria-label="Book cover"></li>`
    ).join("");
  } catch {
    /* backend offline — leave placeholders */
  }
}

$("#edit-profile").addEventListener("click", () => {
  const form = $("#profile-form");
  form.hidden = !form.hidden;
  if (profileData) {
    $("#p-name").value = profileData.name;
    $("#p-handle").value = profileData.handle;
  }
});

$("#profile-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  await api("/api/profile", {
    method: "PUT",
    body: JSON.stringify({ name: $("#p-name").value, handle: $("#p-handle").value }),
  });
  $("#profile-form").hidden = true;
  loadProfile();
});

/* ================= Log: tabs ================= */

function switchTab(name) {
  $$(".tabs__btn").forEach((b) => b.classList.toggle("is-active", b.dataset.tab === name));
  ["cover", "search", "barcode", "manual"].forEach((t) =>
    $(`#panel-${t}`)?.classList.toggle("is-active", t === name)
  );
  if (name === "manual") showBookForm();
  if (name !== "barcode") stopBarcode();
}
$$(".tabs__btn").forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.tab)));

/* ================= Book form (shared confirm step) ================= */

// The cover that will fold into the badge: a cropped photo blob,
// or a catalog URL from search/ISBN.
let pendingCover = null; // { blob } or { url }
let pendingBookId = null;

function setPreviewCover(src) {
  const img = $("#preview-cover");
  if (src) {
    img.src = src;
    img.hidden = false;
    $("#preview-placeholder").hidden = true;
  } else {
    img.hidden = true;
    $("#preview-placeholder").hidden = false;
  }
}

function fillBookForm(book) {
  $("#f-title").value = book.title || "";
  $("#f-author").value = book.author || "";
  $("#f-pages").value = book.pages || "";
  if (book.genre) $("#f-genre").value = book.genre;
  updateReward();
  showBookForm();
}

function showBookForm() {
  $("#book-form").hidden = false;
  $("#post-form").hidden = true;
  $("#book-form").scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth" });
}

function updateReward() {
  const pages = parseInt($("#f-pages").value, 10) || 0;
  const tokens = tokensFor(pages);
  $("#reward-stamp").textContent = `+${tokens}`;
  $("#reward-text").innerHTML = pages
    ? `This book earns <strong>${tokens} tokens</strong>.`
    : "Enter the page count to see your reward.";
}
$("#f-pages").addEventListener("input", updateReward);
$("#f-genre").addEventListener("change", updateReward);

$("#book-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const submitBtn = e.target.querySelector('[type="submit"]');
  submitBtn.disabled = true;
  try {
    let coverUrl = "";
    if (pendingCover?.blob) {
      const form = new FormData();
      form.append("file", pendingCover.blob, "cover.jpg");
      const resp = await fetch("/api/covers", { method: "POST", body: form });
      coverUrl = (await resp.json()).url;
    } else if (pendingCover?.url) {
      coverUrl = pendingCover.url;
    }

    const result = await api("/api/books", {
      method: "POST",
      body: JSON.stringify({
        title: $("#f-title").value.trim(),
        author: $("#f-author").value.trim(),
        pages: parseInt($("#f-pages").value, 10) || 0,
        genre: $("#f-genre").value,
        cover_url: coverUrl,
        days_to_read: parseInt($("#f-days").value, 10) || null,
      }),
    });
    pendingBookId = result.book.id;
    await playFold(result.book, result.new_badges);
    $("#book-form").hidden = true;
    $("#post-form").hidden = false;
    $("#post-form").scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth" });
  } catch {
    alert("Couldn't save the book. Is the backend running?");
  } finally {
    submitBtn.disabled = false;
  }
});

$("#post-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  await api("/api/posts", {
    method: "POST",
    body: JSON.stringify({ book_id: pendingBookId, note: $("#post-note").value.trim() }),
  });
  resetLogFlow();
  showView("feed");
});

$("#post-skip").addEventListener("click", () => {
  resetLogFlow();
  showView("profile");
});

function resetLogFlow() {
  pendingCover = null;
  pendingBookId = null;
  $("#book-form").reset();
  $("#post-form").reset();
  $("#post-form").hidden = true;
  $("#crop-step").hidden = true;
  setPreviewCover(null);
  updateReward();
}

/* ================= The fold ================= */

function countUp(el, from, to, ms = 800) {
  if (reducedMotion) { el.textContent = to.toLocaleString(); return; }
  const start = performance.now();
  const tick = (now) => {
    const t = Math.min(1, (now - start) / ms);
    el.textContent = Math.round(from + (to - from) * t).toLocaleString();
    if (t < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

async function playFold(book, newBadges) {
  const stage = $("#fold-stage");
  const cover = $("#fold-cover");
  const badge = $("#fold-badge");
  const caption = $("#fold-caption");
  const src = book.cover_url || "";

  $("#fold-img").src = src;
  $("#fold-badge-img").src = src;
  badge.classList.toggle("cover-badge--gold", newBadges.length > 0);
  cover.hidden = false;
  badge.hidden = true;
  caption.textContent = "";
  stage.hidden = false;

  const tokensBefore = profileData?.stats.tokens ?? 0;

  if (reducedMotion || !src) {
    cover.hidden = true;
    badge.hidden = false;
    caption.textContent = `+${book.tokens} tokens`;
    await new Promise((r) => setTimeout(r, 900));
  } else {
    // 1) The cover folds (dog-ear crease, rotate away).
    const crease = cover.querySelector(".fold-crease");
    await Promise.all([
      cover.animate(
        [
          { transform: "rotateY(0deg) scale(1)" },
          { transform: "rotateY(-58deg) scale(.94)", offset: .55 },
          { transform: "rotateY(-92deg) scale(.6)" },
        ],
        { duration: 650, easing: "ease-in", fill: "forwards" }
      ).finished,
      crease.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 650, fill: "forwards" }).finished,
    ]);

    // 2) It becomes the badge: stamp press with a little overshoot.
    cover.hidden = true;
    badge.hidden = false;
    await badge.animate(
      [
        { transform: "rotate(-8deg) scale(.6)", opacity: 0 },
        { transform: "rotate(-8deg) scale(1.12)", opacity: 1, offset: .6 },
        { transform: "rotate(-8deg) scale(1)" },
      ],
      { duration: 420, easing: "ease-out", fill: "forwards" }
    ).finished;

    caption.textContent = newBadges.length
      ? `+${book.tokens} tokens · ${newBadges.map((b) => b.name).join(", ")}!`
      : `+${book.tokens} tokens`;

    // 3) The badge flies to the Profile nav item.
    const from = badge.getBoundingClientRect();
    const to = $("#nav-profile").getBoundingClientRect();
    const dx = to.left + to.width / 2 - (from.left + from.width / 2);
    const dy = to.top + to.height / 2 - (from.top + from.height / 2);
    await badge.animate(
      [
        { transform: "rotate(-8deg) translate(0,0) scale(1)", opacity: 1 },
        { transform: `rotate(-8deg) translate(${dx}px, ${dy}px) scale(.22)`, opacity: .9 },
      ],
      { duration: 700, easing: "cubic-bezier(.5,-0.1,.3,1)", fill: "forwards" }
    ).finished;
  }

  stage.hidden = true;
  cover.getAnimations().forEach((a) => a.cancel());
  badge.getAnimations().forEach((a) => a.cancel());
  countUp($("#stat-tokens"), tokensBefore, tokensBefore + book.tokens);
  loadProfile();
}

/* ================= Cover scan + crop ================= */

const cropBox = $("#crop-box");
const cropImg = $("#crop-img");
const cropPolygon = $("#crop-polygon");
const handles = $$(".crop__handle");
// Corners in normalized image coords: TL, TR, BR, BL.
let corners = [
  { x: .08, y: .08 }, { x: .92, y: .08 }, { x: .92, y: .92 }, { x: .08, y: .92 },
];
let photoFile = null;

function drawCrop() {
  const w = cropImg.clientWidth, h = cropImg.clientHeight;
  const svg = $("#crop-outline");
  svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
  cropPolygon.setAttribute("points", corners.map((c) => `${c.x * w},${c.y * h}`).join(" "));
  handles.forEach((handle, i) => {
    handle.style.left = `${corners[i].x * 100}%`;
    handle.style.top = `${corners[i].y * 100}%`;
  });
}

handles.forEach((handle, i) => {
  handle.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    const move = (ev) => {
      const rect = cropBox.getBoundingClientRect();
      corners[i] = {
        x: Math.min(1, Math.max(0, (ev.clientX - rect.left) / rect.width)),
        y: Math.min(1, Math.max(0, (ev.clientY - rect.top) / rect.height)),
      };
      drawCrop();
    };
    const up = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
  });
});

/** Rough auto-crop: bounding box of pixels that differ from the photo's
 *  corner (background) color. The user can always drag to fix it. */
function autoCorners(img) {
  const W = 160, H = Math.round(160 * img.naturalHeight / img.naturalWidth);
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0, W, H);
  const data = ctx.getImageData(0, 0, W, H).data;
  const px = (x, y) => { const i = (y * W + x) * 4; return [data[i], data[i + 1], data[i + 2]]; };
  const bg = px(2, 2).map((v, i) => (v + px(W - 3, 2)[i] + px(2, H - 3)[i] + px(W - 3, H - 3)[i]) / 4);
  let minX = W, minY = H, maxX = 0, maxY = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = px(x, y);
    const dist = Math.abs(p[0] - bg[0]) + Math.abs(p[1] - bg[1]) + Math.abs(p[2] - bg[2]);
    if (dist > 90) {
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
  }
  const wFrac = (maxX - minX) / W, hFrac = (maxY - minY) / H;
  if (wFrac < .15 || hFrac < .15 || wFrac > .98) {
    return [{ x: .08, y: .08 }, { x: .92, y: .08 }, { x: .92, y: .92 }, { x: .08, y: .92 }];
  }
  return [
    { x: minX / W, y: minY / H }, { x: maxX / W, y: minY / H },
    { x: maxX / W, y: maxY / H }, { x: minX / W, y: maxY / H },
  ];
}

/** Perspective-warp the quad to a clean 400x600 cover. */
function warpCover(img, quad) {
  const W = 400, H = 600;
  const src = document.createElement("canvas");
  src.width = img.naturalWidth; src.height = img.naturalHeight;
  const sctx = src.getContext("2d");
  sctx.drawImage(img, 0, 0);
  const sdata = sctx.getImageData(0, 0, src.width, src.height);

  const pts = quad.map((c) => [c.x * src.width, c.y * src.height]);
  const dst = [[0, 0], [W, 0], [W, H], [0, H]];
  const Hm = homography(dst, pts); // output pixel -> source pixel

  const out = document.createElement("canvas");
  out.width = W; out.height = H;
  const octx = out.getContext("2d");
  const odata = octx.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const [sx, sy] = applyHomography(Hm, x, y);
    const oi = (y * W + x) * 4;
    const [r, g, b] = sampleBilinear(sdata, sx, sy);
    odata.data[oi] = r; odata.data[oi + 1] = g; odata.data[oi + 2] = b; odata.data[oi + 3] = 255;
  }
  octx.putImageData(odata, 0, 0);
  return out;
}

/* Homography helpers (solve an 8x8 linear system) */
function homography(from, to) {
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = from[i], [u, v] = to[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  const h = solveLinear(A, b);
  return [...h, 1];
}
function applyHomography(H, x, y) {
  const w = H[6] * x + H[7] * y + H[8];
  return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
}
function solveLinear(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    [M[col], M[piv]] = [M[piv], M[col]];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r][col] / M[col][col];
      for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}
function sampleBilinear(imgData, x, y) {
  const { width, height, data } = imgData;
  x = Math.min(width - 1.001, Math.max(0, x));
  y = Math.min(height - 1.001, Math.max(0, y));
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const px = (xx, yy) => { const i = (yy * width + xx) * 4; return [data[i], data[i + 1], data[i + 2]]; };
  const top = px(x0, y0).map((v, i) => v * (1 - fx) + px(x0 + 1, y0)[i] * fx);
  const bot = px(x0, y0 + 1).map((v, i) => v * (1 - fx) + px(x0 + 1, y0 + 1)[i] * fx);
  return top.map((v, i) => Math.round(v * (1 - fy) + bot[i] * fy));
}

async function identifyPhoto(file) {
  const status = $("#identify-status");
  const box = $("#candidates");
  status.textContent = "Reading the cover…";
  box.innerHTML = "";
  $("#scanline").hidden = false;
  try {
    const form = new FormData();
    form.append("file", file);
    const resp = await fetch("/api/identify", { method: "POST", body: form });
    const { candidates } = await resp.json();
    if (!candidates.length) {
      status.textContent = "Couldn't identify it — adjust the crop, then tap “Use this cover” and fill in the details, or try Search.";
      return;
    }
    status.textContent = "Is this your book?";
    box.innerHTML = candidates.map((c, i) => `
      <button class="result" type="button" data-candidate="${i}">
        ${c.cover_url ? `<img class="cover-img" src="${esc(c.cover_url)}" alt="">` : `<span class="cover cover--placeholder"></span>`}
        <span>
          <span class="result__title">${esc(c.title)}</span><br>
          <span class="result__meta">${esc(c.author)} · ${c.pages || "?"} pages</span>
        </span>
      </button>`).join("");
    box.querySelectorAll("[data-candidate]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const c = candidates[Number(btn.dataset.candidate)];
        // Keep the scanned photo as the cover; take metadata from the match.
        fillBookForm(c);
        status.textContent = `Matched: ${c.title}. Adjust the crop if needed, then “Use this cover”.`;
      })
    );
  } catch {
    status.textContent = "Identification unavailable — fill in the details after cropping.";
  } finally {
    $("#scanline").hidden = true;
  }
}

function onPhotoChosen(file) {
  if (!file) return;
  photoFile = file;
  cropImg.src = URL.createObjectURL(file);
  cropImg.onload = () => {
    corners = autoCorners(cropImg);
    $("#crop-step").hidden = false;
    drawCrop();
    $("#crop-step").scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth" });
    identifyPhoto(file);
  };
}
$("#cover-input").addEventListener("change", (e) => onPhotoChosen(e.target.files[0]));
$("#cover-library").addEventListener("change", (e) => onPhotoChosen(e.target.files[0]));
addEventListener("resize", drawCrop);

$("#crop-confirm").addEventListener("click", () => {
  const canvas = warpCover(cropImg, corners);
  canvas.toBlob((blob) => {
    pendingCover = { blob };
    setPreviewCover(URL.createObjectURL(blob));
    showBookForm();
  }, "image/jpeg", .85);
});

$("#crop-retake").addEventListener("click", () => {
  $("#crop-step").hidden = true;
  photoFile = null;
  $("#cover-input").value = "";
  $("#cover-library").value = "";
});

/* ================= Search ================= */

$("#search-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const q = $("#search-q").value.trim();
  if (!q) return;
  const box = $("#search-results");
  box.innerHTML = `<p class="hint">Searching…</p>`;
  try {
    const results = await api(`/api/search?q=${encodeURIComponent(q)}`);
    if (!results.length) { box.innerHTML = `<p class="hint">No matches. Try the Manual tab.</p>`; return; }
    box.innerHTML = results.map((r, i) => `
      <button class="result" type="button" data-result="${i}">
        ${r.cover_url ? `<img class="cover-img" src="${esc(r.cover_url)}" alt="">` : `<span class="cover cover--placeholder"></span>`}
        <span>
          <span class="result__title">${esc(r.title)}</span><br>
          <span class="result__meta">${esc(r.author)} · ${r.pages || "?"} pages · ${esc(r.genre)}</span>
        </span>
      </button>`).join("");
    box.querySelectorAll("[data-result]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const r = results[Number(btn.dataset.result)];
        pendingCover = r.cover_url ? { url: r.cover_url } : null;
        setPreviewCover(r.cover_url);
        fillBookForm(r);
      })
    );
  } catch {
    box.innerHTML = `<p class="hint">Search failed. Is the backend running?</p>`;
  }
});

/* ================= Barcode ================= */

let barcodeScanner = null;

async function stopBarcode() {
  if (barcodeScanner) {
    try { await barcodeScanner.stop(); } catch { /* already stopped */ }
    barcodeScanner = null;
  }
}

$("#barcode-start").addEventListener("click", async () => {
  const status = $("#barcode-status");
  if (typeof Html5Qrcode === "undefined") {
    status.textContent = "Barcode library didn't load — type the ISBN instead.";
    return;
  }
  try {
    barcodeScanner = new Html5Qrcode("barcode-reader");
    await barcodeScanner.start(
      { facingMode: "environment" },
      { fps: 10, qrbox: { width: 260, height: 160 },
        formatsToSupport: [Html5QrcodeSupportedFormats.EAN_13, Html5QrcodeSupportedFormats.UPC_A] },
      async (decoded) => {
        await stopBarcode();
        lookupIsbn(decoded);
      },
      () => { /* per-frame misses are normal */ }
    );
    status.textContent = "Point the camera at the barcode on the back of the book.";
  } catch {
    status.textContent = "Camera unavailable or permission denied — type the ISBN instead, or use Scan cover.";
  }
});

async function lookupIsbn(isbn) {
  const status = $("#barcode-status");
  status.textContent = `Looking up ${isbn}…`;
  try {
    const book = await api(`/api/isbn/${encodeURIComponent(isbn)}`);
    pendingCover = book.cover_url ? { url: book.cover_url } : null;
    setPreviewCover(book.cover_url);
    fillBookForm(book);
    status.textContent = "";
  } catch {
    status.textContent = "No book found for that ISBN. Try Search.";
  }
}

$("#isbn-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const isbn = $("#isbn-q").value.trim();
  if (isbn) lookupIsbn(isbn);
});

/* ================= Boot ================= */

const startView = location.hash.slice(1);
showView(document.getElementById(startView) ? startView : "feed", false);
loadProfile();
