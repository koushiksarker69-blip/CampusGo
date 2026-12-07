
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
  const [tab, setTab] = useState('find');
  const [authMode, setAuthMode] = useState('signin');
  const [accountType, setAccountType] = useState('iub_student');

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
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session]);

  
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
    account_type: accountType
  });
}


  async function loadRides() {
    const { data, error } = await supabase
      .from('rides')
      .select('*, profiles:driver_id(full_name, university)')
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
        .select('id, origin, destination, departure_time, vehicle_type, driver:profiles!rides_driver_id_fkey(full_name, campusgo_id)')
        .in('id', rideIds);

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
        profiles:student_id(full_name, university, campusgo_id)
      `)
      .eq('rides.driver_id', session.user.id)
      .order('created_at', { ascending: false });

    if (!error) {
      setDriverRequests(data || []);
    } else {
      console.error('Could not load driver requests:', error.message);
    }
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
          data: {
            full_name: auth.fullName,
            university: accountType === 'iub_student'
              ? auth.university
              : '',
            account_type: accountType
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
      if (result.data.session) {
        setNotice('Account created successfully. You are now signed in!');
      } else {
        setNotice('Account created. Check your email if email confirmation is enabled.');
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

  if (profile?.account_type === 'general_passenger') {
    setNotice('Only IUB Students can offer or publish rides.');
    setTab('find');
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
  <button
    className={tab === 'find' ? 'nav active' : 'nav'}
    onClick={() => setTab('find')}
  >
    Find a ride
  </button>

  {profile?.account_type !== 'general_passenger' && (
    <button
      className={tab === 'offer' ? 'nav active' : 'nav'}
      onClick={() => setTab('offer')}
    >
      Offer a ride
    </button>
  )}

  <button
    className={tab === 'bookings' ? 'nav active' : 'nav'}
    onClick={() => setTab('bookings')}
  >
    My rides
    {driverRequests.filter(request => request.status === 'pending').length > 0 && (
      <span className="notification-badge">
        {driverRequests.filter(request => request.status === 'pending').length}
      </span>
    )}
  </button>

  <button
    className={tab === 'safety' ? 'nav active' : 'nav'}
    onClick={() => setTab('safety')}
  >
    Safety &amp; Support
    </button>
</nav>

      </header>

      <main>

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
          <option value="iub_student">IUB Student</option>
          <option value="general_passenger">General Passenger</option>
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

      {accountType === 'iub_student' && (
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
          </>
        )}

        {tab === 'offer' && profile?.account_type !== 'general_passenger' && (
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
  Students and regular passengers
</option>
<option value="students">
  IUB students only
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
                    </article>
                  ))
                )}

                
{profile?.account_type !== 'general_passenger' && (
  <>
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
                    <p>{profile?.account_type === 'general_passenger' ? 'General Passenger' : 'IUB Student'} · {profile?.verification_status === 'verified' ? 'Verified student' : 'Verification pending'}</p>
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

                {profile?.account_type !== 'general_passenger' && (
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
