// POST /functions/v1/auth-email  (Supabase Auth "Send Email" hook; deployed with "Verify JWT" off)
// Supabase Auth calls this instead of its own mailer whenever it needs to email a sign-in code, so codes come from
// LocalScout <hello@joinlocalscout.com> through Microsoft Graph (the same Entra app as partner-email).
// Secrets: SEND_EMAIL_HOOK_SECRET (from Authentication > Hooks, "v1,whsec_..."), MS_TENANT_ID, MS_CLIENT_ID,
// MS_CLIENT_SECRET, MAIL_FROM. Optional: MAIL_REPLY_TO.
// Turn it on in the dashboard: Authentication > Hooks > Send Email hook > HTTPS, this function's URL.
import { Webhook } from 'npm:standardwebhooks@1.0.0';

const MS = { tenant: Deno.env.get('MS_TENANT_ID') ?? '', client: Deno.env.get('MS_CLIENT_ID') ?? '', secret: Deno.env.get('MS_CLIENT_SECRET') ?? '', from: Deno.env.get('MAIL_FROM') ?? '' };
const REPLY_TO = Deno.env.get('MAIL_REPLY_TO') ?? MS.from;
const HOOK_SECRET = (Deno.env.get('SEND_EMAIL_HOOK_SECRET') ?? '').replace(/^v1,whsec_/, '');

let graphToken = { value: '', until: 0 };
async function graphAccessToken() {
  if (graphToken.value && Date.now() < graphToken.until) return graphToken.value;
  const res = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(MS.tenant)}/oauth2/v2.0/token`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: MS.client, client_secret: MS.secret, scope: 'https://graph.microsoft.com/.default' }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.access_token) throw new Error(`Microsoft sign-in failed (${res.status}): ${j.error_description ?? j.error ?? 'no token'}`);
  graphToken = { value: j.access_token, until: Date.now() + Math.max(60, (j.expires_in ?? 3600) - 300) * 1000 };
  return graphToken.value;
}
async function send(to: string, subject: string, html: string) {
  const res = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(MS.from)}/sendMail`, {
    method: 'POST', headers: { Authorization: `Bearer ${await graphAccessToken()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: { subject, body: { contentType: 'HTML', content: html }, toRecipients: [{ emailAddress: { address: to } }], replyTo: [{ emailAddress: { address: REPLY_TO } }] },
      saveToSentItems: false, // sign-in codes don't need to fill the shared mailbox's Sent Items
    }),
  });
  if (res.status !== 202) throw new Error(`Microsoft sendMail failed (${res.status}): ${await res.text().catch(() => '')}`);
}

function codeEmail(code: string, heading: string, line: string) {
  return `<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#172A2A;background:#F6F4EF">
  <p style="font-size:22px;font-weight:800;margin:0 0 16px">Local<span style="color:#E2552B">Scout</span></p>
  <h2 style="font-size:20px;margin:0 0 12px">${heading}</h2>
  <p style="font-size:16px;line-height:1.5;margin:0 0 12px">${line}</p>
  <p style="font-size:34px;font-weight:800;letter-spacing:0.2em;margin:16px 0;color:#172A2A">${code}</p>
  <p style="font-size:14px;color:#4A5857;margin:0 0 12px">This code expires in 10 minutes. If you didn’t ask for it, you can ignore this email.</p>
  <p style="font-size:13px;color:#4A5857;margin:24px 0 0">Questions? Just reply to this email.</p></div>`;
}

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const hookError = (status: number, message: string) => reply({ error: { http_code: status, message } }, status);

Deno.serve(async (req) => {
  if (req.method !== 'POST') return hookError(405, 'Method not allowed');
  if (!HOOK_SECRET || !MS.tenant || !MS.client || !MS.secret || !MS.from) return hookError(500, 'Email sending is not set up.');
  const payload = await req.text();
  let data: { user: { email: string; new_email?: string }; email_data: { token: string; token_new?: string; email_action_type: string } };
  try {
    data = new Webhook(HOOK_SECRET).verify(payload, Object.fromEntries(req.headers)) as typeof data;
  } catch {
    return hookError(401, 'Invalid signature');
  }
  const { user, email_data: e } = data;
  // Supabase waits at most 5 seconds for this hook. A cold start plus the Microsoft sign-in can take longer, so
  // answer right away and finish sending in the background. If sending fails, it's logged and the person can resend.
  const work = deliver(user, e).catch((err) => console.error('auth-email failed', err));
  // deno-lint-ignore no-explicit-any
  const rt = (globalThis as any).EdgeRuntime;
  if (rt && typeof rt.waitUntil === 'function') { rt.waitUntil(work); return reply({}); }
  await work;
  return reply({});
});

async function deliver(user: { email: string; new_email?: string }, e: { token: string; token_new?: string; email_action_type: string }) {
    switch (e.email_action_type) {
      case 'email_change':
        // Secure email change: a code to the current address and one to the new address.
        if (e.token) await send(user.email, `Your LocalScout code is ${e.token}`, codeEmail(e.token, 'Confirm your email change', 'Enter this code to confirm the change to your LocalScout email:'));
        if (e.token_new && user.new_email) await send(user.new_email, `Your LocalScout code is ${e.token_new}`, codeEmail(e.token_new, 'Confirm your new email', 'Enter this code to confirm this address for LocalScout:'));
        break;
      case 'reauthentication':
        await send(user.email, `Your LocalScout code is ${e.token}`, codeEmail(e.token, 'Confirm it’s you', 'Enter this code to continue:'));
        break;
      default: // signup, magiclink, invite, recovery: all sign in with the same 6-digit code
        await send(user.email, `Your LocalScout sign-in code is ${e.token}`, codeEmail(e.token, 'Sign in to LocalScout', 'Enter this code to sign in:'));
    }
}
