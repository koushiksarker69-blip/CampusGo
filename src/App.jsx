
import React, { useEffect, useMemo, useState } from 'react';
import {
  MapContainer, TileLayer, Marker, Popup, useMapEvents
} from 'react-leaflet';
import L from 'leaflet';
import { supabase, isSupabaseConfigured } from './lib/supabase';
import {
  MapPin, CarFront, Bike, Users, ShieldCheck, Clock3,
  Search, LogOut, Navigation, UserRound
} from 'lucide-react';

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png'
});

const demoRides = [
  {
    id: 'demo-1',
    origin: 'North South University',
    destination: 'Bashundhara R/A Gate',
    vehicle_type: 'Car',
    departure_time: new Date(Date.now() + 35 * 60000).toISOString(),
    available_seats: 3,
    total_seats: 4,
    fare_per_seat: 80,
    rider_name: 'Demo student',
    note: 'Shared campus commute',
    demo: true,
    pickup_lat: 23.8151,
    pickup_lng: 90.4255
  },
  {
    id: 'demo-2',
    origin: 'BRAC University',
    destination: 'Gulshan 2',
    vehicle_type: 'Bike',
    departure_time: new Date(Date.now() + 50 * 60000).toISOString(),
    available_seats: 1,
    total_seats: 1,
    fare_per_seat: 60,
    rider_name: 'Demo student',
    note: 'One seat available',
    demo: true,
    pickup_lat: 23.7808,
    pickup_lng: 90.4074
  },
  {
    id: 'demo-3',
    origin: 'Independent University Bangladesh',
    destination: 'Jamuna Future Park',
    vehicle_type: 'CNG',
    departure_time: new Date(Date.now() + 65 * 60000).toISOString(),
    available_seats: 2,
    total_seats: 3,
    fare_per_seat: 70,
    rider_name: 'Demo student',
    note: 'Going the same way?',
    demo: true,
    pickup_lat: 23.8130,
    pickup_lng: 90.4250
  }
];

function MapClick({ onPick }) {
  useMapEvents({
    click(e) {
      onPick([e.latlng.lat, e.latlng.lng]);
    }
  });

  return null;
}

function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [rides, setRides] = useState(demoRides);
  const [myBookings, setMyBookings] = useState([]);
  const [driverRequests, setDriverRequests] = useState([]);
  const [customRideRequests, setCustomRideRequests] = useState([]);
  const [customRequestForm, setCustomRequestForm] = useState({ pickup: '', destination: '', preferred_time: '', seats: 1, note: '' });
  const [tab, setTab] = useState('find');
  const [authMode, setAuthMode] = useState('signin');
  const [accountType, setAccountType] = useState('iub_student');
  const [studentIdFile, setStudentIdFile] = useState(null);
  const [studentPhone, setStudentPhone] = useState('');

  const [auth, setAuth] = useState({
    email: '',
    password: '',
    fullName: '',
    university: ''
  });

  const [form, setForm] = useState({
    origin: '',
    destination: '',
    vehicle_type: 'Car',
    departure_time: '',
    available_seats: 2,
    fare_per_seat: 80,
    travel_preference: 'open',
    note: ''
  });

  const [filters, setFilters] = useState({
    destination: '',
    vehicle_type: 'Any',
    seats: 1
  });

  const [notice, setNotice] = useState('');
  const [mapPick, setMapPick] = useState(null);
  const [posting, setPosting] = useState(false);
  const [requestAction, setRequestAction] = useState(null);
  const [adminData, setAdminData] = useState({
  profiles: [],
  rides: [],
  vehicles: [],
  complaints: [],
  sos: [],
  payments: [],
  customRequests: [],
  bookings: []
});

const [adminLoading, setAdminLoading] = useState(false);
const [adminView, setAdminView] = useState('overview');
const [vehicleForm, setVehicleForm] = useState({
  vehicle_type: 'Car',
  model: '',
  registration_number: '',
  seats: 4,
  model_year: ''
});

const [vehicleFiles, setVehicleFiles] = useState({
  photo: null,
  license: null,
  nid: null,
  papers: null
});

const [vehicleSubmitting, setVehicleSubmitting] = useState(false);
const [vehicleDocument, setVehicleDocument] = useState(null);
const [myVehicles, setMyVehicles] = useState([]);
const [myVehiclesLoading, setMyVehiclesLoading] = useState(false);
const [driverPaymentForm, setDriverPaymentForm] = useState({
  bkash_number: '',
  bkash_enabled: false,
  nagad_number: '',
  nagad_enabled: false,
  bank_name: '',
  bank_account_name: '',
  bank_account_number: '',
  bank_transfer_enabled: false,
  cash_enabled: true
});

const [driverPaymentLoading, setDriverPaymentLoading] = useState(false);
const [driverPaymentSaving, setDriverPaymentSaving] = useState(false);
const [selectedPaymentBooking, setSelectedPaymentBooking] = useState(null);
const [paymentMethodsForRide, setPaymentMethodsForRide] = useState(null);
const [paymentMethod, setPaymentMethod] = useState('bkash');
const [paymentTransactionId, setPaymentTransactionId] = useState('');
const [paymentSubmitting, setPaymentSubmitting] = useState(false);
const [myPayments, setMyPayments] = useState([]);
const [driverPaymentRequests, setDriverPaymentRequests] = useState([]);
const [activePaymentAlert, setActivePaymentAlert] = useState(null);
const [paymentNotifications, setPaymentNotifications] = useState([]);
  useEffect(() => {
    if (!supabase) return;

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
    });

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => setSession(nextSession)
    );

    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session || !supabase) {
      setProfile(null);
      setMyBookings([]);
      setDriverRequests([]);
      return;
    }

    loadProfile();
    loadRides();
    loadBookings();
    loadDriverRequests();

    const channel = supabase
      .channel('campusgo-live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'rides' },
        () => {
          loadRides();
          loadBookings();
          loadDriverRequests();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'ride_members' },
        (payload) => {
          const changedRequest = payload.new || {};

          if (
            payload.eventType === 'INSERT' &&
            changedRequest.student_id !== session.user.id
          ) {
            setNotice('You have received a new ride request!');
          }

          if (
            payload.eventType === 'UPDATE' &&
            changedRequest.student_id === session.user.id
          ) {
            if (changedRequest.status === 'accepted') {
              setNotice('Good news! Your ride request has been accepted.');
            } else if (changedRequest.status === 'rejected') {
              setNotice('Your ride request was rejected by the driver.');
            }
          }

          loadRides();
          loadBookings();
          loadDriverRequests();
        }
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'custom_ride_requests' }, (payload) => {
        if (payload.eventType === 'INSERT' && profile?.account_type === 'student_driver') setNotice('New custom location ride request received.');
        loadCustomRideRequests();
      })
            .on(
  'postgres_changes',
  {
    event: 'INSERT',
    schema: 'public',
    table: 'trip_payments'
  },
  async (payload) => {
    const newPayment = payload.new;

    if (
      newPayment.driver_id === session.user.id &&
      newPayment.status === 'pending'
    ) {
      setActivePaymentAlert(newPayment);
      setNotice('🔔 You have a new payment notification!');

      await loadDriverPaymentRequests();
      await loadPaymentNotifications();
    }

    if (newPayment.payer_id === session.user.id) {
      loadMyPayments();
    }
  }
)
.on(
  'postgres_changes',
  {
    event: 'UPDATE',
    schema: 'public',
    table: 'trip_payments'
  },
  async (payload) => {
    const updatedPayment = payload.new;

    if (updatedPayment.payer_id === session.user.id) {
      if (updatedPayment.status === 'accepted') {
        setNotice('🔔 Your payment has been accepted!');
      } else if (updatedPayment.status === 'rejected') {
        setNotice('❌ Your payment was rejected.');
      }

      await loadMyPayments();
      await loadPaymentNotifications();
    }
  }
)
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session, profile?.account_type]);
useEffect(() => {
 if (tab === 'admin' && profile?.is_admin === true) {
  loadAdminData();
}
}, [tab, profile?.is_admin]);
useEffect(() => {
  if (!session?.user?.id || !profile?.is_admin || !supabase) return;
  const channel = supabase.channel('campusgo-admin-control-tower')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => loadAdminData())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'vehicles' }, () => loadAdminData())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'rides' }, () => loadAdminData())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'ride_members' }, () => loadAdminData())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'custom_ride_requests' }, () => loadAdminData())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'trip_payments' }, () => loadAdminData())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'ride_complaints' }, () => loadAdminData())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'trip_sos' }, () => loadAdminData())
    .subscribe();
  return () => supabase.removeChannel(channel);
}, [session?.user?.id, profile?.is_admin]);
useEffect(() => {
  if (
    session?.user?.id &&
    tab === 'vehicle' &&
    profile?.account_type === 'student_driver'
  ) {
    loadMyVehicles();
  }
}, [tab, session, profile?.account_type]);
useEffect(() => {
  if (
    session?.user?.id &&
    tab === 'driver-payment' &&
    profile?.account_type === 'student_driver'
  ) {
    loadDriverPaymentMethods();
  }
}, [tab, session, profile?.account_type]);
useEffect(() => {
  async function checkPendingPaymentRequests() {
    if (
      !session?.user?.id ||
      !profile?.account_type ||
      profile.account_type !== 'student_driver'
    ) {
      return;
    }

    const { data, error } = await supabase
      .from('trip_payments')
      .select('*')
      .eq('driver_id', session.user.id)
      .eq('status', 'pending')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error checking pending payments:', error);
      return;
    }

    setDriverPaymentRequests(data || []);

    if (data && data.length > 0) {
      setActivePaymentAlert(data[0]);
      setNotice('🔔 You have a payment notification!');
    }
  }

  checkPendingPaymentRequests();
}, [session?.user?.id, profile?.account_type]);
useEffect(() => {
  if (session?.user?.id && tab === 'bookings') loadCustomRideRequests();
}, [tab, session?.user?.id, profile?.account_type]);
useEffect(() => {
  if (!session?.user?.id || tab !== 'payments') return;

  loadMyPayments();
  loadPaymentNotifications();
  if (profile?.account_type === 'student_driver') loadCustomRideRequests();

  if (profile?.account_type === 'student_driver') {
    loadDriverPaymentRequests();
  }
}, [tab, session?.user?.id, profile?.account_type]);
async function loadProfile() {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', session.user.id)
    .maybeSingle();

  if (error) {
    console.error('Could not load profile:', error.message);
    return;
  }

  // Check whether this email is an authorized administrator
  const userEmail = (session.user.email || '').toLowerCase();

  const normalizedEmail = userEmail?.trim().toLowerCase();

const { data: adminRecord, error: adminError } = await supabase
  .from('campusgo_admins')
  .select('email')
  .eq('email', normalizedEmail)
  .maybeSingle();

console.log('Admin lookup:', {
  emailAvailable: Boolean(normalizedEmail),
  adminFound: Boolean(adminRecord),
  error: adminError?.message || null
});

  if (adminError) {
    console.error('Admin access check failed:', adminError.message);
  }

  const accountType =
    data?.account_type ||
    session.user.user_metadata?.account_type ||
    'iub_student';

  setProfile({
    ...(data || {}),
    full_name:
      data?.full_name ||
      session.user.user_metadata?.full_name ||
      '',
    university:
      data?.university ||
      session.user.user_metadata?.university ||
      '',
    account_type: accountType,
    is_admin: Boolean(adminRecord)
  });
  setTab(adminRecord ? 'admin' : accountType === 'student_driver' ? 'bookings' : 'find');
}

async function loadAdminData() {
  if (!profile?.is_admin) {
    setNotice('You are not authorized to access the Admin Dashboard.');
    return;
  }

  setAdminLoading(true);

  try {
    const tables = [
      { key: 'profiles', table: 'profiles' },
      { key: 'rides', table: 'rides' },
      { key: 'vehicles', table: 'vehicles' },
      { key: 'complaints', table: 'ride_complaints' },
      { key: 'sos', table: 'trip_sos' },
      { key: 'payments', table: 'trip_payments' },
      { key: 'customRequests', table: 'custom_ride_requests' },
      { key: 'bookings', table: 'ride_members' }
    ];

    const results = await Promise.all(
      tables.map(({ table }) =>
        supabase.from(table).select('*').order('created_at', {
          ascending: false
        })
      )
    );

    const newData = {};

    results.forEach((result, index) => {
      if (result.error) {
        console.error(
          `Could not load ${tables[index].table}:`,
          result.error.message
        );
        newData[tables[index].key] = [];
      } else {
        newData[tables[index].key] = result.data || [];
      }
    });

    setAdminData(newData);
    setNotice('Admin Dashboard data refreshed.');
  } catch (error) {
    console.error('Admin dashboard error:', error);
    setNotice('Could not load Admin Dashboard data.');
  } finally {
    setAdminLoading(false);
  }
}

async function loadMyVehicles() {
  if (!session?.user?.id) return;

  setMyVehiclesLoading(true);

  const { data, error } = await supabase
    .from('vehicles')
    .select('id, vehicle_type, model, registration_number, verification_status, created_at, approved_at')
    .eq('owner_id', session.user.id)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Could not load vehicle status:', error.message);
    setNotice('Could not load your vehicle status: ' + error.message);
  } else {
    setMyVehicles(data || []);
  }

  setMyVehiclesLoading(false);
}

async function loadDriverPaymentMethods() {
  if (!session?.user?.id) return;

  setDriverPaymentLoading(true);

  const { data, error } = await supabase
    .from('driver_payment_methods')
    .select('*')
    .eq('driver_id', session.user.id)
    .maybeSingle();

  if (error) {
    setNotice('Could not load payment details: ' + error.message);
  } else if (data) {
    setDriverPaymentForm({
      bkash_number: data.bkash_number || '',
      bkash_enabled: data.bkash_enabled || false,
      nagad_number: data.nagad_number || '',
      nagad_enabled: data.nagad_enabled || false,
      bank_name: data.bank_name || '',
      bank_account_name: data.bank_account_name || '',
      bank_account_number: data.bank_account_number || '',
      bank_transfer_enabled: data.bank_transfer_enabled || false,
      cash_enabled: data.cash_enabled ?? true
    });
  }

  setDriverPaymentLoading(false);
}

async function saveDriverPaymentMethods(event) {
  event.preventDefault();

  if (!session?.user?.id) {
    setNotice('Please log in first.');
    return;
  }

  if (
    driverPaymentForm.bkash_enabled &&
    !driverPaymentForm.bkash_number.trim()
  ) {
    setNotice('Please enter your bKash number.');
    return;
  }

  if (
    driverPaymentForm.nagad_enabled &&
    !driverPaymentForm.nagad_number.trim()
  ) {
    setNotice('Please enter your Nagad number.');
    return;
  }

  if (
    driverPaymentForm.bank_transfer_enabled &&
    (
      !driverPaymentForm.bank_name.trim() ||
      !driverPaymentForm.bank_account_name.trim() ||
      !driverPaymentForm.bank_account_number.trim()
    )
  ) {
    setNotice('Please complete all bank transfer details.');
    return;
  }

  setDriverPaymentSaving(true);

  const { error } = await supabase
    .from('driver_payment_methods')
    .upsert({
      driver_id: session.user.id,
      ...driverPaymentForm,
      updated_at: new Date().toISOString()
    });

  setDriverPaymentSaving(false);

  if (error) {
    setNotice('Could not save payment details: ' + error.message);
  } else {
    setNotice('Your payment details have been saved successfully!');
  }
}

async function loadMyPayments() {
  if (!session?.user?.id) return;

  const { data, error } = await supabase
    .from('trip_payments')
    .select('*')
    .eq('payer_id', session.user.id)
    .order('created_at', { ascending: false });

  if (error) {
    setNotice('Could not load your payments: ' + error.message);
    return;
  }

  setMyPayments(data || []);
}

async function loadDriverPaymentRequests() {
  if (!session?.user?.id) return;

  const { data, error } = await supabase
    .from('trip_payments')
    .select('*')
    .eq('driver_id', session.user.id)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Could not load driver payment requests:', error.message);
    return;
  }

  setDriverPaymentRequests(data || []);
}

async function loadPaymentNotifications() {
  if (!session?.user?.id) return;

  const { data, error } = await supabase
    .from('campusgo_notifications')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Could not load payment notifications:', error.message);
    return;
  }

  setPaymentNotifications(data || []);
}
async function openPaymentForBooking(booking) {
  if (!booking || booking.status !== 'accepted') {
    setNotice('You can only pay for an accepted ride.');
    return;
  }

  const driverId = booking.rides?.driver_id;

  if (!driverId) {
   setNotice("Could not identify this ride's driver.");
    return;
  }

  const { data, error } = await supabase
    .from('driver_payment_methods')
    .select('*')
    .eq('driver_id', driverId)
    .maybeSingle();

  if (error) {
    setNotice('Could not load driver payment details: ' + error.message);
    return;
  }

  if (!data) {
    setNotice('This driver has not set up payment methods yet.');
    return;
  }

  const availableMethods = [
    data.bkash_enabled && 'bkash',
    data.nagad_enabled && 'nagad',
    data.bank_transfer_enabled && 'bank_transfer',
    data.cash_enabled && 'cash'
  ].filter(Boolean);

  if (availableMethods.length === 0) {
    setNotice('This driver has not enabled any payment methods.');
    return;
  }

  setSelectedPaymentBooking(booking);
  setPaymentMethodsForRide(data);
  setPaymentMethod(availableMethods[0]);
  setPaymentTransactionId('');
}
async function submitCampusGoPayment(event) {
  event.preventDefault();

  if (!session?.user?.id || !selectedPaymentBooking) {
    setNotice('Please select an accepted ride first.');
    return;
  }

  if (paymentMethod === 'card') {
    setNotice('Card payments are not enabled yet. CampusGo needs a secure payment gateway before card transactions can be accepted.');
    return;
  }

  if (
    paymentMethod !== 'cash' &&
    !paymentTransactionId.trim()
  ) {
    setNotice('Please enter your transaction ID.');
    return;
  }

  setPaymentSubmitting(true);

  const { error } = await supabase
    .from('trip_payments')
    .insert({
      booking_id: selectedPaymentBooking.id,
      ride_id: selectedPaymentBooking.ride_id,
      driver_id: selectedPaymentBooking.rides?.driver_id,
      payer_id: session.user.id,
      amount: Number(selectedPaymentBooking.seats_requested || 0) * Number(selectedPaymentBooking.rides?.fare_per_seat || 0),
      method: paymentMethod,
      transaction_id: paymentMethod === 'cash' ? null : paymentTransactionId.trim()
    });

  setPaymentSubmitting(false);

  if (error) {
    setNotice('Payment request failed: ' + error.message);
    return;
  }

  setNotice('Payment request submitted successfully! Waiting for driver confirmation.');

  setSelectedPaymentBooking(null);
  setPaymentMethodsForRide(null);
  setPaymentTransactionId('');

  await loadMyPayments();
  await loadPaymentNotifications();
}
async function respondToCampusGoPayment(paymentId, status) {
  if (!['accepted', 'rejected'].includes(status)) return;

  const { error } = await supabase.rpc(
    'respond_to_campusgo_payment',
    {
      p_payment_id: paymentId,
      p_status: status
    }
  );

  if (error) {
    setNotice('Could not update payment: ' + error.message);
    return;
  }

  setNotice(
    status === 'accepted'
      ? 'Payment confirmed successfully!'
      : 'Payment request rejected.'
  );

  await loadDriverPaymentRequests();
  await loadPaymentNotifications();
  setActivePaymentAlert(null);
}
async function openVehicleDocument(path, label, bucket = 'driver-documents') {
  if (!path) {
    setNotice(label + ' has not been uploaded.');
    return;
  }

  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(path, 300);

  if (error) {
    setNotice('Could not open document: ' + error.message);
    return;
  }

  setVehicleDocument({
    url: data.signedUrl,
    label: label
  });
}

async function submitVehicleRegistration(event) {
  event.preventDefault();

  if (!session?.user?.id) {
    setNotice('Please log in first.');
    return;
  }

  if (profile?.account_type !== 'student_driver') {
    setNotice('Only registered student drivers can submit vehicle documents.');
    return;
  }

  if (
    !vehicleFiles.photo ||
    !vehicleFiles.license ||
    !vehicleFiles.nid ||
    !vehicleFiles.papers
  ) {
    setNotice('Please upload all four required documents.');
    return;
  }

  setVehicleSubmitting(true);

  try {
    const userId = session.user.id;

    async function uploadDocument(file, label) {
      const extension = file.name.split('.').pop().toLowerCase();
      const path = `${userId}/${Date.now()}-${label}.${extension}`;

      const { error } = await supabase.storage
        .from('driver-documents')
        .upload(path, file, {
          upsert: false,
          contentType: file.type
        });

      if (error) throw error;

      return path;
    }

    const photoPath = await uploadDocument(vehicleFiles.photo, 'vehicle-photo');
    const licensePath = await uploadDocument(vehicleFiles.license, 'license');
    const nidPath = await uploadDocument(vehicleFiles.nid, 'nid');
    const papersPath = await uploadDocument(vehicleFiles.papers, 'vehicle-papers');

    const { error } = await supabase
      .from('vehicles')
      .insert({
        owner_id: userId,
        vehicle_type: vehicleForm.vehicle_type,
        model: vehicleForm.model,
        registration_number: vehicleForm.registration_number,
        seats: Number(vehicleForm.seats),
        model_year: vehicleForm.model_year
          ? Number(vehicleForm.model_year)
          : null,
        photo_path: photoPath,
        driver_license_path: licensePath,
        nid_path: nidPath,
        vehicle_papers_path: papersPath,
        verification_status: 'pending'
      });

    if (error) throw error;

    setNotice('Vehicle registration submitted successfully! Awaiting admin approval.');

    setVehicleForm({
      vehicle_type: 'Car',
      model: '',
      registration_number: '',
      seats: 4,
      model_year: ''
    });

    setVehicleFiles({
      photo: null,
      license: null,
      nid: null,
      papers: null
    });

    await loadAdminData();

  } catch (error) {
    console.error('Vehicle registration error:', error);
    setNotice('Vehicle submission failed: ' + error.message);
  } finally {
    setVehicleSubmitting(false);
  }
}

  async function loadRides() {
    const { data, error } = await supabase
      .from('rides')
      .select('*, profiles:driver_id(full_name, university, phone, campusgo_id)')
      .eq('status', 'open')
      .order('departure_time')
      .limit(100);

    if (!error && data) setRides(data);
  }

  async function loadBookings() {
    try {
      const { data: bookings, error: bookingError } = await supabase
        .from('ride_members')
        .select('*')
        .eq('student_id', session.user.id)
        .order('created_at', { ascending: false });

      if (bookingError) {
        console.error('Could not load seat requests:', bookingError.message);
        return;
      }

      if (!bookings || bookings.length === 0) {
        setMyBookings([]);
        return;
      }

      const rideIds = [
        ...new Set(bookings.map(b => b.ride_id).filter(Boolean))
      ];

      const { data: rideData, error: rideError } = await supabase
        .from('rides')
.select('id, driver_id, origin, destination, departure_time, vehicle_type, fare_per_seat, driver:profiles!rides_driver_id_fkey(full_name, campusgo_id, phone)')        .in('id', rideIds);

      if (rideError) {
        console.error('Could not load booking ride details:', rideError.message);
        return;
      }

      const rideMap = new Map(
        (rideData || []).map(ride => [ride.id, ride])
      );

      const updatedBookings = bookings.map(booking => ({
        ...booking,
        rides: rideMap.get(booking.ride_id) || null
      }));

      setMyBookings(updatedBookings);
    } catch (error) {
      console.error('Could not load seat requests:', error);
    }
  }

  async function loadDriverRequests() {
    const { data, error } = await supabase
      .from('ride_members')
      .select(`
        id,
        ride_id,
        student_id,
        seats_requested,
        status,
        created_at,
        rides!inner(origin, destination, driver_id),
        profiles:student_id(full_name, university, campusgo_id, phone)
      `)
      .eq('rides.driver_id', session.user.id)
      .order('created_at', { ascending: false });

    if (!error) {
      setDriverRequests(data || []);
    } else {
      console.error('Could not load driver requests:', error.message);
    }
  }

async function loadCustomRideRequests() {
  if (!session?.user?.id) return;
  let query = supabase.from('custom_ride_requests')
    .select('*, profiles:passenger_id(full_name, phone, university, campusgo_id), driver:profiles!custom_ride_requests_responding_driver_id_fkey(full_name, phone, campusgo_id)')
    .order('created_at', { ascending: false });
  if (profile?.account_type === 'student_driver') query = query.in('status', ['open','offered']).is('responding_driver_id', null);
  else query = query.eq('passenger_id', session.user.id);
  const { data, error } = await query;
  if (error) console.error('Custom ride requests:', error.message);
  else setCustomRideRequests(data || []);
}

async function submitCustomRideRequest(e) {
  e.preventDefault();
  if (!session?.user?.id || profile?.account_type !== 'iub_student' || profile?.verification_status !== 'verified') {
    setNotice('Only verified student passengers can request a custom ride.'); return;
  }
  const { error } = await supabase.from('custom_ride_requests').insert({
    passenger_id: session.user.id,
    pickup: customRequestForm.pickup,
    destination: customRequestForm.destination,
    preferred_time: new Date(customRequestForm.preferred_time).toISOString(),
    seats: Number(customRequestForm.seats),
    note: customRequestForm.note,
    status: 'open'
  });
  if (error) setNotice('Could not send custom ride request: ' + error.message);
  else { setNotice('Your custom ride request has been sent to verified student drivers.'); setCustomRequestForm({ pickup: '', destination: '', preferred_time: '', seats: 1, note: '' }); }
}

async function respondToCustomRequest(requestId, status) {
  const { error } = await supabase.from('custom_ride_requests').update({ status, responding_driver_id: session.user.id }).eq('id', requestId);
  if (error) setNotice(error.message);
  else { setNotice(status === 'offered' ? 'You have responded to the passenger request.' : 'Request closed.'); await loadCustomRideRequests(); }
}

  
async function signIn(e) {
  e.preventDefault();
  setNotice('');

  if (!supabase) {
    setNotice('Supabase is not configured. Please check your settings.');
    return;
  }

  try {
    let result;

    if (authMode === 'signup') {
      result = await supabase.auth.signUp({
  email: auth.email,
  password: auth.password,
  options: {
    emailRedirectTo: window.location.origin,
    data: {
      full_name: auth.fullName,
      university: auth.university,
      phone: studentPhone,
      account_type: accountType,
      verification_status: 'pending'
    }
  }
});
    } else {
      result = await supabase.auth.signInWithPassword({
        email: auth.email,
        password: auth.password
      });
    }

    if (result.error) {
      setNotice(result.error.message);
      return;
    }

   if (authMode === 'signup') {
  if (result.data.session && studentIdFile) {
    try {
      const userId = result.data.session.user.id;
      const ext = studentIdFile.name.split('.').pop().toLowerCase();
      const path = `${userId}/${Date.now()}-student-id.${ext}`;
      const { error: uploadError } = await supabase.storage.from('student-ids').upload(path, studentIdFile, { upsert: false, contentType: studentIdFile.type });
      if (uploadError) throw uploadError;
      const { error: profileError } = await supabase.from('profiles').update({ student_id_photo_path: path, phone: studentPhone, account_type: accountType, verification_status: 'pending' }).eq('id', userId);
      if (profileError) throw profileError;
      setProfile(current => current ? { ...current, student_id_photo_path: path, phone: studentPhone, account_type: accountType, verification_status: 'pending' } : current);
      setNotice('Account created. Your student ID is submitted and awaiting admin verification.');
    } catch (uploadError) {
      setNotice('Account created, but student ID upload failed. Sign in and contact support to complete verification: ' + uploadError.message);
    }
  } else {
    setNotice('Account created. Please confirm your email, sign in, and complete student ID verification before using ride features.');
  }
} else {
  setNotice('Welcome back!');
}

// Go to Find a Ride whenever an active session exists.
if (result.data.session) {
  setTab('find');
}

  } catch (error) {
    setNotice(error.message || 'Something went wrong. Please try again.');
  }
}


  async function signOut() {
    await supabase.auth.signOut();
    setMyBookings([]);
    setDriverRequests([]);
    setTab('find');
  }

 
async function createRide(e) {
  e.preventDefault();

  if (!session) {
    setNotice('Please sign in before publishing a ride.');
    setTab('account');
    return;
  }

  if (profile?.account_type !== 'student_driver') {
    setNotice('Only student driver accounts can publish rides.');
    setTab('find');
    return;
  }
  const { data: approvedVehicles } = await supabase.from('vehicles').select('id').eq('owner_id', session.user.id).eq('verification_status', 'verified').limit(1);
  const approvedVehicle = Boolean(approvedVehicles?.length);
  if (profile?.verification_status !== 'verified' || !approvedVehicle) {
    setNotice('Your student and driver documents must be approved before publishing rides.');
    setTab('vehicle');
    return;
  }

  setPosting(true);
  setNotice('');

  const { error } = await supabase.from('rides').insert({
    driver_id: session.user.id,
    origin: form.origin,
    destination: form.destination,
    vehicle_type: form.vehicle_type,
    departure_time: new Date(form.departure_time).toISOString(),
    available_seats: Number(form.available_seats),
    total_seats: Number(form.available_seats),
    fare_per_seat: Number(form.fare_per_seat),
    travel_preference: form.travel_preference,
    note: form.note,
    status: 'open',
    pickup_lat: mapPick?.[0] ?? null,
    pickup_lng: mapPick?.[1] ?? null
  });

  setPosting(false);

  if (error) {
    setNotice(error.message);
  } else {
    setNotice('Ride published successfully!');
    setTab('find');
    await loadRides();
  }
}

  async function joinRide(ride) {
    if (!session) {
      setNotice('Please sign in to request a seat.');
      setTab('account');
      return;
    }
    if (profile?.account_type !== 'iub_student' || profile?.verification_status !== 'verified') {
      setNotice('Your student ID must be approved before requesting rides.');
      return;
    }
const existingRequest = myBookings.find(
  b =>
    b.ride_id === ride.id &&
    ['pending', 'accepted'].includes(
      String(b.status).toLowerCase()
    )
);

if (existingRequest) {
  setNotice(
    existingRequest.status.toLowerCase() === 'accepted'
      ? 'You have already been accepted for this ride.'
      : 'You have already requested this ride.'
  );
  return;
}
    if (ride.demo) {
      setNotice('This is a sample ride. Requesting seats is available on real rides.');
      return;
    }

    if (ride.driver_id === session.user.id) {
      setNotice('You cannot join your own ride.');
      return;
    }

    const seats = Number(filters.seats);


if (
  ride.travel_preference === 'students' &&
  profile?.account_type !== 'student_driver'
) {
  setNotice('CampusGo rides are exclusively for verified students.');
  return;
}


    if (seats > Number(ride.available_seats)) {
      setNotice('Not enough seats are available.');
      return;
    }

    const { error } = await supabase.from('ride_members').insert({
      ride_id: ride.id,
      student_id: session.user.id,
      seats_requested: seats,
      status: 'pending'
    });

    if (error) {
      setNotice(
        error.code === '23505'
          ? 'You have already requested this ride.'
          : error.message
      );
    } else {
      setNotice('Seat request sent! The requested seats are now reserved until the driver responds.');
      await loadRides();
      await loadBookings();
    }
  }

  async function respondToRequest(requestId, newStatus) {
    setRequestAction(requestId);
    setNotice('');

    const functionName =
      newStatus === 'accepted'
        ? 'accept_ride_request'
        : 'reject_ride_request';

    const { error } = await supabase.rpc(functionName, {
      p_request_id: requestId
    });

    setRequestAction(null);

    if (error) {
      setNotice(error.message);
      return;
    }

    setNotice(
      newStatus === 'accepted'
        ? 'Ride request accepted!'
        : 'Ride request rejected. The reserved seats have been released.'
    );

    await loadRides();
    await loadDriverRequests();
    await loadBookings();
  }

 
const visibleRides = useMemo(() => {
  const normalize = value =>
    (value || '').toLowerCase().trim().replace(/\s+/g, ' ');

  return rides.filter(ride => {
    const rideDestination = normalize(ride.destination);
    const searchDestination = normalize(filters.destination);

    const destinationOk =
      !searchDestination ||
      rideDestination.includes(searchDestination);

    const vehicleOk =
      filters.vehicle_type === 'Any' ||
      ride.vehicle_type === filters.vehicle_type;

    const seatsOk =
      Number(ride.available_seats) >= Number(filters.seats);

    return destinationOk && vehicleOk && seatsOk;
  });
}, 
 [rides, filters]);

  const configured = isSupabaseConfigured;
  const isLoggedIn = Boolean(session);

  const fmt = value =>
    value
      ? new Date(value).toLocaleString([], {
          dateStyle: 'medium',
          timeStyle: 'short'
        })
      : 'Time not set';

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#">
          <span className="brand-mark">C</span>
          <span>
            Campus<span className="brand-green">Go</span>
            <small>Student rides, together.</small>
          </span>
        </a>

       <nav>
  {!profile?.is_admin && profile?.account_type !== 'student_driver' && <button
    className={tab === 'find' ? 'nav active' : 'nav'}
    onClick={() => setTab('find')}
  >
    Find a ride
  </button>}

  {!profile?.is_admin && profile?.account_type === 'student_driver' && (
    <button
      className={tab === 'offer' ? 'nav active' : 'nav'}
      onClick={() => setTab('offer')}
    >
      Offer a ride
    </button>
  )}
  {!profile?.is_admin && profile?.account_type === 'student_driver' && (
    <button
      className={tab === 'vehicle' ? 'nav active' : 'nav'}
      onClick={() => setTab('vehicle')}
    >
      Register Vehicle
    </button>
  )}
  {!profile?.is_admin && isLoggedIn && profile?.account_type === 'student_driver' && (
  <button
    className={tab === 'driver-payment' ? 'nav active' : 'nav'}
    onClick={() => setTab('driver-payment')}
  >
    Driver Payment Setup
  </button>
)}

{!profile?.is_admin && isLoggedIn && (
  <button
    className={tab === 'payments' ? 'nav active' : 'nav'}
    onClick={() => setTab('payments')}
  >
    Payments

    {profile?.account_type === 'student_driver' &&
      driverPaymentRequests.filter(
        request => request.status === 'pending'
      ).length > 0 && (
        <span className="notification-badge">
          {
            driverPaymentRequests.filter(
              request => request.status === 'pending'
            ).length
          }
        </span>
      )}
  </button>
)}
  {!profile?.is_admin && isLoggedIn && <button
    className={tab === 'bookings' ? 'nav active' : 'nav'}
    onClick={() => setTab('bookings')}
  >
    My rides
    {driverRequests.filter(request => request.status === 'pending').length > 0 && (
      <span className="notification-badge">
        {driverRequests.filter(request => request.status === 'pending').length}
      </span>
    )}
  </button>}

  {!profile?.is_admin && isLoggedIn && profile?.verification_status !== 'verified' && (
    <button className={tab === 'verify' ? 'nav active' : 'nav'} onClick={() => setTab('verify')}>Verification</button>
  )}
  {!profile?.is_admin && isLoggedIn && <button
    className={tab === 'safety' ? 'nav active' : 'nav'}
    onClick={() => setTab('safety')}
  >
    Safety &amp; Support
  </button>}
  {profile?.is_admin && (
  <button
    className={tab === 'admin' ? 'nav active' : 'nav'}
    onClick={() => setTab('admin')}
  >
    Admin Dashboard
  </button>
)}
</nav>

        <div className="account">
          {isLoggedIn ? (
            <>
              <span className="user-pill">
                <UserRound size={15} />
                {profile?.full_name || session.user.email}
              </span>

              <button
                className="icon-btn"
                title="Sign out"
                onClick={signOut}
              >
                <LogOut size={17} />
              </button>
            </>
          ) : (
            <button
              className="btn btn-dark"
              onClick={() => setTab('account')}
            >
              Sign in
            </button>
          )}
        </div>
      </header>

      <main>
        {!configured && (
          <div className="setup-banner">
            <strong>Backend setup needed:</strong> Add your Supabase URL and
            publishable key to your local <code>.env</code> file and run the
            SQL setup in Supabase.
          </div>
        )}

       {notice && (
  <div
    className="notice"
    role="status"
    aria-live="polite"
    style={{
      position: 'fixed',
      right: '24px',
      bottom: '24px',
      top: 'auto',
      zIndex: 99999,
      width: 'min(420px, calc(100vw - 32px))',
      boxSizing: 'border-box'
    }}
  >
    <span>{notice}</span>
    <button onClick={() => setNotice('')}>×</button>
  </div>
)}

        {tab === 'verify' && isLoggedIn && (
          <section className="form-page">
            <div className="eyebrow">STUDENT ID VERIFICATION</div>
            <h1>Verify your student account</h1>
            <p className="muted">Upload your university student ID card. CampusGo administrators review it before enabling ride features.</p>
            <p><strong>Current status:</strong> {profile?.verification_status || 'pending'}</p>
            {profile?.student_id_photo_path ? <p>Your student ID has been submitted for review.</p> : (
              <form className="ride-form" onSubmit={async e => {
                e.preventDefault();
                const file = e.currentTarget.elements.studentId.files?.[0];
                if (!file) return setNotice('Choose your student ID card first.');
                const ext = file.name.split('.').pop().toLowerCase();
                const path = `${session.user.id}/${Date.now()}-student-id.${ext}`;
                const { error: uploadError } = await supabase.storage.from('student-ids').upload(path, file, { upsert: false, contentType: file.type });
                if (uploadError) return setNotice(uploadError.message);
                const { error } = await supabase.from('profiles').update({ student_id_photo_path: path, verification_status: 'pending' }).eq('id', session.user.id);
                if (error) return setNotice(error.message);
                await loadProfile(); setNotice('Student ID submitted for admin review.');
              }}>
                <label>Student ID card<input name="studentId" required type="file" accept="image/png,image/jpeg,image/webp,application/pdf" /></label>
                <button className="btn btn-green">Submit student ID</button>
              </form>
            )}
          </section>
        )}

        {tab === 'account' && (
          <section className="auth-wrap">
            <div className="auth-card">
              <div className="eyebrow">CAMPUSGO ACCOUNT</div>

              <h1>
                {authMode === 'signup'
                  ? 'Join your campus community'
                  : 'Welcome back'}
              </h1>

              <p className="muted">
                Use your university email to connect with fellow students.
              </p>

          
<form onSubmit={signIn} className="stack">
  {authMode === 'signup' && (
    <>
      <label>
        Account type
        <select
          required
          value={accountType}
          onChange={e => setAccountType(e.target.value)}
        >
          <option value="iub_student">Student Passenger</option>
          <option value="student_driver">Student Driver</option>
        </select>
      </label>

      <label>
        Full name
        <input
          required
          value={auth.fullName}
          onChange={e =>
            setAuth({ ...auth, fullName: e.target.value })
          }
          placeholder="Your name"
        />
      </label>

      {(accountType === 'iub_student' || accountType === 'student_driver') && (
        <label>
          University
          <input
            required
            value={auth.university}
            onChange={e =>
              setAuth({ ...auth, university: e.target.value })
            }
            placeholder="Independent University, Bangladesh"
          />
        </label>
      )}
      <label>
        Phone number
        <input required type="tel" value={studentPhone} onChange={e => setStudentPhone(e.target.value)} placeholder="01XXXXXXXXX" />
      </label>
      <label>
        Student ID card (image or PDF)
        <input required type="file" accept="image/png,image/jpeg,image/webp,application/pdf" onChange={e => setStudentIdFile(e.target.files?.[0] || null)} />
      </label>
      {accountType === 'student_driver' && <p className="muted">After creating your account, submit your driving licence, NID, vehicle photo and vehicle registration papers for admin approval.</p>}
    </>
  )}

  <label>
    Email
    <input
      required
      type="email"
      value={auth.email}
      onChange={e =>
        setAuth({ ...auth, email: e.target.value })
      }
      placeholder="you@example.com"
    />
  </label>

  <label>
    Password
    <input
      required
      minLength="6"
      type="password"
      value={auth.password}
      onChange={e =>
        setAuth({ ...auth, password: e.target.value })
      }
      placeholder="At least 6 characters"
    />
  </label>

  <button className="btn btn-green full">
    {authMode === 'signup' ? 'Create account' : 'Sign in'}
  </button>
</form>


              <p className="switch-auth">
                {authMode === 'signup'
                  ? 'Already registered?'
                  : 'New to CampusGo?'}{' '}
                <button
                  onClick={() =>
                    setAuthMode(
                      authMode === 'signup' ? 'signin' : 'signup'
                    )
                  }
                >
                  {authMode === 'signup' ? 'Sign in' : 'Create an account'}
                </button>
              </p>
            </div>
          </section>
        )}

        {tab === 'find' && (
          <>
            <section className="hero">
              <div>
                <div className="eyebrow">YOUR CAMPUS. YOUR COMMUNITY.</div>

                <h1>
                  Better rides.
                  <br />
                  <em>Better together.</em>
                </h1>

                <p>
                  Find verified student ride companions, split the fare, and
                  make your campus commute easier.
                </p>
</div>
               

              <div className="hero-card">
                <div className="hero-card-top">
                  <span className="live-dot"></span> CAMPUS COMMUNITY
                </div>

                <div className="hero-stat">
                  <strong>{configured ? rides.length : '3+'}</strong>
                  <span>rides currently listed</span>
                </div>

                

<div
  className="hero-route"
  onClick={() =>
    document.getElementById('ride-search')?.scrollIntoView({
      behavior: 'smooth'
    })
  }
  role="button"
  tabIndex={0}
  onKeyDown={(e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      document.getElementById('ride-search')?.scrollIntoView({
        behavior: 'smooth'
      });
    }
  }}
>
  <span className="route-dot"></span>
  <div>
    <b>Find your route</b>
    <small>Connect with students going your way</small>
  </div>
  <MapPin />
</div>


              </div>
            </section>

            <section className="search-panel" id="ride-search">
              <div className="section-heading">
                <div>
                  <div className="eyebrow">FIND YOUR MATCH</div>
                  <h2>Where are you heading?</h2>
                </div>

                <span className="subtle-tag">
                  <span className="live-dot"></span> Live ride board
                </span>
              </div>

              <div className="filters">
                <label className="search-field">
                  <Search size={17} />
                  <input
                    placeholder="Search destination"
                    value={filters.destination}
                    onChange={e =>
                      setFilters({ ...filters, destination: e.target.value })
                    }
                  />
                </label>

                <label>
                  <span>Vehicle</span>
                  <select
                    value={filters.vehicle_type}
                    onChange={e =>
                      setFilters({ ...filters, vehicle_type: e.target.value })
                    }
                  >
                    <option>Any</option>
                    <option>Bike</option>
                    <option>CNG</option>
                    <option>Car</option>
                  </select>
                </label>

                <label>
                  <span>Seats needed</span>
                  <select
                    value={filters.seats}
                    onChange={e =>
                      setFilters({ ...filters, seats: e.target.value })
                    }
                  >
                    <option value="1">1 seat</option>
                    <option value="2">2 seats</option>
                    <option value="3">3 seats</option>
                    <option value="4">4 seats</option>
                  </select>
                </label>
              </div>
            </section>

            <section className="content-grid">
              <div className="ride-list">
                <div className="list-heading">
                  <h2>Available student rides</h2>
                  <span>{visibleRides.length} matches</span>
                </div>

                {visibleRides.length === 0 && (
                  <div className="empty">
                    No matching rides yet. Try another destination or offer a
                    ride yourself.
                  </div>
                )}

                {visibleRides.map(ride => (
                  <article className="ride-card" key={ride.id}>
                    <div className="ride-card-head">
                      <span className="vehicle-icon">
                        {ride.vehicle_type === 'Bike' ? <Bike /> : <CarFront />}
                      </span>

                      <div className="ride-title">
                        <strong>
                          {ride.origin} <span>→</span> {ride.destination}
                        </strong>

                        <small>
                          {ride.profiles?.full_name ||
                            ride.rider_name ||
                            'CampusGo student'}
                          {ride.profiles?.university
                            ? ` · ${ride.profiles.university}`
                            : ''}
                        </small>
                      </div>

                      <span className="price">
                        ৳{ride.fare_per_seat}
                        <small>/ seat</small>
                      </span>
                    </div>

                    <div className="ride-meta">
                      <span>
                        <Clock3 size={15} /> {fmt(ride.departure_time)}
                      </span>

                      <span>
                        <Users size={15} /> {ride.available_seats} seats
                        available
                      </span>

                      <span>{ride.vehicle_type}</span>
                    </div>

                    {ride.note && <p className="ride-note">{ride.note}</p>}

                    <div className="ride-actions">
                      <span className="share-label">
                        {ride.travel_preference === 'private'
                          ? 'Private group'
                          : 'Open to sharing'}
                      </span>

                      
<button
  className="btn btn-green"
  onClick={() => joinRide(ride)}
  disabled={
    ride.demo ||
    myBookings.some(
      b =>
        b.ride_id === ride.id &&
        ['pending', 'accepted'].includes(
          String(b.status).toLowerCase()
        )
    )
  }
>
  {ride.demo
    ? 'Preview ride'
    : (() => {
        const request = myBookings.find(
          b =>
            b.ride_id === ride.id &&
            ['pending', 'accepted'].includes(
              String(b.status).toLowerCase()
            )
        );

        if (request?.status?.toLowerCase() === 'accepted') {
          return 'Ride Accepted';
        }

        return request ? 'Request Sent' : 'Request to join';
      })()}
</button>

                    </div>
                  </article>
                ))}
              </div>

              <aside className="map-card">
                <div className="map-title">
                  <div>
                    <h3>Ride map</h3>
                    <p>Explore pickup areas in Dhaka</p>
                  </div>
                  <MapPin />
                </div>

                <MapContainer
                  center={[23.7937, 90.4066]}
                  zoom={12}
                  scrollWheelZoom={false}
                  className="map"
                >
                  <TileLayer
                    attribution="&copy; OpenStreetMap contributors"
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  />

                  {rides
                    .filter(r => r.pickup_lat && r.pickup_lng)
                    .map(r => (
                      <Marker
                        key={r.id}
                        position={[r.pickup_lat, r.pickup_lng]}
                      >
                        <Popup>
                          {r.origin} → {r.destination}
                        </Popup>
                      </Marker>
                    ))}
                </MapContainer>
              </aside>
            </section>
            {profile?.account_type === 'iub_student' && (
              <section className="form-page">
                <div className="eyebrow">CUSTOM RIDE REQUEST</div>
                <h2>Request a ride to your location</h2>
                <p className="muted">Tell verified student drivers where and when you need to travel. Drivers can respond to your request.</p>
                <form className="ride-form" onSubmit={submitCustomRideRequest}>
                  <label>Pickup location<input required value={customRequestForm.pickup} onChange={e => setCustomRequestForm({...customRequestForm,pickup:e.target.value})} placeholder="Your pickup point" /></label>
                  <label>Destination<input required value={customRequestForm.destination} onChange={e => setCustomRequestForm({...customRequestForm,destination:e.target.value})} placeholder="Where do you want to go?" /></label>
                  <div className="two-col">
                    <label>Preferred date & time<input required type="datetime-local" value={customRequestForm.preferred_time} onChange={e => setCustomRequestForm({...customRequestForm,preferred_time:e.target.value})} /></label>
                    <label>Seats<input required type="number" min="1" max="6" value={customRequestForm.seats} onChange={e => setCustomRequestForm({...customRequestForm,seats:e.target.value})} /></label>
                  </div>
                  <label>Additional details<textarea rows="2" value={customRequestForm.note} onChange={e => setCustomRequestForm({...customRequestForm,note:e.target.value})} /></label>
                  <button className="btn btn-green">Send custom ride request</button>
                </form>
              </section>
            )}
          </>
        )}

{tab === 'driver-payment' && profile?.account_type === 'student_driver' && (
  <section className="form-page">
    <div className="eyebrow">DRIVER SETTINGS</div>
    <h1>Driver Payment Setup</h1>
    <p className="muted">
      Add the payment methods passengers can use to pay you for an accepted ride.
    </p>

    {driverPaymentLoading ? (
      <p>Loading your payment details...</p>
    ) : (
      <form className="ride-form" onSubmit={saveDriverPaymentMethods}>
        <h3>bKash</h3>
        <label>
          <input
            type="checkbox"
            checked={driverPaymentForm.bkash_enabled}
            onChange={e => setDriverPaymentForm({
              ...driverPaymentForm,
              bkash_enabled: e.target.checked
            })}
          />
          Accept bKash payments
        </label>
        {driverPaymentForm.bkash_enabled && (
          <label>
            bKash number
            <input
              type="tel"
              required
              value={driverPaymentForm.bkash_number}
              onChange={e => setDriverPaymentForm({
                ...driverPaymentForm,
                bkash_number: e.target.value
              })}
              placeholder="01XXXXXXXXX"
            />
          </label>
        )}

        <h3>Nagad</h3>
        <label>
          <input
            type="checkbox"
            checked={driverPaymentForm.nagad_enabled}
            onChange={e => setDriverPaymentForm({
              ...driverPaymentForm,
              nagad_enabled: e.target.checked
            })}
          />
          Accept Nagad payments
        </label>
        {driverPaymentForm.nagad_enabled && (
          <label>
            Nagad number
            <input
              type="tel"
              required
              value={driverPaymentForm.nagad_number}
              onChange={e => setDriverPaymentForm({
                ...driverPaymentForm,
                nagad_number: e.target.value
              })}
              placeholder="01XXXXXXXXX"
            />
          </label>
        )}

        <h3>Bank Transfer</h3>
        <label>
          <input
            type="checkbox"
            checked={driverPaymentForm.bank_transfer_enabled}
            onChange={e => setDriverPaymentForm({
              ...driverPaymentForm,
              bank_transfer_enabled: e.target.checked
            })}
          />
          Accept bank transfers
        </label>
        {driverPaymentForm.bank_transfer_enabled && (
          <>
            <label>
              Bank name
              <input
                required
                value={driverPaymentForm.bank_name}
                onChange={e => setDriverPaymentForm({
                  ...driverPaymentForm,
                  bank_name: e.target.value
                })}
                placeholder="Bank name"
              />
            </label>
            <label>
              Account holder name
              <input
                required
                value={driverPaymentForm.bank_account_name}
                onChange={e => setDriverPaymentForm({
                  ...driverPaymentForm,
                  bank_account_name: e.target.value
                })}
                placeholder="Account holder name"
              />
            </label>
            <label>
              Account number
              <input
                required
                value={driverPaymentForm.bank_account_number}
                onChange={e => setDriverPaymentForm({
                  ...driverPaymentForm,
                  bank_account_number: e.target.value
                })}
                placeholder="Bank account number"
              />
            </label>
          </>
        )}

        <h3>Cash</h3>
        <label>
          <input
            type="checkbox"
            checked={driverPaymentForm.cash_enabled}
            onChange={e => setDriverPaymentForm({
              ...driverPaymentForm,
              cash_enabled: e.target.checked
            })}
          />
          Accept cash payments
        </label>

        <p className="muted">
          Card payments are not available yet. They require a secure payment gateway.
        </p>

        <button
          className="btn btn-green"
          disabled={driverPaymentSaving}
        >
          {driverPaymentSaving ? 'Saving...' : 'Save Payment Details'}
        </button>
      </form>
    )}
  </section>
)}

  
{tab === 'payments' && isLoggedIn && (
  <section className="form-page">
    <div className="eyebrow">CAMPUSGO PAYMENTS</div>
    <h1>Payments</h1>
    <p className="muted">
      Pay for accepted rides and manage your payment confirmations.
    </p>

    {/* PASSENGER PAYMENT SECTION */}
    <h2>My Accepted Rides</h2>

    {myBookings.filter(b => b.status === 'accepted').length === 0 ? (
      <div className="empty">
        You don't have any accepted rides available for payment yet.
      </div>
    ) : (
      myBookings
        .filter(b => b.status === 'accepted')
        .map(booking => {
          const existingPayment = myPayments.find(
            p => p.booking_id === booking.id &&
            ['pending', 'accepted'].includes(p.status)
          );

          return (
            <article className="ride-card" key={booking.id}>
              <h3>
                {booking.rides?.origin} → {booking.rides?.destination}
              </h3>

              <p>
                Driver: {booking.rides?.driver?.full_name || 'CampusGo driver'}
              </p>

              <p>
                Seats: {booking.seats_requested}
              </p>

              <p>
                Amount: ৳{
                  Number(booking.seats_requested || 0) *
                  Number(booking.rides?.fare_per_seat || 0)
                }
              </p>

              {existingPayment ? (
                <p>
                  Payment status: <strong>{existingPayment.status}</strong>
                </p>
              ) : (
                <button
                  className="btn btn-green"
                  onClick={() => openPaymentForBooking(booking)}
                >
                  Pay for this ride
                </button>
              )}

              {selectedPaymentBooking?.id === booking.id &&
                paymentMethodsForRide && (
                  <form
                    className="ride-form"
                    onSubmit={submitCampusGoPayment}
                  >
                    <h3>Choose Payment Method</h3>

                    <label>
                      Payment method
                      <select
                        value={paymentMethod}
                        onChange={e => setPaymentMethod(e.target.value)}
                      >
                        {paymentMethodsForRide.bkash_enabled && (
                          <option value="bkash">bKash</option>
                        )}
                        {paymentMethodsForRide.nagad_enabled && (
                          <option value="nagad">Nagad</option>
                        )}
                        {paymentMethodsForRide.bank_transfer_enabled && (
                          <option value="bank_transfer">Bank Transfer</option>
                        )}
                        <option value="card" disabled>Card (available after gateway setup)</option>
                        {paymentMethodsForRide.cash_enabled && (
                          <option value="cash">Cash</option>
                        )}
                      </select>
                    </label>

                    {paymentMethod === 'bkash' && (
                      <p>
                        Send money to: <strong>
                          {paymentMethodsForRide.bkash_number}
                        </strong>
                      </p>
                    )}

                    {paymentMethod === 'nagad' && (
                      <p>
                        Send money to: <strong>
                          {paymentMethodsForRide.nagad_number}
                        </strong>
                      </p>
                    )}

                    {paymentMethod === 'card' && <p className="muted">Card payment is not processed yet. This records a pending payment request only until a payment gateway is connected.</p>}
                    {paymentMethod === 'bank_transfer' && (
                      <>
                        <p>Bank: {paymentMethodsForRide.bank_name}</p>
                        <p>
                          Account name: {paymentMethodsForRide.bank_account_name}
                        </p>
                        <p>
                          Account number: {paymentMethodsForRide.bank_account_number}
                        </p>
                      </>
                    )}

                    {paymentMethod !== 'cash' && (
                      <label>
                        Transaction ID
                        <input
                          required
                          value={paymentTransactionId}
                          onChange={e =>
                            setPaymentTransactionId(e.target.value)
                          }
                          placeholder="Enter your transaction ID"
                        />
                      </label>
                    )}

                    {paymentMethod === 'cash' && (
                      <p className="muted">
                        Pay the driver in cash. The driver must confirm
                        receiving the money.
                      </p>
                    )}

                    <button
                      className="btn btn-green"
                      disabled={paymentSubmitting}
                    >
                      {paymentSubmitting
                        ? 'Submitting...'
                        : 'Submit Payment'}
                    </button>

                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        setSelectedPaymentBooking(null);
                        setPaymentMethodsForRide(null);
                      }}
                    >
                      Cancel
                    </button>
                  </form>
                )}
            </article>
          );
        })
    )}

    {/* PASSENGER PAYMENT HISTORY */}
    <h2>My Payment History</h2>

    {myPayments.length === 0 ? (
      <div className="empty">No payment records yet.</div>
    ) : (
      myPayments.map(payment => (
        <article className="ride-card" key={payment.id}>
          <strong>
            {payment.method?.replace('_', ' ').toUpperCase()}
          </strong>
          <p>Amount: ৳{payment.amount}</p>
          <p>Transaction ID: {payment.transaction_id || 'Cash payment'}</p>
          <p>
            Status: <strong>{payment.status}</strong>
          </p>
        </article>
      ))
    )}

    {/* DRIVER PAYMENT REQUESTS */}
    {profile?.account_type === 'student_driver' && (
      <>
        <h2>Payment Requests From Passengers</h2>

        {driverPaymentRequests.length === 0 ? (
          <div className="empty">No payment requests yet.</div>
        ) : (
          driverPaymentRequests.map(payment => (
            <article className="ride-card" key={payment.id}>
              <h3>Payment Request</h3>
              <p>Passenger ID: {payment.payer_id}</p>
              <p>Amount: ৳{payment.amount}</p>
              <p>Method: {payment.method}</p>
              <p>
                Transaction ID: {payment.transaction_id || 'Cash'}
              </p>
              <p>Status: <strong>{payment.status}</strong></p>

              {payment.status === 'pending' && (
                <div className="two-col">
                  <button
                    className="btn btn-green"
                    onClick={() =>
                      respondToCampusGoPayment(payment.id, 'accepted')
                    }
                  >
                    Confirm Payment
                  </button>

                  <button
                    className="btn"
                    onClick={() =>
                      respondToCampusGoPayment(payment.id, 'rejected')
                    }
                  >
                    Reject
                  </button>
                </div>
              )}
            </article>
          ))
        )}
      </>
    )}

    {/* NOTIFICATIONS */}
    <h2>Payment Notifications</h2>

    {paymentNotifications.length === 0 ? (
      <div className="empty">No payment notifications yet.</div>
    ) : (
      paymentNotifications.map(notification => (
        <article className="ride-card" key={notification.id}>
          <strong>{notification.title}</strong>
          <p>{notification.message}</p>
          <small>
            {new Date(notification.created_at).toLocaleString()}
          </small>
        </article>
      ))
    )}
  </section>
)}
{tab === 'vehicle' && profile?.account_type === 'student_driver' && (
  <section className="form-page">
    <div className="eyebrow">DRIVER REGISTRATION</div>
    <h1>Register Your Vehicle</h1>

    <p className="muted">
  Submit your vehicle information and documents for admin verification.
</p>

<div className="vehicle-status-list">
  <h2>Your Vehicle Verification Status</h2>

  {myVehiclesLoading ? (
    <p>Loading your vehicle status...</p>
  ) : myVehicles.length === 0 ? (
    <p>You haven't submitted a vehicle yet.</p>
  ) : (
    myVehicles.map(vehicle => {
      const status = String(vehicle.verification_status || 'pending').toLowerCase();

      return (
        <article className="ride-card" key={vehicle.id}>
          <h3>{vehicle.model || vehicle.vehicle_type}</h3>
          <p>Registration: {vehicle.registration_number}</p>
          <p>
            Status: <strong>
              {status === 'verified' ? 'Approved' :
               status === 'rejected' ? 'Rejected' : 'Pending'}
            </strong>
          </p>

          {status === 'verified' && (
            <p>Your vehicle has been approved by the admin team!</p>
          )}

          {status === 'rejected' && (
            <p>Your vehicle registration was rejected. Please contact the CampusGo admin team.</p>
          )}

          {status === 'pending' && (
            <p>Your documents are currently under review.</p>
          )}
        </article>
      );
    })
  )}
</div>

<form className="ride-form" onSubmit={submitVehicleRegistration}>
      <label>
        Vehicle type
        <select
          value={vehicleForm.vehicle_type}
          onChange={e =>
            setVehicleForm({
              ...vehicleForm,
              vehicle_type: e.target.value
            })
          }
        >
          <option>Car</option>
          <option>Bike</option>
          <option>CNG</option>
        </select>
      </label>

      <label>
        Vehicle model
        <input
          required
          value={vehicleForm.model}
          onChange={e =>
            setVehicleForm({ ...vehicleForm, model: e.target.value })
          }
          placeholder="e.g. Toyota Axio"
        />
      </label>

      <label>
        Registration number
        <input
          required
          value={vehicleForm.registration_number}
          onChange={e =>
            setVehicleForm({
              ...vehicleForm,
              registration_number: e.target.value
            })
          }
          placeholder="Enter vehicle registration number"
        />
      </label>

      <div className="two-col">
        <label>
          Number of seats
          <input
            required
            type="number"
            min="1"
            max="6"
            value={vehicleForm.seats}
            onChange={e =>
              setVehicleForm({ ...vehicleForm, seats: e.target.value })
            }
          />
        </label>

        <label>
          Model year
          <input
            type="number"
            min="1990"
            max={new Date().getFullYear() + 1}
            value={vehicleForm.model_year}
            onChange={e =>
              setVehicleForm({ ...vehicleForm, model_year: e.target.value })
            }
            placeholder="e.g. 2022"
          />
        </label>
      </div>

      <h3>Required documents</h3>
      <p className="muted">
        Upload clear images or PDFs. Maximum file size: 5 MB each.
      </p>

      <label>
        Vehicle photo
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          required
          onChange={e =>
            setVehicleFiles({
              ...vehicleFiles,
              photo: e.target.files?.[0] || null
            })
          }
        />
      </label>

      <label>
        Driving licence
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp,application/pdf"
          required
          onChange={e =>
            setVehicleFiles({
              ...vehicleFiles,
              license: e.target.files?.[0] || null
            })
          }
        />
      </label>

      <label>
        National ID (NID)
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp,application/pdf"
          required
          onChange={e =>
            setVehicleFiles({
              ...vehicleFiles,
              nid: e.target.files?.[0] || null
            })
          }
        />
      </label>

      <label>
        Vehicle registration papers
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp,application/pdf"
          required
          onChange={e =>
            setVehicleFiles({
              ...vehicleFiles,
              papers: e.target.files?.[0] || null
            })
          }
        />
      </label>

      <button className="btn btn-green" disabled={vehicleSubmitting}>
        {vehicleSubmitting ? 'Submitting...' : 'Submit for Verification'}
      </button>
    </form>
  </section>
)}
{tab === 'offer' && profile?.account_type === 'student_driver' && (

          <section className="form-page">
            <div className="eyebrow">DRIVER SPACE</div>
            <h1>Offer a ride</h1>

            <p className="muted">
              Publish your route so fellow students can request available
              seats.
            </p>

            <form className="ride-form" onSubmit={createRide}>
              <div className="two-col">
                <label>
                  Pickup location
                  <input
                    required
                    value={form.origin}
                    onChange={e =>
                      setForm({ ...form, origin: e.target.value })
                    }
                    placeholder="e.g. IUB main gate"
                  />
                </label>

                <label>
                  Destination
                  <input
                    required
                    value={form.destination}
                    onChange={e =>
                      setForm({ ...form, destination: e.target.value })
                    }
                    placeholder="e.g. Dhanmondi 27"
                  />
                </label>
              </div>

              <div className="two-col">
                <label>
                  Vehicle
                  <select
                    value={form.vehicle_type}
                    onChange={e =>
                      setForm({ ...form, vehicle_type: e.target.value })
                    }
                  >
                    <option>Car</option>
                    <option>Bike</option>
                    <option>CNG</option>
                  </select>
                </label>

                <label>
                  Departure date &amp; time
                  <input
                    required
                    type="datetime-local"
                    min={new Date(
                      Date.now() - new Date().getTimezoneOffset() * 60000
                    ).toISOString().slice(0, 16)}
                    value={form.departure_time}
                    onChange={e =>
                      setForm({ ...form, departure_time: e.target.value })
                    }
                  />
                </label>
              </div>

              <div className="two-col">
                <label>
                  Available seats
                  <input
                    required
                    type="number"
                    min="1"
                    max="6"
                    value={form.available_seats}
                    onChange={e =>
                      setForm({ ...form, available_seats: e.target.value })
                    }
                  />
                </label>

                <label>
                  Fare per seat (৳)
                  <input
                    required
                    type="number"
                    min="0"
                    value={form.fare_per_seat}
                    onChange={e =>
                      setForm({ ...form, fare_per_seat: e.target.value })
                    }
                  />
                </label>
              </div>

              
<label>
  Who can join?
  <select
    value={form.travel_preference}
    onChange={e =>
      setForm({ ...form, travel_preference: e.target.value })
    }
  >
    <option value="open">
      Verified CampusGo students only
    </option>
    <option value="students">
      Verified students only
    </option>
    <option value="private">
      Only my selected group (private)
    </option>
  </select>
</label>


              <label>
                Additional note
                <textarea
                  rows="3"
                  value={form.note}
                  onChange={e =>
                    setForm({ ...form, note: e.target.value })
                  }
                  placeholder="Any pickup details or preferences?"
                />
              </label>

              <button className="btn btn-green" disabled={posting}>
                {posting ? 'Publishing…' : 'Publish ride'}
              </button>

              {!isLoggedIn && (
                <small className="muted">
                  You'll be asked to sign in when you publish.
                </small>
              )}
            </form>
          </section>
        )}

    

{tab === 'admin' && profile?.is_admin && (
  <section className="form-page admin-control-tower">
    <div className="eyebrow">CAMPUSGO ADMINISTRATION</div>
    <h1>CampusGo Control Tower</h1>

    <p className="muted">
      Live operational oversight: student verification, driver approvals, rides, payments, support and safety reports.
    </p>

    <button
      className="primary-button"
      onClick={loadAdminData}
      disabled={adminLoading}
    >
      {adminLoading ? 'Loading...' : 'Refresh Dashboard'}
    </button>

    {adminView === 'overview' && (
      <>
        <h2><span className="live-dot" /> Live Management Overview</h2>

        <div className="admin-cards">
          <button type="button" className="ride-card" onClick={() => setAdminView('users')}>
            <h2>Total Users</h2>
            <h1>{adminData.profiles.length}</h1>
            <p>Click to view users →</p>
          </button>

          <button type="button" className="ride-card" onClick={() => setAdminView('rides')}>
            <h2>Total Rides</h2>
            <h1>{adminData.rides.length}</h1>
            <p>Click to view rides →</p>
          </button>

          <button type="button" className="ride-card" onClick={() => setAdminView('users')}>
            <h2>Pending Student IDs</h2>
            <h1>{adminData.profiles.filter(p => p.verification_status === 'pending').length}</h1>
            <p>Review student applications →</p>
          </button>
          <button type="button" className="ride-card" onClick={() => setAdminView('vehicles')}>
            <h2>Vehicles</h2>
            <h1>{adminData.vehicles.length}</h1>
            <p>Click to verify vehicles →</p>
          </button>

          <button type="button" className="ride-card" onClick={() => setAdminView('complaints')}>
            <h2>Complaints</h2>
            <h1>{adminData.complaints.length}</h1>
            <p>Click to view complaints →</p>
          </button>

          <button type="button" className="ride-card" onClick={() => setAdminView('sos')}>
            <h2>SOS Reports</h2>
            <h1>{adminData.sos.length}</h1>
            <p>Click to view emergencies →</p>
          </button>

          <button type="button" className="ride-card" onClick={() => setAdminView('bookings')}>
            <h2>Seat Requests</h2>
            <h1>{adminData.bookings.length}</h1>
            <p>Monitor ride bookings →</p>
          </button>
          <button type="button" className="ride-card" onClick={() => setAdminView('customRequests')}>
            <h2>Custom Ride Requests</h2>
            <h1>{adminData.customRequests.length}</h1>
            <p>Monitor passenger requests →</p>
          </button>
          <button type="button" className="ride-card" onClick={() => setAdminView('payments')}>
            <h2>Payments</h2>
            <h1>{adminData.payments.length}</h1>
            <p>Click to view payments →</p>
          </button>
        </div>
        <div className="admin-live-map">
          <div className="map-title"><div><h3>Ride Operations Map</h3><p>Pickup locations from active ride listings · refreshes with database updates</p></div><MapPin /></div>
          <MapContainer center={[23.7937, 90.4066]} zoom={11} scrollWheelZoom={false} className="map">
            <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
            {adminData.rides.filter(r => r.pickup_lat && r.pickup_lng && ['open','started'].includes(r.status)).map(r => <Marker key={r.id} position={[r.pickup_lat,r.pickup_lng]}><Popup>{r.origin} → {r.destination}</Popup></Marker>)}
          </MapContainer>
        </div>
      </>
    )}

    {adminView !== 'overview' && (
      <>
        <button
          type="button"
          className="primary-button"
          onClick={() => setAdminView('overview')}
        >
          ← Back to Dashboard
        </button>

        {adminView === 'users' && (
          <>
            <h2>User Management</h2>
            {adminData.profiles.length === 0 ? (
              <p className="muted">No users found.</p>
            ) : (
              adminData.profiles.map(user => (
                <article className="ride-card" key={user.id}>
                  <h3>{user.full_name || 'Unnamed user'}</h3>
                  <p>Email: {user.student_email || 'Not available'}</p>
                  <p>Phone: {user.phone || 'Not provided'}</p>
                  <p>CampusGo ID: {user.campusgo_id || 'Not assigned'}</p>
                  <p>University: {user.university || 'Not provided'}</p>
                  <p>Account type: {user.account_type === 'student_driver' ? 'Student Driver' : 'Student Passenger'}</p>
                  <p>Verification: {user.verification_status || 'Not specified'}</p>
                  <p>User ID: {user.id}</p>
                  {user.verification_status !== 'suspended' && (
                    <button type="button" className="btn btn-dark" onClick={async () => { const { error } = await supabase.from('profiles').update({ verification_status: 'suspended' }).eq('id', user.id); setNotice(error ? error.message : 'Account suspended.'); await loadAdminData(); }}>Suspend Account</button>
                  )}
                  {user.verification_status !== 'verified' && user.verification_status !== 'suspended' && (
                    <div className="ride-actions">
                      {user.student_id_photo_path && <button type="button" className="btn btn-dark" onClick={() => openVehicleDocument(user.student_id_photo_path, 'Student ID Card', 'student-ids')}>View Student ID</button>}
                      <button type="button" className="btn btn-green" disabled={!user.student_id_photo_path} onClick={async () => { const { error } = await supabase.from('profiles').update({ verification_status: 'verified', student_id_reviewed_at: new Date().toISOString() }).eq('id', user.id); setNotice(error ? error.message : 'Student approved.'); await loadAdminData(); }}>Approve Student</button>
                      <button type="button" className="btn btn-dark" onClick={async () => { const { error } = await supabase.from('profiles').update({ verification_status: 'rejected' }).eq('id', user.id); setNotice(error ? error.message : 'Student application rejected.'); await loadAdminData(); }}>Reject</button>
                    </div>
                  )}
                </article>
              ))
            )}
          </>
        )}

        {adminView === 'rides' && (
          <>
            <h2>Ride Management</h2>
            {adminData.rides.length === 0 ? (
              <p className="muted">No rides found.</p>
            ) : (
              adminData.rides.map(ride => (
                <article className="ride-card" key={ride.id}>
                  <h3>{ride.origin} → {ride.destination}</h3>
                  <p>Ride ID: {ride.id}</p>
                  <p>Driver ID: {ride.driver_id}</p>
                  <p>Status: {ride.status || 'Not specified'}</p>
                  <p>Available seats: {ride.available_seats}</p>
                  <p>Total seats: {ride.total_seats}</p>
                  <p>Fare per seat: ৳{ride.fare_per_seat}</p>
                  <p>
                    Departure: {ride.departure_time
                      ? new Date(ride.departure_time).toLocaleString()
                      : 'Not specified'}
                  </p>
                </article>
              ))
            )}
          </>
        )}

        {adminView === 'vehicles' && (
          <>
            <h2>Driver &amp; Vehicle Verification</h2>
            {adminData.vehicles.length === 0 ? (
              <p className="muted">No vehicle records found.</p>
            ) : (
              adminData.vehicles.map(vehicle => (
                <article className="ride-card" key={vehicle.id}>
                  <h3>{vehicle.model || vehicle.vehicle_type}</h3>
                  <p>Owner ID: {vehicle.owner_id}</p>
                  <p>Vehicle type: {vehicle.vehicle_type}</p>
                  <p>Registration: {vehicle.registration_number}</p>
                  <p>Verification: {vehicle.verification_status}</p>

<div className="vehicle-documents">
  <h4>Submitted Documents</h4>

  <button type="button" onClick={() => openVehicleDocument(vehicle.photo_path, 'Vehicle Photo')}>
    View Vehicle Photo
  </button>

  <button type="button" onClick={() => openVehicleDocument(vehicle.driver_license_path, 'Driving Licence')}>
    View Driving Licence
  </button>

  <button type="button" onClick={() => openVehicleDocument(vehicle.nid_path, 'National ID')}>
    View NID
  </button>

  <button type="button" onClick={() => openVehicleDocument(vehicle.vehicle_papers_path, 'Vehicle Papers')}>
    View Vehicle Papers
  </button>
</div>


                  <button
                    type="button"
                    onClick={async () => {
                      const { error } = await supabase
                        .from('vehicles')
                        .update({
                          verification_status: 'verified',
                          approved_at: new Date().toISOString()
                        })
                        .eq('id', vehicle.id);

                      if (error) {
                        setNotice('Approval failed: ' + error.message);
                        return;
                      }

                      setNotice("Vehicle approved. The driver's student ID must also be approved in User Management before they can publish rides.");
                      await loadAdminData();
                    }}
                  >
                    Approve
                  </button>

                  <button
                    type="button"
                    onClick={async () => {
                      const { error } = await supabase
                        .from('vehicles')
                        .update({
                          verification_status: 'rejected',
                          approved_at: null
                        })
                        .eq('id', vehicle.id);

                      if (error) {
                        setNotice('Rejection failed: ' + error.message);
                        return;
                      }

                      setNotice('Driver verification rejected.');
                      await loadAdminData();
                    }}
                  >
                    Reject
                  </button>
                </article>
              ))
            )}
          </>
        )}

        {adminView === 'complaints' && (
          <>
            <h2>Complaints</h2>
            {adminData.complaints.length === 0 ? (
              <p className="muted">No complaints found.</p>
            ) : (
              adminData.complaints.map(complaint => (
                <article className="ride-card" key={complaint.id}>
                  <p>Complaint ID: {complaint.id}</p>
                  <p>Reporter: {complaint.reporter_id}</p>
                  <p>Against user: {complaint.against_user_id}</p>
                  <p>Details: {complaint.details}</p>
                  <p>Status: {complaint.status}</p>
                  <p>Admin note: {complaint.admin_note || 'No note'}</p>
                </article>
              ))
            )}
          </>
        )}

        {adminView === 'sos' && (
          <>
            <h2>Emergency SOS Reports</h2>
            {adminData.sos.length === 0 ? (
              <p className="muted">No SOS reports found.</p>
            ) : (
              adminData.sos.map(report => (
                <article className="ride-card" key={report.id}>
                  <p>Report ID: {report.id}</p>
                  <p>User ID: {report.user_id}</p>
                  <p>Ride ID: {report.ride_id}</p>
                  <p>Message: {report.message || 'No message'}</p>
                  <p>Status: {report.status}</p>
                  <p>Vehicle: {report.vehicle_number || 'Not specified'}</p>
                  <p>Driver details: {report.driver_details || 'Not specified'}</p>
                  <p>Location: {report.latitude ?? 'N/A'}, {report.longitude ?? 'N/A'}</p>
                </article>
              ))
            )}
          </>
        )}

        {adminView === 'bookings' && (
          <>
            <h2>Ride Seat Requests</h2>
            {adminData.bookings.length === 0 ? <p className="muted">No seat requests.</p> : adminData.bookings.map(item => (
              <article className="ride-card" key={item.id}><p>Request: {item.id}</p><p>Ride: {item.ride_id}</p><p>Passenger: {item.student_id}</p><p>Seats: {item.seats_requested}</p><p>Status: {item.status}</p><p>Submitted: {fmt(item.created_at)}</p></article>
            ))}
          </>
        )}

        {adminView === 'customRequests' && (
          <>
            <h2>Custom Ride Requests</h2>
            {adminData.customRequests.length === 0 ? <p className="muted">No custom requests.</p> : adminData.customRequests.map(request => (
              <article className="ride-card" key={request.id}><strong>{request.pickup} → {request.destination}</strong><p>Passenger: {request.passenger_id}</p><p>Preferred: {fmt(request.preferred_time)}</p><p>Seats: {request.seats}</p><p>Status: {request.status}</p><p>Responding driver: {request.responding_driver_id || 'Not assigned'}</p></article>
            ))}
          </>
        )}

        {adminView === 'payments' && (
          <>
            <h2>Payment Records</h2>
            {adminData.payments.length === 0 ? (
              <p className="muted">No payment records found.</p>
            ) : (
              adminData.payments.map(payment => (
                <article className="ride-card" key={payment.id}>
                  <p>Payment ID: {payment.id}</p>
                  <p>Ride ID: {payment.ride_id}</p>
                  <p>Passenger ID: {payment.payer_id}</p>
                  <p>Amount: ৳{payment.amount}</p>
                  <p>Method: {payment.method}</p>
                  <p>Transaction ID: {payment.transaction_id || 'Not provided'}</p>
                  <p>Status: {payment.status}</p>
                </article>
              ))
            )}
          </>
        )}
      </>
    )}

{vehicleDocument && (
  <div className="modal-overlay">
    <div className="modal-card">
      <h2>{vehicleDocument.label}</h2>

      <button
        type="button"
        onClick={() => setVehicleDocument(null)}
      >
        Close ×
      </button>

      <iframe
        src={vehicleDocument.url}
        title={vehicleDocument.label}
        style={{
          width: '100%',
          height: '70vh',
          border: 'none',
          marginTop: '15px'
        }}
      />
    </div>
  </div>
)}

  </section>
)}



{tab === 'bookings' && (
  <section className="form-page">
    <div className="eyebrow">YOUR ACTIVITY</div>
    <h1>My rides</h1>

            <p className="muted">
              Review your requests and manage requests from other students.
            </p>

            {!isLoggedIn ? (
              <div className="empty">
                Please sign in to see your ride activity.{' '}
                <button className="text-btn" onClick={() => setTab('account')}>
                  Sign in
                </button>
              </div>
            ) : (
              <>
                <h2>My seat requests</h2>

                {myBookings.length === 0 ? (
                  <div className="empty">
                    You haven't requested a ride yet.
                  </div>
                ) : (
                  myBookings.map(b => (
                    <article className="ride-card" key={b.id}>
                      <strong>
                        {b.rides?.origin && b.rides?.destination
                          ? `${b.rides.origin} → ${b.rides.destination}`
                          : 'Ride details unavailable — refresh the page'}
                      </strong>

                      <div className="ride-meta">
                        <span>Status: {b.status}</span>
                        <span>{b.seats_requested} seat(s)</span>
                        <span>{fmt(b.created_at)}</span>
                      </div>
                      {b.status === 'accepted' && b.rides?.driver?.campusgo_id && (
                        <p className="ride-note">Driver CampusGo ID: <strong>{b.rides.driver.campusgo_id}</strong></p>
                      )}
                      {b.status === 'accepted' && b.rides?.driver?.phone && <p className="ride-note">Driver phone: <strong>{b.rides.driver.phone}</strong></p>}
                    </article>
                  ))
                )}

                {profile?.account_type === 'iub_student' && (
                  <>
                    <h2 style={{ marginTop: '32px' }}>My custom ride requests</h2>
                    {customRideRequests.length === 0 ? <div className="empty">You have not sent a custom ride request yet.</div> : customRideRequests.map(request => (
                      <article className="ride-card" key={request.id}>
                        <strong>{request.pickup} → {request.destination}</strong>
                        <div className="ride-meta"><span>{new Date(request.preferred_time).toLocaleString()}</span><span>{request.seats} seat(s)</span><span>Status: {request.status}</span></div>
                        {request.status === 'offered' && <p className="ride-note">Driver: {request.driver?.full_name || 'CampusGo driver'} · Phone: {request.driver?.phone || 'Not provided'} · CampusGo ID: {request.driver?.campusgo_id || 'Pending'}</p>}
                      </article>
                    ))}
                  </>
                )}

{profile?.account_type === 'student_driver' && (
  <>
    <h2 style={{ marginTop: '32px' }}>Custom location requests from students</h2>
    {customRideRequests.length === 0 ? <div className="empty">No custom location requests right now.</div> : customRideRequests.map(request => (
      <article className="ride-card" key={request.id}>
        <strong>{request.pickup} → {request.destination}</strong>
        <p className="ride-note">Passenger: {request.profiles?.full_name || 'Student'} · {request.status === 'offered' ? (request.profiles?.phone || 'Phone not provided') : 'Phone shared after driver responds'}</p>
        <div className="ride-meta"><span>{new Date(request.preferred_time).toLocaleString()}</span><span>{request.seats} seat(s)</span><span>{request.status}</span></div>
        {request.note && <p className="ride-note">{request.note}</p>}
        {request.status === 'open' && <button className="btn btn-green" onClick={() => respondToCustomRequest(request.id,'offered')}>I can offer this ride</button>}
      </article>
    ))}
    <h2 style={{ marginTop: '32px' }}>
      Requests for my rides (
      {driverRequests.filter(r => r.status === 'pending').length}
      {' '}pending)
    </h2>

    {driverRequests.length === 0 ? (
      <div className="empty">
        No students have requested your rides yet.
      </div>
    ) : (
      driverRequests.map(request => (
        <article className="ride-card" key={request.id}>
          <strong>
            {request.rides?.origin} → {request.rides?.destination}
          </strong>

          <p className="ride-note">
            Student: {request.profiles?.full_name || 'CampusGo student'}
            {request.profiles?.university
              ? ` · ${request.profiles.university}`
              : ''}
          </p>
          {request.status === 'accepted' && request.profiles?.campusgo_id && (
            <p className="ride-note">Passenger CampusGo ID: <strong>{request.profiles.campusgo_id}</strong></p>
          )}
          {request.status === 'accepted' && request.profiles?.phone && <p className="ride-note">Passenger phone: <strong>{request.profiles.phone}</strong></p>}

          <div className="ride-meta">
            <span>{request.seats_requested} seat(s) requested</span>
            <span>Status: {request.status}</span>
            <span>{fmt(request.created_at)}</span>
          </div>

          {request.status === 'pending' && (
            <div className="ride-actions">
              <button
                className="btn btn-green"
                disabled={requestAction === request.id}
                onClick={() =>
                  respondToRequest(request.id, 'accepted')
                }
              >
                Accept
              </button>

              <button
                className="btn btn-dark"
                disabled={requestAction === request.id}
                onClick={() =>
                  respondToRequest(request.id, 'rejected')
                }
              >
                Reject
              </button>
            </div>
          )}
        </article>
      ))
    )}
  </>
)}

              </>
            )}
          </section>
        )}

        {tab === 'safety' && (
          <section className="form-page safety-page">
            <div className="eyebrow">CAMPUSGO SAFETY</div>
            <h1>Safety &amp; Support</h1>
            <p className="muted">Use your CampusGo ID when contacting support. Ride participant IDs are shared only after a ride request is accepted.</p>

            {!isLoggedIn ? (
              <div className="empty">Please sign in to view your CampusGo ID and ride safety details. <button className="text-btn" onClick={() => setTab('account')}>Sign in</button></div>
            ) : (
              <>
                <div className="safety-id-card">
                  <div className="safety-icon"><ShieldCheck size={24} /></div>
                  <div>
                    <span className="eyebrow">YOUR CAMPUSGO ID</span>
                    <h2>{profile?.campusgo_id || 'ID is being generated'}</h2>
                    <p>{profile?.account_type === 'student_driver' ? 'Student Driver' : 'Student Passenger'} · {profile?.verification_status === 'verified' ? 'Verified student' : 'Verification pending'}</p>
                  </div>
                </div>

                <h2 className="safety-subheading">Your accepted rides</h2>
                {myBookings.filter(b => b.status === 'accepted').length === 0 ? (
                  <div className="empty">No accepted rides yet. Driver and passenger IDs will appear here after a request is accepted.</div>
                ) : (
                  myBookings.filter(b => b.status === 'accepted').map(b => (
                    <article className="ride-card" key={`safety-${b.id}`}>
                      <strong>{b.rides?.origin || 'Pickup'} → {b.rides?.destination || 'Destination'}</strong>
                      <p className="ride-note">Your CampusGo ID: <strong>{profile?.campusgo_id || 'Loading...'}</strong></p>
                      <p className="ride-note">Driver CampusGo ID: <strong>{b.rides?.driver?.campusgo_id || 'Not available yet'}</strong></p>
                    </article>
                  ))
                )}

                {profile?.account_type === 'student_driver' && (
                  <>
                    <h2 className="safety-subheading">Passengers on your accepted rides</h2>
                    {driverRequests.filter(r => r.status === 'accepted').length === 0 ? (
                      <div className="empty">Passenger IDs will appear here after you accept their ride requests.</div>
                    ) : driverRequests.filter(r => r.status === 'accepted').map(r => (
                      <article className="ride-card" key={`safety-passenger-${r.id}`}>
                        <strong>{r.rides?.origin} → {r.rides?.destination}</strong>
                        <p className="ride-note">Passenger: {r.profiles?.full_name || 'CampusGo passenger'}</p>
                        <p className="ride-note">Passenger CampusGo ID: <strong>{r.profiles?.campusgo_id || 'Not available yet'}</strong></p>
                      </article>
                    ))}
                  </>
                )}

                <div className="safety-help-note">
                  <ShieldCheck size={19} />
                  <p>For a safety concern, provide your CampusGo ID and ride details to the CampusGo support team. IUB university ID numbers and student ID card photos are private verification information; never share them with other passengers. Never share your password or OTP.</p>
                </div>
              </>
            )}
          </section>
        )}
      </main>

      <footer>
        <a className="brand footer-brand" href="#">
          <span className="brand-mark">C</span>
          <span>
            Campus<span className="brand-green">Go</span>
          </span>
        </a>

        <span>Built for student communities in Bangladesh.</span>
        <span>© {new Date().getFullYear()} CampusGo</span>
      </footer>
    </div>
  );
}

export default App;
