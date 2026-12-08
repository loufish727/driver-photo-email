const PHOTO_INBOX = 'louie.fisher@taylormetal.com';
const EMAIL_RECIPIENTS = [PHOTO_INBOX, 'inbox@taylormetal.com', 'salemtrucking@taylormetal.com'];
const EMAIL_CC = [];
const palletPilot = document.documentElement?.hasAttribute('data-pallet-pilot') === true;
const PENDING_EMAIL_KEY = palletPilot ? 'pallet-pilot-email-pending' : 'driver-photo-email-pending';

const form = document.querySelector('#emailForm');
const workOrderInput = document.querySelector('#workOrder');
const result = document.querySelector('#result');
const palletForm = document.querySelector('#palletForm');
const modePicker = document.querySelector('#modePicker');
const deliveryMode = document.querySelector('#deliveryMode');
const palletMode = document.querySelector('#palletMode');
const defaultEmailButton = document.querySelector('#defaultEmailButton');
const sentPanel = document.querySelector('#sentPanel');
const sentMessage = document.querySelector('#sentMessage');
const startAnotherButton = document.querySelector('#startAnotherButton');
const reopenEmailButton = document.querySelector('#reopenEmailButton');

let lastOpenUrl = '';
let palletSubmitAttempted = false;
let deliverySubmitAttempted = false;

const previewDialog = document.documentElement?.hasAttribute('data-mobile-preview')
  ? document.querySelector('#draftPreview') : null;
if (palletPilot) {
  modePicker.hidden = true;
  selectForm('pallet');
}
if (!previewDialog) showPendingEmailIfNeeded();

function selectForm(mode) {
  const delivery = mode === 'delivery';
  const pallet = mode === 'pallet';
  form.hidden = !delivery;
  palletForm.hidden = !pallet;
  modePicker.classList.toggle('is-choosing', !delivery && !pallet);
  deliveryMode.setAttribute('aria-pressed', String(delivery));
  palletMode.setAttribute('aria-pressed', String(pallet));
  result.className = 'result';
  result.textContent = '';
  if (pallet) updatePalletFields();
  else if (delivery) updateWorkOrderField();
}

deliveryMode.addEventListener('click', () => selectForm('delivery'));
palletMode.addEventListener('click', () => selectForm('pallet'));

palletForm.addEventListener('submit', (event) => {
  event.preventDefault();
  stagePallet('gmail');
});
document.querySelector('#palletDefaultEmail').addEventListener('click', () => stagePallet('default'));
palletForm.addEventListener('input', updatePalletFields);
workOrderInput.addEventListener('input', updateWorkOrderField);

function markField(controls, hintId, needsAttention, attempted) {
  const hint = document.getElementById(hintId);
  hint.hidden = !needsAttention;
  hint.parentElement.classList.toggle('needs-attention', needsAttention);
  for (const control of controls) {
    if (needsAttention) control.setAttribute('aria-describedby', hintId);
    else control.removeAttribute('aria-describedby');
    if (needsAttention && attempted) control.setAttribute('aria-invalid', 'true');
    else control.removeAttribute('aria-invalid');
  }
}

function updateWorkOrderField() {
  const value = workOrderInput.value.trim();
  markField([workOrderInput], 'workOrderHint', !value, deliverySubmitAttempted);
  return value;
}

function updatePalletFields() {
  const { customer, rt, outcome, noRt } = palletForm.elements;
  rt.disabled = noRt.checked;
  rt.required = !noRt.checked;
  if (noRt.checked) rt.value = '';
  const name = customer.value.trim();
  const input = rt.value.trim().toUpperCase();
  const match = input.match(/^(?:RT[ -]?)?(\d+(?:-[A-Z])?)$/);
  const badRt = !noRt.checked && !match;
  document.getElementById('rtHint').textContent = input
    ? 'Enter an RT number such as RT-12345, or check "No RT number available."'
    : 'Enter an RT number or check "No RT number available."';
  markField(outcome, 'outcomeHint', !outcome.value, palletSubmitAttempted);
  markField([customer], 'customerHint', !name, palletSubmitAttempted);
  markField([rt, noRt], 'rtHint', badRt, palletSubmitAttempted);
  return {
    firstMissing: !outcome.value ? outcome[0] : !name ? customer : badRt ? rt : null,
    customer: name, rt: match ? 'RT-' + match[1] : ''
  };
}

function stagePallet(openMode) {
  palletSubmitAttempted = true;
  const { firstMissing, customer, rt } = updatePalletFields();
  if (firstMissing) {
    firstMissing.focus();
    firstMissing.closest('.pickup-options, .field').scrollIntoView({ block: 'center' });
    return;
  }
  const { outcome, description } = palletForm.elements;

  const draft = buildPalletDraft({
    missed: outcome.value === 'missed', customer, rt,
    description: description.value.trim(), now: new Date()
  });
  openDraft(openMode, draft, { kind: 'pallet', intake: true, subject: draft.title });
}

function buildPalletDraft({ missed, customer, rt, description, now }) {
  const name = (customer || '').trim();
  if (!name) throw new Error('Enter the customer name.');
  const title = missed ? "Couldn't Pick Up Pallets" : 'Pallet Pickup';
  const date = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const heading = [title, date, name, rt].filter(Boolean).join(' | ');
  // Different stops on the same day must not share a processed Gmail thread.
  const subject = 'Pallet Intake ' + crypto.randomUUID() + ' | ' + heading;
  const body = [
    'Pickup outcome: ' + (missed ? "Couldn't pick up" : 'Picked up'),
    'Customer: ' + name, rt && 'RT: ' + rt,
    'Date: ' + date, description && 'Description: ' + description, 'End pallet report.'
  ].filter(Boolean).join('\n');
  return { recipients: [PHOTO_INBOX], title: heading, subject, body };
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  stageEmail('gmail');
});

defaultEmailButton.addEventListener('click', () => {
  stageEmail('default');
});

function stageEmail(openMode) {
  result.className = 'result';
  result.textContent = '';

  const formData = new FormData(form);
  deliverySubmitAttempted = true;
  const workOrder = updateWorkOrderField();
  const driverName = String(formData.get('driverName') || '').trim();
  const notes = String(formData.get('notes') || '').trim();

  if (!workOrder) {
    workOrderInput.focus();
    workOrderInput.closest('.field').scrollIntoView({ block: 'center' });
    return;
  }

  const now = new Date();
  const erpOrders = extractErpOrders(workOrder);
  const erpTags = erpOrders.map((order) => `SO[${order}]`);
  const subject = `Work Order: ${workOrder} Photos`;
  const body = [
    `Work order: ${workOrder}`,
    driverName ? `Driver: ${driverName}` : '',
    `Date/time: ${now.toLocaleString()}`,
    notes ? `Notes: ${notes}` : '',
    '',
    'Photos attached from phone.',
    '',
    '',
    '',
    '',
    '',
    ...erpTags
  ].filter(Boolean).join('\n');

  openDraft(openMode, { recipients: EMAIL_RECIPIENTS, cc: EMAIL_CC, subject, body },
    { kind: 'delivery', workOrder });
}

function openDraft(openMode, draft, metadata) {
  if (previewDialog) {
    previewDialog.querySelector('[data-to]').textContent = draft.recipients.join(', ');
    const cc = previewDialog.querySelector('[data-cc]');
    cc.textContent = (draft.cc || []).join(', ');
    cc.hidden = cc.previousElementSibling.hidden = !cc.textContent;
    previewDialog.querySelector('[data-subject]').textContent = draft.subject;
    previewDialog.querySelector('[data-body]').textContent = draft.body;
    previewDialog.showModal();
    return;
  }
  const mailtoUrl = buildMailto(draft);
  const gmailUrl = buildGmailUrl(draft);
  const openUrl = openMode === 'gmail' ? gmailUrl : mailtoUrl;
  const pendingEmail = {
    ...metadata,
    mailtoUrl,
    gmailUrl,
    openUrl,
    openMode
  };

  localStorage.setItem(PENDING_EMAIL_KEY, JSON.stringify(pendingEmail));
  showPendingEmail(pendingEmail);
  window.location.href = openUrl;
}

startAnotherButton.addEventListener('click', () => {
  localStorage.removeItem(PENDING_EMAIL_KEY);
  lastOpenUrl = '';
  result.className = 'result';
  result.textContent = '';
  sentPanel.hidden = true;
  modePicker.hidden = palletPilot;
  form.reset();
  palletForm.reset();
  palletSubmitAttempted = false;
  deliverySubmitAttempted = false;
  selectForm(palletPilot ? 'pallet' : null);
  if (palletPilot) palletForm.querySelector('input').focus();
  else deliveryMode.focus();
});

reopenEmailButton.addEventListener('click', () => {
  if (lastOpenUrl) {
    window.location.href = lastOpenUrl;
  }
});

function buildMailto({ recipients, cc = [], subject, body }) {
  const params = new URLSearchParams({
    subject,
    body
  });

  if (cc.length > 0) {
    params.set('cc', cc.join(','));
  }

  return `mailto:${recipients.map(encodeURIComponent).join(',')}?${params.toString().replace(/\+/g, '%20')}`;
}

function buildGmailUrl({ recipients, cc = [], subject, body }) {
  const gmailParams = new URLSearchParams({
    to: recipients.join(','),
    su: subject,
    body
  });
  const appParams = new URLSearchParams({
    to: recipients.join(','),
    subject,
    body
  });

  if (cc.length > 0) {
    gmailParams.set('cc', cc.join(','));
    appParams.set('cc', cc.join(','));
  }

  const webQuery = gmailParams.toString();
  const webGmailUrl = 'https://mail.google.com/mail/?view=cm&fs=1&' +
    (subject.startsWith('Pallet Intake ') ? webQuery.replace(/\+/g, '%20') : webQuery);

  const appQuery = appParams.toString().replace(/\+/g, '%20');
  if (/Android/i.test(navigator.userAgent)) {
    return `intent://co?${appQuery}#Intent;scheme=mailto;package=com.google.android.gm;S.browser_fallback_url=${encodeURIComponent(webGmailUrl)};end`;
  }

  if (/iPhone|iPad|iPod/i.test(navigator.userAgent)) {
    return `googlegmail://co?${appQuery}`;
  }

  return webGmailUrl;
}

function extractErpOrders(value) {
  const text = String(value || '').toUpperCase();
  const orders = new Set();
  const pattern = /\b(CA)-?(S\d{4,6})(?:-([A-Z]))?\b|\b(S|PR|CF|RT)-?(\d{4,6})(?:-([A-Z]))?\b|\b(\d{5,6})(?:-([A-Z]))?\b/g;
  let lastPrefix = '';
  let match = pattern.exec(text);

  while (match) {
    if (match[1]) {
      lastPrefix = 'CA-S';
      const suffix = match[3] ? `-${match[3]}` : '';
      orders.add(`CA-${match[2]}${suffix}`);
    } else if (match[4]) {
      lastPrefix = match[4];
      orders.add(match[0].replace(/[^A-Z0-9-]/g, ''));
    } else if (lastPrefix) {
      const suffix = match[8] ? `-${match[8]}` : '';
      orders.add(`${lastPrefix}${match[7]}${suffix}`);
    } else {
      orders.add(match[0].replace(/[^A-Z0-9-]/g, ''));
    }

    match = pattern.exec(text);
  }

  return [...orders];
}

function showPendingEmailIfNeeded() {
  try {
    const pendingEmail = JSON.parse(localStorage.getItem(PENDING_EMAIL_KEY));
    if ((pendingEmail?.workOrder || pendingEmail?.kind === 'pallet') && (pendingEmail.openUrl || pendingEmail.mailtoUrl)) {
      showPendingEmail(pendingEmail);
    }
  } catch {
    localStorage.removeItem(PENDING_EMAIL_KEY);
  }
}

function showPendingEmail(pendingEmail) {
  lastOpenUrl = pendingEmail.openUrl || pendingEmail.gmailUrl || pendingEmail.mailtoUrl;
  form.hidden = true;
  palletForm.hidden = true;
  modePicker.hidden = true;
  sentPanel.hidden = false;
  result.className = 'result';
  result.textContent = '';
  const pallet = pendingEmail.kind === 'pallet';
  const oldPallet = pallet && !pendingEmail.intake;
  reopenEmailButton.hidden = oldPallet;
  if (oldPallet) lastOpenUrl = '';
  document.querySelector('#deliveryChecklist').hidden = pallet;
  document.querySelector('#palletChecklist').hidden = !pallet;
  const title = pallet ? pendingEmail.subject : 'Work order ' + pendingEmail.workOrder;
  sentMessage.textContent = oldPallet
    ? 'This pallet draft used the old mailing list. If you already sent it, no action is needed. If not, tap Start Another for a new draft.'
    : title + ' is staged for your email app. Only tap Reopen if the draft did not open or you need to retry.';
}
