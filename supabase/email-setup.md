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
