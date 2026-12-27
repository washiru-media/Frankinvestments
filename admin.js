(() => {
  const $ = (id) => document.getElementById(id);
  const db = window.supabase?.createClient(window.FRANK_SUPABASE_URL, window.FRANK_SUPABASE_ANON_KEY);
  let selectedId = null;
  let applications = [];
  const escapeHtml = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
  const money = (n) => new Intl.NumberFormat("en-KE", { style: "currency", currency: "KES", maximumFractionDigits: 0 }).format(Number(n || 0));
  const toast = (text) => { $("adminToast").textContent = text; $("adminToast").classList.add("show"); setTimeout(() => $("adminToast").classList.remove("show"), 3500); };
  const msg = (text, type = "") => { $("adminLoginMessage").textContent = text; $("adminLoginMessage").className = `form-message ${type}`; };
  const statusClass = (s) => String(s || "").toLowerCase().replace(/\s+/g, "-");

  $("adminLoginForm").addEventListener("submit", async (e) => {
    e.preventDefault(); if (!db) return msg("Supabase is not configured.", "error");
    const btn = $("adminLoginSubmit"); btn.disabled = true; btn.textContent = "Checking access…"; msg("");
    try {
      const { data, error } = await db.auth.signInWithPassword({ email: $("adminEmail").value.trim(), password: $("adminPassword").value });
      if (error) throw error;
      const { data: isAdmin, error: roleError } = await db.rpc("is_admin");
      if (roleError) throw new Error("Could not verify administrator role. Confirm the database setup is complete.");
      if (!isAdmin) { await db.auth.signOut(); throw new Error("This account has not been granted administrator access."); }
      $("adminLoginCard").classList.add("hidden"); $("adminDashboard").classList.remove("hidden"); $("adminSignOut").classList.remove("hidden");
      await loadApplications();
    } catch (error) { msg(error.message || "Sign in failed.", "error"); }
    finally { btn.disabled = false; btn.textContent = "Access dashboard ↗"; }
  });
  $("adminSignOut").addEventListener("click", async () => { await db.auth.signOut(); location.reload(); });
  $("refreshApplications").addEventListener("click", loadApplications);
  $("statusFilter").addEventListener("change", renderList);

  async function loadApplications() {
    $("adminApplicationList").innerHTML = '<p class="muted">Loading applications…</p>';
    const { data, error } = await db.from("loan_applications").select("*").order("created_at", { ascending: false }).limit(200);
    if (error) { $("adminApplicationList").innerHTML = `<p class="form-message error">${escapeHtml(error.message)}</p>`; return; }
    applications = data || [];
    $("statTotal").textContent = applications.length;
    $("statSubmitted").textContent = applications.filter(a => a.status === "Submitted").length;
    $("statReview").textContent = applications.filter(a => a.status === "Under Review").length;
    $("statApproved").textContent = applications.filter(a => ["Approved", "Disbursed"].includes(a.status)).length;
    renderList();
    if (selectedId) { const current = applications.find(a => a.id === selectedId); if (current) renderDetail(current); else clearDetail(); }
  }

  function renderList() {
    const filter = $("statusFilter").value;
    const filtered = applications.filter(a => filter === "all" || a.status === filter);
    if (!filtered.length) { $("adminApplicationList").innerHTML = '<div class="empty-list"><strong>No applications found</strong><p>There are no records for this filter.</p></div>'; return; }
    $("adminApplicationList").innerHTML = filtered.map(a => `<button class="admin-app-row ${selectedId === a.id ? "selected" : ""}" data-id="${a.id}"><span class="app-avatar">${escapeHtml((a.customer_name || "C").slice(0,1).toUpperCase())}</span><span class="app-row-main"><strong>${escapeHtml(a.customer_name)}</strong><small>${escapeHtml(a.item_name)} · ${new Date(a.created_at).toLocaleDateString("en-KE")}</small></span><span class="app-row-side"><b>${money(a.loan_amount_requested)}</b><small class="status-pill ${statusClass(a.status)}">${escapeHtml(a.status)}</small></span></button>`).join("");
    document.querySelectorAll(".admin-app-row").forEach(btn => btn.addEventListener("click", () => {
      selectedId = btn.dataset.id; renderList(); const app = applications.find(a => a.id === selectedId); if (app) renderDetail(app);
    }));
  }

  function clearDetail() { $("reviewPanel").innerHTML = '<div class="empty-review"><span>◎</span><h2>Select an application</h2><p>Customer and item details will appear here.</p></div>'; }
  async function renderDetail(app) {
    const photos = [];
    for (const path of (app.photo_paths || [])) {
      const { data } = await db.storage.from(window.FRANK_STORAGE_BUCKET).createSignedUrl(path, 900);
      if (data?.signedUrl) photos.push(data.signedUrl);
    }
    $("reviewPanel").innerHTML = `
      <div class="review-head"><div><div class="modal-kicker">APPLICATION RECORD</div><h2>${escapeHtml(app.item_name)}</h2><p>Ref: ${escapeHtml(app.id.slice(0,8).toUpperCase())}</p></div><span class="status-pill ${statusClass(app.status)}">${escapeHtml(app.status)}</span></div>
      <div class="review-customer"><strong>${escapeHtml(app.customer_name)}</strong><a href="mailto:${encodeURIComponent(app.customer_email || "")}">${escapeHtml(app.customer_email || "No email")}</a><a href="tel:${escapeHtml(app.customer_phone)}">${escapeHtml(app.customer_phone)}</a></div>
      <div class="detail-grid"><div><small>CATEGORY</small><strong>${escapeHtml(app.item_category)}</strong></div><div><small>ESTIMATED ITEM VALUE</small><strong>${money(app.estimated_item_value)}</strong></div><div><small>LOAN REQUESTED</small><strong>${money(app.loan_amount_requested)}</strong></div><div><small>SUBMITTED</small><strong>${new Date(app.created_at).toLocaleString("en-KE")}</strong></div></div>
      <div class="item-description"><small>ITEM DESCRIPTION</small><p>${escapeHtml(app.item_description)}</p></div>
      <div class="photo-gallery">${photos.length ? photos.map(url => `<a href="${url}" target="_blank" rel="noreferrer"><img src="${url}" alt="Customer item photo"></a>`).join("") : '<p class="muted">No accessible photos.</p>'}</div>
      <form id="reviewForm" class="review-form">
        <div class="review-form-grid"><label>Application status<select id="reviewStatus">${["Submitted","Under Review","Verification","Approved","Declined","Disbursed"].map(s => `<option ${app.status === s ? "selected" : ""}>${s}</option>`).join("")}</select></label>
        <label>Approved amount (KES)<input id="approvedAmount" type="number" min="0" step="1" value="${app.approved_amount ?? ""}" placeholder="0"></label>
        <label>Disbursed amount (KES)<input id="disbursedAmount" type="number" min="0" step="1" value="${app.disbursed_amount ?? ""}" placeholder="0"></label>
        <label class="full-field">Internal notes<textarea id="adminNotes" rows="3" maxlength="3000" placeholder="Record assessment notes or next steps…">${escapeHtml(app.admin_notes || "")}</textarea></label></div>
        <button class="button button-gold button-full" type="submit" id="saveReview">Save application update ↗</button><p class="form-message" id="reviewMessage" role="status"></p>
      </form>`;
    $("reviewForm").addEventListener("submit", saveReview);
  }

  async function saveReview(event) {
    event.preventDefault();
    const btn = $("saveReview"), status = $("reviewStatus").value;
    const approved = $("approvedAmount").value === "" ? null : Number($("approvedAmount").value);
    const disbursed = $("disbursedAmount").value === "" ? null : Number($("disbursedAmount").value);
    if ((approved !== null && approved < 0) || (disbursed !== null && disbursed < 0)) return setReviewMessage("Amounts cannot be negative.", "error");
    if (status === "Disbursed" && (!disbursed || disbursed <= 0)) return setReviewMessage("Enter the amount disbursed before marking this application as Disbursed.", "error");
    btn.disabled = true; btn.textContent = "Saving…";
    const { error } = await db.from("loan_applications").update({
      status, approved_amount: approved, disbursed_amount: disbursed, admin_notes: $("adminNotes").value.trim() || null, updated_at: new Date().toISOString()
    }).eq("id", selectedId);
    btn.disabled = false; btn.textContent = "Save application update ↗";
    if (error) return setReviewMessage(error.message, "error");
    setReviewMessage("Application updated successfully.", "success"); toast("Application update saved."); await loadApplications();
  }
  function setReviewMessage(text, type) { const el = $("reviewMessage"); if (el) { el.textContent = text; el.className = `form-message ${type}`; } }

  db?.auth.getSession().then(async ({ data }) => {
    if (!data.session) return;
    const { data: allowed, error } = await db.rpc("is_admin");
    if (!error && allowed) {
      $("adminLoginCard").classList.add("hidden"); $("adminDashboard").classList.remove("hidden"); $("adminSignOut").classList.remove("hidden"); await loadApplications();
    } else { await db.auth.signOut(); }
  });
})();