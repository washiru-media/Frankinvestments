# FRANK INVESTMENTS — Website package

**Brand:** FRANK INVESTMENTS  
**Tagline:** QUICK LOANS ON ITEMS!  
**Contact:** 0745 710 428 · frankinvestments27@gmail.com  
**WhatsApp:** https://wa.me/254745710428

## Included files

- `index.html` — public website, registration/sign-in, customer applications.
- `admin.htm` — separate administrator portal.
- `styles.css` — responsive premium visual system and motion.
- `app.js` — Supabase authentication, customer application and account view.
- `admin.js` — administrator dashboard, application review and status updates.
- `supabase-config.js` — Supabase project URL and public publishable key.
- `supabase-schema.sql` — database tables, RLS, private storage and audit events.
- `assets/favicon.svg` — brand favicon.

## 1. Upload to GitHub

Extract this ZIP and upload the **contents** of the `frank-investments` folder to the root of your GitHub repository. Keep `assets/favicon.svg` inside the `assets` folder.

## 2. Set up Supabase

1. Open your Supabase project: `ozoxhfgfjtnihvhktxvs`.
2. Go to **SQL Editor → New query**.
3. Open `supabase-schema.sql`, copy the entire script and run it.
4. Go to **Authentication → URL Configuration** and add your deployed domain to Site URL and Redirect URLs.
5. In **Authentication → Providers**, make sure Email is enabled. If email confirmation is enabled, new users must verify their email before signing in.

The frontend uses the supplied public publishable key. A public key is designed for browser use; database safety is enforced by Row Level Security. **Never add a Supabase service-role or secret key to frontend files.**

## 3. Create the first administrator

1. Open the public website and create your own account.
2. In Supabase, open **Authentication → Users** and copy that user's UUID.
3. In **SQL Editor**, run the following after replacing the placeholder:

```sql
insert into public.user_roles(user_id, role)
values ('PASTE-YOUR-AUTH-USER-UUID-HERE', 'admin')
on conflict (user_id) do update set role = excluded.role;
```

4. Open `https://YOUR-DOMAIN/admin.htm` and sign in with that account.

Do not grant admin access to ordinary customer accounts.

## 4. Deploy

This is a static website and can be deployed through Vercel or GitHub Pages. For Vercel, import the repository and use the project root as the site root. No build command is required; the output directory is `.`.

## Application workflow

Customers create an account, submit item details and 3–8 photos, then track the status in their account. Administrators can review records and private photos, add internal notes, and set status to Submitted, Under Review, Verification, Approved, Declined or Disbursed.

An application is a request for assessment only. Submission does not guarantee approval, a particular valuation, or a loan. Verify the item and agree all applicable terms with the customer before disbursement.

## Security and operational notes

- Item photos are stored in a **private** Supabase Storage bucket.
- Customers can read only their own applications and their own uploaded photos.
- Admin access is checked through the `is_admin()` database function and `user_roles`.
- Do not expose service-role credentials in browser code or commit them to GitHub.
- Configure email verification and production redirect URLs before public launch.
- Review local legal, consumer-credit, data-protection and record-retention obligations before offering loans.
