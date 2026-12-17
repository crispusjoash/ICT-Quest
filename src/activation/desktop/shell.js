const api = window.jssDesktop;
const byId = id => document.getElementById(id);
const feedback = byId('status');
const messages = {
  configuration: 'Activation is unavailable. Contact the app issuer.',
  invalid: 'Check your unlock code and try again.',
  'wrong-device': 'This unlock code belongs to a different computer.',
  storage: 'The unlock code could not be saved.',
  damaged: 'Enter your original unlock code again.',
};

for (const button of document.querySelectorAll('[data-action]')) {
  button.addEventListener('click', () => api.window(button.dataset.action));
}
api.onMaximized(value => {
  const control = document.querySelector('[data-action="maximize"]');
  control.textContent = value ? '❐' : '□';
  control.title = value ? 'Restore window' : 'Maximize window';
  control.setAttribute('aria-label', control.title);
});

function launchLessons() {
  if (api.continueCourse) {
    return api.continueCourse().catch(() => { feedback.textContent = 'The licence was saved. Restart the app to reopen the course.'; });
  }
  document.body.classList.remove('locked');
  const frame = document.createElement('iframe');
  frame.title = 'Jifunze Hub lessons';
  frame.src = '/app/index.html';
  frame.allowFullscreen = true;
  byId('workspace').replaceChildren(frame);
  const back = byId('back');
  back.onclick = () => frame.contentWindow?.ictlNavigateBack?.();
  frame.addEventListener('load', () => {
    const control = frame.contentDocument?.getElementById('back2');
    if (!control) return;
    const refresh = () => { back.hidden = control.hidden; };
    new MutationObserver(refresh).observe(control, { attributes: true, attributeFilter: ['hidden'] });
    refresh();
  });
}

function showHardwareQr(device, prefix = 'JSS3') {
  if (typeof window.qrcode !== 'function') return;
  const qr = window.qrcode(0, 'M');
  qr.addData(prefix + ':' + device);
  qr.make();
  const canvas = byId('device-qr');
  const modules = qr.getModuleCount();
  canvas.width = canvas.height = (modules + 8) * 5;
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#000';
  for (let row = 0; row < modules; row++) {
    for (let column = 0; column < modules; column++) {
      if (qr.isDark(row, column)) context.fillRect((column + 4) * 5, (row + 4) * 5, 5, 5);
    }
  }
  canvas.hidden = false;
}

byId('copy').addEventListener('click', async () => {
  await api.copyDevice();
  const button = byId('copy');
  button.setAttribute('aria-label', 'Hardware ID copied');
  setTimeout(() => button.setAttribute('aria-label', 'Copy hardware ID'), 1500);
});
async function activate(code) {
  byId('unlock').disabled = true;
  try {
    const result = await api.activate(code);
    if (result.active) launchLessons();
    else feedback.textContent = messages[result.reason];
  } catch {
    feedback.textContent = messages.configuration;
  } finally {
    if (byId('unlock')) byId('unlock').disabled = false;
  }
}
byId('activation').addEventListener('submit', event => {
  event.preventDefault();
  activate(byId('code').value);
});
api.status().then(result => {
  if (result.active) return launchLessons();
  byId('device').value = result.device || '';
  if (result.manual) {
    showHardwareQr(result.device, result.qrPrefix);
    const code = byId('code');
    code.addEventListener('input', event => {
      if (/^JSS[12]\./.test(code.value)) return;
      const deleting = event.inputType?.startsWith('delete');
      const letters = code.value.toUpperCase().replace(/[^0123456789ABCDEFGHJKMNPQRSTVWXYZ]/g, '').slice(0, 12);
      const grouped = letters.match(/.{1,4}/g)?.join('-') || '';
      code.value = !deleting && (letters.length === 4 || letters.length === 8) ? grouped + '-' : grouped;
    });
  }
  byId('copy').disabled = byId('unlock').disabled = !result.device;
  feedback.textContent = messages[result.reason] || '';
}).catch(() => { feedback.textContent = messages.configuration; });
