# Ozone Election (made by Ozone students)
## Setup
1. No React project yet: `npm create vite@latest ozone -- --template react-ts`.
2. Replace its `src` folder with this one. Run `npm install @supabase/supabase-js xlsx`.
3. Put party logos in `public/logos/1.png` … `8.png`.
4. Create a Supabase project. In SQL Editor run `supabase/migrations/001_election.sql`.
5. Open `supabase/seed_private.sql`, change `CHANGE-ME-NOW`, then run it.
6. Set real names: `update parties set name='...', leader='...' where id=1;` (repeat to 8).
7. Copy `.env.example` to `.env` and fill it from Supabase API settings (anon key only, never service_role). Run `npm run dev`.
8. Vercel: import the project, add the same two variables, deploy.
9. Open `pin_slips_private.html`, print, cut.

Never upload the two `_private` files to GitHub or Vercel.

## Election day
- Admin username is `admin`. Set the start time (Addis Ababa). It opens by itself and lasts 60 minutes.
- Pause freezes all devices and the timer. Stop is final.
- Keep phones charged, volume up, on school Wi-Fi or data.

## Rehearse first
Test on a separate Supabase project with several phones: log in, vote, help, pause, stop, download.
Delete that project afterwards and use a clean one for the real vote.
