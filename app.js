(() => {
  const $ = (id) => document.getElementById(id);
  const supabaseReady = Boolean(window.supabase && window.FRANK_SUPABASE_URL && window.FRANK_SUPABASE_ANON_KEY);
  const db = supabaseReady ? window.supabase.createClient(window.FRANK_SUPABASE_URL, window.FRANK_SUPABASE_ANON_KEY) : null;
  let currentUser = null;
  let authMode = "signin";

  const toast = (message) => {
    const el = $("toast"); if (!el) return;
    el.textContent = message; el.classList.add("show");
    window.setTimeout(() => el.classList.remove("show"), 3600);
  };
  const showModal = (id) => { const el = $(id); if (el) { el.classList.add("open"); el.setAttribute("aria-hidden", "false"); document.body.classList.add("modal-open"); } };
  const closeModal = (id) => { const el = $(id); if (el) { el.classList.remove("open"); el.setAttribute("aria-hidden", "true"); if (!document.querySelector(".modal-backdrop.open")) document.body.classList.remove("modal-open"); } };
  const message = (id, text, type = "") => { const el = $(id); if (el) { el.textContent = text; el.className = `form-message ${type}`; } };
  const money = (n) => new Intl.NumberFormat("en-KE", { style: "currency", currency: "KES", maximumFractionDigits: 0 }).format(Number(n || 0));
  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));

  if (!db) {
    console.error("Supabase configuration missing.");
    toast("The application service is not configured. Please contact us.");
  }

  $("year").textContent = new Date().getFullYear();
  $("menuToggle").addEventListener("click", () => $("mainNav").classList.toggle("nav-open"));
  document.querySelectorAll("#mainNav a").forEach((a) => a.addEventListener("click", () => $("mainNav").classList.remove("nav-open")));
  document.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => closeModal(b.dataset.close)));
  document.querySelectorAll(".modal-backdrop").forEach((backdrop) => backdrop.addEventListener("click", (e) => { if (e.target === backdrop) closeModal(backdrop.id); }));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") document.querySelectorAll(".modal-backdrop.open").forEach((m) => closeModal(m.id)); });

  const openAuth = (mode = "signin") => {
    if (currentUser) return openAccount();
    setAuthMode(mode); showModal("authModal");
  };
  const openApply = async () => {
    if (!db) return toast("The application service is not configured yet.");
    if (!currentUser) { openAuth("signup"); message("authMessage", "Create an account or sign in to continue."); return; }
    closeModal("authModal");
    const { data } = await db.from("profiles").select("full_name, phone").eq("user_id", currentUser.id).maybeSingle();
    if (data) { $("customerName").value = data.full_name || ""; $("customerPhone").value = data.phone || ""; }
    showModal("applicationModal");
  };
  $("navLogin").addEventListener("click", () => openAuth("signin"));
  ["navApply", "heroApply", "ctaApply"].forEach((id) => $(id).addEventListener("click", openApply));
  $("authForm").addEventListener("submit", handleAuth);
  $("accountNewApplication").addEventListener("click", () => { closeModal("accountModal"); openApply(); });
  $("signOut").addEventListener("click", async () => { if (db) await db.auth.signOut(); currentUser = null; closeModal("accountModal"); toast("You have signed out."); });
  $("itemPhotos").addEventListener("change", () => {
    const files = [...$("itemPhotos").files];
    $("uploadCount").textContent = files.length ? `${files.length} photo${files.length === 1 ? "" : "s"} selected` : "No photos selected";
  });
  $("applicationForm").addEventListener("submit", submitApplication);

  document.querySelectorAll("[data-auth-tab]").forEach((tab) => tab.addEventListener("click", () => setAuthMode(tab.dataset.authTab)));

  function setAuthMode(mode) {
    authMode = mode;
    document.querySelectorAll("[data-auth-tab]").forEach((tab) => tab.classList.toggle("active", tab.dataset.authTab === mode));
    $("authTitle").innerHTML = mode === "signin" ? "Welcome<br><span>back.</span>" : "Create your<br><span>account.</span>";
    $("signupNameWrap").classList.toggle("hidden", mode !== "signup");
    $("authPassword").autocomplete = mode === "signin" ? "current-password" : "new-password";
    $("authSubmit").innerHTML = mode === "signin" ? "Sign in <span>↗</span>" : "Create account <span>↗</span>";
    message("authMessage", "");
  }

  async function handleAuth(event) {
    event.preventDefault();
    if (!db) return;
    const email = $("authEmail").value.trim();
    const password = $("authPassword").value;
    const button = $("authSubmit"); button.disabled = true; button.textContent = "Please wait…";
    message("authMessage", "");
    try {
      if (authMode === "signup") {
        const fullName = $("authName").value.trim();
        if (!fullName) throw new Error("Please enter your full name.");
        const { data, error } = await db.auth.signUp({ email, password, options: { data: { full_name: fullName } } });
        if (error) throw error;
        if (data.session) {
          currentUser = data.user;
          await saveProfile(fullName, "");
          closeModal("authModal"); toast("Account created. You can now apply.");
        } else {
          message("authMessage", "Account created. Check your email for the verification link, then sign in.", "success");
        }
      } else {
        const { data, error } = await db.auth.signInWithPassword({ email, password });
        if (error) throw error;
        currentUser = data.user; closeModal("authModal"); toast("Signed in successfully."); await openAccount();
      }
    } catch (error) { message("authMessage", error.message || "Unable to authenticate. Please try again.", "error"); }
    finally { button.disabled = false; setAuthMode(authMode); }
  }

  async function saveProfile(fullName, phone) {
    if (!currentUser) return;
    const { error } = await db.from("profiles").upsert({ user_id: currentUser.id, full_name: fullName, phone: phone || null }, { onConflict: "user_id" });
    if (error) console.warn("Profile save:", error.message);
  }

  async function openAccount() {
    if (!currentUser) return openAuth("signin");
    $("accountUser").textContent = currentUser.email || "";
    $("applicationList").innerHTML = '<p class="muted">Loading your applications…</p>';
    showModal("accountModal");
    const { data, error } = await db.from("loan_applications").select("id,item_name,loan_amount_requested,status,created_at,admin_notes").order("created_at", { ascending: false });
    if (error) { $("applicationList").innerHTML = `<p class="form-message error">${escapeHtml(error.message)}</p>`; return; }
    if (!data.length) { $("applicationList").innerHTML = '<div class="empty-list"><span>＋</span><strong>No applications yet</strong><p>Your submitted applications will appear here.</p></div>'; return; }
    $("applicationList").innerHTML = data.map((app) => `<article class="customer-app"><div><strong>${escapeHtml(app.item_name)}</strong><small>${new Date(app.created_at).toLocaleDateString("en-KE")} · ${money(app.loan_amount_requested)}</small></div><span class="status-pill ${statusClass(app.status)}">${escapeHtml(app.status)}</span>${app.admin_notes ? `<p>${escapeHtml(app.admin_notes)}</p>` : ""}</article>`).join("");
  }

  function statusClass(status) { return String(status || "").toLowerCase().replace(/\s+/g, "-"); }

  async function submitApplication(event) {
    event.preventDefault();
    if (!db || !currentUser) return toast("Please sign in before submitting.");
    const files = [...$("itemPhotos").files];
    if (files.length < 3 || files.length > 8) return message("applicationMessage", "Please select between 3 and 8 photos.", "error");
    const maxBytes = 8 * 1024 * 1024;
    if (files.some((f) => f.size > maxBytes)) return message("applicationMessage", "Each image must be 8MB or smaller.", "error");
    if (files.some((f) => !["image/jpeg", "image/png", "image/webp"].includes(f.type))) return message("applicationMessage", "Only JPG, PNG or WEBP images are accepted.", "error");
    const requested = Number($("loanAmount").value), estimated = Number($("itemValue").value);
    if (requested <= 0 || estimated <= 0 || requested > estimated) return message("applicationMessage", "Enter valid amounts. The requested loan must not exceed the estimated item value.", "error");
    const button = $("applicationSubmit"); button.disabled = true; button.textContent = "Uploading securely…";
    message("applicationMessage", "Uploading your item photos. Please keep this window open.");
    try {
      await saveProfile($("customerName").value.trim(), $("customerPhone").value.trim());
      const applicationId = crypto.randomUUID();
      const photoPaths = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const ext = file.name.split(".").pop().toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
        const path = `${currentUser.id}/${applicationId}/${i + 1}-${crypto.randomUUID()}.${ext}`;
        const { error } = await db.storage.from(window.FRANK_STORAGE_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
        if (error) throw error;
        photoPaths.push(path);
      }
      const payload = {
        id: applicationId, user_id: currentUser.id, customer_name: $("customerName").value.trim(),
        customer_email: currentUser.email || "", customer_phone: $("customerPhone").value.trim(),
        item_name: $("itemName").value.trim(), item_category: $("itemCategory").value,
        item_description: $("itemDescription").value.trim(), estimated_item_value: estimated,
        loan_amount_requested: requested, photo_paths: photoPaths, status: "Submitted"
      };
      const { error } = await db.from("loan_applications").insert(payload);
      if (error) throw error;
      $("applicationForm").reset(); $("uploadCount").textContent = "No photos selected";
      closeModal("applicationModal"); toast("Application submitted successfully."); await openAccount();
    } catch (error) {
      console.error(error);
      message("applicationMessage", error.message || "We couldn't submit your application. Please try again.", "error");
    } finally { button.disabled = false; button.innerHTML = 'Submit application <span>↗</span>'; }
  }

  db?.auth.getSession().then(({ data }) => {
    currentUser = data.session?.user || null;
  });
  db?.auth.onAuthStateChange((_event, session) => { currentUser = session?.user || null; });

  const observer = new IntersectionObserver((entries) => entries.forEach((entry) => {
    if (entry.isIntersecting) { entry.target.classList.add("visible"); observer.unobserve(entry.target); }
  }), { threshold: 0.12 });
  document.querySelectorAll(".reveal").forEach((el) => observer.observe(el));
})();