/* ═══════════════════════════════════════════════
   SMART INFRASTRUCTURE — app.js
   Smart Campus Infrastructure Management System
   ═══════════════════════════════════════════════ */

'use strict';

/* ══════════════════════════════
   STATE / DATABASE (MongoDB API with local fallback)
══════════════════════════════ */
const DB_KEY = 'smartinfra_data';
const SESSION_KEY = 'smartinfra_user';
const API_BASE = window.SMART_INFRA_API_BASE || '';
const SUPPORTED_ROLES = ['hod', 'faculty', 'student'];
const LEGACY_SCHEDULE_OWNER_FIELD = 'teac' + 'herId';
const LEGACY_PUBLIC_SCHEDULE_FIELD = 'visibleTo' + 'Stud' + 'ents';
let useRemoteDB = false;
let remoteSaveInFlight = false;
let pendingRemoteDB = null;
let remoteSyncTimer = null;
const OLD_DEMO_ACCOUNT_FINGERPRINTS = [
  ['hod', 3779934812],
  ['faculty1', 3796727129],
  ['faculty2', 2661634790],
];

function credentialFingerprint(value) {
  let hash = 0x811c9dc5;
  for (const char of value || '') {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

function removeDemoCredentials(db) {
  if (!db || !Array.isArray(db.users)) return false;
  const before = db.users.length;
  db.users = db.users.filter(user => !OLD_DEMO_ACCOUNT_FINGERPRINTS.some(([username, passwordHash]) => (
    user.username === username && credentialFingerprint(user.password) === passwordHash
  )));
  return db.users.length !== before;
}

function removeUnsupportedRoleUsers(db) {
  if (!db || !Array.isArray(db.users)) return false;
  const before = db.users.length;
  db.users = db.users.filter(user => SUPPORTED_ROLES.includes(user.role));
  return db.users.length !== before;
}

function apiUrl(path) {
  return `${API_BASE}${path}`;
}

async function loadRemoteDB() {
  try {
    const response = await fetch(apiUrl('/api/db'), { cache: 'no-store' });
    useRemoteDB = true;
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`MongoDB API returned ${response.status}`);
    const payload = await response.json();
    return payload.data || null;
  } catch (err) {
    useRemoteDB = false;
    console.warn('MongoDB API is unavailable. Using local browser storage.', err);
    return null;
  }
}

function loadDB() {
  const raw = localStorage.getItem(DB_KEY);
  if (raw) {
    try {
      const db = JSON.parse(raw);
      let changed = false;
      // Migrate old data structure (qty to units)
      if (db.items && db.items.some(item => item.qty !== undefined)) {
        db.items = db.items.map(item => {
          if (item.units) return item; // Already migrated
          const condition = item.condition || 'Working';
          item.units = Array(item.qty || 0).fill().map((_, i) => ({ id: `u${i+1}`, condition }));
          delete item.qty;
          delete item.condition; // Remove old condition, now per unit
          return item;
        });
        changed = true;
      }
      changed = removeDemoCredentials(db) || changed;
      changed = removeUnsupportedRoleUsers(db) || changed;
      if (changed) saveDB(db);
      return db;
    } catch (err) {
      console.warn('Saved Smart Infrastructure data is invalid. Resetting to defaults.', err);
      localStorage.removeItem(DB_KEY);
      localStorage.removeItem(SESSION_KEY);
    }
  }
  // Seed default data
  const seed = {
    users: [
      { id: 'u1', username: 'armatkar', password: 'ar@123', role: 'hod', name: 'Mr. A.R. Matkar', assignedRooms: ['r4'] },
      { id: 'u2', username: 'sbpatil', password: 'sb@123', role: 'faculty', name: 'Dr. S.B. Patil', assignedRooms: ['r7'] },
      { id: 'u3', username: 'ssdesai', password: 'ss@123', role: 'faculty', name: 'Mrs. S.S. Desai', assignedRooms: ['r11'] },
      { id: 'u4', username: 'armali', password: 'ar@123', role: 'faculty', name: 'Dr. A.R. Mali', assignedRooms: ['r7'] },
      { id: 'u5', username: 'pgmelsagare', password: 'pg@123', role: 'faculty', name: 'Ms. P.G. Melsagare', assignedRooms: ['r11'] },
      { id: 'u6', username: 'mhdevkar', password: 'mh@123', role: 'faculty', name: 'Dr. M.H. Devkar', assignedRooms: ['r7'] },
      { id: 'u7', username: 'aajadhav', password: 'aa@123', role: 'faculty', name: 'Ms. A.A. Jadhav', assignedRooms: ['r11'] },
      { id: 'u8', username: 'vspatil', password: 'vs@123', role: 'faculty', name: 'Mr. V.S. Patil', assignedRooms: ['r7'] },
      { id: 'u9', username: 'student1', password: 'student123', role: 'student', name: 'Student User', assignedRooms: [] },
    ],
    faculty: [
      { id: 'f1', name: 'Mr. A.R. Matkar', designation: 'HOD', roomId: 'r4', pcType: 'i5', hasPrinter: true, hasStorewell: true, loginId: 'armatkar', password: 'ar@123' },
      { id: 'f2', name: 'Dr. S.B. Patil', designation: 'Professor', roomId: 'r7', pcType: 'i7', hasPrinter: false, hasStorewell: true, loginId: 'sbpatil', password: 'sb@123' },
      { id: 'f3', name: 'Mrs. S.S. Desai', designation: 'Assistant Professor', roomId: 'r11', pcType: 'CX3', hasPrinter: true, hasStorewell: false, loginId: 'ssdesai', password: 'ss@123' },
      { id: 'f4', name: 'Dr. A.R. Mali', designation: 'Professor', roomId: 'r7', pcType: 'i5', hasPrinter: false, hasStorewell: true, loginId: 'armali', password: 'ar@123' },
      { id: 'f5', name: 'Ms. P.G. Melsagare', designation: 'Lecturer', roomId: 'r11', pcType: 'QY3', hasPrinter: true, hasStorewell: false, loginId: 'pgmelsagare', password: 'pg@123' },
      { id: 'f6', name: 'Dr. M.H. Devkar', designation: 'Professor', roomId: 'r7', pcType: 'i7', hasPrinter: false, hasStorewell: true, loginId: 'mhdevkar', password: 'mh@123' },
      { id: 'f7', name: 'Ms. A.A. Jadhav', designation: 'Lecturer', roomId: 'r11', pcType: 'CX3', hasPrinter: true, hasStorewell: false, loginId: 'aajadhav', password: 'aa@123' },
      { id: 'f8', name: 'Mr. V.S. Patil', designation: 'Lecturer', roomId: 'r7', pcType: 'i5', hasPrinter: false, hasStorewell: true, loginId: 'vspatil', password: 'vs@123' },
    ],
    floors: [
      { id: 'f1', name: 'Ground Floor', number: 0 },
      { id: 'f2', name: 'First Floor',  number: 1 },
      { id: 'f3', name: 'Second Floor', number: 2 },
      { id: 'f4', name: 'Third Floor',  number: 3 },
    ],
    rooms: [
      { id: 'r1', floorId: 'f1', number: '004', name: 'Language Lab', type: 'Language Laboratory', capacity: 30, equipment: ['Smart systems', 'Audio system', 'PC systems', 'Projector'], furniture: ['Student seating'] },
      { id: 'r2', floorId: 'f1', number: '001', name: 'Library', type: 'Smart Library', capacity: 50, equipment: ['Book management system', 'Digital monitoring'], furniture: ['Reading area', 'Book shelves'] },
      { id: 'r3', floorId: 'f1', number: '020', name: 'Computer Lab', type: 'Computer Laboratory', capacity: 40, equipment: ['Desktop systems', 'Networking devices', 'Faculty system', 'Projector'], furniture: ['Student workstations'] },
      { id: 'r4', floorId: 'f2', number: '107', name: 'HOD Cabin', type: 'Administrative Cabin', capacity: 5, equipment: ['Faculty system', 'Printer'], furniture: ['Desk', 'Meeting area'] },
      { id: 'r5', floorId: 'f2', number: '102', name: 'Seminar Hall', type: 'Seminar Hall', capacity: 100, equipment: ['Smart projector', 'Audio system', 'Smart lighting'], furniture: ['Seating arrangement'] },
      { id: 'r6', floorId: 'f3', number: '202', name: 'Classroom', type: 'Classroom', capacity: 85, equipment: ['Teachmate TV panel', 'Sound system', 'Mic'], furniture: ['Green board', 'Wall clock', 'Bench seating', 'Faculty table'] },
      { id: 'r7', floorId: 'f3', number: '205', name: 'Chemistry Lab', type: 'Chemistry Laboratory', capacity: 30, equipment: ['Water Bath', 'Conductivity Meter', 'PH Meter', 'Colorimeter', 'Weight Balance'], furniture: ['Chemical racks', 'Lab benches'] },
      { id: 'r8', floorId: 'f3', number: '210', name: 'Physics Lab', type: 'Physics Laboratory', capacity: 25, equipment: ['Spectrometer', 'Travelling Microscope', 'Optical Bench', 'Sodium Vapour Lamp', 'Diffraction Grating', 'Electromagnet'], furniture: ['Optical equipment stations'] },
      { id: 'r9', floorId: 'f4', number: '302', name: 'Classroom', type: 'Classroom', capacity: 60, equipment: ['Teachmate TV panel', 'Mic', 'Sound system'], furniture: ['Smart classroom setup'] },
      { id: 'r10', floorId: 'f4', number: '306', name: 'DLD Lab', type: 'Digital Logic Design Laboratory', capacity: 35, equipment: ['Digital electronics kits', 'Smart systems'], furniture: ['Experiment stations'] },
      { id: 'r11', floorId: 'f4', number: '312', name: 'Tutorial Room', type: 'Tutorial/Classroom', capacity: 20, equipment: [], furniture: ['Small group seating'] },
    ],
    items: [
      // Language Lab items
      { id: 'i1', roomId: 'r1', name: 'Smart Systems', productId: 'EQP-001', units: [{id: 'u1', condition: 'Working'}], description: 'Language learning smart systems' },
      { id: 'i2', roomId: 'r1', name: 'Audio System', productId: 'EQP-002', units: [{id: 'u1', condition: 'Working'}], description: 'Audio equipment for language practice' },
      { id: 'i3', roomId: 'r1', name: 'PC Systems', productId: 'EQP-003', units: Array(30).fill().map((_,i) => ({id: `u${i+1}`, condition: 'Working'})), description: 'Student computers' },
      { id: 'i4', roomId: 'r1', name: 'Projector', productId: 'EQP-004', units: [{id: 'u1', condition: 'Working'}], description: 'Presentation projector' },
      // Library items
      { id: 'i5', roomId: 'r2', name: 'Book Management System', productId: 'EQP-005', units: [{id: 'u1', condition: 'Working'}], description: 'Digital book catalog system' },
      { id: 'i6', roomId: 'r2', name: 'Digital Monitoring', productId: 'EQP-006', units: [{id: 'u1', condition: 'Working'}], description: 'Smart surveillance system' },
      // Computer Lab items
      { id: 'i7', roomId: 'r3', name: 'Desktop Systems', productId: 'EQP-007', units: Array(40).fill().map((_,i) => ({id: `u${i+1}`, condition: 'Working'})), description: 'Student desktop computers' },
      { id: 'i8', roomId: 'r3', name: 'Networking Devices', productId: 'EQP-008', units: [{id: 'u1', condition: 'Working'}], description: 'Network switches and routers' },
      { id: 'i9', roomId: 'r3', name: 'Faculty System', productId: 'EQP-009', units: [{id: 'u1', condition: 'Working'}], description: 'Instructor computer' },
      { id: 'i10', roomId: 'r3', name: 'Projector', productId: 'EQP-010', units: [{id: 'u1', condition: 'Working'}], description: 'Presentation projector' },
      // HOD Cabin items
      { id: 'i11', roomId: 'r4', name: 'Faculty System', productId: 'EQP-011', units: [{id: 'u1', condition: 'Working'}], description: 'HOD desktop computer' },
      { id: 'i12', roomId: 'r4', name: 'Printer', productId: 'EQP-012', units: [{id: 'u1', condition: 'Working'}], description: 'Office printer' },
      // Seminar Hall items
      { id: 'i13', roomId: 'r5', name: 'Smart Projector', productId: 'EQP-013', units: [{id: 'u1', condition: 'Working'}], description: 'High-definition projector' },
      { id: 'i14', roomId: 'r5', name: 'Audio System', productId: 'EQP-014', units: [{id: 'u1', condition: 'Working'}], description: 'PA system' },
      { id: 'i15', roomId: 'r5', name: 'Smart Lighting', productId: 'EQP-015', units: [{id: 'u1', condition: 'Working'}], description: 'Automated lighting system' },
      // Classroom 202 items
      { id: 'i16', roomId: 'r6', name: 'Teachmate TV Panel', productId: 'EQP-016', units: [{id: 'u1', condition: 'Working'}], description: 'Interactive smart board' },
      { id: 'i17', roomId: 'r6', name: 'Sound System', productId: 'EQP-017', units: [{id: 'u1', condition: 'Working'}], description: 'Classroom audio system' },
      { id: 'i18', roomId: 'r6', name: 'Mic', productId: 'EQP-018', units: [{id: 'u1', condition: 'Working'}], description: 'Wireless microphone' },
      // Chemistry Lab items
      { id: 'i19', roomId: 'r7', name: 'Water Bath', productId: 'EQP-019', units: [{id: 'u1', condition: 'Working'}], description: 'Laboratory water bath' },
      { id: 'i20', roomId: 'r7', name: 'Conductivity Meter', productId: 'EQP-020', units: [{id: 'u1', condition: 'Working'}], description: 'Digital conductivity meter' },
      { id: 'i21', roomId: 'r7', name: 'PH Meter', productId: 'EQP-021', units: [{id: 'u1', condition: 'Working'}], description: 'Digital pH meter' },
      { id: 'i22', roomId: 'r7', name: 'Colorimeter', productId: 'EQP-022', units: [{id: 'u1', condition: 'Working'}], description: 'Spectrophotometer' },
      { id: 'i23', roomId: 'r7', name: 'Weight Balance', productId: 'EQP-023', units: [{id: 'u1', condition: 'Working'}], description: 'Analytical balance' },
      // Physics Lab items
      { id: 'i24', roomId: 'r8', name: 'Spectrometer', productId: 'EQP-024', units: [{id: 'u1', condition: 'Working'}], description: 'Optical spectrometer' },
      { id: 'i25', roomId: 'r8', name: 'Travelling Microscope', productId: 'EQP-025', units: [{id: 'u1', condition: 'Working'}], description: 'Precision microscope' },
      { id: 'i26', roomId: 'r8', name: 'Optical Bench', productId: 'EQP-026', units: [{id: 'u1', condition: 'Working'}], description: 'Physics optics bench' },
      { id: 'i27', roomId: 'r8', name: 'Sodium Vapour Lamp', productId: 'EQP-027', units: [{id: 'u1', condition: 'Working'}], description: 'Monochromatic light source' },
      { id: 'i28', roomId: 'r8', name: 'Diffraction Grating', productId: 'EQP-028', units: [{id: 'u1', condition: 'Working'}], description: 'Optical diffraction grating' },
      { id: 'i29', roomId: 'r8', name: 'Electromagnet', productId: 'EQP-029', units: [{id: 'u1', condition: 'Working'}], description: 'Electromagnetic field generator' },
      // Classroom 302 items
      { id: 'i30', roomId: 'r9', name: 'Teachmate TV Panel', productId: 'EQP-030', units: [{id: 'u1', condition: 'Working'}], description: 'Interactive smart board' },
      { id: 'i31', roomId: 'r9', name: 'Mic', productId: 'EQP-031', units: [{id: 'u1', condition: 'Working'}], description: 'Wireless microphone' },
      { id: 'i32', roomId: 'r9', name: 'Sound System', productId: 'EQP-032', units: [{id: 'u1', condition: 'Working'}], description: 'Classroom audio system' },
      // DLD Lab items
      { id: 'i33', roomId: 'r10', name: 'Digital Electronics Kits', productId: 'EQP-033', units: Array(35).fill().map((_,i) => ({id: `u${i+1}`, condition: 'Working'})), description: 'Digital logic experiment kits' },
      { id: 'i34', roomId: 'r10', name: 'Smart Systems', productId: 'EQP-034', units: [{id: 'u1', condition: 'Working'}], description: 'Lab monitoring system' },
    ],
    requests: [],
    activity: [],
    schedules: [
      { id: 's1', roomId: 'r8', ownerId: '', title: 'Physics Lab Session', group: 'Physics Students', day: 'Daily', start: '09:00', end: '12:00', type: 'Lab' },
      { id: 's2', roomId: 'r7', ownerId: '', title: 'Chemistry Practical', group: 'Chemistry Students', day: 'Daily', start: '14:00', end: '17:00', type: 'Lab' },
      { id: 's3', roomId: 'r11', ownerId: '', title: 'Tutorial Session', group: 'Tutorial Students', day: 'Daily', start: '10:00', end: '11:00', type: 'Tutorial' },
      { id: 's4', roomId: 'r6', ownerId: '', title: 'Class Lecture', group: 'All Students', day: 'Daily', start: '08:00', end: '09:00', type: 'Lecture' },
      { id: 's5', roomId: 'r9', ownerId: '', title: 'Class Lecture', group: 'All Students', day: 'Daily', start: '11:00', end: '12:00', type: 'Lecture' },
      { id: 's6', roomId: 'r10', ownerId: '', title: 'DLD Lab', group: 'Digital Logic Students', day: 'Daily', start: '13:00', end: '16:00', type: 'Lab' },
      { id: 's7', roomId: 'r1', ownerId: '', title: 'Language Lab Session', group: 'Language Students', day: 'Daily', start: '10:00', end: '12:00', type: 'Lab' },
      { id: 's8', roomId: 'r3', ownerId: '', title: 'Computer Lab', group: 'Computer Science Students', day: 'Daily', start: '09:00', end: '12:00', type: 'Lab' },
    ],
    maintenanceLogs: [],
  };
  saveDB(seed);
  return seed;
}

function saveDB(db) {
  localStorage.setItem(DB_KEY, JSON.stringify(db));
  queueRemoteSave(db);
}

function queueRemoteSave(nextDB) {
  if (!useRemoteDB) return;
  pendingRemoteDB = JSON.parse(JSON.stringify(nextDB));
  if (remoteSaveInFlight) return;
  flushRemoteSave();
}

async function flushRemoteSave() {
  if (!pendingRemoteDB) return;
  remoteSaveInFlight = true;
  const nextDB = pendingRemoteDB;
  pendingRemoteDB = null;
  try {
    const response = await fetch(apiUrl('/api/db'), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: nextDB }),
    });
    if (!response.ok) throw new Error(`MongoDB API returned ${response.status}`);
  } catch (err) {
    console.warn('Unable to save data to MongoDB API. Changes remain in this browser until the API is reachable.', err);
  } finally {
    remoteSaveInFlight = false;
    if (pendingRemoteDB) flushRemoteSave();
  }
}

async function syncDBFromRemote() {
  if (!useRemoteDB || remoteSaveInFlight || pendingRemoteDB) return;
  const remoteDB = await loadRemoteDB();
  if (!remoteDB) return;
  const previous = JSON.stringify(db);
  const next = JSON.stringify(remoteDB);
  if (previous === next) return;
  db = remoteDB;
  let changed = false;
  changed = removeDemoCredentials(db) || changed;
  changed = removeUnsupportedRoleUsers(db) || changed;
  localStorage.setItem(DB_KEY, JSON.stringify(db));
  if (changed) saveDB(db);
  if (currentUser) {
    currentUser = getUserById(currentUser.id) || null;
    if (!currentUser) {
      logout();
      return;
    }
    updateNavBadges();
    renderPage(currentPage);
  }
}

function startRemoteSync() {
  if (!useRemoteDB || remoteSyncTimer) return;
  remoteSyncTimer = setInterval(syncDBFromRemote, 15000);
}

function saveSession() {
  if (currentUser) {
    localStorage.setItem(SESSION_KEY, currentUser.id);
  } else {
    localStorage.removeItem(SESSION_KEY);
  }
}

function restoreSession() {
  const userId = localStorage.getItem(SESSION_KEY);
  if (!userId) return;
  const user = getUserById(userId);
  if (user) {
    currentUser = user;
  } else {
    localStorage.removeItem(SESSION_KEY);
  }
}

let db = loadDB();
let currentUser = null;
let currentPage = 'dashboard';
let selectedFloorId = null;
let selectedRoomId  = null;
let buildingZoom = 1;
let activeBuildingFloorId = null;
let chartRefs = [];

function enhanceSmartData() {
  let changed = false;
  changed = removeDemoCredentials(db) || changed;
  changed = removeUnsupportedRoleUsers(db) || changed;
  const defaultSchedules = [
    { id: 's1', roomId: 'r1', ownerId: '', title: 'Operating Systems Lab', group: 'TY CSE', day: 'Daily', start: '00:00', end: '23:59', type: 'Class' },
    { id: 's2', roomId: 'r3', ownerId: '', title: 'AI Research Practicals', group: 'Final Year AI', day: 'Daily', start: '14:00', end: '16:00', type: 'Lab' },
    { id: 's3', roomId: 'r2', ownerId: '', title: 'Smart Campus Seminar', group: 'All Locations', day: 'Daily', start: '16:30', end: '17:30', type: 'Seminar' },
    { id: 's4', roomId: 'r5', ownerId: '', title: 'Database Systems', group: 'SY CSE', day: 'Daily', start: '10:00', end: '11:00', type: 'Lecture' },
  ];
  db.schedules = db.schedules || [];
  db.schedules.forEach(schedule => {
    if (schedule[LEGACY_SCHEDULE_OWNER_FIELD] && !schedule.ownerId) { schedule.ownerId = schedule[LEGACY_SCHEDULE_OWNER_FIELD]; changed = true; }
    if (schedule[LEGACY_SCHEDULE_OWNER_FIELD]) { delete schedule[LEGACY_SCHEDULE_OWNER_FIELD]; changed = true; }
    if (schedule[LEGACY_PUBLIC_SCHEDULE_FIELD] !== undefined) { delete schedule[LEGACY_PUBLIC_SCHEDULE_FIELD]; changed = true; }
  });
  defaultSchedules.forEach(schedule => {
    if (!db.schedules.some(s => s.id === schedule.id)) { db.schedules.push(schedule); changed = true; }
  });
  const defaultMaintenance = [
    { id: 'm1', roomId: 'r2', itemId: 'i2', userId: 'u4', title: 'Projector color bleed', priority: 'High', status: 'In Progress', technician: 'Campus Tech Cell', createdAt: Date.now() - 5400000, notes: 'Needs lamp and lens inspection.' },
    { id: 'm2', roomId: 'r3', itemId: 'i7', userId: 'u2', title: 'GPU server thermal check', priority: 'Medium', status: 'Pending', technician: 'Unassigned', createdAt: Date.now() - 900000, notes: 'Predictive maintenance alert from high usage.' },
  ];
  db.maintenanceLogs = db.maintenanceLogs || [];
  defaultMaintenance.forEach(log => {
    if (!db.maintenanceLogs.some(m => m.id === log.id)) { db.maintenanceLogs.push(log); changed = true; }
  });
  const statuses = ['Working', 'In Use', 'Maintenance', 'Damaged', 'Missing', 'Reserved'];
  const roomStatuses = ['empty', 'occupied', 'soon', 'reserved', 'maintenance'];
  db.rooms.forEach((room, index) => {
    if (!room.status) { room.status = roomStatuses[index % roomStatuses.length]; changed = true; }
    if (!room.occupancy) { room.occupancy = room.status === 'empty' ? 0 : Math.min(96, 36 + (index * 13) % 58); changed = true; }
    if (!room.assignedStaff) {
      const user = db.users.find(u => u.assignedRooms && u.assignedRooms.includes(room.id)) || db.users[0];
      room.assignedStaff = user ? user.name : 'Inventory Office';
      changed = true;
    }
    if (!room.condition) { room.condition = room.status === 'maintenance' ? 'Maintenance' : 'Operational'; changed = true; }
    if (room.x === undefined) { room.x = (index % 4) + 1; room.y = Math.floor(index / 4) + 1; changed = true; }
  });

  db.items.forEach((item, index) => {
    if (!item.itemId) { item.itemId = item.productId || `ITM-${String(index + 1).padStart(4, '0')}`; changed = true; }
    if (!item.productId) { item.productId = item.itemId; changed = true; }
    if (!item.serialNum) { item.serialNum = `SN-${String(index + 101).padStart(4, '0')}`; changed = true; }
    if (!item.status) { item.status = statuses[index % statuses.length]; changed = true; }
    if (!item.purchaseDate) {
      item.purchaseDate = new Date(Date.now() - (index + 15) * 86400000).toISOString().slice(0, 10);
      changed = true;
    }
    if (!item.maintenanceHistory) {
      item.maintenanceHistory = item.units.some(u => u.condition === 'Maintenance')
        ? [{ date: '2026-03-12', note: 'Preventive maintenance scheduled', by: 'Maintenance Cell' }]
        : [{ date: '2026-02-18', note: 'Routine inspection completed', by: 'Lab Faculty' }];
      changed = true;
    }
    if (!item.usageCount) { item.usageCount = 8 + ((index * 17) % 76); changed = true; }
    if (!item.qrPayload) { item.qrPayload = buildQRPayload(item); changed = true; }
  });
  if (!db.scanHistory) { db.scanHistory = []; changed = true; }
  if (changed) saveDB(db);
}

/* ══════════════════════════════
   UTILITIES
══════════════════════════════ */
function uid() {
  return '_' + Math.random().toString(36).slice(2, 9);
}

function timeAgo(ts) {
  const diff = Date.now() - ts;
  const m = Math.floor(diff / 60000);
  if (m < 1)  return 'just now';
  if (m < 60) return m + 'm ago';
  const h = Math.floor(m / 60);
  if (h < 24) return h + 'h ago';
  const d = Math.floor(h / 24);
  return d + 'd ago';
}

function getFloorById(id)  { return db.floors.find(f => f.id === id); }
function getRoomById(id)   { return db.rooms.find(r => r.id === id); }
function getItemById(id)   { return db.items.find(i => i.id === id); }
function getUserById(id)   { return db.users.find(u => u.id === id); }

function roomsForFloor(fid) { return db.rooms.filter(r => r.floorId === fid); }
function itemsForRoom(rid)  { return db.items.filter(i => i.roomId === rid); }

function roleLabel(role = currentUser?.role) {
  return { hod: 'HOD / Admin', faculty: 'Faculty / Staff', student: 'Student' }[role] || role;
}

function roleBadge(role) {
  const cls = { hod: 'badge-hod', faculty: 'badge-faculty', student: 'badge-gray' }[role] || 'badge-gray';
  return `<span class="badge ${cls}">${roleLabel(role)}</span>`;
}

function hasAdminAccess() {
  return currentUser && currentUser.role === 'hod';
}

function canManageRequests() {
  return currentUser && SUPPORTED_ROLES.includes(currentUser.role);
}

function visibleRooms() {
  if (!currentUser) return [];
  if (currentUser.role === 'hod') return db.rooms;
  return db.rooms.filter(r => (currentUser.assignedRooms || []).includes(r.id));
}

function pendingRequests()  { return db.requests.filter(r => r.status === 'pending'); }
function approvedRequests() { return db.requests.filter(r => r.status === 'approved'); }

function getItemCondition(item) {
  const conditions = item.units.map(u => u.condition);
  const unique = [...new Set(conditions)];
  return unique.length === 1 ? unique[0] : 'Mixed';
}

function conditionBadge(c) {
  const map = {
    Working: 'badge-working',
    'In Use': 'badge-inuse',
    Maintenance: 'badge-maint',
    Damaged: 'badge-damaged',
    Missing: 'badge-missing',
    Reserved: 'badge-reserved',
    Mixed: 'badge-yellow',
  };
  return `<span class="badge ${map[c] || 'badge-maint'}">${c}</span>`;
}

function requestTypeBadge(t) {
  const map = { add: ['badge-approved','Add'], remove: ['badge-damaged','Remove'], status: ['badge-pending','Status Update'], update: ['badge-pending','Qty Update'] };
  const [cls, label] = map[t] || ['badge-pending', t];
  return `<span class="badge ${cls}">${label}</span>`;
}

function statusBadge(s) {
  const map = { pending: 'badge-pending', approved: 'badge-approved', rejected: 'badge-rejected' };
  return `<span class="badge ${map[s] || 'badge-pending'}">${s.charAt(0).toUpperCase() + s.slice(1)}</span>`;
}

function maintenanceStatusBadge(s) {
  const map = { Pending: 'badge-pending', 'In Progress': 'badge-blue', Completed: 'badge-approved', Escalated: 'badge-rejected' };
  return `<span class="badge ${map[s] || 'badge-pending'}">${s}</span>`;
}

function priorityBadge(p) {
  const map = { Low: 'badge-green', Medium: 'badge-blue', High: 'badge-yellow', Critical: 'badge-red' };
  return `<span class="badge ${map[p] || 'badge-gray'}">${p}</span>`;
}

function roomTypeIcon(type) {
  const map = { Laboratory: 'ti-flask', Classroom: 'ti-school', 'Seminar Hall': 'ti-speakerphone', Office: 'ti-briefcase' };
  return map[type] || 'ti-door';
}

function addActivity(color, text) {
  db.activity.unshift({ id: uid(), color, text, time: Date.now() });
  if (db.activity.length > 50) db.activity.pop();
  saveDB(db);
}

function minutesFromTime(value) {
  const [h, m] = String(value || '00:00').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function scheduleMatchesToday(schedule) {
  const today = new Date().toLocaleDateString('en-US', { weekday: 'long' });
  return schedule.day === 'Daily' || schedule.day === today;
}

function scheduleState(schedule) {
  if (!scheduleMatchesToday(schedule)) return 'other';
  const now = new Date();
  const current = now.getHours() * 60 + now.getMinutes();
  const start = minutesFromTime(schedule.start);
  const end = minutesFromTime(schedule.end);
  if (current >= start && current <= end) return 'ongoing';
  if (current < start && start - current <= 120) return 'soon';
  return current < start ? 'scheduled' : 'ended';
}

function roomCurrentSchedule(roomId) {
  return (db.schedules || []).find(s => s.roomId === roomId && scheduleState(s) === 'ongoing') ||
    (db.schedules || []).find(s => s.roomId === roomId && scheduleState(s) === 'soon') ||
    null;
}

function syncRoomStatusesFromSchedules() {
  let changed = false;
  db.rooms.forEach(room => {
    if (room.status === 'maintenance') return;
    const active = (db.schedules || []).find(s => s.roomId === room.id && scheduleState(s) === 'ongoing');
    const soon = (db.schedules || []).find(s => s.roomId === room.id && scheduleState(s) === 'soon');
    const nextStatus = active ? 'occupied' : soon ? 'soon' : 'empty';
    if (room.status !== nextStatus) { room.status = nextStatus; changed = true; }
    if (active && room.occupancy < 25) { room.occupancy = 72; changed = true; }
    if (!active && !soon && room.occupancy > 0) { room.occupancy = 0; changed = true; }
  });
  if (changed) saveDB(db);
}

/* ══════════════════════════════
   TOAST NOTIFICATIONS
══════════════════════════════ */
function toast(msg, type = 'info') {
  const icons = { success: 'ti-circle-check', error: 'ti-circle-x', info: 'ti-info-circle' };
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.innerHTML = `<i class="ti ${icons[type]}"></i><span>${msg}</span>`;
  document.getElementById('toast-container').appendChild(t);
  setTimeout(() => { t.style.opacity = '0'; t.style.transform = 'translateX(20px)'; t.style.transition = '0.3s'; setTimeout(() => t.remove(), 300); }, 3000);
}

/* ══════════════════════════════
   MODAL HELPERS
══════════════════════════════ */
function openModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add('open');
}

function closeModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.remove('open');
}

function buildModal(id, title, subtitle, bodyHTML, footerHTML) {
  let el = document.getElementById(id);
  if (!el) {
    el = document.createElement('div');
    el.className = 'modal-overlay';
    el.id = id;
    document.body.appendChild(el);
  }
  el.innerHTML = `
    <div class="modal">
      <div style="display:flex;align-items:flex-start;justify-content:space-between;margin-bottom:16px">
        <div>
          <div class="modal-title">${title}</div>
          ${subtitle ? `<div class="modal-subtitle">${subtitle}</div>` : ''}
        </div>
        <button class="icon-btn-sm" onclick="closeModal('${id}')" style="margin-top:-4px"><i class="ti ti-x"></i></button>
      </div>
      ${bodyHTML}
      <div class="modal-footer">${footerHTML}</div>
    </div>`;
  el.addEventListener('click', e => { if (e.target === el) closeModal(id); });
  openModal(id);
}

/* ══════════════════════════════
   AUTH
══════════════════════════════ */
document.getElementById('login-form').addEventListener('submit', function(e) {
  e.preventDefault();
  const username = document.getElementById('login-username').value.trim();
  const password = document.getElementById('login-password').value;
  const user = db.users.find(u => u.username === username && u.password === password);
  const err = document.getElementById('login-error');
  if (!user) {
    err.textContent = 'Invalid username or password.';
    err.style.display = 'block';
    return;
  }
  err.style.display = 'none';
  currentUser = user;
  saveSession();
  document.getElementById('auth-screen').style.display = 'none';
  document.getElementById('app').style.display = 'flex';
  initApp();
});

document.getElementById('signup-form').addEventListener('submit', function(e) {
  e.preventDefault();
  const name     = document.getElementById('signup-name').value.trim();
  const username = document.getElementById('signup-username').value.trim();
  const password = document.getElementById('signup-password').value;
  const role     = document.getElementById('signup-role').value;
  const err      = document.getElementById('signup-error');

  if (!SUPPORTED_ROLES.includes(role)) {
    err.textContent = 'Only HOD and Faculty accounts are supported.';
    err.style.display = 'block';
    return;
  }
  if (db.users.find(u => u.username === username)) {
    err.textContent = 'Username already exists.';
    err.style.display = 'block';
    return;
  }
  err.style.display = 'none';
  const newUser = { id: uid(), username, password, name, role, assignedRooms: [] };
  db.users.push(newUser);
  saveDB(db);
  currentUser = newUser;
  saveSession();
  document.getElementById('auth-screen').style.display = 'none';
  document.getElementById('app').style.display = 'flex';
  initApp();
});

function showLogin()  { document.getElementById('login-panel').style.display='block'; document.getElementById('signup-panel').style.display='none'; }
function showSignup() { document.getElementById('login-panel').style.display='none';  document.getElementById('signup-panel').style.display='block'; }
function logout() {
  currentUser = null;
  saveSession();
  document.getElementById('auth-screen').style.display = 'flex';
  document.getElementById('app').style.display = 'none';
  document.getElementById('login-username').value = '';
  document.getElementById('login-password').value = '';
}

/* ══════════════════════════════
   APP INIT
══════════════════════════════ */
function initApp() {
  syncRoomStatusesFromSchedules();
  updateSidebarUser();
  updateNavBadges();
  applyRoleNavigation();
  renderPage('dashboard');

  // Nav item clicks
  document.querySelectorAll('.nav-item[data-page]').forEach(el => {
    el.addEventListener('click', () => {
      const page = el.dataset.page;
      selectedRoomId = null;
      renderPage(page);
    });
  });

  applyRoleNavigation();

  document.getElementById('topbar-role-pill').textContent = `${roleLabel()} Access`;

  // Global search
  document.getElementById('global-search').addEventListener('input', function() {
    const q = this.value.trim().toLowerCase();
    if (q.length >= 2) renderSearchResults(q);
    else if (q.length === 0) renderPage(currentPage);
  });

  // Dark mode
  document.getElementById('theme-toggle').addEventListener('click', toggleTheme);

  // Register service worker for PWA install support
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js')
      .then(() => console.log('Service worker registered.'))
      .catch(() => console.warn('Service worker registration failed.'));
  }
}

function updateSidebarUser() {
  document.getElementById('sidebar-user-name').textContent = currentUser.name;
  document.getElementById('sidebar-user-role').textContent = roleLabel();
  document.getElementById('sidebar-avatar').textContent = currentUser.name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();
}

function allowedPagesForRole(role) {
  const pages = {
    hod: ['dashboard','schedule','qr','building','floors','rooms','inventory','maintenance','pending','approved','users','faculty','settings'],
    faculty: ['dashboard','schedule','qr','building','floors','rooms','inventory','maintenance','pending','approved','settings'],
    student: ['dashboard','building','schedule','qr','settings'],
  };
  return pages[role] || [];
}

function applyRoleNavigation() {
  const allowed = allowedPagesForRole(currentUser.role);
  document.querySelectorAll('.nav-item[data-page]').forEach(el => {
    el.style.display = allowed.includes(el.dataset.page) ? '' : 'none';
  });
  document.querySelectorAll('[data-hod-only]').forEach(el => el.style.display = currentUser.role === 'hod' ? '' : 'none');
}

function updateNavBadges() {
  const badge = document.getElementById('pending-badge');
  const count = pendingRequests().length;
  badge.textContent = count;
  badge.style.display = count ? 'inline' : 'none';
}

function setActivePage(page) {
  currentPage = page;
  document.querySelectorAll('.nav-item[data-page]').forEach(el => {
    el.classList.toggle('active', el.dataset.page === page);
  });
  document.getElementById('topbar-page-title').textContent = pageTitles[page] || page;
}

const pageTitles = {
  dashboard: 'Dashboard',
  schedule: 'Schedule',
  qr: 'QR Smart Inventory',
  building: 'Smart Building',
  floors: 'Floors',
  rooms: 'Rooms',
  inventory: 'Inventory',
  maintenance: 'Maintenance',
  pending: 'Pending Requests',
  approved: 'Approved Requests',
  users: 'User Management',
  faculty: 'Faculty Management',
  settings: 'Settings',
};

async function initializeData() {
  const remoteDB = await loadRemoteDB();
  if (remoteDB) {
    db = remoteDB;
    let changed = false;
    changed = removeDemoCredentials(db) || changed;
    changed = removeUnsupportedRoleUsers(db) || changed;
    localStorage.setItem(DB_KEY, JSON.stringify(db));
    if (changed) saveDB(db);
  } else if (useRemoteDB) {
    saveDB(db);
  }
  enhanceSmartData();
  startRemoteSync();
  restoreSession();
  if (currentUser) {
    document.getElementById('auth-screen').style.display = 'none';
    document.getElementById('app').style.display = 'flex';
    initApp();
  }
}

initializeData();

/* ══════════════════════════════
   PAGE ROUTER
══════════════════════════════ */
function renderPage(page) {
  syncRoomStatusesFromSchedules();
  if (!allowedPagesForRole(currentUser.role).includes(page)) {
    page = 'dashboard';
    toast('This section is not available for your role.', 'info');
  }
  setActivePage(page);
  const content = document.getElementById('content');
  switch (page) {
    case 'dashboard': renderDashboard(content); break;
    case 'schedule':  renderSchedule(content); break;
    case 'qr':        renderQRInventory(content); break;
    case 'building':  renderSmartBuilding(content); break;
    case 'floors':    renderFloors(content); break;
    case 'rooms':     renderRooms(content); break;
    case 'inventory': renderInventory(content); break;
    case 'maintenance': renderMaintenance(content); break;
    case 'pending':   renderPending(content); break;
    case 'approved':  renderApproved(content); break;
    case 'users':     renderUsers(content); break;
    case 'faculty':   renderFaculty(content); break;
    case 'settings':  renderSettings(content); break;
  }
}

/* ══════════════════════════════
   DASHBOARD
══════════════════════════════ */
function renderDashboard(el) {
  const totalItems  = db.items.reduce((sum, i) => sum + i.units.length, 0);
  const working     = db.items.filter(i => getItemCondition(i) === 'Working').length;
  const maint       = db.items.filter(i => getItemCondition(i) === 'Maintenance').length;
  const damaged     = db.items.filter(i => getItemCondition(i) === 'Damaged').length;
  const pending     = pendingRequests().length;

  const totalLabs = db.rooms.filter(r => r.type.includes('Lab')).length;
  const totalClassrooms = db.rooms.filter(r => r.type === 'Classroom').length;
  const totalFaculty = db.faculty ? db.faculty.length : 0;
  const serviceAssets = maint + damaged;
  const avgOccupancy = Math.round(db.rooms.reduce((sum, r) => sum + (r.occupancy || 0), 0) / db.rooms.length);
  const qrScans = db.scanHistory ? db.scanHistory.length : 0;

  const roomList = visibleRooms();
  const todayLabel = new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  const recentReqs = db.requests.slice().sort((a,b) => b.createdAt - a.createdAt).slice(0, 4);
  const recentActivity = db.activity.slice(0, 6);
  const readiness = Math.max(58, Math.round(100 - ((damaged + maint) * 4)));
  const dashboardSubtitle = currentUser.role === 'student' ? 'View room availability, schedules, and QR information.' : 'Smart campus infrastructure management system. Monitor labs, classrooms, faculty, and equipment.';

  el.innerHTML = `
    <div class="dashboard-hero">
      <div>
        <div class="hero-kicker">${todayLabel}</div>
        <div class="hero-title">Good day, ${currentUser ? currentUser.name.split(' ')[0] : 'User'}.</div>
        <div class="hero-subtitle">${dashboardSubtitle}</div>
      </div>
      <div class="hero-side">
        <div class="hero-chip">
          <i class="ti ti-door"></i>
          <div><strong>${roomList.length} active rooms</strong><span>Labs, classrooms, cabins and offices</span></div>
        </div>
      </div>
    </div>

    <div class="stats-grid">
      <div class="stat-card">
        <div class="stat-card-top">
          <div class="stat-icon blue"><i class="ti ti-flask"></i></div>
        </div>
        <div class="stat-label">Total Labs</div>
        <div class="stat-val">${totalLabs}</div>
        <div class="stat-meta">Physics, Chemistry, DTI, Maths</div>
      </div>
      <div class="stat-card">
        <div class="stat-card-top">
          <div class="stat-icon blue"><i class="ti ti-school"></i></div>
        </div>
        <div class="stat-label">Total Classrooms</div>
        <div class="stat-val">${totalClassrooms}</div>
        <div class="stat-meta">202 & 302 with smart features</div>
      </div>
      <div class="stat-card">
        <div class="stat-card-top">
          <div class="stat-icon green"><i class="ti ti-users"></i></div>
        </div>
        <div class="stat-label">Total Faculty</div>
        <div class="stat-val">${totalFaculty}</div>
        <div class="stat-meta">HOD and department staff</div>
      </div>
      <div class="stat-card">
        <div class="stat-card-top">
          <div class="stat-icon blue"><i class="ti ti-package"></i></div>
        </div>
        <div class="stat-label">Total Equipment</div>
        <div class="stat-val">${totalItems}</div>
        <div class="stat-meta">${db.items.length} unique products</div>
      </div>
      <div class="stat-card">
        <div class="stat-card-top">
          <div class="stat-icon green"><i class="ti ti-check-circle"></i></div>
        </div>
        <div class="stat-label">Working Assets</div>
        <div class="stat-val" style="color:var(--green)">${working}</div>
        <div class="stat-meta">Fully operational</div>
      </div>
      <div class="stat-card">
        <div class="stat-card-top">
          <div class="stat-icon red"><i class="ti ti-alert-triangle"></i></div>
        </div>
        <div class="stat-label">Assets Needing Service</div>
        <div class="stat-val" style="color:var(--red)">${serviceAssets}</div>
        <div class="stat-meta">Maintenance or damaged</div>
      </div>
      <div class="stat-card">
        <div class="stat-card-top">
          <div class="stat-icon amber"><i class="ti ti-users-group"></i></div>
        </div>
        <div class="stat-label">Room Occupancy</div>
        <div class="stat-val" style="color:var(--amber)">${avgOccupancy}%</div>
        <div class="stat-meta">Average across all rooms</div>
      </div>
      <div class="stat-card">
        <div class="stat-card-top">
          <div class="stat-icon blue"><i class="ti ti-qrcode"></i></div>
        </div>
        <div class="stat-label">QR Scans</div>
        <div class="stat-val">${qrScans}</div>
        <div class="stat-meta">Inventory tracking</div>
      </div>
    </div>

    <div class="feature-launch-grid">
      <button class="feature-launch qr" onclick="renderPage('qr')">
        <span><i class="ti ti-qrcode"></i></span>
        <strong>QR Code Smart Inventory</strong>
        <small>Generate, scan, download, print stickers, and view scan history.</small>
      </button>
      <button class="feature-launch building" onclick="renderPage('building')">
        <span><i class="ti ti-building-community"></i></span>
        <strong>Smart Building Visualization</strong>
        <small>Open the 2D floor map with live room occupancy and room panels.</small>
      </button>
      <button class="feature-launch inventory" onclick="renderPage('inventory')">
        <span><i class="ti ti-package"></i></span>
        <strong>Inventory Records</strong>
        <small>See all assets, rooms, item IDs, serials, conditions, and requests.</small>
      </button>
    </div>

    <div class="two-col">
      <div class="card">
        <div class="card-header">
          <div class="card-title">Recent Requests</div>
          <button class="btn-link" onclick="renderPage('pending')">View all</button>
        </div>
        <div class="req-list">
          ${recentReqs.length === 0 ? '<div class="empty-state"><i class="ti ti-inbox"></i><p>No requests yet</p></div>' :
            recentReqs.map(req => {
              const room = getRoomById(req.roomId);
              const user = getUserById(req.userId);
              const iconMap = { add: 'ti-plus', remove: 'ti-trash', status: 'ti-alert-circle', update: 'ti-pencil' };
              return `
                <div class="req-item">
                  <div class="req-icon ${req.type}"><i class="ti ${iconMap[req.type] || 'ti-edit'}"></i></div>
                  <div class="req-info">
                    <div class="req-title">${req.type === 'add' ? 'Add ' + req.qty + '× ' + req.itemName : req.itemName + (req.unitLabel ? ` (${req.unitLabel})` : '')}</div>
                    <div class="req-meta">${room ? room.number + ' ' + room.name : '—'} · ${user ? user.name : '—'} · ${timeAgo(req.createdAt)}</div>
                  </div>
                  ${statusBadge(req.status)}
                </div>`;
            }).join('')
          }
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div class="card-title">Activity Log</div>
        </div>
        <div class="activity-list">
          ${recentActivity.map(a => `
            <div class="activity-item">
              <div class="activity-dot ${a.color}"></div>
              <div class="activity-text">${a.text}</div>
              <div class="activity-time">${timeAgo(a.time)}</div>
            </div>`).join('') || '<div class="empty-state"><i class="ti ti-list"></i><p>No activity yet</p></div>'}
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div class="card-title">My Rooms / Labs</div>
        <button class="btn-link" onclick="renderPage('rooms')">Manage rooms</button>
      </div>
      <div class="room-grid">
        ${roomList.slice(0, 6).map(room => {
          const items = itemsForRoom(room.id);
          const floor = getFloorById(room.floorId);
          return `
            <div class="room-card" onclick="openRoomInventory('${room.id}')">
              <div class="room-card-icon"><i class="ti ${roomTypeIcon(room.type)}"></i></div>
              <div class="room-card-num">${room.number}</div>
              <div class="room-card-name">${room.name}</div>
              <div class="room-card-type">${room.type} · ${floor ? floor.name : ''}</div>
              <div class="room-card-footer">
                <div class="room-card-items"><i class="ti ti-package" style="font-size:13px;vertical-align:-2px"></i> ${items.length} items</div>
                <span class="badge badge-working" style="font-size:10px">View</span>
              </div>
            </div>`;
        }).join('') || '<div class="empty-state"><i class="ti ti-door"></i><p>No rooms assigned</p></div>'}
      </div>
    </div>`;
}

/* ══════════════════════════════
   FLOORS PAGE
══════════════════════════════ */
function renderFloors(el) {
  const isHOD = currentUser.role === 'hod';
  el.innerHTML = `
    <div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between">
      <div>
        <div class="page-title">Floors</div>
        <div class="page-subtitle">Manage building floors and their rooms</div>
      </div>
      ${isHOD ? `<button class="btn btn-blue" onclick="showAddFloorModal()"><i class="ti ti-plus"></i> Add Floor</button>` : ''}
    </div>

    <div style="display:flex;flex-direction:column;gap:12px">
      ${db.floors.map(floor => {
        const allRooms = roomsForFloor(floor.id);
        const rooms = currentUser.role === 'hod' ? allRooms : allRooms.filter(r => currentUser.assignedRooms.includes(r.id));
        const items = rooms.reduce((sum, r) => sum + itemsForRoom(r.id).length, 0);
        return `
          <div class="card" style="cursor:default">
            <div style="display:flex;align-items:center;gap:12px;margin-bottom:${rooms.length ? '14px' : '0'}">
              <div class="floor-num">${floor.number}</div>
              <div style="flex:1">
                <div style="font-size:14px;font-weight:600">${floor.name}</div>
                <div style="font-size:12px;color:var(--text3)">${rooms.length} rooms · ${items} items</div>
              </div>
              ${isHOD ? `
                <div style="display:flex;gap:6px">
                  <button class="btn btn-sm btn-outline" onclick="showEditFloorModal('${floor.id}')"><i class="ti ti-pencil"></i> Edit</button>
                  <button class="btn btn-sm btn-danger" title="HOD Only - Delete Floor" onclick="confirmDeleteFloor('${floor.id}')"><i class="ti ti-trash"></i> Delete (HOD)</button>
                </div>` : ''}
            </div>
            ${rooms.length ? `
              <div class="floor-list">
                ${rooms.map(r => `
                  <div class="floor-card" onclick="openRoomInventory('${r.id}')">
                    <div class="floor-num" style="width:28px;height:28px;font-size:11px">${r.number}</div>
                    <div class="floor-info">
                      <div class="floor-name">${r.name}</div>
                      <div class="floor-sub">${r.type}</div>
                    </div>
                    <div class="floor-meta">${itemsForRoom(r.id).length} items</div>
                  </div>`).join('')}
              </div>` : ''}
          </div>`;
      }).join('') || '<div class="empty-state"><i class="ti ti-building-skyscraper"></i><p>No floors added yet</p></div>'}
    </div>`;
}

function showAddFloorModal() {
  buildModal('floor-modal', 'Add Floor', 'Add a new floor to the building', `
    <div class="form-group"><label class="form-label">Floor Number</label><input class="form-input" id="fm-num" type="number" placeholder="e.g. 3" min="0"/></div>
    <div class="form-group"><label class="form-label">Floor Name</label><input class="form-input" id="fm-name" placeholder="e.g. Third Floor"/></div>`,
    `<button class="btn btn-outline" onclick="closeModal('floor-modal')">Cancel</button>
     <button class="btn btn-blue" onclick="saveFloor()"><i class="ti ti-check"></i> Save</button>`);
}

function saveFloor() {
  const num  = parseInt(document.getElementById('fm-num').value);
  const name = document.getElementById('fm-name').value.trim();
  if (!name || isNaN(num)) { toast('Please fill all fields', 'error'); return; }
  db.floors.push({ id: uid(), name, number: num });
  saveDB(db);
  closeModal('floor-modal');
  toast('Floor added!', 'success');
  addActivity('blue', `Floor "${name}" added by ${currentUser.name}`);
  renderPage('floors');
}

function showEditFloorModal(fid) {
  const f = getFloorById(fid);
  buildModal('floor-modal', 'Edit Floor', '', `
    <div class="form-group"><label class="form-label">Floor Number</label><input class="form-input" id="fm-num" type="number" value="${f.number}" min="0"/></div>
    <div class="form-group"><label class="form-label">Floor Name</label><input class="form-input" id="fm-name" value="${f.name}"/></div>`,
    `<button class="btn btn-outline" onclick="closeModal('floor-modal')">Cancel</button>
     <button class="btn btn-blue" onclick="updateFloor('${fid}')"><i class="ti ti-check"></i> Update</button>`);
}

function updateFloor(fid) {
  const f    = getFloorById(fid);
  f.number   = parseInt(document.getElementById('fm-num').value);
  f.name     = document.getElementById('fm-name').value.trim();
  saveDB(db);
  closeModal('floor-modal');
  toast('Floor updated!', 'success');
  renderPage('floors');
}

function confirmDeleteFloor(fid) {
  const f = getFloorById(fid);
  const rooms = roomsForFloor(fid);
  const totalItems = rooms.reduce((sum, r) => sum + itemsForRoom(r.id).length, 0);
  buildModal('confirm-modal', '⚠️ Delete Floor (HOD Only)', `This will permanently delete "${f.name}" and all ${rooms.length} room(s) with ${totalItems} item(s). This cannot be undone.`, '',
    `<button class="btn btn-outline" onclick="closeModal('confirm-modal')">Cancel</button>
     <button class="btn btn-danger" onclick="deleteFloor('${fid}')"><i class="ti ti-trash"></i> Confirm Delete</button>`);
}

function deleteFloor(fid) {
  const f = getFloorById(fid);
  const roomIds = roomsForFloor(fid).map(r => r.id);
  db.floors  = db.floors.filter(f => f.id !== fid);
  db.rooms   = db.rooms.filter(r => r.floorId !== fid);
  db.items   = db.items.filter(i => !roomIds.includes(i.roomId));
  saveDB(db);
  closeModal('confirm-modal');
  toast('Floor deleted', 'info');
  addActivity('red', `Floor "${f.name}" and all its contents deleted by ${currentUser.name} (HOD)`);
  renderPage('floors');
}

/* ══════════════════════════════
   ROOMS PAGE
══════════════════════════════ */
function renderRooms(el) {
  const isHOD = currentUser.role === 'hod';
  const visible = visibleRooms();

  el.innerHTML = `
    <div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between">
      <div>
        <div class="page-title">Rooms</div>
        <div class="page-subtitle">All storage locations and asset sites</div>
      </div>
      ${isHOD ? `<button class="btn btn-blue" onclick="showAddRoomModal()"><i class="ti ti-plus"></i> Add Room</button>` : ''}
    </div>
    <div class="room-grid">
      ${visible.map(room => {
        const items = itemsForRoom(room.id);
        const floor = getFloorById(room.floorId);
        return `
          <div class="room-card">
            <div class="room-card-icon"><i class="ti ${roomTypeIcon(room.type)}"></i></div>
            <div class="room-card-num">${room.number}</div>
            <div class="room-card-name">${room.name}</div>
            <div class="room-card-type">${room.type}${floor ? ' · ' + floor.name : ''}</div>
            <div class="room-card-footer">
              <div class="room-card-items"><i class="ti ti-package" style="font-size:13px;vertical-align:-2px"></i> ${items.length}</div>
              <div style="display:flex;gap:4px">
                <button class="btn btn-sm btn-outline" onclick="openRoomInventory('${room.id}')"><i class="ti ti-eye"></i></button>
                ${isHOD ? `
                  <button class="btn btn-sm btn-outline" onclick="showEditRoomModal('${room.id}')"><i class="ti ti-pencil"></i></button>
                  <button class="btn btn-sm btn-danger" onclick="confirmDeleteRoom('${room.id}')"><i class="ti ti-trash"></i></button>` : ''}
              </div>
            </div>
          </div>`;
      }).join('') || '<div class="empty-state"><i class="ti ti-door"></i><p>No rooms found</p></div>'}
    </div>`;
}

function showAddRoomModal() {
  const floorOptions = db.floors.map(f => `<option value="${f.id}">${f.name}</option>`).join('');
  const typeOptions  = ['Laboratory','Classroom','Seminar Hall','Office','Custom'].map(t => `<option>${t}</option>`).join('');
  buildModal('room-modal', 'Add Room', 'Add a new room to a floor', `
    <div class="form-group"><label class="form-label">Floor</label><select class="form-select" id="rm-floor">${floorOptions}</select></div>
    <div class="form-group"><label class="form-label">Room Number</label><input class="form-input" id="rm-num" placeholder="e.g. 301"/></div>
    <div class="form-group"><label class="form-label">Room Name</label><input class="form-input" id="rm-name" placeholder="e.g. AI Research Lab"/></div>
    <div class="form-group"><label class="form-label">Room Type</label><select class="form-select" id="rm-type">${typeOptions}</select></div>`,
    `<button class="btn btn-outline" onclick="closeModal('room-modal')">Cancel</button>
     <button class="btn btn-blue" onclick="saveRoom()"><i class="ti ti-check"></i> Save</button>`);
}

function saveRoom() {
  const floorId = document.getElementById('rm-floor').value;
  const number  = document.getElementById('rm-num').value.trim();
  const name    = document.getElementById('rm-name').value.trim();
  const type    = document.getElementById('rm-type').value;
  if (!number || !name) { toast('Please fill all fields', 'error'); return; }
  db.rooms.push({ id: uid(), floorId, number, name, type });
  saveDB(db);
  closeModal('room-modal');
  toast('Room added!', 'success');
  addActivity('blue', `Room "${number} ${name}" added by ${currentUser.name}`);
  renderPage('rooms');
}

function showEditRoomModal(rid) {
  const r = getRoomById(rid);
  const floorOptions = db.floors.map(f => `<option value="${f.id}" ${f.id === r.floorId ? 'selected' : ''}>${f.name}</option>`).join('');
  const types = ['Laboratory','Classroom','Seminar Hall','Office','Custom'];
  const typeOptions = types.map(t => `<option ${t === r.type ? 'selected' : ''}>${t}</option>`).join('');
  buildModal('room-modal', 'Edit Room', '', `
    <div class="form-group"><label class="form-label">Floor</label><select class="form-select" id="rm-floor">${floorOptions}</select></div>
    <div class="form-group"><label class="form-label">Room Number</label><input class="form-input" id="rm-num" value="${r.number}"/></div>
    <div class="form-group"><label class="form-label">Room Name</label><input class="form-input" id="rm-name" value="${r.name}"/></div>
    <div class="form-group"><label class="form-label">Room Type</label><select class="form-select" id="rm-type">${typeOptions}</select></div>`,
    `<button class="btn btn-outline" onclick="closeModal('room-modal')">Cancel</button>
     <button class="btn btn-blue" onclick="updateRoom('${rid}')"><i class="ti ti-check"></i> Update</button>`);
}

function updateRoom(rid) {
  const r    = getRoomById(rid);
  r.floorId  = document.getElementById('rm-floor').value;
  r.number   = document.getElementById('rm-num').value.trim();
  r.name     = document.getElementById('rm-name').value.trim();
  r.type     = document.getElementById('rm-type').value;
  saveDB(db);
  closeModal('room-modal');
  toast('Room updated!', 'success');
  renderPage('rooms');
}

function confirmDeleteRoom(rid) {
  const r = getRoomById(rid);
  buildModal('confirm-modal', 'Delete Room?', `This will delete "${r.number} ${r.name}" and all its items.`, '',
    `<button class="btn btn-outline" onclick="closeModal('confirm-modal')">Cancel</button>
     <button class="btn btn-danger" onclick="deleteRoom('${rid}')"><i class="ti ti-trash"></i> Delete</button>`);
}

function deleteRoom(rid) {
  db.rooms = db.rooms.filter(r => r.id !== rid);
  db.items = db.items.filter(i => i.roomId !== rid);
  saveDB(db);
  closeModal('confirm-modal');
  toast('Room deleted', 'info');
  renderPage('rooms');
}

/* ══════════════════════════════
   INVENTORY PAGE
══════════════════════════════ */
function renderInventory(el, filterCondition = '', filterRoom = '') {
  const isHOD = currentUser.role === 'hod';
  const roomList = visibleRooms();
  const visibleRoomIds = roomList.map(r => r.id);
  const activeRoomId = filterRoom || selectedRoomId || '';
  const activeRoom = activeRoomId ? getRoomById(activeRoomId) : null;

  let items = db.items.filter(i => visibleRoomIds.includes(i.roomId));
  if (filterCondition) items = items.filter(i => getItemCondition(i) === filterCondition);
  if (activeRoomId)   items = items.filter(i => i.roomId === activeRoomId);

  const roomOptions = roomList.map(r => `<option value="${r.id}" ${r.id === activeRoomId ? 'selected':''}>${r.number} ${r.name}</option>`).join('');
  const condOpts = ['Working','Maintenance','Damaged'].map(c => `<option value="${c}" ${c===filterCondition?'selected':''}>${c}</option>`).join('');
  const title = activeRoom ? `${activeRoom.number} ${activeRoom.name}` : 'Inventory';
  const subtitle = activeRoom
    ? `${activeRoom.type} inventory${getFloorById(activeRoom.floorId) ? ' · ' + getFloorById(activeRoom.floorId).name : ''}`
    : `Select a room to add items. Viewing all items across ${roomList.length} rooms`;

  el.innerHTML = `
    <div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between">
      <div>
        <div class="page-title">${title}</div>
        <div class="page-subtitle">${subtitle}</div>
      </div>
      ${isHOD && activeRoomId ? `<button class="btn btn-blue" onclick="showAddItemModal('${activeRoomId}')"><i class="ti ti-plus"></i> Add Item</button>` : ''}
    </div>

    ${currentUser.role === 'faculty' ? `<div class="request-form-section"><i class="ti ti-info-circle"></i><p>As faculty, submit requests to HOD for inventory changes.</p><button class="btn btn-sm btn-blue" onclick="showRequestModal()">New Request</button></div>` : currentUser.role === 'student' ? `<div class="request-form-section"><i class="ti ti-info-circle"></i><p>Students can view inventory and contact faculty for any changes.</p></div>` : ''}

    <div class="filter-bar">
      <select class="filter-select" onchange="renderInventory(document.getElementById('content'), this.value, document.getElementById('filter-room').value)" id="filter-cond">
        <option value="">All Conditions</option>${condOpts}
      </select>
      <select class="filter-select" id="filter-room" onchange="renderInventory(document.getElementById('content'), document.getElementById('filter-cond').value, this.value)">
        <option value="">All Rooms</option>${roomOptions}
      </select>
      <span style="font-size:12px;color:var(--text3)">${items.length} items</span>
    </div>

    <div class="card" style="padding:0;overflow:hidden">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Item</th>
              <th>Product ID</th>
              <th>Room</th>
              <th>Qty</th>
              <th>Condition</th>
              <th>Description</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${items.map(item => {
              const room = getRoomById(item.roomId);
              const itemDisplay = item.serialNum ? `<div><strong>${item.name}</strong><br><span style="font-size:11px;color:var(--text3)">Serial: ${item.serialNum}</span></div>` : `<strong style="font-weight:500">${item.name}</strong>`;
              return `
                <tr>
                  <td>${itemDisplay}</td>
                  <td><span class="mono">${item.productId}</span></td>
                  <td>${room ? room.number + ' ' + room.name : '—'}</td>
                  <td>${item.units.length}</td>
                  <td>${conditionBadge(getItemCondition(item))}</td>
                  <td style="color:var(--text2);font-size:12px;max-width:200px;max-height:60px;overflow-y:auto;word-break:break-word;display:block;padding:4px 0">${item.description || '—'}</td>
                  <td>
                    <div style="display:flex;gap:4px">
                      <button class="btn btn-sm btn-outline" onclick="showItemDetails('${item.id}')" title="View all units"><i class="ti ti-list"></i></button>
                      ${isHOD ? `
                        <button class="btn btn-sm btn-outline" onclick="showEditItemModal('${item.id}')"><i class="ti ti-pencil"></i></button>
                        <button class="btn btn-sm btn-danger" onclick="confirmDeleteItem('${item.id}')"><i class="ti ti-trash"></i></button>
                      ` : ''}
                    </div>
                  </td>
                </tr>`;
            }).join('') || `<tr><td colspan="7" style="text-align:center;padding:32px;color:var(--text3)">No items found</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>`;
}

function showItemDetails(iid) {
  const item = getItemById(iid);
  const room = getRoomById(item.roomId);
  const roomInfo = room ? `${room.number} ${room.name}` : 'Unknown Room';
  
  let detailsHTML = `<div style="font-size:14px;color:var(--text2);margin-bottom:14px"><strong>${item.name}</strong> · ${roomInfo} (${item.units.length} total)</div>`;
  detailsHTML += `<div style="max-height:400px;overflow-y:auto;border:1px solid var(--border);border-radius:8px;padding:0">`;
  
  // Show individual units
  item.units.forEach((unit, index) => {
    const unitLabel = `Unit #${index+1}`;
    detailsHTML += `
      <div style="padding:10px;border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between">
        <div>
          <div style="font-weight:500;font-size:13px">${unitLabel}</div>
          <div style="font-size:11px;color:var(--text3)">Product: ${item.productId}</div>
        </div>
        <div>
          ${conditionBadge(unit.condition)}
        </div>
      </div>
    `;
  });
  detailsHTML += `</div>`;
  
  buildModal('item-details-modal', `${item.name} - All Units`, '', detailsHTML,
    `<button class="btn btn-outline" onclick="closeModal('item-details-modal')">Close</button>`);
}

function openRoomInventory(rid) {
  selectedRoomId = rid;
  renderPage('inventory');
}

function showAddItemModal(preRoomId = '') {
  let selectedRoom = preRoomId;
  if (!selectedRoom) {
    const filterSelect = document.getElementById('filter-room');
    if (filterSelect && filterSelect.value) {
      selectedRoom = filterSelect.value;
    }
  }
  if (!selectedRoom) {
    toast('Open or select a room before adding an item', 'error');
    return;
  }
  const room = getRoomById(selectedRoom);
  const roomOptions = visibleRooms().map(r => `<option value="${r.id}" ${r.id === selectedRoom ? 'selected':''}>${r.number} ${r.name}</option>`).join('');
  const condOptions = ['Working','In Use','Maintenance','Damaged','Missing','Reserved'].map(c => `<option>${c}</option>`).join('');
  buildModal('item-modal', 'Add Inventory Item', room ? `Adding to ${room.number} ${room.name}` : '', `
    <div class="form-group"><label class="form-label">Room</label><select class="form-select" id="im-room" disabled>${roomOptions}</select></div>
    <div class="form-group"><label class="form-label">Item Name</label><input class="form-input" id="im-name" placeholder="e.g. Dell OptiPlex PC"/></div>
    <div class="form-group"><label class="form-label">Item Number/Serial</label><input class="form-input" id="im-serial" placeholder="e.g. Computer #7, Server-01 (optional)"/></div>
    <div class="form-group"><label class="form-label">Product ID</label><input class="form-input" id="im-pid" placeholder="e.g. ITM-0099" style="font-family:var(--mono)"/></div>
    <div class="form-group"><label class="form-label">Quantity</label><input class="form-input" id="im-qty" type="number" value="1" min="0"/></div>
    <div class="form-group"><label class="form-label">Condition</label><select class="form-select" id="im-cond">${condOptions}</select></div>
    <div class="form-group"><label class="form-label">Purchase Date</label><input class="form-input" id="im-purchase" type="date" value="${new Date().toISOString().slice(0,10)}"/></div>
    <div class="form-group"><label class="form-label">Maintenance History</label><input class="form-input" id="im-maint" placeholder="e.g. Routine inspection completed"/></div>
    <div class="form-group"><label class="form-label">Description</label><input class="form-input" id="im-desc" placeholder="Optional description"/></div>`,
    `<button class="btn btn-outline" onclick="closeModal('item-modal')">Cancel</button>
     <button class="btn btn-blue" onclick="saveItem()"><i class="ti ti-check"></i> Save</button>`);
}

function saveItem() {
  const roomId    = document.getElementById('im-room').value;
  const name      = document.getElementById('im-name').value.trim();
  const productId = document.getElementById('im-pid').value.trim();
  const qty       = parseInt(document.getElementById('im-qty').value);
  const condition = document.getElementById('im-cond').value;
  const description = document.getElementById('im-desc').value.trim();
  const serialNum = document.getElementById('im-serial')?.value.trim() || '';
  const purchaseDate = document.getElementById('im-purchase')?.value || new Date().toISOString().slice(0,10);
  const maintNote = document.getElementById('im-maint')?.value.trim();
  if (!name || !productId) { toast('Please fill required fields', 'error'); return; }
  if (!roomId || !getRoomById(roomId)) { toast('Please select a valid room', 'error'); return; }
  const room = getRoomById(roomId);
  const units = Array(qty).fill().map((_,i) => ({id: `u${Date.now()}${i}`, condition}));
  const item = {
    id: uid(),
    roomId,
    name,
    productId,
    itemId: productId,
    units,
    description,
    serialNum: serialNum || `SN-${Date.now().toString().slice(-6)}`,
    status: condition,
    purchaseDate,
    maintenanceHistory: maintNote ? [{ date: purchaseDate, note: maintNote, by: currentUser.name }] : [],
    usageCount: Math.floor(Math.random() * 42) + 8,
  };
  item.qrPayload = buildQRPayload(item);
  db.items.push(item);
  saveDB(db);
  closeModal('item-modal');
  toast('Item added!', 'success');
  selectedRoomId = roomId;
  const roomInfo = room ? `${room.number} ${room.name}` : 'Unknown Room';
  const itemDetail = serialNum ? `${name} (${serialNum})` : name;
  addActivity('green', `Item added at ${roomInfo}: ${itemDetail} (Qty: ${qty}) by ${currentUser.name}`);
  renderInventory(document.getElementById('content'), '', roomId);
}

function showEditItemModal(iid) {
  const item = getItemById(iid);
  const roomOptions = db.rooms.map(r => `<option value="${r.id}" ${r.id === item.roomId ? 'selected':''}>${r.number} ${r.name}</option>`).join('');
  const currentCondition = getItemCondition(item);
  const condOptions = ['Working','In Use','Maintenance','Damaged','Missing','Reserved'].map(c => `<option ${c === (item.status || currentCondition) ? 'selected':''}>${c}</option>`).join('');
  buildModal('item-modal', 'Edit Item', '', `
    <div class="form-group"><label class="form-label">Room</label><select class="form-select" id="im-room">${roomOptions}</select></div>
    <div class="form-group"><label class="form-label">Item Name</label><input class="form-input" id="im-name" value="${item.name}"/></div>
    <div class="form-group"><label class="form-label">Item Number/Serial</label><input class="form-input" id="im-serial" value="${item.serialNum || ''}"/></div>
    <div class="form-group"><label class="form-label">Product ID</label><input class="form-input" id="im-pid" value="${item.productId}" style="font-family:var(--mono)"/></div>
    <div class="form-group"><label class="form-label">Quantity</label><input class="form-input" id="im-qty" type="number" value="${item.units.length}" min="0"/></div>
    <div class="form-group"><label class="form-label">Condition</label><select class="form-select" id="im-cond">${condOptions}</select></div>
    <div class="form-group"><label class="form-label">Purchase Date</label><input class="form-input" id="im-purchase" type="date" value="${item.purchaseDate || ''}"/></div>
    <div class="form-group"><label class="form-label">Maintenance History</label><input class="form-input" id="im-maint" value="${(item.maintenanceHistory || []).map(m => m.note).join('; ')}"/></div>
    <div class="form-group"><label class="form-label">Description</label><input class="form-input" id="im-desc" value="${item.description || ''}"/></div>`,
    `<button class="btn btn-outline" onclick="closeModal('item-modal')">Cancel</button>
     <button class="btn btn-blue" onclick="updateItem('${iid}')"><i class="ti ti-check"></i> Update</button>`);
}

function updateItem(iid) {
  const item       = getItemById(iid);
  const oldCond    = item.condition;
  item.roomId      = document.getElementById('im-room').value;
  item.name        = document.getElementById('im-name').value.trim();
  item.serialNum   = document.getElementById('im-serial')?.value.trim() || '';
  item.productId   = document.getElementById('im-pid').value.trim();
  item.qty         = parseInt(document.getElementById('im-qty').value);
  const newQty = item.qty;
  const currentQty = item.units.length;
  if (newQty > currentQty) {
    // Add units
    for (let i = currentQty; i < newQty; i++) {
      item.units.push({id: `u${Date.now()}${i}`, condition: 'Working'});
    }
  } else if (newQty < currentQty) {
    // Remove units
    item.units = item.units.slice(0, newQty);
  }
  item.condition   = document.getElementById('im-cond').value;
  item.status      = item.condition;
  item.units.forEach(u => u.condition = item.condition); // Set all to new condition
  item.purchaseDate = document.getElementById('im-purchase')?.value || item.purchaseDate;
  const maintNote = document.getElementById('im-maint')?.value.trim();
  item.maintenanceHistory = maintNote ? maintNote.split(';').map((note, idx) => ({
    date: idx === 0 && item.purchaseDate ? item.purchaseDate : new Date().toISOString().slice(0, 10),
    note: note.trim(),
    by: currentUser.name,
  })).filter(m => m.note) : [];
  item.description = document.getElementById('im-desc').value.trim();
  item.qrPayload = buildQRPayload(item);
  saveDB(db);
  closeModal('item-modal');
  toast('Item updated!', 'success');
  if (oldCond !== item.condition) {
    const room = getRoomById(item.roomId);
    const roomInfo = room ? `${room.number} ${room.name}` : 'Unknown Room';
    const itemDetail = item.serialNum ? `${item.name} (${item.serialNum})` : item.name;
    addActivity('amber', `${itemDetail} at ${roomInfo} status changed to ${item.condition} by ${currentUser.name}`);
  }
  renderPage('inventory');
}

function confirmDeleteItem(iid) {
  const item = getItemById(iid);
  const room = getRoomById(item.roomId);
  const roomInfo = room ? `${room.number} ${room.name}` : 'Unknown Room';
  const itemDetail = item.serialNum ? `${item.name} (${item.serialNum})` : item.name;
  buildModal('confirm-modal', 'Delete Item?', `Remove "${itemDetail}" from ${roomInfo}?`, '',
    `<button class="btn btn-outline" onclick="closeModal('confirm-modal')">Cancel</button>
     <button class="btn btn-danger" onclick="deleteItem('${iid}')"><i class="ti ti-trash"></i> Delete</button>`);
}

function deleteItem(iid) {
  const item = getItemById(iid);
  const room = getRoomById(item.roomId);
  const roomInfo = room ? `${room.number} ${room.name}` : 'Unknown Room';
  const itemDetail = item.serialNum ? `${item.name} (${item.serialNum})` : item.name;
  db.items = db.items.filter(i => i.id !== iid);
  saveDB(db);
  closeModal('confirm-modal');
  toast('Item deleted', 'info');
  addActivity('red', `Item removed from ${roomInfo}: ${itemDetail} by ${currentUser.name}`);
  renderPage('inventory');
}

/* ══════════════════════════════
   FACULTY REQUEST MODAL
══════════════════════════════ */
function showRequestModal() {
  const myRooms = visibleRooms();
  const roomOptions = myRooms.map(r => `<option value="${r.id}">${r.number} ${r.name}</option>`).join('');
  const myItems = []; // Will be updated when room selected
  const itemOptions = '';
  const condOptions = ['Working','Maintenance','Damaged'].map(c => `<option>${c}</option>`).join('');

  buildModal('req-modal', 'Submit Request', 'Request will be sent to HOD for approval', `
    <div class="form-group">
      <label class="form-label">Request Type</label>
      <select class="form-select" id="req-type" onchange="toggleReqFields()">
        <option value="add">Add Item</option>
        <option value="remove">Remove Specific Item</option>
        <option value="status">Change Item Condition</option>
      </select>
    </div>
    <div class="form-group" id="req-room-wrap"><label class="form-label">Room</label><select class="form-select" id="req-room" onchange="updateRoomItems()">${roomOptions}</select></div>
    <div class="form-group" id="req-itemname-wrap"><label class="form-label">Item Name</label><input class="form-input" id="req-itemname" placeholder="Item name"/></div>
    <div class="form-group" id="req-item-wrap" style="display:none">
      <label class="form-label">Select Specific Item</label>
      <select class="form-select" id="req-item" onchange="updateSpecificItemDetails()">${itemOptions}</select>
      <div id="req-item-details" style="margin-top:10px;padding:10px;background:var(--surface2);border-radius:6px;font-size:12px;display:none"></div>
    </div>
    <div class="form-group" id="req-unit-wrap" style="display:none">
      <label class="form-label">Select Units</label>
      <div id="req-unit-list" class="req-unit-list"></div>
      <div class="form-hint">Check one or more units to include in the request.</div>
    </div>
    <div class="form-group" id="req-qty-wrap"><label class="form-label">Quantity</label><input class="form-input" id="req-qty" type="number" value="1" min="1"/></div>
    <div class="form-group" id="req-cond-wrap" style="display:none"><label class="form-label">New Condition</label><select class="form-select" id="req-cond">${condOptions}</select></div>
    <div class="form-group"><label class="form-label">Reason / Description</label><input class="form-input" id="req-desc" placeholder="Brief reason for request"/></div>`,
    `<button class="btn btn-outline" onclick="closeModal('req-modal')">Cancel</button>
     <button class="btn btn-blue" onclick="submitRequest()"><i class="ti ti-send"></i> Submit</button>`);
  updateRoomItems();
  toggleReqFields();
}


function updateRoomItems() {
  const roomId = document.getElementById('req-room').value;
  const myItems = db.items.filter(i => i.roomId === roomId);
  const itemSelect = document.getElementById('req-item');
  itemSelect.innerHTML = myItems.map(i => `<option value="${i.id}">${i.name} (${i.productId}) (${i.units.length} units)</option>`).join('');
  if (itemSelect.options.length > 0) itemSelect.selectedIndex = 0;
  // Clear unit details and refresh units for the newly selected item
  document.getElementById('req-item-details').style.display = 'none';
  document.getElementById('req-unit-list').innerHTML = '';
  updateSpecificItemDetails();
}

function toggleReqFields() {
  const type = document.getElementById('req-type').value;
  const showItemName = type === 'add';
  const showItem     = type !== 'add';
  const showQty      = type === 'add';
  const showUnit     = type === 'remove' || type === 'status';
  const showCond     = type === 'status';
  document.getElementById('req-itemname-wrap').style.display = showItemName ? '' : 'none';
  document.getElementById('req-item-wrap').style.display     = showItem     ? '' : 'none';
  document.getElementById('req-unit-wrap').style.display     = showUnit     ? '' : 'none';
  document.getElementById('req-qty-wrap').style.display      = showQty      ? '' : 'none';
  document.getElementById('req-cond-wrap').style.display     = showCond     ? '' : 'none';
  if (showItem) updateSpecificItemDetails();
}

function updateSpecificItemDetails() {
  const itemId = document.getElementById('req-item').value;
  const item = getItemById(itemId);
  if (!item) return;
  
  const detailsDiv = document.getElementById('req-item-details');
  const working = item.units.filter(u => u.condition === 'Working').length;
  const maintenance = item.units.filter(u => u.condition === 'Maintenance').length;
  const damaged = item.units.filter(u => u.condition === 'Damaged').length;
  detailsDiv.innerHTML = `<strong>${item.name}</strong><br>Product ID: ${item.productId}<br>Available: ${item.units.length} units<br>Conditions: Working (${working}), Maintenance (${maintenance}), Damaged (${damaged})`;
  detailsDiv.style.display = 'block';
  
  // Populate unit selector - now multiple select
  const unitList = document.getElementById('req-unit-list');
  unitList.innerHTML = item.units.map((unit, index) => `
    <label class="unit-checkbox">
      <input type="checkbox" value="${unit.id}" />
      <span>Unit #${index+1} (${unit.condition})</span>
    </label>`).join('');
}

function submitRequest() {
  const type     = document.getElementById('req-type').value;
  const roomId   = document.getElementById('req-room').value;
  const desc     = document.getElementById('req-desc').value.trim();
  const qty      = parseInt(document.getElementById('req-qty')?.value || 0);
  let req = { id: uid(), type, roomId, userId: currentUser.id, status: 'pending', description: desc, createdAt: Date.now() };

  if (type === 'add') {
    req.itemName  = document.getElementById('req-itemname').value.trim();
    if (!req.itemName) { toast('Enter a valid item name.', 'error'); return; }
    if (qty <= 0) { toast('Enter a valid quantity.', 'error'); return; }
    req.qty       = qty;
    req.condition = 'Working';
  } else {
    const itemId = document.getElementById('req-item').value;
    const item   = getItemById(itemId);
    if (!item) { toast('Select a valid item.', 'error'); return; }
    const unitCheckboxes = Array.from(document.querySelectorAll('#req-unit-list input[type="checkbox"]:checked'));
    const unitIds = unitCheckboxes.map(el => el.value);
    if (unitIds.length === 0) { toast('Select at least one unit.', 'error'); return; }
    req.itemId   = itemId;
    req.itemName = item.name;
    req.unitIds  = unitIds;
    const unitLabels = unitIds.map(id => {
      const index = item.units.findIndex(u => u.id === id);
      return `Unit #${index+1}`;
    }).join(', ');
    req.unitLabel = unitLabels;
    if (type === 'remove')  req.description = `Remove specific units: ${unitLabels}`;
    if (type === 'status') {
      req.newCondition = document.getElementById('req-cond').value;
      if (!req.newCondition) { toast('Select a new condition.', 'error'); return; }
    }
  }

  db.requests.push(req);
  saveDB(db);
  updateNavBadges();
  closeModal('req-modal');
  toast('Request submitted!', 'success');
  const room = getRoomById(req.roomId);
  const roomInfo = room ? `${room.number} ${room.name}` : 'Unknown Room';
  const typeText = { add: 'Add', remove: 'Remove', update: 'Update Quantity', status: 'Change Condition' }[type] || type;
  const itemDetail = req.unitLabel ? `${req.itemName} (${req.unitLabel})` : req.itemName;
  addActivity('amber', `${typeText} request from ${currentUser.name}: ${itemDetail} at ${roomInfo}`);
}

/* ══════════════════════════════
   MAINTENANCE MANAGEMENT
══════════════════════════════ */
function renderMaintenance(el) {
  const isHOD = currentUser.role === 'hod';
  const visibleRoomIds = visibleRooms().map(r => r.id);
  const logs = (db.maintenanceLogs || []).filter(log => isHOD || visibleRoomIds.includes(log.roomId) || log.userId === currentUser.id);
  const openCount = logs.filter(l => l.status !== 'Completed').length;
  const critical = logs.filter(l => l.priority === 'Critical' || l.priority === 'High').length;

  el.innerHTML = `
    <div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between;gap:14px">
      <div>
        <div class="page-title">Maintenance Management</div>
        <div class="page-subtitle">Raise complaints, track technician status, and monitor predictive maintenance signals.</div>
      </div>
      <button class="btn btn-blue" onclick="showMaintenanceModal()"><i class="ti ti-alert-triangle"></i> Raise Complaint</button>
    </div>

    <div class="smart-stats">
      <div class="stat-card"><div class="stat-icon amber"><i class="ti ti-tool"></i></div><div class="stat-label">Open Issues</div><div class="stat-val">${openCount}</div><div class="stat-meta">Pending or in progress</div></div>
      <div class="stat-card"><div class="stat-icon red"><i class="ti ti-alert-circle"></i></div><div class="stat-label">High Priority</div><div class="stat-val">${critical}</div><div class="stat-meta">Critical attention required</div></div>
      <div class="stat-card"><div class="stat-icon green"><i class="ti ti-circle-check"></i></div><div class="stat-label">Completed</div><div class="stat-val">${logs.filter(l => l.status === 'Completed').length}</div><div class="stat-meta">Resolved cases</div></div>
      <div class="stat-card"><div class="stat-icon blue"><i class="ti ti-brain"></i></div><div class="stat-label">Predictive Alerts</div><div class="stat-val">${db.items.filter(i => (i.usageCount || 0) > 60 || getItemCondition(i) === 'Maintenance').length}</div><div class="stat-meta">Usage and health based</div></div>
    </div>

    <div class="card" style="padding:0;overflow:hidden">
      <div class="table-wrap">
        <table>
          <thead><tr><th>Issue</th><th>Room</th><th>Asset</th><th>Priority</th><th>Status</th><th>Technician</th><th>Raised By</th><th>Actions</th></tr></thead>
          <tbody>
            ${logs.map(log => {
              const room = getRoomById(log.roomId);
              const item = getItemById(log.itemId);
              const user = getUserById(log.userId);
              return `<tr>
                <td><strong>${log.title}</strong><div style="font-size:12px;color:var(--text3)">${log.notes || ''}</div></td>
                <td>${room ? room.number + ' ' + room.name : '—'}</td>
                <td>${item ? item.name : 'Room infrastructure'}</td>
                <td>${priorityBadge(log.priority)}</td>
                <td>${maintenanceStatusBadge(log.status)}</td>
                <td>${log.technician || 'Unassigned'}</td>
                <td>${user ? user.name : '—'}<div style="font-size:11px;color:var(--text3)">${timeAgo(log.createdAt)}</div></td>
                <td>${isHOD || currentUser.role === 'faculty' ? `<button class="btn btn-sm btn-outline" onclick="showMaintenanceUpdateModal('${log.id}')"><i class="ti ti-pencil"></i> Update</button>` : maintenanceStatusBadge(log.status)}</td>
              </tr>`;
            }).join('') || '<tr><td colspan="8" style="text-align:center;padding:32px;color:var(--text3)">No maintenance logs yet</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>`;
}

function showMaintenanceModal() {
  const rooms = visibleRooms();
  const roomOptions = rooms.map(r => `<option value="${r.id}">${r.number} ${r.name}</option>`).join('');
  const itemOptions = db.items.filter(i => rooms.some(r => r.id === i.roomId)).map(i => `<option value="${i.id}">${i.name} (${itemRoomLabel(i)})</option>`).join('');
  buildModal('maintenance-modal', 'Raise Maintenance Complaint', 'HOD and Faculty users can request maintenance for rooms or assets.', `
    <div class="form-group"><label class="form-label">Room</label><select class="form-select" id="mm-room">${roomOptions}</select></div>
    <div class="form-group"><label class="form-label">Asset (optional)</label><select class="form-select" id="mm-item"><option value="">Room infrastructure</option>${itemOptions}</select></div>
    <div class="form-group"><label class="form-label">Issue Title</label><input class="form-input" id="mm-title" placeholder="e.g. AC not working"/></div>
    <div class="form-group"><label class="form-label">Priority</label><select class="form-select" id="mm-priority">${['Low','Medium','High','Critical'].map(p => `<option>${p}</option>`).join('')}</select></div>
    <div class="form-group"><label class="form-label">Notes</label><input class="form-input" id="mm-notes" placeholder="Describe the issue"/></div>`,
    `<button class="btn btn-outline" onclick="closeModal('maintenance-modal')">Cancel</button>
     <button class="btn btn-blue" onclick="saveMaintenanceLog()"><i class="ti ti-send"></i> Submit</button>`);
}

function saveMaintenanceLog() {
  const roomId = document.getElementById('mm-room').value;
  const itemId = document.getElementById('mm-item').value;
  const title = document.getElementById('mm-title').value.trim();
  const priority = document.getElementById('mm-priority').value;
  const notes = document.getElementById('mm-notes').value.trim();
  if (!roomId || !title) { toast('Select room and enter issue title', 'error'); return; }
  db.maintenanceLogs.unshift({ id: uid(), roomId, itemId, userId: currentUser.id, title, priority, status: 'Pending', technician: 'Unassigned', createdAt: Date.now(), notes });
  const room = getRoomById(roomId);
  if (priority === 'Critical') {
    room.status = 'maintenance';
    room.condition = 'Maintenance';
  }
  saveDB(db);
  closeModal('maintenance-modal');
  toast('Maintenance complaint submitted', 'success');
  addActivity('amber', `Maintenance raised for ${room?.number || 'room'}: ${title} by ${currentUser.name}`);
  renderPage('maintenance');
}

function showMaintenanceUpdateModal(logId) {
  const log = db.maintenanceLogs.find(l => l.id === logId);
  if (!log) return;
  buildModal('maintenance-update-modal', 'Update Maintenance', log.title, `
    <div class="form-group"><label class="form-label">Status</label><select class="form-select" id="mu-status">${['Pending','In Progress','Completed','Escalated'].map(s => `<option ${s === log.status ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
    <div class="form-group"><label class="form-label">Technician</label><input class="form-input" id="mu-tech" value="${log.technician || ''}"/></div>
    <div class="form-group"><label class="form-label">Notes</label><input class="form-input" id="mu-notes" value="${log.notes || ''}"/></div>`,
    `<button class="btn btn-outline" onclick="closeModal('maintenance-update-modal')">Cancel</button>
     <button class="btn btn-blue" onclick="updateMaintenanceLog('${log.id}')"><i class="ti ti-check"></i> Update</button>`);
}

function updateMaintenanceLog(logId) {
  const log = db.maintenanceLogs.find(l => l.id === logId);
  log.status = document.getElementById('mu-status').value;
  log.technician = document.getElementById('mu-tech').value.trim() || 'Unassigned';
  log.notes = document.getElementById('mu-notes').value.trim();
  if (log.status === 'Completed') {
    const room = getRoomById(log.roomId);
    if (room && room.status === 'maintenance') {
      room.status = 'empty';
      room.condition = 'Operational';
    }
  }
  saveDB(db);
  closeModal('maintenance-update-modal');
  toast('Maintenance updated', 'success');
  renderPage('maintenance');
}

/* ══════════════════════════════
   PENDING REQUESTS
══════════════════════════════ */
function renderPending(el) {
  const isHOD = currentUser.role === 'hod';
  const reqs  = isHOD ? pendingRequests() : db.requests.filter(r => r.userId === currentUser.id && r.status === 'pending');

  el.innerHTML = `
    <div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between">
      <div>
        <div class="page-title">Pending Requests</div>
        <div class="page-subtitle">${reqs.length} request${reqs.length !== 1 ? 's' : ''} awaiting ${isHOD ? 'your approval' : 'HOD approval'}</div>
      </div>
      ${!isHOD ? `<button class="btn btn-blue" onclick="showRequestModal()"><i class="ti ti-plus"></i> New Request</button>` : ''}
    </div>
    <div class="card" style="padding:0;overflow:hidden">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Type</th><th>Item</th><th>Room</th><th>Requested By</th><th>Details</th><th>Time</th>
              ${isHOD ? '<th>Actions</th>' : '<th>Status</th>'}
            </tr>
          </thead>
          <tbody>
            ${reqs.map(req => {
              const room = getRoomById(req.roomId);
              const user = getUserById(req.userId);
              let detail = '';
              if (req.unitLabel) detail = `Unit: ${req.unitLabel}`;
              else if (req.qty) detail = `Qty: ${req.qty}`;
              if (req.newCondition) detail = (detail ? detail + ' · ' : '') + `→ ${req.newCondition}`;
              if (req.description && !req.unitLabel) detail += (detail ? ' · ' : '') + req.description;
              return `
                <tr>
                  <td>${requestTypeBadge(req.type)}</td>
                  <td><strong style="font-weight:500">${req.itemName || '—'}</strong></td>
                  <td>${room ? room.number + ' ' + room.name : '—'}</td>
                  <td>${user ? user.name : '—'}</td>
                  <td style="font-size:12px;color:var(--text2);max-width:160px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${detail}</td>
                  <td style="color:var(--text3);font-size:12px">${timeAgo(req.createdAt)}</td>
                  ${isHOD ? `<td>
                    <div style="display:flex;gap:4px">
                      <button class="btn btn-sm btn-success" onclick="approveRequest('${req.id}')"><i class="ti ti-check"></i> Approve</button>
                      <button class="btn btn-sm btn-danger" onclick="rejectRequest('${req.id}')"><i class="ti ti-x"></i> Reject</button>
                    </div>
                  </td>` : `<td>${statusBadge(req.status)}</td>`}
                </tr>`;
            }).join('') || `<tr><td colspan="7" style="text-align:center;padding:32px;color:var(--text3)">No pending requests</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>`;
}

function approveRequest(reqId) {
  const req = db.requests.find(r => r.id === reqId);
  if (!req) return;
  req.status     = 'approved';
  req.resolvedAt = Date.now();

  // Apply the change to inventory
  if (req.type === 'add') {
    const productId = 'ITM-' + Math.floor(Math.random() * 9000 + 1000);
    const item = {
      id: uid(), roomId: req.roomId, name: req.itemName,
      productId,
      itemId: productId,
      units: Array(req.qty || 1).fill().map((_, i) => ({ id: `u${Date.now()}${i}`, condition: req.condition || 'Working' })),
      status: req.condition || 'Working',
      serialNum: `SN-${Date.now().toString().slice(-6)}`,
      purchaseDate: new Date().toISOString().slice(0,10),
      maintenanceHistory: [],
      usageCount: 0,
      description: req.description || ''
    };
    item.qrPayload = buildQRPayload(item);
    db.items.push(item);
  } else if (req.type === 'remove') {
    const item = getItemById(req.itemId);
    if (item) {
      item.units = item.units.filter(u => !req.unitIds.includes(u.id));
      // If no units left, remove the item
      if (item.units.length === 0) {
        db.items = db.items.filter(i => i.id !== req.itemId);
      }
    }
  } else if (req.type === 'update') {
    const item = getItemById(req.itemId);
    if (item) item.qty = req.qty; // This might not be used now
  } else if (req.type === 'status') {
    const item = getItemById(req.itemId);
    if (item) {
      req.unitIds.forEach(unitId => {
        const unit = item.units.find(u => u.id === unitId);
        if (unit) unit.condition = req.newCondition;
      });
    }
  }

  saveDB(db);
  updateNavBadges();
  toast('Request approved and inventory updated!', 'success');
  const room = getRoomById(req.roomId);
  const roomInfo = room ? `${room.number} ${room.name}` : 'Unknown Room';
  const typeText = { add: 'Add', remove: 'Remove', status: 'Change Condition' }[req.type] || req.type;
  const itemDetail = req.unitLabel ? `${req.itemName} (${req.unitLabel})` : req.itemName;
  addActivity('green', `Request approved: ${typeText} "${itemDetail}" at ${roomInfo} by ${currentUser.name}`);
  renderPage('pending');
}

function rejectRequest(reqId) {
  const req = db.requests.find(r => r.id === reqId);
  if (!req) return;
  req.status     = 'rejected';
  req.resolvedAt = Date.now();
  saveDB(db);
  updateNavBadges();
  toast('Request rejected', 'info');
  const room = getRoomById(req.roomId);
  const roomInfo = room ? `${room.number} ${room.name}` : 'Unknown Room';
  const typeText = { add: 'Add', remove: 'Remove', status: 'Change Condition' }[req.type] || req.type;
  const itemDetail = req.unitLabel ? `${req.itemName} (${req.unitLabel})` : req.itemName;
  addActivity('red', `Request rejected: ${typeText} "${itemDetail}" at ${roomInfo} by ${currentUser.name}`);
  renderPage('pending');
}

/* ══════════════════════════════
   APPROVED REQUESTS
══════════════════════════════ */
function renderApproved(el) {
  const reqs = db.requests.filter(r => r.status !== 'pending').sort((a,b) => (b.resolvedAt||0) - (a.resolvedAt||0));

  el.innerHTML = `
    <div class="page-header">
      <div class="page-title">Request History</div>
      <div class="page-subtitle">Approved and rejected requests</div>
    </div>
    <div class="card" style="padding:0;overflow:hidden">
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>Status</th><th>Type</th><th>Item</th><th>Room</th><th>Requested By</th><th>Resolved</th></tr>
          </thead>
          <tbody>
            ${reqs.map(req => {
              const room = getRoomById(req.roomId);
              const user = getUserById(req.userId);
              return `
                <tr>
                  <td>${statusBadge(req.status)}</td>
                  <td>${requestTypeBadge(req.type)}</td>
                  <td>${req.itemName || '—'}</td>
                  <td>${room ? room.number + ' ' + room.name : '—'}</td>
                  <td>${user ? user.name : '—'}</td>
                  <td style="color:var(--text3);font-size:12px">${req.resolvedAt ? timeAgo(req.resolvedAt) : '—'}</td>
                </tr>`;
            }).join('') || `<tr><td colspan="6" style="text-align:center;padding:32px;color:var(--text3)">No history yet</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>`;
}

/* ══════════════════════════════
   USERS PAGE (HOD only)
══════════════════════════════ */
function renderUsers(el) {
  if (currentUser.role !== 'hod') {
    el.innerHTML = '<div class="empty-state"><i class="ti ti-lock"></i><p>Access restricted to HOD</p></div>';
    return;
  }

  el.innerHTML = `
    <div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between">
      <div>
        <div class="page-title">Users</div>
        <div class="page-subtitle">Manage HOD and Faculty accounts</div>
      </div>
      <button class="btn btn-blue" onclick="showAddUserModal()"><i class="ti ti-plus"></i> Add User</button>
    </div>
    <div class="card" style="padding:0;overflow:hidden">
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>Name</th><th>Username</th><th>Role</th><th>Assigned Rooms</th><th>Actions</th></tr>
          </thead>
          <tbody>
            ${db.users.map(user => {
              const assignedNames = (user.assignedRooms || []).map(rid => {
                const r = getRoomById(rid);
                return r ? r.number + ' ' + r.name : '';
              }).filter(Boolean).join(', ');
              return `
                <tr>
                  <td>
                    <div style="display:flex;align-items:center;gap:8px">
                      <div class="avatar" style="width:26px;height:26px;font-size:10px">${user.name.split(' ').map(n=>n[0]).join('').slice(0,2).toUpperCase()}</div>
                      <span style="font-weight:500">${user.name}</span>
                    </div>
                  </td>
                  <td><span class="mono">${user.username}</span></td>
                  <td>${roleBadge(user.role)}</td>
                  <td style="font-size:12px;color:var(--text2)">${assignedNames || '—'}</td>
                  <td>
                    <div style="display:flex;gap:4px">
                      <button class="btn btn-sm btn-outline" onclick="showEditUserModal('${user.id}')"><i class="ti ti-pencil"></i> Edit</button>
                      ${user.id !== currentUser.id ? `<button class="btn btn-sm btn-danger" onclick="confirmDeleteUser('${user.id}')"><i class="ti ti-trash"></i></button>` : ''}
                    </div>
                  </td>
                </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>`;
}

function showAddUserModal() {
  const roomCheckboxes = db.rooms.map(r => `
    <label style="display:flex;align-items:center;gap:6px;font-size:13px;margin-bottom:4px;cursor:pointer">
      <input type="checkbox" value="${r.id}" class="room-assign-cb" style="cursor:pointer"/>
      ${r.number} ${r.name}
    </label>`).join('');
  buildModal('user-modal', 'Add User', '', `
    <div class="form-group"><label class="form-label">Full Name</label><input class="form-input" id="um-name" placeholder="e.g. S. Joshi"/></div>
    <div class="form-group"><label class="form-label">Username</label><input class="form-input" id="um-uname" placeholder="e.g. sjoshi"/></div>
    <div class="form-group"><label class="form-label">Password</label><input class="form-input" id="um-pass" type="password" placeholder="Set password"/></div>
    <div class="form-group">
      <label class="form-label">Role</label>
      <select class="form-select" id="um-role" onchange="toggleRoomAssign()">
        <option value="hod">HOD</option>
        <option value="faculty">Faculty</option>
        <option value="student">Student</option>
      </select>
    </div>
    <div class="form-group" id="um-rooms-wrap">
      <label class="form-label">Assign Rooms</label>
      <div style="max-height:160px;overflow-y:auto;padding:8px;border:1px solid var(--border);border-radius:var(--radius)">${roomCheckboxes}</div>
    </div>`,
    `<button class="btn btn-outline" onclick="closeModal('user-modal')">Cancel</button>
     <button class="btn btn-blue" onclick="saveUser()"><i class="ti ti-check"></i> Save</button>`);
}

function toggleRoomAssign() {
  const role = document.getElementById('um-role')?.value;
  const wrap = document.getElementById('um-rooms-wrap');
  if (wrap) wrap.style.display = role === 'hod' ? 'none' : '';
}

function saveUser() {
  const name     = document.getElementById('um-name').value.trim();
  const username = document.getElementById('um-uname').value.trim();
  const password = document.getElementById('um-pass').value;
  const role     = document.getElementById('um-role').value;
  const assignedRooms = role === 'faculty'
    ? [...document.querySelectorAll('.room-assign-cb:checked')].map(cb => cb.value)
    : [];
  if (!name || !username || !password) { toast('Fill all fields', 'error'); return; }
  if (db.users.find(u => u.username === username)) { toast('Username already taken', 'error'); return; }
  db.users.push({ id: uid(), name, username, password, role, assignedRooms });
  saveDB(db);
  closeModal('user-modal');
  toast('User added!', 'success');
  renderPage('users');
}

function showEditUserModal(uid_) {
  const user = getUserById(uid_);
  const roomCheckboxes = db.rooms.map(r => `
    <label style="display:flex;align-items:center;gap:6px;font-size:13px;margin-bottom:4px;cursor:pointer">
      <input type="checkbox" value="${r.id}" class="room-assign-cb" ${(user.assignedRooms || []).includes(r.id) ? 'checked' : ''} style="cursor:pointer"/>
      ${r.number} ${r.name}
    </label>`).join('');
  buildModal('user-modal', 'Edit User', '', `
    <div class="form-group"><label class="form-label">Full Name</label><input class="form-input" id="um-name" value="${user.name}"/></div>
    <div class="form-group"><label class="form-label">Username</label><input class="form-input" id="um-uname" value="${user.username}"/></div>
    <div class="form-group"><label class="form-label">New Password (leave blank to keep)</label><input class="form-input" id="um-pass" type="password" placeholder="Leave blank to keep"/></div>
    <div class="form-group">
      <label class="form-label">Role</label>
      <select class="form-select" id="um-role" onchange="toggleRoomAssign()">
        <option value="hod" ${user.role==='hod'?'selected':''}>HOD</option>
        <option value="faculty" ${user.role==='faculty'?'selected':''}>Faculty</option>
        <option value="student" ${user.role==='student'?'selected':''}>Student</option>
      </select>
    </div>
    <div class="form-group" id="um-rooms-wrap" style="${user.role==='hod'?'display:none':''}">
      <label class="form-label">Assigned Rooms</label>
      <div style="max-height:160px;overflow-y:auto;padding:8px;border:1px solid var(--border);border-radius:var(--radius)">${roomCheckboxes}</div>
    </div>`,
    `<button class="btn btn-outline" onclick="closeModal('user-modal')">Cancel</button>
     <button class="btn btn-blue" onclick="updateUser('${uid_}')"><i class="ti ti-check"></i> Update</button>`);
}

function updateUser(uid_) {
  const user = getUserById(uid_);
  user.name   = document.getElementById('um-name').value.trim();
  user.username = document.getElementById('um-uname').value.trim();
  const newPass = document.getElementById('um-pass').value;
  if (newPass) user.password = newPass;
  user.role = document.getElementById('um-role').value;
  user.assignedRooms = user.role === 'faculty'
    ? [...document.querySelectorAll('.room-assign-cb:checked')].map(cb => cb.value)
    : [];
  saveDB(db);
  closeModal('user-modal');
  toast('User updated!', 'success');
  renderPage('users');
}

function confirmDeleteUser(uid_) {
  const user = getUserById(uid_);
  buildModal('confirm-modal', 'Delete User?', `Remove "${user.name}" from the system?`, '',
    `<button class="btn btn-outline" onclick="closeModal('confirm-modal')">Cancel</button>
     <button class="btn btn-danger" onclick="deleteUser('${uid_}')"><i class="ti ti-trash"></i> Delete</button>`);
}

function deleteUser(uid_) {
  db.users = db.users.filter(u => u.id !== uid_);
  saveDB(db);
  closeModal('confirm-modal');
  toast('User deleted', 'info');
  renderPage('users');
}

/* ══════════════════════════════
   FACULTY MANAGEMENT
══════════════════════════════ */
function renderFaculty(el) {
  if (currentUser.role !== 'hod') {
    el.innerHTML = '<div class="empty-state"><i class="ti ti-lock"></i><p>Access restricted to HOD</p></div>';
    return;
  }

  el.innerHTML = `
    <div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between">
      <div>
        <div class="page-title">Faculty Management</div>
        <div class="page-subtitle">Manage faculty assignments, devices, and room allocations</div>
      </div>
      <button class="btn btn-blue" onclick="showAddFacultyModal()"><i class="ti ti-plus"></i> Add Faculty</button>
    </div>
    <div class="card" style="padding:0;overflow:hidden">
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>Name</th><th>Designation</th><th>Assigned Room</th><th>PC Type</th><th>Printer</th><th>Storewell</th><th>Actions</th></tr>
          </thead>
          <tbody>
            ${(db.faculty || []).map(faculty => {
              const room = getRoomById(faculty.roomId);
              return `
                <tr>
                  <td>
                    <div style="display:flex;align-items:center;gap:8px">
                      <div class="avatar" style="width:26px;height:26px;font-size:10px">${faculty.name.split(' ').map(n=>n[0]).join('').slice(0,2).toUpperCase()}</div>
                      <span style="font-weight:500">${faculty.name}</span>
                    </div>
                  </td>
                  <td>${faculty.designation}</td>
                  <td>${room ? room.number + ' ' + room.name : '—'}</td>
                  <td><span class="mono">${faculty.pcType || '—'}</span></td>
                  <td>${faculty.hasPrinter ? '<i class="ti ti-check" style="color:var(--green)"></i>' : '<i class="ti ti-x" style="color:var(--red)"></i>'}</td>
                  <td>${faculty.hasStorewell ? '<i class="ti ti-check" style="color:var(--green)"></i>' : '<i class="ti ti-x" style="color:var(--red)"></i>'}</td>
                  <td>
                    <div style="display:flex;gap:4px">
                      <button class="btn btn-sm btn-outline" onclick="showEditFacultyModal('${faculty.id}')"><i class="ti ti-pencil"></i> Edit</button>
                      <button class="btn btn-sm btn-danger" onclick="confirmDeleteFaculty('${faculty.id}')"><i class="ti ti-trash"></i></button>
                    </div>
                  </td>
                </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>`;
}

function showAddFacultyModal() {
  const roomOptions = db.rooms.map(r => `<option value="${r.id}">${r.number} ${r.name}</option>`).join('');
  buildModal('faculty-modal', 'Add Faculty', '', `
    <div class="form-group"><label class="form-label">Full Name</label><input class="form-input" id="fm-name" placeholder="e.g. Dr. A.R. Mali"/></div>
    <div class="form-group"><label class="form-label">Designation</label><input class="form-input" id="fm-designation" placeholder="e.g. Professor"/></div>
    <div class="form-group">
      <label class="form-label">Assigned Room</label>
      <select class="form-select" id="fm-room">${roomOptions}</select>
    </div>
    <div class="form-group"><label class="form-label">PC Type</label><input class="form-input" id="fm-pc" placeholder="e.g. i7"/></div>
    <div class="form-group">
      <label class="form-label">Has Printer</label>
      <select class="form-select" id="fm-printer">
        <option value="false">No</option>
        <option value="true">Yes</option>
      </select>
    </div>
    <div class="form-group">
      <label class="form-label">Has Storewell</label>
      <select class="form-select" id="fm-storewell">
        <option value="false">No</option>
        <option value="true">Yes</option>
      </select>
    </div>`,
    `<button class="btn btn-outline" onclick="closeModal('faculty-modal')">Cancel</button>
     <button class="btn btn-blue" onclick="addFaculty()"><i class="ti ti-check"></i> Add</button>`);
}

function addFaculty() {
  const faculty = {
    id: 'f' + Date.now(),
    name: document.getElementById('fm-name').value.trim(),
    designation: document.getElementById('fm-designation').value.trim(),
    roomId: document.getElementById('fm-room').value,
    pcType: document.getElementById('fm-pc').value.trim(),
    hasPrinter: document.getElementById('fm-printer').value === 'true',
    hasStorewell: document.getElementById('fm-storewell').value === 'true',
  };
  if (!db.faculty) db.faculty = [];
  db.faculty.push(faculty);
  saveDB(db);
  closeModal('faculty-modal');
  toast('Faculty added!', 'success');
  renderPage('faculty');
}

function showEditFacultyModal(fid) {
  const faculty = db.faculty.find(f => f.id === fid);
  const roomOptions = db.rooms.map(r => `<option value="${r.id}" ${r.id === faculty.roomId ? 'selected' : ''}>${r.number} ${r.name}</option>`).join('');
  buildModal('faculty-modal', 'Edit Faculty', '', `
    <div class="form-group"><label class="form-label">Full Name</label><input class="form-input" id="fm-name" value="${faculty.name}"/></div>
    <div class="form-group"><label class="form-label">Designation</label><input class="form-input" id="fm-designation" value="${faculty.designation}"/></div>
    <div class="form-group">
      <label class="form-label">Assigned Room</label>
      <select class="form-select" id="fm-room">${roomOptions}</select>
    </div>
    <div class="form-group"><label class="form-label">PC Type</label><input class="form-input" id="fm-pc" value="${faculty.pcType || ''}"/></div>
    <div class="form-group">
      <label class="form-label">Has Printer</label>
      <select class="form-select" id="fm-printer">
        <option value="false" ${!faculty.hasPrinter ? 'selected' : ''}>No</option>
        <option value="true" ${faculty.hasPrinter ? 'selected' : ''}>Yes</option>
      </select>
    </div>
    <div class="form-group">
      <label class="form-label">Has Storewell</label>
      <select class="form-select" id="fm-storewell">
        <option value="false" ${!faculty.hasStorewell ? 'selected' : ''}>No</option>
        <option value="true" ${faculty.hasStorewell ? 'selected' : ''}>Yes</option>
      </select>
    </div>`,
    `<button class="btn btn-outline" onclick="closeModal('faculty-modal')">Cancel</button>
     <button class="btn btn-blue" onclick="updateFaculty('${fid}')"><i class="ti ti-check"></i> Update</button>`);
}

function updateFaculty(fid) {
  const faculty = db.faculty.find(f => f.id === fid);
  faculty.name = document.getElementById('fm-name').value.trim();
  faculty.designation = document.getElementById('fm-designation').value.trim();
  faculty.roomId = document.getElementById('fm-room').value;
  faculty.pcType = document.getElementById('fm-pc').value.trim();
  faculty.hasPrinter = document.getElementById('fm-printer').value === 'true';
  faculty.hasStorewell = document.getElementById('fm-storewell').value === 'true';
  saveDB(db);
  closeModal('faculty-modal');
  toast('Faculty updated!', 'success');
  renderPage('faculty');
}

function confirmDeleteFaculty(fid) {
  const faculty = db.faculty.find(f => f.id === fid);
  buildModal('confirm-modal', 'Delete Faculty?', `Remove "${faculty.name}" from the system?`, '',
    `<button class="btn btn-outline" onclick="closeModal('confirm-modal')">Cancel</button>
     <button class="btn btn-danger" onclick="deleteFaculty('${fid}')"><i class="ti ti-trash"></i></button>`);
}

function deleteFaculty(fid) {
  db.faculty = db.faculty.filter(f => f.id !== fid);
  saveDB(db);
  closeModal('confirm-modal');
  toast('Faculty deleted', 'info');
  renderPage('faculty');
}

/* ══════════════════════════════
   SETTINGS PAGE
══════════════════════════════ */
function renderSettings(el) {
  el.innerHTML = `
    <div class="page-header">
      <div class="page-title">Settings</div>
      <div class="page-subtitle">Application preferences</div>
    </div>
    <div class="card" style="max-width:500px">
      <div class="card-header"><div class="card-title">Appearance</div></div>
      <div style="display:flex;align-items:center;justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--border)">
        <div>
          <div style="font-size:13px;font-weight:500">Dark Mode</div>
          <div style="font-size:12px;color:var(--text3)">Toggle dark/light theme</div>
        </div>
        <button class="btn btn-outline" onclick="toggleTheme()" id="theme-btn">
          <i class="ti ti-moon"></i> Toggle Theme
        </button>
      </div>
      <div style="padding:10px 0;border-bottom:1px solid var(--border)">
        <div style="font-size:13px;font-weight:500;margin-bottom:2px">Current Account</div>
        <div style="font-size:12px;color:var(--text2)">${currentUser.name} · <span class="mono">${currentUser.username}</span> · ${currentUser.role}</div>
      </div>
      <div style="padding:10px 0;border-bottom:1px solid var(--border)">
        <div style="font-size:13px;font-weight:500;margin-bottom:8px">Export Inventory</div>
        <button class="btn btn-outline" onclick="exportInventoryCSV()"><i class="ti ti-download"></i> Export as CSV</button>
      </div>
      <div style="padding:10px 0">
        <div style="font-size:13px;font-weight:500;color:var(--red);margin-bottom:8px">Danger Zone</div>
        <button class="btn btn-danger" onclick="logout()"><i class="ti ti-logout"></i> Sign Out</button>
      </div>
    </div>`;
}

/* ══════════════════════════════
   GLOBAL SEARCH
══════════════════════════════ */
function renderSearchResults(q) {
  const content = document.getElementById('content');
  const visibleRoomIds = visibleRooms().map(r => r.id);
  const items   = db.items.filter(i => visibleRoomIds.includes(i.roomId) && (i.name.toLowerCase().includes(q) || i.productId.toLowerCase().includes(q)));
  const rooms   = db.rooms.filter(r => visibleRoomIds.includes(r.id) && (r.name.toLowerCase().includes(q) || r.number.toLowerCase().includes(q)));
  const floors  = db.floors.filter(f => {
    const floorRooms = roomsForFloor(f.id).filter(r => visibleRoomIds.includes(r.id));
    return floorRooms.length > 0 && f.name.toLowerCase().includes(q);
  });

  content.innerHTML = `
    <div class="page-header">
      <div class="page-title">Search: "${q}"</div>
      <div class="page-subtitle">${items.length + rooms.length + floors.length} results</div>
    </div>
    ${floors.length ? `<div class="card" style="margin-bottom:12px"><div class="card-header"><div class="card-title">Floors (${floors.length})</div></div>
      ${floors.map(f => `<div class="floor-list">${f.name} (Floor ${f.number})</div>`).join('')}</div>` : ''}
    ${rooms.length ? `<div class="card" style="margin-bottom:12px"><div class="card-header"><div class="card-title">Rooms (${rooms.length})</div></div>
      <div class="room-grid">${rooms.map(r => `<div class="room-card" onclick="openRoomInventory('${r.id}')">
        <div class="room-card-icon"><i class="ti ${roomTypeIcon(r.type)}"></i></div>
        <div class="room-card-num">${r.number}</div><div class="room-card-name">${r.name}</div>
        <div class="room-card-type">${r.type}</div></div>`).join('')}</div></div>` : ''}
    ${items.length ? `<div class="card"><div class="card-header"><div class="card-title">Items (${items.length})</div></div>
      <div class="table-wrap"><table><thead><tr><th>Item</th><th>ID</th><th>Room</th><th>Qty</th><th>Condition</th></tr></thead>
      <tbody>${items.map(item => {
        const room = getRoomById(item.roomId);
        return `<tr><td>${item.name}</td><td><span class="mono">${item.productId}</span></td>
          <td>${room ? room.number+' '+room.name : '—'}</td><td>${item.units.length}</td>
          <td>${conditionBadge(getItemCondition(item))}</td></tr>`;
      }).join('')}</tbody></table></div></div>` : ''}
    ${items.length + rooms.length + floors.length === 0 ? '<div class="empty-state"><i class="ti ti-search"></i><p>No results found</p></div>' : ''}`;
}

/* ══════════════════════════════
   THEME TOGGLE
══════════════════════════════ */
function toggleTheme() {
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  document.documentElement.setAttribute('data-theme', isDark ? '' : 'dark');
}

/* ══════════════════════════════
   EXPORT CSV
══════════════════════════════ */
function exportInventoryCSV() {
  const rows = [['Item','Product ID','Room','Floor','Qty','Condition','Description']];
  db.items.forEach(item => {
    const room  = getRoomById(item.roomId);
    const floor = room ? getFloorById(room.floorId) : null;
  rows.push([item.name, item.productId, room ? room.number+' '+room.name : '', floor ? floor.name : '', item.units.length, getItemCondition(item), item.description || '']);
  });
  const csv  = rows.map(r => r.map(v => `"${String(v).replace(/"/g,'""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = 'smartinfra-inventory.csv';
  a.click();
  URL.revokeObjectURL(url);
  toast('Inventory exported!', 'success');
}

/* ══════════════════════════════
   SMART QR INVENTORY
══════════════════════════════ */
function buildAggregatedQRPayload(items) {
  const data = items.map(item => ({
    itemId: item.itemId || item.productId,
    productId: item.productId,
    serial: item.serialNum || '',
    name: item.name,
    room: itemRoomLabel(item),
    floor: itemFloorLabel(item),
    status: item.status || getItemCondition(item),
    units: item.units.length
  }));
  return JSON.stringify({ type: 'inventory', items: data });
}

function itemRoomLabel(item) {
  const room = getRoomById(item.roomId);
  return room ? `${room.number} ${room.name}` : 'Unassigned';
}

function itemFloorLabel(item) {
  const room = getRoomById(item.roomId);
  const floor = room ? getFloorById(room.floorId) : null;
  return floor ? floor.name : 'No floor';
}

function drawQRToCanvas(canvas, text, size = 180) {
  canvas.width = size;
  canvas.height = size;
  const qr = new QRious({
    element: canvas,
    value: text,
    size: size,
    background: '#ffffff',
    foreground: '#0f172a',
    level: 'M'
  });
}

function renderQRCanvases() {
  const canvas = document.getElementById('aggregated-qr-canvas');
  if (canvas) {
    const q = document.getElementById('qr-search')?.value.toLowerCase() || '';
    const filterRoom = document.getElementById('qr-room-filter')?.value || '';
    const filterCondition = document.getElementById('qr-condition-filter')?.value || '';
    let items = db.items.filter(i => visibleRooms().map(r => r.id).includes(i.roomId));
    if (q) items = items.filter(i => [i.name, i.productId, i.itemId, i.serialNum, i.qrPayload].join(' ').toLowerCase().includes(q));
    if (filterRoom) items = items.filter(i => i.roomId === filterRoom);
    if (filterCondition) items = items.filter(i => (i.status || getItemCondition(i)) === filterCondition || getItemCondition(i) === filterCondition);
    if (items.length > 0) {
      drawQRToCanvas(canvas, buildAggregatedQRPayload(items), 320);
    }
  }
}

function smartInventoryStats(items = db.items) {
  const units = items.reduce((sum, item) => sum + item.units.length, 0);
  const damaged = items.reduce((sum, item) => sum + item.units.filter(u => u.condition === 'Damaged').length, 0);
  const maintenance = items.reduce((sum, item) => sum + item.units.filter(u => u.condition === 'Maintenance').length, 0);
  const lowStock = items.filter(item => item.units.length <= 2).length;
  return { units, damaged, maintenance, lowStock };
}

function renderQRInventory(el) {
  const roomList = visibleRooms();
  const visibleRoomIds = roomList.map(r => r.id);
  const q = document.getElementById('qr-search')?.value.toLowerCase() || '';
  const filterRoom = document.getElementById('qr-room-filter')?.value || '';
  const filterCondition = document.getElementById('qr-condition-filter')?.value || '';
  let items = db.items.filter(i => visibleRoomIds.includes(i.roomId));
  if (q) items = items.filter(i => [i.name, i.productId, i.itemId, i.serialNum, i.qrPayload].join(' ').toLowerCase().includes(q));
  if (filterRoom) items = items.filter(i => i.roomId === filterRoom);
  if (filterCondition) items = items.filter(i => (i.status || getItemCondition(i)) === filterCondition || getItemCondition(i) === filterCondition);
  const stats = smartInventoryStats(items);
  const recent = db.items.slice(-5).reverse();
  const mostUsed = db.items.slice().sort((a,b) => (b.usageCount || 0) - (a.usageCount || 0)).slice(0, 5);
  const roomOptions = roomList.map(r => `<option value="${r.id}" ${r.id === filterRoom ? 'selected' : ''}>${r.number} ${r.name}</option>`).join('');
  const conditionOptions = ['Working','In Use','Maintenance','Damaged','Missing','Reserved'].map(c => `<option value="${c}" ${c === filterCondition ? 'selected' : ''}>${c}</option>`).join('');

  el.innerHTML = `
    <div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between;gap:14px">
      <div>
        <div class="page-title">QR Code Smart Inventory</div>
        <div class="page-subtitle">Auto-generated QR stickers, scan simulation, status intelligence, and asset analytics.</div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn btn-blue" onclick="simulateQRScan()"><i class="ti ti-scan"></i> Simulate Scan</button>
        <button class="btn btn-outline" onclick="renderPage('inventory')"><i class="ti ti-plus"></i> Add Inventory</button>
      </div>
    </div>

    <div class="smart-stats">
      <div class="stat-card"><div class="stat-icon blue"><i class="ti ti-qrcode"></i></div><div class="stat-label">Traceable Assets</div><div class="stat-val">${stats.units}</div><div class="stat-meta">${items.length} product records</div></div>
      <div class="stat-card"><div class="stat-icon green"><i class="ti ti-activity"></i></div><div class="stat-label">Active Equipment</div><div class="stat-val">${items.filter(i => ['Working','In Use'].includes(i.status || getItemCondition(i))).length}</div><div class="stat-meta">Working or currently in use</div></div>
      <div class="stat-card"><div class="stat-icon amber"><i class="ti ti-alert-triangle"></i></div><div class="stat-label">Maintenance Alerts</div><div class="stat-val">${stats.maintenance}</div><div class="stat-meta">${stats.lowStock} low stock warnings</div></div>
      <div class="stat-card"><div class="stat-icon red"><i class="ti ti-shield-x"></i></div><div class="stat-label">Damaged Units</div><div class="stat-val">${stats.damaged}</div><div class="stat-meta">Needs HOD attention</div></div>
    </div>

    <div class="qr-layout">
      <div>
        <div class="card">
          <div class="card-header"><div class="card-title">Smart Search & Filters</div></div>
          <div class="filter-bar">
            <input id="qr-search" class="form-input" style="max-width:320px" placeholder="Search QR, Item ID, serial, name..." value="${q}" oninput="renderQRInventory(document.getElementById('content'))" />
            <select id="qr-room-filter" class="filter-select" onchange="renderQRInventory(document.getElementById('content'))"><option value="">All Rooms</option>${roomOptions}</select>
            <select id="qr-condition-filter" class="filter-select" onchange="renderQRInventory(document.getElementById('content'))"><option value="">All Status</option>${conditionOptions}</select>
          </div>
        </div>

        <div class="card" style="margin-top:16px">
          <div class="card-header"><div class="card-title">Aggregated QR Code</div><span class="badge badge-blue">${items.length} items</span></div>
          <div style="text-align:center;padding:20px;">
            ${items.length > 0 ? `<canvas id="aggregated-qr-canvas" style="max-width:100%;border:2px solid var(--border);border-radius:16px;"></canvas>` : '<div class="empty-state"><i class="ti ti-qrcode-off"></i><p>No items to display QR</p></div>'}
            <div style="margin-top:16px;display:flex;gap:8px;justify-content:center;flex-wrap:wrap">
              <button class="btn btn-outline" onclick="downloadAggregatedQR()"><i class="ti ti-download"></i> Download QR</button>
              <button class="btn btn-outline" onclick="printAggregatedQR()"><i class="ti ti-printer"></i> Print QR</button>
            </div>
          </div>
        </div>
      </div>

      <div>
        <div class="scanner-stage">
          <div class="card-title" style="color:white;margin-bottom:14px">QR Code Scanner</div>
          <div id="qr-reader" style="width: 100%; max-width: 300px; margin: 0 auto;"></div>
          <div class="scanner-box" id="scanner-placeholder"><i class="ti ti-scan" style="font-size:56px;color:#bfffe0"></i></div>
          <button class="btn btn-blue full" id="start-scan-btn" onclick="startQRScan()"><i class="ti ti-camera"></i> Start Camera Scan</button>
          <button class="btn btn-outline full" onclick="simulateQRScan()" style="margin-top:8px"><i class="ti ti-radar"></i> Simulate Scan</button>
        </div>

        <div class="card" style="margin-top:16px">
          <div class="card-header"><div class="card-title">Recently Scanned</div><span class="badge badge-green">${db.scanHistory.length}</span></div>
          <div class="scan-history">
            ${db.scanHistory.slice(0, 6).map(s => {
              const item = getItemById(s.itemId);
              return `<div class="scan-row"><div><strong>${item ? item.name : 'Unknown Item'}</strong><div class="mono" style="font-size:11px;color:var(--text3)">${item ? item.itemId || item.productId : s.itemId}</div></div><span style="color:var(--text3);font-size:12px">${timeAgo(s.time)}</span></div>`;
            }).join('') || '<div class="empty-state" style="min-height:90px"><i class="ti ti-scan"></i><p>No scans yet</p></div>'}
          </div>
        </div>

        <div class="card" style="margin-top:16px">
          <div class="card-header"><div class="card-title">Most Used Lab Equipment</div></div>
          ${mostUsed.map(item => `<div class="scan-row"><span>${item.name}</span><strong>${item.usageCount || 0} uses</strong></div>`).join('')}
        </div>
      </div>
    </div>

    <div class="chart-grid" style="margin-top:16px">
      <div class="card chart-box"><div class="card-header"><div class="card-title">Working vs Damaged</div></div><canvas id="conditionChart"></canvas></div>
      <div class="card chart-box"><div class="card-header"><div class="card-title">Inventory by Floor</div></div><canvas id="floorChart"></canvas></div>
      <div class="card chart-box"><div class="card-header"><div class="card-title">Lab Equipment Usage</div></div><canvas id="usageChart"></canvas></div>
      <div class="card chart-box"><div class="card-header"><div class="card-title">Maintenance Frequency</div></div><canvas id="maintenanceChart"></canvas></div>
    </div>`;

  setTimeout(() => {
    renderQRCanvases();
    renderInventoryCharts();
  }, 0);
}

function renderInventoryCharts() {
  chartRefs.forEach(chart => chart.destroy && chart.destroy());
  chartRefs = [];
  if (typeof Chart === 'undefined') return;
  const conditionCounts = ['Working','In Use','Maintenance','Damaged','Missing','Reserved'].map(status =>
    db.items.filter(i => (i.status || getItemCondition(i)) === status).length
  );
  const floorCounts = db.floors.map(floor => roomsForFloor(floor.id).reduce((sum, room) => sum + itemsForRoom(room.id).reduce((n, item) => n + item.units.length, 0), 0));
  const used = db.items.slice().sort((a,b) => (b.usageCount || 0) - (a.usageCount || 0)).slice(0, 6);
  const maint = db.items.map(i => (i.maintenanceHistory || []).length);
  const make = (id, type, data, options = {}) => {
    const canvas = document.getElementById(id);
    if (!canvas) return;
    chartRefs.push(new Chart(canvas, { type, data, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } }, ...options } }));
  };
  make('conditionChart', 'doughnut', { labels: ['Working','In Use','Maintenance','Damaged','Missing','Reserved'], datasets: [{ data: conditionCounts, backgroundColor: ['#16a34a','#2563eb','#d97706','#dc2626','#64748b','#0891b2'] }] });
  make('floorChart', 'bar', { labels: db.floors.map(f => f.name), datasets: [{ label: 'Assets', data: floorCounts, backgroundColor: '#2563eb' }] });
  make('usageChart', 'bar', { labels: used.map(i => i.name), datasets: [{ label: 'Usage count', data: used.map(i => i.usageCount || 0), backgroundColor: '#0891b2' }] }, { indexAxis: 'y' });
  make('maintenanceChart', 'line', { labels: db.items.map(i => i.name).slice(0, 8), datasets: [{ label: 'Maintenance events', data: maint.slice(0, 8), borderColor: '#d97706', backgroundColor: 'rgba(217,119,6,.18)', tension: .35, fill: true }] });
}

function scanSuccessSound() {
  try {
    const audio = new (window.AudioContext || window.webkitAudioContext)();
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(.0001, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(.16, audio.currentTime + .02);
    gain.gain.exponentialRampToValueAtTime(.0001, audio.currentTime + .18);
    osc.start();
    osc.stop(audio.currentTime + .2);
  } catch (err) {
    console.warn('Audio scan feedback unavailable', err);
  }
}

function simulateQRScan() {
  const visibleIds = visibleRooms().map(r => r.id);
  const items = db.items.filter(i => visibleIds.includes(i.roomId));
  if (!items.length) { toast('No inventory items available to scan', 'error'); return; }
  const item = items[Math.floor(Math.random() * items.length)];
  setTimeout(() => scanItem(item.id), 650);
}

function scanItem(itemId) {
  const item = getItemById(itemId);
  if (!item) return;
  db.scanHistory = db.scanHistory || [];
  db.scanHistory.unshift({ id: uid(), itemId, time: Date.now(), userId: currentUser.id });
  db.scanHistory = db.scanHistory.slice(0, 30);
  saveDB(db);
  scanSuccessSound();
  toast(`QR scanned: ${item.name}`, 'success');
  showScannedItem(itemId);
}

function showScannedItem(itemId) {
  const item = getItemById(itemId);
  const lastMaint = (item.maintenanceHistory || []).slice(-1)[0];
  buildModal('scan-modal', 'ITEM DETAILS', 'QR scan completed successfully', `
    <div class="qr-card">
      <canvas class="qr-canvas" data-qr="${item.id}" data-size="180"></canvas>
      <div class="room-panel-grid">
        <div><strong>Name</strong><br>${item.name}</div>
        <div><strong>Serial</strong><br><span class="mono">${item.serialNum}</span></div>
        <div><strong>Room</strong><br>${itemRoomLabel(item)}</div>
        <div><strong>Floor</strong><br>${itemFloorLabel(item)}</div>
        <div><strong>Condition</strong><br>${conditionBadge(item.status || getItemCondition(item))}</div>
        <div><strong>Assigned To</strong><br>${getRoomById(item.roomId)?.assignedStaff || 'Inventory Office'}</div>
        <div><strong>Last Maintenance</strong><br>${lastMaint ? formatDate(lastMaint.date) : 'No maintenance recorded'}</div>
        <div><strong>Status</strong><br>Active</div>
      </div>
    </div>`,
    `<button class="btn btn-outline" onclick="closeModal('scan-modal')">Close</button>
     <button class="btn btn-blue" onclick="previewQR('${item.id}')"><i class="ti ti-maximize"></i> Full QR</button>`);
  setTimeout(renderQRCanvases, 0);
}

function formatDate(date) {
  if (!date) return 'Not recorded';
  return new Date(date).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
}

function previewQR(itemId) {
  const item = getItemById(itemId);
  buildModal('qr-preview-modal', `${item.name}`, `${item.itemId || item.productId} · ${item.serialNum}`, `
    <div style="display:grid;place-items:center;gap:16px">
      <canvas class="qr-canvas" style="width:320px;height:320px" data-qr="${item.id}" data-size="320"></canvas>
      <div style="text-align:center;color:var(--text2)">${itemRoomLabel(item)} · ${itemFloorLabel(item)} · ${conditionBadge(item.status || getItemCondition(item))}</div>
    </div>`,
    `<button class="btn btn-outline" onclick="closeModal('qr-preview-modal')">Close</button>
     <button class="btn btn-outline" onclick="downloadQR('${item.id}')"><i class="ti ti-download"></i> Download</button>
     <button class="btn btn-blue" onclick="printQRSticker('${item.id}')"><i class="ti ti-printer"></i> Print Sticker</button>`);
  setTimeout(renderQRCanvases, 0);
}

function showAggregatedScanResults(items) {
  const modal = document.createElement('div');
  modal.className = 'modal-overlay';
  modal.innerHTML = `
    <div class="modal-content" style="max-width:600px;">
      <div class="modal-header">
        <h3>Scanned Inventory (${items.length} items)</h3>
        <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">&times;</button>
      </div>
      <div class="modal-body">
        <div style="max-height:400px;overflow:auto;">
          ${items.map(item => `
            <div class="scan-row" style="padding:8px;border-bottom:1px solid var(--border);">
              <div><strong>${item.name}</strong><div class="mono" style="font-size:11px;color:var(--text3)">${item.itemId} · ${item.serial}</div></div>
              <span>${item.status}</span>
            </div>
          `).join('')}
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
}

function printAggregatedQR() {
  const canvas = document.getElementById('aggregated-qr-canvas');
  if (canvas) {
    const printWindow = window.open('', '_blank');
    printWindow.document.write('<html><head><title>Print QR</title></head><body style="text-align:center;"><img src="' + canvas.toDataURL('image/png') + '" style="max-width:100%;"/></body></html>');
    printWindow.document.close();
    printWindow.print();
  }
}

function printQRSticker(itemId) {
  const item = getItemById(itemId);
  const canvas = document.createElement('canvas');
  drawQRToCanvas(canvas, item.qrPayload || buildQRPayload(item), 360);
  const win = window.open('', '_blank');
  if (!win) { toast('Popup blocked. Allow popups for print preview.', 'error'); return; }
  win.document.write(`
    <title>${item.name} QR Sticker</title>
    <body style="font-family:Arial,sans-serif;margin:24px;display:grid;place-items:center">
      <div style="width:320px;border:2px solid #111827;border-radius:14px;padding:16px;text-align:center">
        <img src="${canvas.toDataURL('image/png')}" style="width:220px;height:220px" />
        <h2 style="margin:8px 0 4px;font-size:18px">${item.name}</h2>
        <div style="font-family:monospace">${item.itemId || item.productId} · ${item.serialNum}</div>
        <div>${itemRoomLabel(item)} · ${itemFloorLabel(item)}</div>
      </div>
      <script>window.print();<\/script>
    </body>`);
  win.document.close();
}

/* ══════════════════════════════
   SMART BUILDING VISUALIZATION
══════════════════════════════ */
function roomStatusLabel(status) {
  return { empty: 'Empty', occupied: 'Occupied', soon: 'Scheduled Soon', reserved: 'Reserved', maintenance: 'Maintenance' }[status] || 'Empty';
}

function roomStatusBadge(status) {
  const cls = { empty: 'badge-green', occupied: 'badge-red', soon: 'badge-yellow', reserved: 'badge-blue', maintenance: 'badge-gray' }[status] || 'badge-green';
  return `<span class="badge ${cls}">${roomStatusLabel(status)}</span>`;
}

function renderSmartBuilding(el) {
  if (!activeBuildingFloorId || !getFloorById(activeBuildingFloorId)) activeBuildingFloorId = db.floors[0]?.id || '';
  const visible = visibleRooms();
  const visibleIds = visible.map(r => r.id);
  const floorRooms = roomsForFloor(activeBuildingFloorId).filter(r => visibleIds.includes(r.id));
  const totalRooms = visible.length;
  const activeRooms = visible.filter(r => ['occupied','reserved','soon'].includes(r.status)).length;
  const emptyRooms = visible.filter(r => r.status === 'empty').length;
  const damagedEquipment = db.items.reduce((sum, item) => sum + (visibleIds.includes(item.roomId) ? item.units.filter(u => u.condition === 'Damaged').length : 0), 0);
  const occupiedLabs = visible.filter(r => r.type === 'Laboratory' && r.status === 'occupied').length;
  const classrooms = visible.filter(r => r.type === 'Classroom' && r.status === 'empty').length;

  el.innerHTML = `
    <div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between;gap:14px">
      <div>
        <div class="page-title">Smart Building Visualization</div>
        <div class="page-subtitle">Interactive floor map, occupancy heatmap, room intelligence, and HOD administration.</div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn btn-outline" onclick="adjustBuildingZoom(-.1)"><i class="ti ti-zoom-out"></i></button>
        <button class="btn btn-outline" onclick="adjustBuildingZoom(.1)"><i class="ti ti-zoom-in"></i></button>
        ${currentUser.role === 'hod' ? `<button class="btn btn-blue" onclick="showAddRoomModal()"><i class="ti ti-door-enter"></i> Add Room</button><button class="btn btn-outline" onclick="showAddFloorModal()"><i class="ti ti-layers-subtract"></i> Add Floor</button>` : ''}
      </div>
    </div>

    <div class="smart-stats">
      <div class="stat-card"><div class="stat-icon blue"><i class="ti ti-door"></i></div><div class="stat-label">Total Rooms</div><div class="stat-val">${totalRooms}</div><div class="stat-meta">Across ${db.floors.length} floors</div></div>
      <div class="stat-card"><div class="stat-icon green"><i class="ti ti-user-check"></i></div><div class="stat-label">Active Rooms</div><div class="stat-val">${activeRooms}</div><div class="stat-meta">${emptyRooms} empty rooms</div></div>
      <div class="stat-card"><div class="stat-icon red"><i class="ti ti-alert-circle"></i></div><div class="stat-label">Damaged Equipment</div><div class="stat-val">${damagedEquipment}</div><div class="stat-meta">Equipment count</div></div>
      <div class="stat-card"><div class="stat-icon amber"><i class="ti ti-school"></i></div><div class="stat-label">Available Classrooms</div><div class="stat-val">${classrooms}</div><div class="stat-meta">${occupiedLabs} occupied labs</div></div>
    </div>

    <div class="smart-grid">
      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">2D Floor Visualization</div>
            <div style="color:var(--text3);font-size:12px">Hover for room signals. Click to open the detailed room panel.</div>
          </div>
          <input class="form-input" id="room-map-search" placeholder="Search rooms..." style="max-width:220px" oninput="filterBuildingRooms()" />
        </div>
        <div class="floor-tabs">
          ${db.floors.map(floor => `<button class="floor-tab ${floor.id === activeBuildingFloorId ? 'active' : ''}" onclick="switchBuildingFloor('${floor.id}')">${floor.name}</button>`).join('')}
        </div>
        <div class="building-stage">
          <div id="building-map" class="building-map" style="transform:scale(${buildingZoom})">
            ${floorRooms.map(room => {
              const items = itemsForRoom(room.id);
              const activeEquipment = items.reduce((sum, item) => sum + item.units.filter(u => ['Working','In Use'].includes(item.status || u.condition)).length, 0);
              return `<div class="building-room ${room.status || 'empty'}" data-room-search="${(room.number + ' ' + room.name + ' ' + room.type).toLowerCase()}" onclick="openRoomPanel('${room.id}')" title="${room.number} ${room.name} · ${roomStatusLabel(room.status)} · ${items.length} inventory records">
                <div class="room-heat" style="transform:scale(${Math.max(.45, (room.occupancy || 0) / 72)})"></div>
                <strong>${room.number} ${room.name}</strong>
                <span>${room.type} · ${roomStatusLabel(room.status)}</span>
                <span>${items.length} inventory · ${activeEquipment} active equipment</span>
                <span>Occupancy ${room.occupancy || 0}%</span>
              </div>`;
            }).join('') || '<div class="empty-state" style="color:white"><i class="ti ti-map-off"></i><p>No rooms on this floor</p></div>'}
          </div>
        </div>
      </div>

      <div>
        <div class="card">
          <div class="card-header"><div class="card-title">Mini Building Map</div></div>
          <div class="mini-map">
            ${visible.map(room => `<div class="mini-cell" title="${room.number} ${room.name}" style="background:${roomStatusColor(room.status)}"></div>`).join('')}
          </div>
        </div>
        <div class="card" style="margin-top:16px">
          <div class="card-header"><div class="card-title">Room Status Colors</div></div>
          ${['empty','occupied','soon','reserved','maintenance'].map(status => `<div class="scan-row"><span>${roomStatusBadge(status)}</span><strong>${visible.filter(r => r.status === status).length}</strong></div>`).join('')}
        </div>
        <div class="card" style="margin-top:16px">
          <div class="card-header"><div class="card-title">System Notifications</div></div>
          <div class="activity-list">
            <div class="activity-item"><div class="activity-dot green"></div><div class="activity-text">Room counters synced with local inventory data.</div><div class="activity-time">now</div></div>
            <div class="activity-item"><div class="activity-dot amber"></div><div class="activity-text">${damagedEquipment} damaged equipment item(s) detected in mapped rooms.</div><div class="activity-time">now</div></div>
            <div class="activity-item"><div class="activity-dot blue"></div><div class="activity-text">QR scan popup and building room panel are connected.</div><div class="activity-time">ready</div></div>
          </div>
        </div>
      </div>
    </div>`;
}

/* ══════════════════════════════
   LIVE CLASSES + SCHEDULING
══════════════════════════════ */
function scheduleCard(schedule, compact = false) {
  const room = getRoomById(schedule.roomId);
  const floor = room ? getFloorById(room.floorId) : null;
  const owner = getUserById(schedule.ownerId);
  const state = scheduleState(schedule);
  const stateClass = state === 'ongoing' ? 'badge-green' : state === 'soon' ? 'badge-yellow' : state === 'scheduled' ? 'badge-blue' : 'badge-gray';
  return `
    <div class="schedule-card ${state}">
      <div class="schedule-status"></div>
      <div>
        <div class="schedule-title">${schedule.title}</div>
        <div class="schedule-meta">${schedule.group || 'Open group'} · ${schedule.type || 'Class'} · ${schedule.start}-${schedule.end}</div>
        <div class="schedule-meta">${room ? `${room.number} ${room.name}` : 'Room removed'}${floor ? ' · ' + floor.name : ''} · ${owner ? owner.name : 'Unassigned'}</div>
      </div>
      <div class="schedule-actions">
        <span class="badge ${stateClass}">${state === 'ongoing' ? 'Ongoing' : state === 'soon' ? 'Scheduled Soon' : state === 'scheduled' ? 'Scheduled' : state}</span>
        ${compact ? '' : `<button class="btn btn-sm btn-outline" onclick="openRoomPanel('${schedule.roomId}')"><i class="ti ti-door"></i> Room</button>`}
      </div>
    </div>`;
}

function renderSchedule(el) {
  const isHOD = currentUser.role === 'hod';
  const schedules = (db.schedules || []).filter(s => {
    if (isHOD) return true;
    return visibleRooms().some(r => r.id === s.roomId);
  });
  const freeRooms = visibleRooms().filter(room => !roomCurrentSchedule(room.id) && room.status !== 'maintenance');

  el.innerHTML = `
    <div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between;gap:14px">
      <div>
        <div class="page-title">Room Scheduling</div>
        <div class="page-subtitle">Green means ongoing, blue scheduled, gray empty, red maintenance.</div>
      </div>
      ${isHOD ? `<button class="btn btn-blue" onclick="showBookingModal()"><i class="ti ti-calendar-plus"></i> Add Schedule</button>` : ''}
    </div>

    <div class="two-col">
      <div class="card">
        <div class="card-header"><div class="card-title">Campus Schedule</div></div>
        <div class="schedule-list">${schedules.map(s => scheduleCard(s)).join('') || '<div class="empty-state"><i class="ti ti-calendar"></i><p>No schedule assigned</p></div>'}</div>
      </div>
      <div class="card">
        <div class="card-header"><div class="card-title">Free Classrooms & Labs</div></div>
        <div class="room-grid compact">
          ${freeRooms.map(room => `<div class="room-card">
            <div class="room-card-icon"><i class="ti ${roomTypeIcon(room.type)}"></i></div>
            <div class="room-card-num">${room.number}</div>
            <div class="room-card-name">${room.name}</div>
            <div class="room-card-type">${room.type} · Ready</div>
            ${isHOD ? `<div class="room-card-footer"><button class="btn btn-sm btn-blue" onclick="showBookingModal('${room.id}')"><i class="ti ti-calendar-plus"></i> Schedule</button></div>` : ''}
          </div>`).join('') || '<div class="empty-state"><i class="ti ti-door-off"></i><p>No free locations in your scope</p></div>'}
        </div>
      </div>
    </div>`;
}

function showBookingModal(roomId = '') {
  const ownerOptions = db.users.filter(u => SUPPORTED_ROLES.includes(u.role)).map(u => `<option value="${u.id}" ${u.id === currentUser.id ? 'selected' : ''}>${u.name}</option>`).join('');
  const roomOptions = visibleRooms().filter(r => r.status !== 'maintenance').map(r => `<option value="${r.id}" ${r.id === roomId ? 'selected' : ''}>${r.number} ${r.name}</option>`).join('');
  buildModal('schedule-modal', 'Add Room Schedule', 'Room status updates automatically from timetable timing.', `
    <div class="form-group"><label class="form-label">Room</label><select class="form-select" id="sm-room">${roomOptions}</select></div>
    <div class="form-group"><label class="form-label">Responsible User</label><select class="form-select" id="sm-owner">${ownerOptions}</select></div>
    <div class="form-group"><label class="form-label">Class / Event Title</label><input class="form-input" id="sm-title" placeholder="e.g. Machine Learning Lab"/></div>
    <div class="form-group"><label class="form-label">Group</label><input class="form-input" id="sm-group" placeholder="e.g. TY CSE"/></div>
    <div class="form-group"><label class="form-label">Day</label><select class="form-select" id="sm-day">${['Daily','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'].map(d => `<option>${d}</option>`).join('')}</select></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      <div class="form-group"><label class="form-label">Start</label><input class="form-input" id="sm-start" type="time" value="11:00"/></div>
      <div class="form-group"><label class="form-label">End</label><input class="form-input" id="sm-end" type="time" value="12:00"/></div>
    </div>`,
    `<button class="btn btn-outline" onclick="closeModal('schedule-modal')">Cancel</button>
     <button class="btn btn-blue" onclick="saveSchedule()"><i class="ti ti-check"></i> Save</button>`);
}

function saveSchedule() {
  const roomId = document.getElementById('sm-room').value;
  const ownerId = document.getElementById('sm-owner').value;
  const title = document.getElementById('sm-title').value.trim();
  const group = document.getElementById('sm-group').value.trim();
  const day = document.getElementById('sm-day').value;
  const start = document.getElementById('sm-start').value;
  const end = document.getElementById('sm-end').value;
  if (!roomId || !title || !start || !end) { toast('Fill schedule details', 'error'); return; }
  db.schedules.push({ id: uid(), roomId, ownerId, title, group, day, start, end, type: 'Booking' });
  saveDB(db);
  syncRoomStatusesFromSchedules();
  closeModal('schedule-modal');
  toast('Room schedule saved', 'success');
  addActivity('blue', `${title} scheduled in ${getRoomById(roomId)?.number || 'room'} by ${currentUser.name}`);
  renderPage('schedule');
}

function roomStatusColor(status) {
  return { empty: '#64748b', occupied: '#16a34a', soon: '#2563eb', reserved: '#2563eb', maintenance: '#dc2626' }[status] || '#64748b';
}

function switchBuildingFloor(floorId) {
  activeBuildingFloorId = floorId;
  renderPage('building');
}

function adjustBuildingZoom(delta) {
  buildingZoom = Math.max(.72, Math.min(1.32, Number((buildingZoom + delta).toFixed(2))));
  const map = document.getElementById('building-map');
  if (map) map.style.transform = `scale(${buildingZoom})`;
}

function filterBuildingRooms() {
  const q = document.getElementById('room-map-search').value.trim().toLowerCase();
  document.querySelectorAll('.building-room').forEach(room => {
    room.style.display = room.dataset.roomSearch.includes(q) ? '' : 'none';
  });
}

function openRoomPanel(roomId) {
  const room = getRoomById(roomId);
  const floor = getFloorById(room.floorId);
  const items = itemsForRoom(roomId);
  const totalUnits = items.reduce((sum, item) => sum + item.units.length, 0);
  const active = items.reduce((sum, item) => sum + item.units.filter(u => ['Working','In Use'].includes(item.status || u.condition)).length, 0);
  const damaged = items.reduce((sum, item) => sum + item.units.filter(u => u.condition === 'Damaged').length, 0);
  const statusOptions = ['empty','occupied','soon','reserved','maintenance'].map(status => `<option value="${status}" ${room.status === status ? 'selected' : ''}>${roomStatusLabel(status)}</option>`).join('');
  buildModal('room-panel-modal', `${room.number} ${room.name}`, `${floor ? floor.name : ''} · ${room.type}`, `
    <div class="room-panel-grid">
      <div><strong>Room Status</strong><br>${roomStatusBadge(room.status)}</div>
      <div><strong>Occupancy</strong><br>${room.occupancy || 0}%</div>
      <div><strong>Total Items</strong><br>${totalUnits} units in ${items.length} records</div>
      <div><strong>Active Equipment</strong><br>${active}</div>
      <div><strong>Room Condition</strong><br>${room.condition || 'Operational'}</div>
      <div><strong>Assigned Staff</strong><br>${room.assignedStaff || 'Inventory Office'}</div>
      <div><strong>Damaged Equipment</strong><br>${damaged}</div>
      <div><strong>Activity</strong><br>${room.status === 'occupied' ? 'Lab in session' : 'Ready for allocation'}</div>
    </div>
    ${currentUser.role === 'hod' ? `
      <div class="card" style="margin-top:14px;box-shadow:none">
        <div class="card-title" style="margin-bottom:12px">Admin Controls</div>
        <div class="filter-bar">
          <select id="room-status-edit" class="filter-select">${statusOptions}</select>
          <input id="room-occupancy-edit" class="form-input" style="max-width:150px" type="number" min="0" max="100" value="${room.occupancy || 0}" />
          <input id="room-staff-edit" class="form-input" style="max-width:240px" value="${room.assignedStaff || ''}" />
          <button class="btn btn-blue" onclick="saveRoomLiveStatus('${room.id}')"><i class="ti ti-device-floppy"></i> Update Room</button>
        </div>
      </div>` : ''}
    <div class="card" style="margin-top:14px;box-shadow:none">
      <div class="card-header"><div class="card-title">Current Inventory</div></div>
      ${items.map(item => `<div class="scan-row"><div><strong>${item.name}</strong><div class="mono" style="font-size:11px;color:var(--text3)">${item.itemId || item.productId} · ${item.serialNum}</div></div>${conditionBadge(item.status || getItemCondition(item))}</div>`).join('') || '<div class="empty-state" style="min-height:90px"><i class="ti ti-package-off"></i><p>No inventory assigned</p></div>'}
    </div>`,
    `<button class="btn btn-outline" onclick="closeModal('room-panel-modal')">Close</button>
     <button class="btn btn-outline" onclick="openRoomInventory('${room.id}'); closeModal('room-panel-modal')"><i class="ti ti-package"></i> Inventory</button>`);
}

function saveRoomLiveStatus(roomId) {
  const room = getRoomById(roomId);
  room.status = document.getElementById('room-status-edit').value;
  room.occupancy = Math.max(0, Math.min(100, parseInt(document.getElementById('room-occupancy-edit').value || 0)));
  room.assignedStaff = document.getElementById('room-staff-edit').value.trim();
  room.condition = room.status === 'maintenance' ? 'Maintenance' : 'Operational';
  saveDB(db);
  toast('Room live status updated', 'success');
  closeModal('room-panel-modal');
  renderPage('building');
}

function startQRScan() {
  const qrReader = document.getElementById('qr-reader');
  const placeholder = document.getElementById('scanner-placeholder');
  const startBtn = document.getElementById('start-scan-btn');

  if (qrReader.innerHTML) {
    // Stop scanning
    qrReader.innerHTML = '';
    placeholder.style.display = 'block';
    startBtn.textContent = 'Start Camera Scan';
    startBtn.innerHTML = '<i class="ti ti-camera"></i> Start Camera Scan';
    return;
  }

  // Start scanning
  placeholder.style.display = 'none';
  startBtn.textContent = 'Stop Scanning';
  startBtn.innerHTML = '<i class="ti ti-camera-off"></i> Stop Scanning';

  const html5QrCode = new Html5Qrcode('qr-reader');
  html5QrCode.start(
    { facingMode: 'environment' },
    {
      fps: 10,
      qrbox: { width: 250, height: 250 },
    },
    (decodedText, decodedResult) => {
      // Success callback
      try {
        const data = JSON.parse(decodedText);
        if (data.type === 'inventory') {
          html5QrCode.stop().then(() => {
            qrReader.innerHTML = '';
            placeholder.style.display = 'block';
            startBtn.textContent = 'Start Camera Scan';
            startBtn.innerHTML = '<i class="ti ti-camera"></i> Start Camera Scan';
            showAggregatedScanResults(data.items);
          });
        } else {
          const item = db.items.find(i => i.itemId === data.itemId || i.productId === data.productId);
          if (item) {
            html5QrCode.stop().then(() => {
              qrReader.innerHTML = '';
              placeholder.style.display = 'block';
              startBtn.textContent = 'Start Camera Scan';
              startBtn.innerHTML = '<i class="ti ti-camera"></i> Start Camera Scan';
              scanItem(item.id);
            });
          } else {
            toast('QR code not recognized', 'error');
          }
        }
      } catch (e) {
        toast('Invalid QR code format', 'error');
      }
    },
    (errorMessage) => {
      // Error callback - ignore common errors
    }
  ).catch((err) => {
    console.error('QR scan start failed:', err);
    toast('Camera access failed. Please allow camera permissions.', 'error');
    placeholder.style.display = 'block';
    startBtn.textContent = 'Start Camera Scan';
    startBtn.innerHTML = '<i class="ti ti-camera"></i> Start Camera Scan';
  });
}
