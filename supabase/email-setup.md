# Account emails: codes and our own sender (alex, 2026-11-03)

Two one-time steps in the Supabase dashboard (project fohdmserpbkurcvcrbbb). Nothing here needs code.

## 1. Send only the code (needed for "Sign in with the code")

Authentication → Emails → Templates. In **Magic link** and in **Confirm sign up**, the whole email is this (alex
2026-12-29). No link: Brevo rewrites links into long tracking addresses, and the email landed in Hotmail's junk folder.
Every place in the app takes the code. Leave the other templates (email change) alone: they need their link.

Subject: `Your Trail Finder code / Votre code Trail Finder`

    <p>Your Trail Finder code / Votre code Trail Finder :</p>
    <h2>{{ .Token }}</h2>
    <p>Type this code in Trail Finder. It works once and expires soon. If you didn't ask for it, you can ignore this email.</p>
    <p>Entrez ce code dans Trail Finder. Il fonctionne une seule fois et expire bientôt. Si vous ne l'avez pas demandé, vous pouvez ignorer ce courriel.</p>

## 2. Our own email sender (Brevo, free, 300 emails a day)

Supabase's own sender only allows a few emails an hour. Brevo is free and works without owning a web domain.

1. Make a free account at brevo.com.
2. Senders, Domains & Dedicated IPs → Senders → Add a sender: name "Trail Finder", email hello@trailfinderapp.ca (our own domain, signed by Brevo; an outlook.com address can't be).
3. SMTP & API → SMTP tab: copy the **Login** and click **Generate a new SMTP key**, copy the key.
4. Supabase: Authentication → Emails → SMTP Settings → Enable custom SMTP:
   - Sender email: hello@trailfinderapp.ca, Sender name: Trail Finder
   - Host: smtp-relay.brevo.com, Port: 587
   - Username: the Brevo Login, Password: the SMTP key
5. Authentication → Rate Limits: set "Rate limit for sending emails" to 100 per hour.
6. Test: sign out, tap "Forgot password? Email me a code" with your own email.

## 3. Moving the sign-in emails to Resend (switched 2026-12-30: the first email landed in the inbox)

Brevo's free plan adds a hidden tracking picture that can't be turned off, and Hotmail put the emails in Junk. Resend's
tracking is off by default (free: 100 emails a day). The privacy page must name Resend, live, before the switch.

1. resend.com → Domains → Add Domain: trailfinderapp.ca, North Virginia. Add the records it shows in Cloudflare (alex says yes first).
2. Once verified: API Keys → Create, permission "Sending access", this domain only. Paste the key straight into Supabase, nowhere else.
3. Supabase: Authentication → Emails → SMTP Settings: host smtp.resend.com, port 465, username resend, password: the key.
   The sender stays hello@trailfinderapp.ca. To go back, put the Brevo settings of step 2 above back in.

Only sign-in emails go through Resend. Its rules ban unsolicited email (cold outreach), and a closed account would stop
sign-in, so letters to trail, lift and webcam owners never go through it.
