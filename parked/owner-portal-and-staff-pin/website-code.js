// Parked 2026-11-28 from foodiepass-website.html (website commit d460b2d by Emily, later wording updates included).
// The visit pass with the staff PIN, the owner page (#owner), the printable staff guide (#staff-guide) and Send Owner Email.
// Paste back just above '// ---------- Map ----------'. README.md lists the other hooks to restore.

// ---------- Visit pass: the member picks the restaurant, staff confirm with the restaurant's 4-digit PIN ----------
const VISIT_MIN = 15;
function saveVisit(v) { ui.visit = v; try { if (v) sessionStorage.setItem('ls-visit', JSON.stringify(v)); else sessionStorage.removeItem('ls-visit'); } catch (e) { /* storage off */ } }
function loadVisit() { try { return JSON.parse(sessionStorage.getItem('ls-visit') || 'null'); } catch (e) { return null; } }
const fmtLeft = (ms) => { const t = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
function passVisitHtml() {
  if (ui.visit === undefined) ui.visit = loadVisit();
  const v = ui.visit;
  if (!v) {
    return `<div class="card" style="margin-top:18px; display:grid; gap:12px">
      <h3>Ready To Pay?</h3>
      <p>Choose where you are when you’re ready to pay. Staff confirm the visit by typing their staff PIN on your phone.</p>
      <label class="f">Where Are You?<select id="visitPick"><option value="">Choose a partner</option>${RESTAURANTS.slice().sort((a, b) => a.name.localeCompare(b.name)).map((r) => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('')}</select></label>
      <button class="btn pri" data-act="visitOpen" style="justify-self:start">I’m Here</button>
    </div>`;
  }
  const r = RESTAURANTS.find((x) => x.id === v.rid) || { name: v.name, offer: v.offer };
  if (v.code) {
    return `<div class="pass" style="max-width:none; margin-top:18px; background:#DDEFE3" role="status">
      <div class="pass-top"><span class="eyebrow" style="color:#1F4D35">Confirmed by staff</span><span style="color:#1F4D35; font-weight:700">✓ Used</span></div>
      <p class="pass-name">${esc(member.name)}</p>
      <p style="font-size:20px; font-weight:700">${esc(r.name)}: ${esc(r.offer || '')}</p>
      <div class="pass-row"><div><p class="k">Confirmed at</p><p class="v tabular">${new Date(v.confirmedAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</p></div><div style="text-align:right"><p class="k">Visit code</p><p class="v tabular">${esc(v.code)}</p></div></div>
      <p class="small" style="color:#1F4D35">Apply the offer to this bill. ${r.kind === 'business' ? 'Enjoy your visit!' : 'Enjoy your meal!'}</p>
      <button class="btn sm" data-act="visitDone" style="justify-self:start">Done</button>
    </div>`;
  }
  const left = v.openedAt + VISIT_MIN * 60000 - Date.now();
  if (left <= 0) {
    return `<div class="card" style="margin-top:18px; display:grid; gap:12px"><h3>This pass timed out</h3><p>A visit pass stays open for ${VISIT_MIN} minutes. Open it again when you’re ready to pay.</p>
      <div style="display:flex; gap:10px; flex-wrap:wrap"><button class="btn pri" data-act="visitAgain">Open Again</button><button class="btn" data-act="visitDone">Choose Another Partner</button></div></div>`;
  }
  return `<div class="pass" style="max-width:none; margin-top:18px">
    <div class="pass-top"><span class="eyebrow">Visit pass</span><span class="pass-live"><span class="pulse"></span>Live</span></div>
    <p class="pass-name">${esc(r.name)}</p>
    <p style="font-size:20px; font-weight:700">${esc(r.offer || '')}</p>
    <div class="pass-clock tabular" data-clock aria-label="Live clock">--:--:--</div>
    <p class="small muted" style="text-align:center">${esc(member.name)} · Closes in <b data-visit-left>${fmtLeft(left)}</b></p>
    <form class="stack" id="pinForm" novalidate>
      <label class="f">Staff: Enter Your Staff PIN<input id="visitPin" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" autocomplete="off" placeholder="••••" style="font-size:28px; letter-spacing:12px; text-align:center"></label>
      ${ui.visitMsg ? `<div class="note" role="alert" style="background:#FCE7DF; color:#8F3215">${esc(ui.visitMsg)}</div>` : ''}
      <button class="btn pri" type="submit">Confirm Visit</button>
    </form>
    <p class="small muted">For staff only. The PIN confirms the member showed this pass and records the visit. Never share the PIN with members.</p>
    <button class="btn sm" data-act="visitDone" style="justify-self:start">Choose A Different Partner</button>
  </div>`;
}
function visitOpen() {
  const id = ($('#visitPick') || {}).value;
  if (!id) return toast('Choose where you are.');
  const r = RESTAURANTS.find((x) => x.id === id);
  saveVisit({ rid: id, name: r ? r.name : '', offer: r ? r.offer : '', openedAt: Date.now() });
  ui.visitMsg = null; rerender();
  const pin = $('#visitPin'); if (pin) pin.focus();
}
async function visitConfirm() {
  const v = ui.visit; if (!v) return;
  const pin = (($('#visitPin') || {}).value || '').trim();
  if (!/^\d{4}$/.test(pin)) { ui.visitMsg = 'Enter the 4-digit staff PIN.'; return rerender(); }
  const btn = $('#pinForm button[type=submit]'); if (btn) { btn.disabled = true; btn.textContent = 'Checking…'; }
  let out;
  try { const { data, error } = await sb.rpc('confirm_visit', { p_restaurant: v.rid, p_pin: pin, p_opened_at: new Date(v.openedAt).toISOString() }); out = error ? { status: 'error' } : data; } catch (e) { out = { status: 'error' }; }
  if (out && out.status === 'ok') { saveVisit({ ...v, code: out.code, confirmedAt: Date.parse(out.confirmed_at) || Date.now() }); ui.visitMsg = null; return rerender(); }
  ui.visitMsg = ({ wrong_pin: 'That PIN isn’t right.' + (out.tries_left ? ' ' + out.tries_left + ' tries left.' : ''), locked: 'Too many wrong PINs. This pass is locked for 15 minutes.', no_pin: 'This partner hasn’t set a staff PIN yet. Ask the manager to set one on their owner page.', not_member: 'Your membership isn’t active right now.', not_found: 'This partner isn’t taking LocalScout right now.' })[out && out.status] || 'We couldn’t confirm the visit. Check your connection and try again.';
  rerender();
}
setInterval(() => {
  const el = document.querySelector('[data-visit-left]');
  if (!el || !ui.visit || ui.visit.code) return;
  const left = ui.visit.openedAt + VISIT_MIN * 60000 - Date.now();
  if (left <= 0) rerender(); else el.textContent = fmtLeft(left);
}, 1000);

// ---------- Owner page: owners sign in with the email on their listing ----------
const owner = { loaded: false, loading: false, failed: false, list: [], msg: null, for: null };
async function loadOwner() {
  if (!member || !member.live || owner.loading) return;
  owner.loading = true;
  try {
    await sb.rpc('claim_owner_restaurants'); // links this account to restaurants whose contact email matches
    const { data, error } = await sb.rpc('owner_dashboard');
    if (error) throw error;
    owner.list = data || []; owner.failed = false;
  } catch (e) { owner.failed = true; console.warn('LocalScout: owner page not loaded', e); }
  owner.loading = false; owner.loaded = true; owner.for = member.id;
  if (view === 'owner') rerender();
}
const ownerHero = `<section class="hero on-dark page-banner"><div class="wrap hero-in" style="grid-template-columns: minmax(0, 1fr)"><div style="max-width: 820px"><p class="eyebrow">For businesses</p><h1 style="margin-top:14px; font-size: clamp(36px, 5vw, 56px)">Owner Page</h1><p class="lede" style="max-width:none">See your LocalScout visits and keep your listing up to date</p></div></div></section>`;
function vOwner() {
  const wrap = (inner) => `${ownerHero}<section><div class="wrap" style="max-width:860px; display:grid; gap:18px">${inner}</div></section>`;
  if (!member || !member.live) {
    return wrap(`<div class="card" style="display:grid; gap:14px"><h3>Sign In</h3><p>Use the email on your LocalScout listing. We’ll email you a 6-digit code. No password needed.</p>${authPanel('owner')}</div>
      <p class="small muted">Not a partner yet? <a href="#partners" data-go="partners">Apply to join free</a>.</p>`);
  }
  if (!owner.loaded || owner.for !== member.id) { loadOwner(); return wrap('<div class="card"><p>Loading your listings…</p></div>'); }
  if (owner.failed) return wrap('<div class="card" style="display:grid; gap:12px"><h3>We couldn’t load your owner page</h3><p>Check your connection and try again.</p><button class="btn" data-act="ownerReload" style="justify-self:start">Try Again</button></div>');
  if (!owner.list.length) {
    return wrap(`<div class="card" style="display:grid; gap:12px"><h3>No listing found for ${esc(member.email)}</h3>
      <p>Sign in with the email we have on file for your business (the one our approval email went to). If it has changed, email <a href="mailto:joinlocalscout@outlook.com">joinlocalscout@outlook.com</a> and we’ll update it.</p>
      <p>Not a partner yet? <a href="#partners" data-go="partners">Apply to join free</a>.</p>
      <button class="btn" data-act="signout" style="justify-self:start">Sign Out</button></div>`);
  }
  return wrap(owner.list.map(ownerCard).join('') + `<p class="small muted">Signed in as ${esc(member.email)}. <a href="#staff-guide" data-go="staff-guide">Staff guide</a> · <button class="link" data-act="signout" style="background:none; border:0; padding:0; color:inherit; text-decoration:underline; cursor:pointer">Sign out</button></p>`);
}
function ownerCard(r) {
  const weeks = r.weeks || [];
  const max = Math.max(1, ...weeks.map((w) => w.visits));
  const thisWeek = weeks.length ? weeks[weeks.length - 1].visits : 0, lastWeek = weeks.length > 1 ? weeks[weeks.length - 2].visits : 0;
  const bars = weeks.map((w) => { const d = new Date(w.week), label = d.toLocaleDateString('en-US', { month: 'numeric', day: 'numeric' });
    return `<div class="ow-bar" title="Week of ${label}: ${w.visits} visit${w.visits === 1 ? '' : 's'}"><b class="tabular">${w.visits || ''}</b><span style="height:${w.visits ? Math.max(6, Math.round(w.visits / max * 100)) : 2}%"></span><small>${label}</small></div>`; }).join('');
  const m = owner.msg && owner.msg.id === r.id ? `<div class="note${owner.msg.err ? '' : ' ok'}" role="status"${owner.msg.err ? ' style="background:#FCE7DF; color:#8F3215"' : ''}>${esc(owner.msg.text)}</div>` : '';
  return `<div class="card" style="display:grid; gap:18px">
    <div style="display:flex; justify-content:space-between; gap:12px; flex-wrap:wrap; align-items:baseline"><h2 style="font-size:28px">${esc(r.name)}</h2><span class="small muted">${r.status === 'active' ? 'Live on LocalScout' : 'Not listed yet'}</span></div>
    <div class="ow-stats"><div><p class="k">This week</p><p class="v tabular">${thisWeek}</p></div><div><p class="k">Last week</p><p class="v tabular">${lastWeek}</p></div><div><p class="k">All time</p><p class="v tabular">${r.visits_total}</p></div></div>
    <div><p class="small muted" style="margin-bottom:8px">Member visits per week, last 12 weeks (confirmed with your staff PIN)</p><div class="ow-chart" role="img" aria-label="Member visits per week">${bars}</div></div>
    ${m}
    <form class="stack" data-owner-form="${esc(r.id)}" novalidate>
      <h3>Your Listing</h3>
      <label class="f">Member Offer<input name="offer" maxlength="140" required value="${esc(r.offer_text || '')}" placeholder="10% Off Food, Every Day"></label>
      <label class="f">Hours<input name="hours" maxlength="300" value="${esc(r.hours || '')}" placeholder="Mon–Fri 11 AM – 9 PM · Sat–Sun 10 AM – 10 PM"></label>
      <div class="f">Photo ${r.photo_url ? `<img src="${esc(r.photo_url)}" alt="" style="width:100%; max-width:360px; aspect-ratio:16/10; object-fit:cover; border-radius:12px">` : '<span class="small muted">No photo yet</span>'}<input name="photo" type="file" accept="image/jpeg,image/png,image/webp"><span class="small muted">JPG, PNG or WebP, up to 5 MB. A wide photo of your space, your team or your best dish works best.</span></div>
      <button class="btn pri" type="submit" style="justify-self:start">Save Listing</button>
    </form>
    <form class="stack" data-owner-pin="${esc(r.id)}" novalidate>
      <h3>Staff PIN</h3>
      <p class="small">${r.has_pin ? 'A PIN is set. ' : '<b>No PIN yet.</b> Members can’t use their pass here until you set one. '}Servers type this 4-digit PIN on the member’s phone to confirm each visit. Share it with your staff only, and change it if someone leaves.</p>
      <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:end"><label class="f" style="max-width:180px">${r.has_pin ? 'New PIN' : 'PIN'}<input name="pin" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" autocomplete="off" placeholder="4 digits"></label><button class="btn" type="submit">${r.has_pin ? 'Change PIN' : 'Set PIN'}</button></div>
    </form>
    <p><a href="#staff-guide" data-go="staff-guide">Print the staff guide: How to accept a LocalScout pass →</a></p>
  </div>`;
}
async function ownerSave(form) {
  const id = form.dataset.ownerForm, offer = form.offer.value.trim(), hours = form.hours.value.trim(), file = form.photo.files[0];
  if (!offer) { owner.msg = { id, err: true, text: 'Enter your member offer.' }; return rerender(); }
  const btn = form.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Saving…';
  try {
    let photo = null;
    if (file) {
      if (file.size > 5 * 1024 * 1024) throw { message: 'photo_too_big' };
      const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
      const path = `owners/${id}/${Date.now()}.${ext}`;
      const up = await sb.storage.from('restaurant-photos').upload(path, file, { contentType: file.type, upsert: false });
      if (up.error) throw up.error;
      photo = sb.storage.from('restaurant-photos').getPublicUrl(path).data.publicUrl;
    }
    const { error } = await sb.rpc('owner_update_restaurant', { p_restaurant: id, p_offer: offer, p_hours: hours, p_photo_url: photo });
    if (error) throw error;
    owner.msg = { id, text: 'Saved. Your listing is updated on LocalScout.' };
    owner.loaded = false; loadDirectory(); await loadOwner();
  } catch (e) {
    owner.msg = { id, err: true, text: e && e.message === 'photo_too_big' ? 'That photo is over 5 MB. Choose a smaller one.' : 'That didn’t save. Check your connection and try again.' };
    rerender();
  }
}
async function ownerPin(form) {
  const id = form.dataset.ownerPin, pin = form.pin.value.trim();
  if (!/^\d{4}$/.test(pin)) { owner.msg = { id, err: true, text: 'The staff PIN is 4 digits.' }; return rerender(); }
  const { error } = await sb.rpc('set_restaurant_pin', { p_restaurant: id, p_pin: pin });
  owner.msg = error ? { id, err: true, text: 'The PIN wasn’t saved. Try again.' } : { id, text: 'Staff PIN saved. Let your staff know the new PIN.' };
  if (!error) { const r = owner.list.find((x) => x.id === id); if (r) r.has_pin = true; }
  rerender();
}
document.addEventListener('submit', (e) => {
  const f = e.target;
  if (f.id === 'pinForm') { e.preventDefault(); visitConfirm(); }
  else if (f.dataset && f.dataset.ownerForm) { e.preventDefault(); ownerSave(f); }
  else if (f.dataset && f.dataset.ownerPin) { e.preventDefault(); ownerPin(f); }
});
async function emailOwner(id) {
  try { const m = await api('partner-email', { method: 'POST', body: { kind: 'approved', restaurantId: id } }); toast('Owner email sent to ' + m.to); }
  catch (e) { toast(e.message || 'The email wasn’t sent. Try again.'); }
}

// ---------- Staff guide: one printable page ----------
function vStaffGuide() {
  return `<section class="staff-guide" style="padding-block:40px 72px"><div class="wrap" style="max-width:780px">
    <div class="card sg" style="display:grid; gap:18px">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap"><p style="font-size:26px; font-weight:800">Local<span style="color:var(--chili, #E2552B)">Scout</span></p><button class="btn sm no-print" data-act="printGuide">Print This Page</button></div>
      <h1 style="font-size: clamp(30px, 4.6vw, 44px)">How to accept a LocalScout pass</h1>
      <p class="lede" style="max-width:none">LocalScout members pay $30 a year for one offer at every partner. This is all your team needs to know.</p>
      <ol class="sg-steps">
        <li><b>The member opens their pass</b> on their phone and taps your business. Ask for it <b>before they pay</b>.</li>
        <li><b>Check the screen.</b> It shows <b>your business name</b>, your offer, the member’s name, and a <b>clock that keeps moving</b>. If the clock is frozen, it’s a screenshot: don’t accept it.</li>
        <li><b>Type your 4-digit staff PIN</b> on the member’s phone and tap Confirm Visit. Don’t say the PIN out loud or give it to the member.</li>
        <li><b>The pass turns green</b> with “Confirmed by staff” and a 6-character visit code. Apply the offer to their bill. Done!</li>
      </ol>
      <div class="note"><b>Don’t accept</b> a pass with another business’s name, a clock that isn’t moving, or a pass that says it timed out. Ask the member to open it again.</div>
      <div class="sg-grid">
        <div><h3>Good to know</h3><p class="small">The offer is for the member’s own purchase unless your offer says otherwise. Tax and tip are excluded, and so is alcohol at restaurants. Whether it combines with your other deals is up to you.</p></div>
        <div><h3>PIN not working?</h3><p class="small">After 5 wrong tries the pass locks for 15 minutes. Your owner or manager can change the PIN at joinlocalscout.com/#owner.</p></div>
        <div><h3>Questions?</h3><p class="small">Email joinlocalscout@outlook.com and we’ll reply within one business day.</p></div>
      </div>
      <p class="small muted">Keep this sheet behind the counter. Staff PIN: ____________</p>
    </div>
  </div></section>`;
}

