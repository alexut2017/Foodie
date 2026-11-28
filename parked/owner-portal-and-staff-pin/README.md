# Parked: owner page, staff PIN and visit recording

Parked on 2026-11-28 until the owner and Emily agree on it. The live site went back to the original plan: a server just looks at the member's live pass (name, "Member through" date and a moving clock), and nothing is confirmed or recorded per visit.

Emily built this in her Nov 15, 2026 commits (`d460b2d` website, `25a2f15` backend). It adds:

- **Staff PIN on the pass.** The member taps where they are, a server types the business's 4-digit PIN on the member's phone, and the visit is recorded (`confirm_visit`, table `redemptions`).
- **Owner page** (`#owner`). Business owners sign in with the email on their listing and see weekly visit counts. They edit their offer, hours and photo, and set the staff PIN.
- **Printable staff guide** (`#staff-guide`).
- **Admin extras.** A Staff PIN field on the listing form, a "No staff PIN" tag, a Send Owner Email button, and the approval email when a listing is created from an application.

## The quickest way back

The whole site as it was just before parking is saved on the git branch **`parked/owner-portal-and-staff-pin`**. To bring everything back at once, merge that branch into `main`. Anything changed since will need a normal merge.

## Piece by piece

1. Paste `website-styles.css` back into `foodiepass-website.html`, just above the line `/* Leaflet 1.9.4 core CSS`.
2. Paste `website-code.js` back just above `// ---------- Map ----------`.
3. Put back the hooks below. Each one shows the line as it was before parking.
4. In the Privacy Policy, restore the "Visits" bullet and the "record confirmed visits" use, so the policy says visits are recorded again.

## Database and server pieces (still in place)

Nothing was removed from the database or server. They're unused while this is parked:

- Migration `foodiepass-backend/supabase/migrations/20261115000000_owners_and_staff_pins.sql` (applied to the live database): tables `redemptions`, `restaurant_pins`, `visit_pin_attempts` and `restaurant_owners`; functions `set_restaurant_pin`, `restaurants_with_pin`, `confirm_visit`, `claim_owner_restaurants`, `owner_dashboard` and `owner_update_restaurant`; and storage rules for `owners/<id>/` photos.
- Server function `partner-email`, kind `approved`: the owner page and staff PIN welcome email. The website still uses kind `received` (the application confirmation).
- `foodiepass-backend/supabase/functions/account-cleanup` keeps owner accounts. That's harmless while parked.

## Hooks removed from foodiepass-website.html

**Re-render the owner page too**

```js
function rerender() { if (view !== 'pass' && view !== 'join' && view !== 'owner') return; const y = window.scrollY; go(view); window.scrollTo(0, y); }
```

**Owner sign-in hint (inside authInner)**

```js
      <p class="small muted">We\u2019ll email you a one-time ${AUTH_CONFIG.emailMode === 'link' ? 'sign-in link' : 'code'}. No password needed. ${mode === 'join' ? 'Next, you\u2019ll pay $30 to activate your membership. Accounts without a completed payment may be deleted after 2 days.' : (mode === 'owner' ? 'For business owners: use the email on your LocalScout listing.' : 'Sign-in is for existing members.')} By continuing you agree to the <a href="#terms" data-go="terms">Terms Of Use</a> and <a href="#privacy" data-go="privacy">Privacy Policy</a>.</p>
```

**After sign-in, reload the owner page**

```js
  if (view === 'owner') { owner.loaded = false; return go('owner'); }
```

**Visit pass under the member pass (inside vPassBody)**

```js
    ${passVisitHtml()}
```

**For Businesses page: What we ask**

```js
    <div class="sec-head" style="margin:0"><p class="eyebrow">What we ask</p><h2>Two things<br>We do the rest</h2><p>1. Honor your offer for any member with a live pass.<br>2. Brief your staff on how LocalScout works. Our one-page <a href="#staff-guide" data-go="staff-guide">staff guide</a> covers it.</p><p style="margin-top:10px">No passwords to keep track of. We set up your listing; then your <a href="#owner" data-go="owner">owner page</a> shows member visits each week and lets you update your offer, hours and photo. You sign in with a code we email you.</p><p style="margin-top:10px">Already a partner? <a href="#owner" data-go="owner">Open your owner page</a> \u00b7 <a href="#staff-guide" data-go="staff-guide">Staff guide</a></p><p style="margin-top:10px"><b>Founding partners</b> get top placement on the map for 12 months.</p></div>
```

**Admin: load which listings have a PIN (in loadAdminData)**

```js
  // Which restaurants have a staff PIN (the PIN itself is never sent back).
  try { const p = await sb.rpc('restaurants_with_pin'); adminState.pins = new Set(p.error ? [] : (p.data || []).map((x) => (typeof x === 'string' ? x : x.restaurants_with_pin))); } catch (e) { adminState.pins = new Set(); }
```

**Admin listings: No staff PIN tag and Send Owner Email**

```js
    <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center">${adminState.pins && adminState.pins.has(r.id) ? '' : '<span class="small" style="color:#8F3215">No staff PIN</span>'}<button class="btn sm" data-act="emailOwner" data-id="${esc(r.id)}">Send Owner Email</button><button class="btn sm" data-act="adminEdit" data-id="${esc(r.id)}">Edit</button></div>
```

**Admin listing form: Staff PIN field**

```js
      <label class="f">Staff PIN (4 digits)<input id="aPin" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" autocomplete="off" placeholder="${r.id && adminState.pins && adminState.pins.has(r.id) ? 'Set. Type a new PIN to change it' : 'Not set yet'}"></label>
      <p class="small muted">Servers type this PIN on the member’s phone to confirm each visit. The owner can change it on their owner page.</p>
```

**Admin save: read the PIN**

```js
  const pinVal = $('#aPin') ? $('#aPin').value.trim() : '';
  if (pinVal && !/^\d{4}$/.test(pinVal)) { adminState.msg = 'The staff PIN must be exactly 4 digits.'; return go('admin'); }
```

**Admin save: set the PIN and send the approval email**

```js
    let pinNote = '', mailNote = '';
    if (pinVal) { const pr = await sb.rpc('set_restaurant_pin', { p_restaurant: savedId, p_pin: pinVal }); pinNote = pr.error ? ' The staff PIN wasn’t saved.' : ' Staff PIN set.'; }
    // Approved from an application: email the owner their next steps (owner page, staff PIN, staff guide).
    if (appId && contact.email) {
      try { const m = await api('partner-email', { method: 'POST', body: { kind: 'approved', restaurantId: savedId } }); mailNote = ' Approval email sent to ' + m.to + '.'; }
      catch (e) { mailNote = ' The approval email wasn’t sent: ' + (e.message || 'try Send Owner Email later.'); }
    toast((contactSaved ? 'Saved.' : 'Listing saved, but the contact details weren’t. Edit the listing to try again.') + pinNote + mailNote); go('admin');
```

**Routes**

```js
const VIEWS = { home: vHome, how: vHow, restaurants: vRestaurants, join: vJoin, pass: vPass, partners: vPartners, faq: vFaq, conduct: vConduct, terms: vTerms, privacy: vPrivacy, admin: vAdmin, owner: vOwner, 'staff-guide': vStaffGuide };
```

**Click actions**

```js
    case 'emailOwner': return emailOwner(d.id);
    case 'visitOpen': return visitOpen();
    case 'visitDone': saveVisit(null); ui.visitMsg = null; return rerender();
    case 'visitAgain': saveVisit({ ...ui.visit, openedAt: Date.now() }); ui.visitMsg = null; return rerender();
    case 'ownerReload': owner.loaded = false; return go('owner');
    case 'printGuide': return window.print();
```

**Privacy Policy: What We Collect (with the Visits bullet)**

```js
    ['What We Collect','<ul><li><b>Account details:</b> your name, email, phone number and mailing address, which you give when you join. If you sign in with another provider such as Google or Apple, we receive basic details from them, such as your name and email.</li><li><b>Membership details:</b> your membership status and dates, gift codes, and purchase records such as the amount and date.</li><li><b>Your choices:</b> when you accepted our terms and whether you opted in to marketing emails.</li><li><b>Visits:</b> when a partner’s staff confirm your visit by typing their staff PIN on your phone, we record which partner, the offer and the time. Partners see only how many member visits they had each week, not who visited.</li><li><b>Messages:</b> what you send when you contact us or report a problem.</li><li><b>Partner applications:</b> contact and business details, and any photo, submitted on our partner form.</li><li><b>Technical data:</b> our service providers may log information such as your IP address, browser and device when you connect.</li></ul>'],
```

**Privacy Policy: What We Don't Collect, and How We Use Information**

```js
    ['What We Don’t Collect','<p><b>Card details:</b> Stripe collects and handles them, and we never see or store your full card number. <b>Where you go:</b> we do not track your location or the places you visit, apart from visits that a partner’s staff confirm with their PIN.</p>'],
    ['Your Location','<p>If you allow it, your device’s location is used to show partners near you. We do not save it to your account. You can turn off location access at any time in your browser or phone settings, and you can still search by name, cuisine or service.</p>'],
    ['How We Use Information','<ul><li>To create your account, sign you in and show your pass</li><li>To process payments and send receipts and renewal reminders</li><li>To record confirmed visits and show each partner its weekly visit count</li><li>To answer questions and follow up on problem reports</li><li>To send partner news and member offers if you opted in</li><li>To keep the service secure, prevent misuse and meet legal obligations</li></ul>'],
```
