window.PicoPatientPreferences = (() => {
  const defaults = { scanSetup: "manual", reminderTime: null };
  const tehranClock = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const persianDigits = value => value.replace(/\d/g, digit => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]);
  const escape = value => String(value).replace(/[&<>"']/g, char => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]
  ));
  let context;
  let preferences = defaults;
  let available = false;
  let timer;

  function reset() {
    context = undefined;
    preferences = defaults;
    available = false;
    clearInterval(timer);
  }

  async function load(hooks) {
    reset();
    context = hooks;
    const patientId = hooks.state.user?.id;
    try {
      const { preferences: saved } = await hooks.api("patient.preferences");
      if (context !== hooks || hooks.state.user?.id !== patientId) return;
      preferences = saved;
      available = true;
      timer = setInterval(refreshReminder, 60_000);
    } catch {
      // The rest of the patient portal stays available during a connection or deployment delay.
    }
  }

  function get() {
    return preferences;
  }

  function tehranParts(timestamp) {
    const { year, month, day, hour, minute } = Object.fromEntries(
      tehranClock.formatToParts(timestamp).map(({ type, value }) => [type, value]),
    );
    return { date: `${year}-${month}-${day}`, time: `${hour}:${minute}` };
  }

  function reminderStep() {
    const state = context?.state;
    if (!preferences.reminderTime || state?.user?.role !== "patient") return null;
    const now = Date.now();
    const clock = tehranParts(now);
    if (clock.time < preferences.reminderTime) return null;
    const submitted = new Set(state.scans
      .filter(scan => scan.step_id && scan.review_result !== "recapture")
      .map(scan => scan.step_id));
    return state.steps.find(step => (
      step.event_type === "scan" && !step.completed_at && !step.paused_at
      && Number.isFinite(step.due_at) && now >= DantoRewards.start(step)
      && tehranParts(step.due_at).date <= clock.date && !submitted.has(step.id)
    ));
  }

  function reminderMarkup(step) {
    return `<div>
      <h2>یادآوری اسکن</h2>
      <p>${escape(step.title)}</p>
    </div>
    <button type="button" class="primary small" data-scan-step="${escape(step.id)}">شروع اسکن</button>`;
  }

  function renderHome() {
    const step = reminderStep();
    return `<section class="panel patient-scan-reminder" id="patient-scan-reminder"
      aria-label="یادآوری اسکن" aria-live="polite" data-step="${step ? escape(step.id) : ""}"
      ${step ? "" : "hidden"}>${step ? reminderMarkup(step) : ""}</section>`;
  }

  function refreshReminder() {
    const card = document.getElementById("patient-scan-reminder");
    if (!card || document.hidden) return;
    const step = reminderStep();
    if (card.dataset.step === (step?.id || "")) return;
    card.dataset.step = step?.id || "";
    card.innerHTML = step ? reminderMarkup(step) : "";
    card.hidden = !step;
  }

  function settings() {
    if (!available) return `<div class="patient-preferences-unavailable">
      <p>دریافت تنظیمات اسکن ممکن نشد.</p>
      <button type="button" class="outline small" data-reload-patient-preferences>تلاش دوباره</button>
    </div>`;
    const { scanSetup, reminderTime } = preferences;
    return `<form id="patient-preferences-form">
      <fieldset>
        <legend>روش عکس‌برداری</legend>
        <div class="patient-preference-options">
          <label><input type="radio" name="scanSetup" value="manual" ${scanSetup === "manual" ? "checked" : ""}> با دوربین گوشی</label>
          <label><input type="radio" name="scanSetup" value="scanbox-pro" ${scanSetup === "scanbox-pro" ? "checked" : ""}> با <bdi lang="en">ScanBox Pro</bdi></label>
        </div>
      </fieldset>
      <fieldset>
        <legend>یادآوری اسکن</legend>
        <label class="patient-preference-switch">
          <input type="checkbox" name="reminderEnabled" ${reminderTime ? "checked" : ""}>
          نمایش یادآوری در خانهٔ پنل
        </label>
        <div class="patient-reminder-time" ${reminderTime ? "" : "hidden"}>
          <label for="patient-reminder-time">ساعت یادآوری به وقت تهران</label>
          <input id="patient-reminder-time" type="time" name="reminderTime" dir="ltr"
            value="${reminderTime || "19:00"}" ${reminderTime ? "required" : "disabled"}>
        </div>
        <p class="muted">پس از این ساعت، اسکن امروز یا اسکن عقب‌افتاده در خانهٔ پنل یادآوری می‌شود.</p>
      </fieldset>
      <div class="patient-preferences-actions">
        <button type="submit" class="primary small">ذخیره تنظیمات اسکن</button>
        <p class="muted" data-patient-preferences-status role="status">${reminderTime ? `ساعت ذخیره‌شده: ${persianDigits(reminderTime)}` : ""}</p>
      </div>
    </form>`;
  }

  function renderProfile() {
    return `<section class="panel patient-preferences" id="patient-scan-preferences">
      <h2>تنظیمات اسکن</h2>
      ${settings()}
    </section>
    <section class="panel patient-quick-actions">
      <h2>راهنما و ابزارهای بیمار</h2>
      <div class="patient-quick-action-grid">
        <button type="button" class="outline" data-patient-view="scan-practice">اسکن آزمایشی</button>
        <button type="button" class="outline" data-patient-view="scan-history">مشاهده اسکن‌های قبلی</button>
        <button type="button" class="outline" data-patient-view="education">آموزش‌ها</button>
        <button type="button" class="outline" data-patient-view="messages">پیام به پزشک</button>
        <a class="outline" href="/contact" target="_blank" rel="noopener">پشتیبانی پیکو</a>
      </div>
    </section>`;
  }

  document.addEventListener("change", event => {
    const checkbox = event.target;
    if (checkbox.name !== "reminderEnabled" || checkbox.form?.id !== "patient-preferences-form") return;
    const input = checkbox.form.elements.reminderTime;
    input.disabled = !checkbox.checked;
    input.required = checkbox.checked;
    input.closest(".patient-reminder-time").hidden = !checkbox.checked;
  });

  document.addEventListener("submit", async event => {
    const form = event.target;
    if (form.id !== "patient-preferences-form" || !context) return;
    event.preventDefault();
    event.stopPropagation();
    const hooks = context;
    const submit = form.querySelector("button[type='submit']");
    const status = form.querySelector("[data-patient-preferences-status]");
    const data = {
      scanSetup: form.elements.scanSetup.value,
      reminderTime: form.elements.reminderEnabled.checked ? form.elements.reminderTime.value : null,
    };
    submit.disabled = true;
    status.textContent = "";
    delete status.dataset.error;
    try {
      const { preferences: saved } = await hooks.api("patient.preferences", data);
      if (context !== hooks) return;
      preferences = saved;
      status.textContent = "تنظیمات اسکن ذخیره شد.";
      refreshReminder();
    } catch (error) {
      status.dataset.error = "";
      status.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  }, true);

  document.addEventListener("click", async event => {
    const button = event.target.closest("[data-reload-patient-preferences]");
    if (!button || !context) return;
    button.disabled = true;
    const panel = button.closest("#patient-scan-preferences");
    await load(context);
    if (panel.isConnected) {
      panel.innerHTML = `<h2>تنظیمات اسکن</h2>${settings()}`;
      panel.querySelector(available ? "input" : "button")?.focus();
    }
  });

  document.addEventListener("visibilitychange", refreshReminder);
  return { load, reset, get, renderProfile, renderHome };
})();
