-- CampusGo feature foundation. Additive migration: preserves existing rides,
-- ride_members, profiles, vehicles, triggers and seat-reservation functions.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS student_id_photo_path text,
  ADD COLUMN IF NOT EXISTS student_id_reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS emergency_contact text,
  ADD COLUMN IF NOT EXISTS is_female boolean;

ALTER TABLE public.vehicles
  ADD COLUMN IF NOT EXISTS model_year integer,
  ADD COLUMN IF NOT EXISTS photo_path text,
  ADD COLUMN IF NOT EXISTS driver_license_path text,
  ADD COLUMN IF NOT EXISTS nid_path text,
  ADD COLUMN IF NOT EXISTS vehicle_papers_path text,
  ADD COLUMN IF NOT EXISTS approved_at timestamptz;

ALTER TABLE public.rides
  ADD COLUMN IF NOT EXISTS share_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS female_only boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS route_distance_km numeric(8,2),
  ADD COLUMN IF NOT EXISTS total_fare numeric(10,2),
  ADD COLUMN IF NOT EXISTS started_at timestamptz,
  ADD COLUMN IF NOT EXISTS completed_at timestamptz;

CREATE TABLE IF NOT EXISTS public.trip_sos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ride_id uuid REFERENCES public.rides(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  latitude double precision,
  longitude double precision,
  vehicle_number text,
  driver_details text,
  message text NOT NULL DEFAULT 'Emergency assistance requested',
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.trip_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ride_id uuid NOT NULL REFERENCES public.rides(id) ON DELETE CASCADE,
  payer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount numeric(10,2) NOT NULL CHECK (amount >= 0),
  method text NOT NULL CHECK (method IN ('cash','bkash')),
  transaction_id text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (method, transaction_id)
);

CREATE TABLE IF NOT EXISTS public.ride_ratings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ride_id uuid NOT NULL REFERENCES public.rides(id) ON DELETE CASCADE,
  reviewer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reviewee_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  stars integer NOT NULL CHECK (stars BETWEEN 1 AND 5),
  comment text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (ride_id, reviewer_id)
);

CREATE TABLE IF NOT EXISTS public.ride_complaints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ride_id uuid REFERENCES public.rides(id) ON DELETE SET NULL,
  reporter_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  against_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  details text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','reviewing','resolved','dismissed')),
  admin_note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.trip_sos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ride_ratings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ride_complaints ENABLE ROW LEVEL SECURITY;

-- Users can create/read their own SOS records; ride participants can see SOS for their trip.
DROP POLICY IF EXISTS "Users create own SOS" ON public.trip_sos;
CREATE POLICY "Users create own SOS" ON public.trip_sos FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "SOS visible to reporter and trip driver" ON public.trip_sos;
CREATE POLICY "SOS visible to reporter and trip driver" ON public.trip_sos FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR EXISTS (
    SELECT 1 FROM public.rides r WHERE r.id = trip_sos.ride_id AND r.driver_id = auth.uid()
  ));

DROP POLICY IF EXISTS "Users create own payment" ON public.trip_payments;
CREATE POLICY "Users create own payment" ON public.trip_payments FOR INSERT TO authenticated
  WITH CHECK (payer_id = auth.uid());
DROP POLICY IF EXISTS "Payer reads own payment" ON public.trip_payments;
CREATE POLICY "Payer reads own payment" ON public.trip_payments FOR SELECT TO authenticated
  USING (payer_id = auth.uid());

DROP POLICY IF EXISTS "Ride participants read ratings" ON public.ride_ratings;
CREATE POLICY "Ride participants read ratings" ON public.ride_ratings FOR SELECT TO authenticated
  USING (reviewer_id = auth.uid() OR reviewee_id = auth.uid());
DROP POLICY IF EXISTS "Users submit own rating" ON public.ride_ratings;
CREATE POLICY "Users submit own rating" ON public.ride_ratings FOR INSERT TO authenticated
  WITH CHECK (reviewer_id = auth.uid());

DROP POLICY IF EXISTS "Users submit own complaint" ON public.ride_complaints;
CREATE POLICY "Users submit own complaint" ON public.ride_complaints FOR INSERT TO authenticated
  WITH CHECK (reporter_id = auth.uid());
DROP POLICY IF EXISTS "Users read own complaints" ON public.ride_complaints;
CREATE POLICY "Users read own complaints" ON public.ride_complaints FOR SELECT TO authenticated
  USING (reporter_id = auth.uid());

GRANT SELECT, INSERT ON public.trip_sos, public.trip_payments, public.ride_ratings, public.ride_complaints TO authenticated;
REVOKE ALL ON public.trip_sos, public.trip_payments, public.ride_ratings, public.ride_complaints FROM anon;

-- Storage buckets were created manually in Supabase. These policies restrict
-- private identity/driver documents to their owner; profile photos remain public.
DROP POLICY IF EXISTS "Owners upload student IDs" ON storage.objects;
CREATE POLICY "Owners upload student IDs" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'student-ids' AND (storage.foldername(name))[1] = auth.uid()::text);
DROP POLICY IF EXISTS "Owners read student IDs" ON storage.objects;
CREATE POLICY "Owners read student IDs" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'student-ids' AND (storage.foldername(name))[1] = auth.uid()::text);
DROP POLICY IF EXISTS "Owners upload driver documents" ON storage.objects;
CREATE POLICY "Owners upload driver documents" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'driver-documents' AND (storage.foldername(name))[1] = auth.uid()::text);
DROP POLICY IF EXISTS "Owners read driver documents" ON storage.objects;
CREATE POLICY "Owners read driver documents" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'driver-documents' AND (storage.foldername(name))[1] = auth.uid()::text);
DROP POLICY IF EXISTS "Owners upload profile photos" ON storage.objects;
CREATE POLICY "Owners upload profile photos" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'profile-photos' AND (storage.foldername(name))[1] = auth.uid()::text);
DROP POLICY IF EXISTS "Owners update own profile photos" ON storage.objects;
CREATE POLICY "Owners update own profile photos" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'profile-photos' AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (bucket_id = 'profile-photos' AND (storage.foldername(name))[1] = auth.uid()::text);
