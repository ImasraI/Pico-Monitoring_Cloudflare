window.PicoPatientScan = (() => {
  const views = [
    { key: 'front', label: 'روبه‌رو' },
    { key: 'right', label: 'سمت راست' },
    { key: 'left', label: 'سمت چپ' },
  ];
  const types = ['image/jpeg', 'image/png', 'image/webp'];
  const maxBytes = 10_000_000;
  let hooks, root, scanDialog, camera, cameraRequest = 0;
  const previews = new Map();

  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const viewLabel = key => views.find(view => view.key === key)?.label ?? 'نمای ثبت‌شده';
  const dateLabel = value => hooks.date(value);

  function attach(options) { hooks = options; }

  function preparation(practice) {
    const setup = window.PicoPatientPreferences?.get()?.scanSetup;
    const scanBox = setup === 'scanbox-pro';
    return `<section class="panel patient-scan-prep">
      <div class="patient-scan-heading">
        <div><h2>${practice ? 'آماده‌سازی تمرین' : 'آماده‌سازی اسکن'}</h2><p class="muted">روش ثبت عکس · ${scanBox ? 'ScanBox Pro' : 'دوربین یا فایل عکس'}</p></div>
        <button type="button" class="link-btn" data-patient-view="profile">تنظیمات اسکن</button>
      </div>
      <ol>
        <li>${scanBox ? 'ScanBox Pro را طبق راهنمای دستگاه و دستور مطب آماده کنید.' : 'در محیط روشن قرار بگیرید و لنز دوربین را تمیز کنید.'}</li>
        <li>عکس‌ها را در نماهای خواسته‌شده توسط پزشک بگیرید و وضوح تصویر را در پیش‌نمایش بررسی کنید.</li>
      </ol>
    </section>`;
  }

  function fileSlot({ key, label }) {
    const id = `patient-scan-file-${key}`;
    return `<fieldset class="patient-scan-slot" data-scan-slot="${key}">
      <legend>${label}</legend>
      <div class="patient-scan-slot-actions">
        <label class="outline patient-scan-upload" for="${id}">انتخاب عکس<span class="patient-scan-sr"> نمای ${label}</span></label>
        <input class="patient-scan-sr patient-scan-file" id="${id}" name="${key}" type="file" accept="${types.join(',')}" aria-describedby="patient-scan-file-hint" data-scan-file>
        <button class="outline" type="button" data-scan-camera="${key}" aria-label="دوربین، نمای ${label}">دوربین</button>
      </div>
      <img data-scan-preview alt="پیش‌نمایش نمای ${label}" hidden>
      <p class="patient-scan-filename" data-scan-filename aria-live="polite" hidden></p>
      <button type="button" class="link-btn" data-scan-remove="${key}" aria-label="حذف عکس نمای ${label}" hidden>حذف عکس</button>
    </fieldset>`;
  }

  function formHtml(practice, urgentSubject, scanChoiceHtml) {
    const urgent = Boolean(urgentSubject);
    const container = practice ? 'section' : 'form';
    const formId = practice ? 'scan-practice' : 'scan-form';
    const title = practice ? 'تمرین گرفتن عکس' : urgent ? 'عکس‌های گزارش فوری' : 'عکس‌های اسکن';
    const hint = practice ? 'عکس‌های تمرینی فقط تا زمانی که در این صفحه هستید نمایش داده می‌شوند.' : 'حداقل یک عکس JPG، PNG یا WebP تا ۱۰ مگابایت انتخاب کنید.';
    return `<${container} id="${formId}" class="panel patient-scan-form">
      <h2>${title}</h2>
      ${urgent ? `<input type="hidden" name="urgentSubject" value="${escape(urgentSubject)}">` : scanChoiceHtml}
      <p class="muted" id="patient-scan-file-hint">${hint}</p>
      <div class="patient-scan-slots">${views.map(fileSlot).join('')}</div>
      <p class="patient-scan-status" data-scan-status role="status" aria-live="polite"></p>
      <div class="patient-scan-submit">
        ${practice ? '<button class="outline" type="button" data-scan-clear>پاک کردن عکس‌های تمرین</button><button class="primary" type="button" data-patient-view="profile">پایان تمرین</button>' : `<button class="primary" type="submit">${urgent ? 'ارسال گزارش و عکس برای پزشک' : 'ارسال برای پزشک'}</button>`}
      </div>
    </${container}>`;
  }

  function scanStatus(scan) {
    if (scan.review_result === 'recapture') return 'عکس مجدد لازم است';
    return scan.status === 'reviewed' ? 'تأییدشده' : 'در انتظار بررسی';
  }

  function scanStep(scan) { return hooks.state.steps.find(step => step.id === scan.step_id); }

  function historyCard(scan) {
    const cover = scan.images.find(img => img.view === 'front') ?? scan.images[0];
    const step = scanStep(scan);
    return `<button type="button" class="patient-scan-history-card" data-patient-scan-details="${escape(scan.id)}">
      ${cover ? `<img src="${escape(hooks.imageUrl(cover.id))}" alt="" loading="lazy" width="88" height="75">` : ''}
      <span><strong>${escape(dateLabel(scan.created_at))}</strong>${step ? `<span>${escape(step.title)}</span>` : ''}<small>${scanStatus(scan)}</small></span>
    </button>`;
  }

  function scanHistory(compareHtml) {
    const scans = hooks.state.scans;
    return `<section class="panel">
      <div class="patient-scan-heading"><h2>اسکن‌های ثبت‌شده</h2><button type="button" class="link-btn" data-patient-view="scans">اسکن جدید</button></div>
      ${scans.length ? `<div class="patient-scan-history-grid">${scans.map(historyCard).join('')}</div>` : '<p class="empty">هنوز تصویری برای پزشک ارسال نشده است.</p>'}
    </section>${compareHtml}`;
  }

  function render({ view, scanChoiceHtml = '', compareHtml = '', urgentSubject = '' }) {
    if (view === 'scan-history') return scanHistory(compareHtml);
    if (view === 'scan-practice') return preparation(true) + formHtml(true, '', '');
    if (view !== 'scans') return '';
    const header = urgentSubject
      ? `<section class="panel portal-urgent-banner"><div class="patient-scan-heading"><strong>گزارش فوری</strong><button type="button" class="link-btn" data-portal="cancel-urgent">لغو گزارش فوری</button></div><p>${escape(urgentSubject)}</p></section>`
      : '<div class="patient-scan-subnav"><button type="button" class="outline" data-patient-view="scan-history">اسکن‌های قبلی و مقایسه تصاویر</button><button type="button" class="outline" data-patient-view="scan-practice">اسکن آزمایشی</button></div>';
    return header + preparation(false) + formHtml(false, urgentSubject, scanChoiceHtml);
  }

  function setStatus(message) {
    const status = root?.querySelector('[data-scan-status]');
    if (status) status.textContent = message;
  }

  function updatePreview(input) {
    const slot = input.closest('[data-scan-slot]');
    const preview = slot.querySelector('[data-scan-preview]');
    const fileName = slot.querySelector('[data-scan-filename]');
    const removeButton = slot.querySelector('[data-scan-remove]');
    if (previews.has(input)) URL.revokeObjectURL(previews.get(input));
    previews.delete(input);
    preview.removeAttribute('src');

    let file = input.files[0];
    if (file && (!types.includes(file.type) || file.size < 100 || file.size > maxBytes)) {
      input.value = '';
      setStatus('برای هر نما یک عکس معتبر JPG، PNG یا WebP تا ۱۰ مگابایت انتخاب کنید.');
      file = null;
    } else setStatus('');

    preview.hidden = fileName.hidden = removeButton.hidden = !file;
    fileName.textContent = file?.name ?? '';
    if (!file) return;
    const url = URL.createObjectURL(file);
    previews.set(input, url);
    preview.src = url;
  }

  function stopCamera() {
    cameraRequest++;
    if (!camera) return;
    for (const track of camera.getTracks()) track.stop();
    camera = null;
  }

  function dismissDialog() {
    const dialog = scanDialog;
    scanDialog = null;
    stopCamera();
    if (!dialog) return;
    if (dialog.open) dialog.close();
    dialog.remove();
  }

  function dialogFor(title, body) {
    dismissDialog();
    const dialog = document.createElement('dialog');
    dialog.className = 'patient-scan-dialog';
    dialog.dir = 'rtl';
    dialog.setAttribute('aria-labelledby', 'patient-scan-dialog-title');
    dialog.innerHTML = `<div class="patient-scan-heading"><h2 id="patient-scan-dialog-title">${escape(title)}</h2><button type="button" class="outline" data-scan-dialog-close autofocus>بستن</button></div>${body}`;
    document.body.append(dialog);
    scanDialog = dialog;
    dialog.querySelector('[data-scan-dialog-close]').addEventListener('click', dismissDialog);
    dialog.addEventListener('cancel', event => { event.preventDefault(); dismissDialog(); });
    dialog.showModal();
    return dialog;
  }

  function showDetails(scanId) {
    const scan = hooks?.state.scans.find(item => item.id === scanId);
    if (!scan) return;
    const step = scanStep(scan);
    const images = scan.images.map(img => `<figure><img src="${escape(hooks.imageUrl(img.id))}" alt="نمای ${viewLabel(img.view)}"><figcaption>${viewLabel(img.view)}</figcaption></figure>`);
    const title = `اسکن ${dateLabel(scan.created_at)}`;
    const content = `
      <p class="muted">${scanStatus(scan)}${step ? ` · ${escape(step.title)}` : ''}</p>
      <div class="patient-scan-full-grid">${images.join('')}</div>
      ${scan.doctor_note ? `<p class="patient-scan-doctor-note"><strong>نظر پزشک</strong><br>${escape(scan.doctor_note)}</p>` : ''}`;
    if (supportsModal()) dialogFor(title, content);
    else hooks.modal?.(title, content);
  }

  function supportsModal() { return typeof window.HTMLDialogElement?.prototype.showModal === 'function'; }

  function useDeviceCamera(input) {
    input.setAttribute('capture', 'environment');
    input.click();
    input.removeAttribute('capture');
  }

  async function openCamera(input, key) {
    if (!navigator.mediaDevices?.getUserMedia || typeof DataTransfer !== 'function' || !supportsModal()) {
      useDeviceCamera(input);
      return;
    }
    const dialog = dialogFor(`دوربین · نمای ${viewLabel(key)}`, `
      <p role="status" data-camera-status>در انتظار دسترسی به دوربین…</p>
      <video playsinline muted autoplay aria-label="پیش‌نمایش دوربین" data-camera-video hidden></video>
      <div class="patient-scan-submit"><button type="button" class="primary" data-camera-take disabled>گرفتن عکس</button><button type="button" class="outline" data-camera-device>دوربین دستگاه یا انتخاب عکس</button></div>`);
    const request = ++cameraRequest;
    const video = dialog.querySelector('[data-camera-video]');
    const capture = dialog.querySelector('[data-camera-take]');
    const status = dialog.querySelector('[data-camera-status]');
    dialog.querySelector('[data-camera-device]').addEventListener('click', () => {
      dismissDialog();
      if (input.isConnected) useDeviceCamera(input);
    });

    capture.addEventListener('click', () => {
      if (!video.videoWidth || !video.videoHeight) return;
      capture.disabled = true;
      const canvas = document.createElement('canvas');
      const factor = Math.min(1, 1920 / Math.max(video.videoWidth, video.videoHeight));
      canvas.width = Math.round(video.videoWidth * factor);
      canvas.height = Math.round(video.videoHeight * factor);
      try {
        canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(blob => {
          if (request !== cameraRequest || !input.isConnected) return;
          try {
            if (!blob || blob.size > maxBytes) throw new Error('گرفتن عکس ممکن نشد');
            const files = new DataTransfer();
            files.items.add(new File([blob], `scan-${key}.jpg`, { type: 'image/jpeg' }));
            input.files = files.files;
            dismissDialog();
            updatePreview(input);
          } catch {
            status.textContent = 'ذخیره عکس ممکن نشد. دوباره تلاش کنید یا از دوربین دستگاه و انتخاب فایل استفاده کنید.';
            capture.disabled = false;
          }
        }, 'image/jpeg', 0.86);
      } catch {
        status.textContent = 'گرفتن عکس ممکن نشد. از دوربین دستگاه یا انتخاب فایل استفاده کنید.';
        capture.disabled = false;
      }
    });

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 } }, audio: false });
      if (request !== cameraRequest || !dialog.open) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }
      camera = stream;
      video.srcObject = stream;
      video.hidden = false;
      await video.play();
      if (request !== cameraRequest) return;
      status.textContent = 'تصویر را در قاب قرار دهید و عکس بگیرید.';
      capture.disabled = false;
    } catch {
      if (request !== cameraRequest) return;
      stopCamera();
      video.hidden = true;
      status.textContent = 'دوربین مرورگر در دسترس نیست. از دوربین دستگاه یا انتخاب فایل استفاده کنید.';
    }
  }

  function change(event) { if (event.target.matches('[data-scan-file]')) updatePreview(event.target); }

  function click(event) {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.patientScanDetails) showDetails(button.dataset.patientScanDetails);
    if (button.dataset.scanCamera) openCamera(button.closest('[data-scan-slot]').querySelector('[data-scan-file]'), button.dataset.scanCamera).catch(error => hooks.onError?.(error));
    if (button.dataset.scanRemove) {
      const input = button.closest('[data-scan-slot]').querySelector('[data-scan-file]');
      input.value = '';
      updatePreview(input);
      input.focus();
    }
    if (button.hasAttribute('data-scan-clear')) {
      for (const input of root.querySelectorAll('[data-scan-file]')) { input.value = ''; updatePreview(input); }
      setStatus('عکس‌های تمرینی پاک شدند.');
    }
  }

  function submit(event) {
    if (event.target.id !== 'scan-form') return;
    if (views.some(view => event.target.elements[view.key].files.length)) return;
    event.preventDefault();
    event.stopPropagation();
    setStatus('برای ارسال اسکن، دست‌کم یک عکس انتخاب کنید.');
  }

  function activate(container) {
    root = container;
    root.addEventListener('change', change);
    root.addEventListener('click', click);
    root.addEventListener('submit', submit);
  }

  function teardown() {
    dismissDialog();
    if (root) {
      root.removeEventListener('change', change);
      root.removeEventListener('click', click);
      root.removeEventListener('submit', submit);
      root = null;
    }
    for (const url of previews.values()) URL.revokeObjectURL(url);
    previews.clear();
  }

  window.addEventListener('pagehide', () => {
    dismissDialog();
    for (const input of root?.querySelectorAll('[data-scan-file]') ?? []) {
      input.value = '';
      updatePreview(input);
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && scanDialog?.querySelector('[data-camera-video]')) dismissDialog();
  });

  return { attach, render, activate, teardown, showDetails };
})();
