# CampusGo - Student Ride Sharing

React + Vite + Supabase + Leaflet application for verified university students.

## Stakeholders
- Student Passenger: find rides, request seats, request custom pickup/destination, payments, ride history and support.
- Student Driver: submit student ID and vehicle/driver documents, publish rides after approval, respond to requests, payment setup, history and support.
- Admin: Control Tower for student/driver verification, rides, seat/custom requests, payments, complaints and SOS reports.

## Local setup
1. Install Node.js 20+ and run `npm install`.
2. Copy `.env.example` to `.env`; add your Supabase project URL and public anon/publishable key.
3. Apply `supabase/migrations/20261129_campusgo_features.sql` if it has not already been applied.
4. Apply `supabase/migrations/20261207_student_only_roles_control_tower.sql`.
5. If using CampusGo IDs, apply `supabase/campusgo_identity_safety_migration.sql` after the new role migration.
6. Ensure private Storage buckets `student-ids` and `driver-documents` exist.
7. Follow `ADMIN_SETUP.txt` to add the administrator email.
8. Run `npm run dev`; build with `npm run build`.

Do not rerun the old `supabase/schema.sql` over an existing live database. The SQL files are additive migrations.

## Security and production notes
- Never put a Supabase service-role/secret key in frontend environment variables.
- Identity documents belong in private Storage buckets.
- Admin access is controlled by the `campusgo_admins` allowlist and RLS policies.
- Card processing requires a payment gateway. Current bKash/Nagad/cash flows record payment information and require manual confirmation.
- The admin map shows ride pickup coordinates stored in the database; it is not live GPS tracking.
- Review the migration and test all RLS policies with separate passenger, driver and admin accounts before production deployment.
