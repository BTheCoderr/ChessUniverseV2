# Chess Universe auth email templates

Branded (midnight navy `#08152D`, gold `#F2C064`, gold cosmic knight) HTML for
Supabase Auth emails. Each button links to the website's standalone
`/auth/confirm` page with a one-time `token_hash`. The page verifies the token
only after the person taps a button, so Brevo's click-tracking redirect and
mail scanners that pre-fetch links cannot use up the token.

Works with TestFlight build 1.0 (4) as is: the app's `emailRedirectTo` /
`redirectTo` values are not used by these templates.

| Dashboard template (Authentication → Emails → Templates) | File | Subject |
| --- | --- | --- |
| Confirm signup | `confirmation.html` | Confirm your Chess Universe account |
| Reset password | `recovery.html` | Reset your Chess Universe password |
| Magic link | `magic_link.html` | Your Chess Universe sign-in link |
| Change email address | `email_change.html` | Confirm your new Chess Universe email |

Variables used (Supabase Go templates): `{{ .SiteURL }}`, `{{ .TokenHash }}`,
`{{ .Email }}`, `{{ .NewEmail }}` (email change only). `{{ .ConfirmationURL }}`
is intentionally not used.

## Before pasting

1. **Deploy the website first** (the `/auth/confirm` page must be live, or links will open the home page).
2. Authentication → URL Configuration:
   - **Site URL** = `https://chessuniverse.netlify.app` (exactly; templates build links from it)
   - **Redirect URLs** include `https://chessuniverse.netlify.app/**`

## Paste

For each row above: open the template, set the subject, switch the body to
source/HTML, replace it with the file's full contents, **Save**. Then send a
real test (sign up with a new address, and "Forgot password?" in the app).

## Supabase CLI (optional, for local or config-managed projects)

```toml
[auth.email.template.confirmation]
subject = "Confirm your Chess Universe account"
content_path = "./supabase/templates/confirmation.html"

[auth.email.template.recovery]
subject = "Reset your Chess Universe password"
content_path = "./supabase/templates/recovery.html"

[auth.email.template.magic_link]
subject = "Your Chess Universe sign-in link"
content_path = "./supabase/templates/magic_link.html"

[auth.email.template.email_change]
subject = "Confirm your new Chess Universe email"
content_path = "./supabase/templates/email_change.html"
```

## Rollback

Restore the previous template body in the dashboard (Supabase's default uses
`{{ .ConfirmationURL }}`); the website's root page still handles those links.
