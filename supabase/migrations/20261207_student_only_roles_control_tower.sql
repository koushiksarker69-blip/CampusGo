-- CampusGo student-only roles, verification workflow and Control Tower support.
-- Run once in Supabase SQL Editor AFTER the existing CampusGo feature migrations.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS account_type text NOT NULL DEFAULT 'iub_student',
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS student_id_photo_path text,
  ADD COLUMN IF NOT EXISTS student_id_reviewed_at timestamptz;

UPDATE public.profiles SET account_type = 'iub_student', verification_status = 'pending' WHERE account_type = 'general_passenger';

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_account_type_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_account_type_check
  CHECK (account_type IN ('iub_student','student_driver'));

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_verification_status_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_verification_status_check
  CHECK (verification_status IN ('pending','verified','rejected','suspended'));

-- Keep the profile creation trigger aligned with the selected stakeholder role.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles
    (id, full_name, university, student_email, account_type, phone, verification_status)
  VALUES (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name',''),
    coalesce(new.raw_user_meta_data->>'university',''),
    new.email,
    CASE WHEN new.raw_user_meta_data->>'account_type' = 'student_driver'
      THEN 'student_driver' ELSE 'iub_student' END,
    nullif(new.raw_user_meta_data->>'phone',''),
    'pending'
  ) ON CONFLICT (id) DO UPDATE SET
    account_type = EXCLUDED.account_type,
    phone = coalesce(EXCLUDED.phone, public.profiles.phone);
  RETURN new;
END;
$$;

-- Admin allowlist. Add an administrator manually using SQL Editor; never expose insert to clients.
CREATE TABLE IF NOT EXISTS public.campusgo_admins (
  email text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.campusgo_admins ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins can read own allowlist record" ON public.campusgo_admins;
CREATE POLICY "Admins can read own allowlist record" ON public.campusgo_admins
  FOR SELECT TO authenticated USING (lower(email) = lower(auth.jwt()->>'email'));

CREATE OR REPLACE FUNCTION public.is_campusgo_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT EXISTS (
  SELECT 1 FROM public.campusgo_admins a
  WHERE lower(a.email) = lower(auth.jwt()->>'email')
); $$;
GRANT EXECUTE ON FUNCTION public.is_campusgo_admin() TO authenticated;


CREATE TABLE IF NOT EXISTS public.custom_ride_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  passenger_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  pickup text NOT NULL,
  destination text NOT NULL,
  preferred_time timestamptz NOT NULL,
  seats integer NOT NULL DEFAULT 1 CHECK (seats BETWEEN 1 AND 6),
  note text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','offered','closed','cancelled')),
  responding_driver_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.custom_ride_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Passengers create own custom requests" ON public.custom_ride_requests;
CREATE POLICY "Passengers create own custom requests" ON public.custom_ride_requests
  FOR INSERT TO authenticated WITH CHECK (
    passenger_id = auth.uid() AND EXISTS (
      SELECT 1 FROM public.profiles p WHERE p.id = auth.uid()
        AND p.account_type = 'iub_student' AND p.verification_status = 'verified'
    )
  );
DROP POLICY IF EXISTS "Passengers and verified drivers read custom requests" ON public.custom_ride_requests;
CREATE POLICY "Passengers and verified drivers read custom requests" ON public.custom_ride_requests
  FOR SELECT TO authenticated USING (
    passenger_id = auth.uid() OR (
      status = 'open' AND EXISTS (
        SELECT 1 FROM public.profiles p WHERE p.id = auth.uid()
          AND p.account_type = 'student_driver' AND p.verification_status = 'verified'
      ) AND EXISTS (SELECT 1 FROM public.vehicles v WHERE v.owner_id = auth.uid() AND v.verification_status = 'verified')
    ) OR responding_driver_id = auth.uid()
  );
DROP POLICY IF EXISTS "Verified drivers respond to custom requests" ON public.custom_ride_requests;
CREATE POLICY "Verified drivers respond to custom requests" ON public.custom_ride_requests
  FOR UPDATE TO authenticated USING (
    status = 'open' AND EXISTS (
      SELECT 1 FROM public.profiles p WHERE p.id = auth.uid()
        AND p.account_type = 'student_driver' AND p.verification_status = 'verified'
    ) AND EXISTS (SELECT 1 FROM public.vehicles v WHERE v.owner_id = auth.uid() AND v.verification_status = 'verified')
  ) WITH CHECK (responding_driver_id = auth.uid() AND status IN ('offered','closed'));


-- Complete the payment records expected by the passenger/driver payment screens.
ALTER TABLE public.trip_payments
  ADD COLUMN IF NOT EXISTS booking_id uuid REFERENCES public.ride_members(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS driver_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS amount numeric(10,2) NOT NULL DEFAULT 0;
ALTER TABLE public.trip_payments DROP CONSTRAINT IF EXISTS trip_payments_status_check;
ALTER TABLE public.trip_payments ADD CONSTRAINT trip_payments_status_check
  CHECK (status IN ('pending','accepted','paid','rejected'));

CREATE TABLE IF NOT EXISTS public.driver_payment_methods (
  driver_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  bkash_number text,
  bkash_enabled boolean NOT NULL DEFAULT false,
  nagad_number text,
  nagad_enabled boolean NOT NULL DEFAULT false,
  bank_name text,
  bank_account_name text,
  bank_account_number text,
  bank_transfer_enabled boolean NOT NULL DEFAULT false,
  cash_enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.driver_payment_methods ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Drivers manage own payment methods" ON public.driver_payment_methods;
CREATE POLICY "Drivers manage own payment methods" ON public.driver_payment_methods
  FOR ALL TO authenticated USING (driver_id = auth.uid()) WITH CHECK (
    driver_id = auth.uid() AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.account_type = 'student_driver')
  );
DROP POLICY IF EXISTS "Passengers read driver payment methods" ON public.driver_payment_methods;
CREATE POLICY "Passengers read driver payment methods" ON public.driver_payment_methods
  FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Admins manage driver payment methods" ON public.driver_payment_methods;
CREATE POLICY "Admins manage driver payment methods" ON public.driver_payment_methods
  FOR ALL TO authenticated USING (public.is_campusgo_admin()) WITH CHECK (public.is_campusgo_admin());

CREATE TABLE IF NOT EXISTS public.campusgo_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.campusgo_notifications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users read own CampusGo notifications" ON public.campusgo_notifications;
CREATE POLICY "Users read own CampusGo notifications" ON public.campusgo_notifications
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_campusgo_admin());

CREATE OR REPLACE FUNCTION public.respond_to_campusgo_payment(p_payment_id uuid, p_status text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_status NOT IN ('accepted','rejected') THEN
    RAISE EXCEPTION 'Invalid payment response';
  END IF;
  UPDATE public.trip_payments
  SET status = p_status
  WHERE id = p_payment_id AND driver_id = auth.uid() AND status = 'pending';
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found or not assigned to this driver'; END IF;
END; $$;
GRANT EXECUTE ON FUNCTION public.respond_to_campusgo_payment(uuid,text) TO authenticated;

-- Admin read/update access for the operational records shown in the Control Tower.
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['profiles','vehicles','rides','ride_members','trip_payments','ride_complaints','trip_sos','custom_ride_requests','driver_payment_methods'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "CampusGo admins manage %s" ON public.%I', t, t);
    EXECUTE format('CREATE POLICY "CampusGo admins manage %s" ON public.%I FOR ALL TO authenticated USING (public.is_campusgo_admin()) WITH CHECK (public.is_campusgo_admin())', t, t);
  END LOOP;
END $$;

-- Student ID documents are private; owners can upload/read their own file, admins can review.
DROP POLICY IF EXISTS "Student owns student ID documents" ON storage.objects;
CREATE POLICY "Student owns student ID documents" ON storage.objects
  FOR ALL TO authenticated USING (
    bucket_id = 'student-ids' AND (storage.foldername(name))[1] = auth.uid()::text
  ) WITH CHECK (
    bucket_id = 'student-ids' AND (storage.foldername(name))[1] = auth.uid()::text
  );
DROP POLICY IF EXISTS "CampusGo admins review student ID documents" ON storage.objects;
CREATE POLICY "CampusGo admins review student ID documents" ON storage.objects
  FOR SELECT TO authenticated USING (bucket_id = 'student-ids' AND public.is_campusgo_admin());
DROP POLICY IF EXISTS "CampusGo admins review driver documents" ON storage.objects;
CREATE POLICY "CampusGo admins review driver documents" ON storage.objects
  FOR SELECT TO authenticated USING (bucket_id = 'driver-documents' AND public.is_campusgo_admin());

-- Ride publishing is restricted by the replacement policy below.

-- Payments support cash, bKash, Nagad and card records. Card processing still needs a gateway.
ALTER TABLE public.trip_payments DROP CONSTRAINT IF EXISTS trip_payments_method_check;
ALTER TABLE public.trip_payments ADD CONSTRAINT trip_payments_method_check
  CHECK (method IN ('cash','bkash','nagad','card','bank_transfer'));


-- Replace permissive starter policies so only verified student passengers can request rides,
-- and only student drivers can submit vehicles / publish rides.
DROP POLICY IF EXISTS "Users read open rides or rides they participate in" ON public.rides;
CREATE POLICY "Students read rides from verified drivers" ON public.rides
  FOR SELECT TO authenticated USING (
    (status = 'open' AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = rides.driver_id
      AND p.account_type = 'student_driver' AND p.verification_status = 'verified')
      AND EXISTS (SELECT 1 FROM public.vehicles v WHERE v.owner_id = rides.driver_id AND v.verification_status = 'verified'))
    OR driver_id = auth.uid() OR public.user_has_ride_request(id)
  );
DROP POLICY IF EXISTS "Drivers create rides" ON public.rides;
DROP POLICY IF EXISTS "Verified student drivers publish rides" ON public.rides;
CREATE POLICY "Verified student drivers publish rides" ON public.rides
  FOR INSERT TO authenticated WITH CHECK (
    auth.uid() = driver_id
    AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid()
      AND p.account_type = 'student_driver' AND p.verification_status = 'verified')
    AND EXISTS (SELECT 1 FROM public.vehicles v WHERE v.owner_id = auth.uid()
      AND v.verification_status = 'verified')
  );
DROP POLICY IF EXISTS "Students request seats" ON public.ride_members;
CREATE POLICY "Verified student passengers request seats" ON public.ride_members
  FOR INSERT TO authenticated WITH CHECK (
    auth.uid() = student_id AND EXISTS (
      SELECT 1 FROM public.profiles p WHERE p.id = auth.uid()
        AND p.account_type = 'iub_student' AND p.verification_status = 'verified'
    )
  );
DROP POLICY IF EXISTS "Students cancel own requests" ON public.ride_members;
CREATE POLICY "Students cancel own pending requests" ON public.ride_members
  FOR UPDATE TO authenticated USING (student_id = auth.uid() AND status = 'pending')
  WITH CHECK (student_id = auth.uid() AND status = 'cancelled');
DROP POLICY IF EXISTS "Owners add vehicles" ON public.vehicles;
CREATE POLICY "Student drivers submit vehicles" ON public.vehicles
  FOR INSERT TO authenticated WITH CHECK (
    auth.uid() = owner_id AND EXISTS (
      SELECT 1 FROM public.profiles p WHERE p.id = auth.uid()
        AND p.account_type = 'student_driver'
    )
  );

-- Prevent users from approving themselves by editing their own profile or vehicle row.
CREATE OR REPLACE FUNCTION public.guard_campusgo_verification_changes()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF auth.uid() = OLD.id AND NOT public.is_campusgo_admin() THEN
    NEW.verification_status := OLD.verification_status;
    NEW.student_id_reviewed_at := OLD.student_id_reviewed_at;
    NEW.account_type := OLD.account_type;
  END IF;
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS guard_profile_verification_changes ON public.profiles;
CREATE TRIGGER guard_profile_verification_changes BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_campusgo_verification_changes();

CREATE OR REPLACE FUNCTION public.guard_vehicle_verification_changes()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF auth.uid() = OLD.owner_id AND NOT public.is_campusgo_admin() THEN
    NEW.verification_status := OLD.verification_status;
    NEW.approved_at := OLD.approved_at;
  END IF;
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS guard_vehicle_verification_changes ON public.vehicles;
CREATE TRIGGER guard_vehicle_verification_changes BEFORE UPDATE ON public.vehicles
  FOR EACH ROW EXECUTE FUNCTION public.guard_vehicle_verification_changes();

DROP POLICY IF EXISTS "Users create own payment" ON public.trip_payments;
CREATE POLICY "Verified passengers create payment records" ON public.trip_payments
  FOR INSERT TO authenticated WITH CHECK (
    payer_id = auth.uid()
    AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid()
      AND p.account_type = 'iub_student' AND p.verification_status = 'verified')
    AND EXISTS (SELECT 1 FROM public.ride_members rm JOIN public.rides r ON r.id = rm.ride_id
      WHERE rm.id = booking_id AND rm.student_id = auth.uid() AND rm.status = 'accepted'
        AND r.id = public.trip_payments.ride_id AND r.driver_id = public.trip_payments.driver_id)
  );
DROP POLICY IF EXISTS "Driver reads own payment records" ON public.trip_payments;
CREATE POLICY "Driver reads own payment records" ON public.trip_payments
  FOR SELECT TO authenticated USING (driver_id = auth.uid());

-- Realtime updates for the Control Tower; duplicate publication entries are ignored.
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.profiles;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.vehicles;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.trip_payments;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.ride_complaints;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.trip_sos;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL; END $$;

-- Add your real administrator email after running this migration:
-- INSERT INTO public.campusgo_admins(email) VALUES ('admin@your-university.edu');

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.custom_ride_requests;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.rides;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.ride_members;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.trip_payments;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL; END $$;
