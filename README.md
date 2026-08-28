Deadlytics Smart Infrastructure

«A smart campus infrastructure and deadstock management platform for managing buildings, rooms, equipment, inventory, QR-based asset tracking, schedules, maintenance, and role-based workflows.»

📌 Overview

Deadlytics Smart Infrastructure is a web-based Smart Campus Management System designed to digitize and simplify the management of college infrastructure and physical assets.

The platform provides a centralized interface for managing:

- 🏢 Campus buildings and floors
- 🚪 Classrooms, laboratories, offices, and seminar halls
- 📦 Equipment and inventory
- 📱 QR-based asset identification and scanning
- 🛠️ Maintenance and repair requests
- 📅 Room and facility schedules
- 👥 HOD, Faculty, and Student accounts
- 📊 Campus infrastructure dashboards
- 🔄 Inventory/request approval workflows
- 💾 Local browser-based data storage
- 🌐 Optional remote database/API integration
- 📲 Progressive Web App (PWA) support

---

✨ Key Features

🏢 Smart Building Management

Visualize and manage campus infrastructure through a structured building hierarchy:

Campus
  │
  ├── Building
  │     ├── Floor 1
  │     │     ├── Classroom
  │     │     ├── Laboratory
  │     │     └── Office
  │     │
  │     ├── Floor 2
  │     │     └── ...
  │     │
  │     └── ...
  │
  └── Other Buildings

The system maintains information such as:

- Building/floor information
- Room types
- Room occupancy
- Room status
- Assigned faculty/staff
- Room condition
- Current and upcoming schedules

---

📦 Inventory Management

Deadlytics provides asset-level inventory management for campus equipment.

Each inventory item can contain:

- Item ID
- Product ID
- Serial number
- Room/location
- Quantity
- Individual unit condition
- Purchase date
- Usage count
- Maintenance history
- Current status
- QR payload

Supported asset conditions include:

Working
In Use
Maintenance
Damaged
Missing
Reserved
Mixed

---

📱 QR Inventory System

Assets can be associated with QR codes for quick identification and tracking.

The application supports:

- QR code generation
- QR code scanning
- Asset identification
- Serial number lookup
- Inventory lookup
- QR-based asset traceability

The project uses QR libraries including:

- "qrious"
- "qrcode"
- "html5-qrcode"

---

🛠️ Maintenance Management

The maintenance module allows infrastructure and equipment problems to be tracked.

Maintenance records can include:

- Issue title
- Asset/room
- Priority
- Status
- Technician
- Notes
- Creation time
- Maintenance history

Priority levels:

Low
Medium
High
Critical

Maintenance statuses:

Pending
In Progress
Completed
Escalated

---

📅 Smart Scheduling

The scheduling system manages activities associated with rooms.

Schedules contain information such as:

- Room
- Activity title
- Group/class
- Day
- Start time
- End time
- Activity type

The system can automatically determine whether a schedule is:

Scheduled
Soon
Ongoing
Ended

Room status can also be synchronized with active schedules.

---

👥 Role-Based Access

Deadlytics supports three primary user roles:

Role| Access
HOD / Admin| Full administrative access
Faculty / Staff| Assigned rooms and operational features
Student| Student-level access

Administrative functionality includes:

- User management
- Faculty management
- Inventory management
- Requests
- Approvals
- Campus infrastructure management

---

🔄 Request Management

Users can submit requests related to campus inventory and infrastructure.

Supported request types include:

- Add item
- Remove item
- Status update
- Quantity update

Requests can move through:

Pending
   │
   ├── Approved
   │
   └── Rejected

Approved requests are maintained separately for tracking.

---

📊 Dashboard

The dashboard provides an overview of campus operations.

It can display information related to:

- Inventory
- Rooms
- Building infrastructure
- Maintenance
- Requests
- Schedules
- Activity history
- Asset conditions

---

🔍 Global Search

The platform provides global search functionality for finding:

- Rooms
- Inventory items
- QR information
- Serial numbers
- Campus resources

---

🌙 UI & User Experience

The application includes:

- Responsive interface
- Dark/light theme support
- Dashboard-based navigation
- Toast notifications
- Modal dialogs
- Role-specific navigation
- Search functionality
- PWA support
- Mobile-friendly QR scanning

---

🧱 Technology Stack

Frontend

- HTML5
- CSS3
- JavaScript (Vanilla JS)

Libraries

- HTML5 QR Code
- QRious
- QRCode.js
- Tabler Icons
- Google Fonts — Inter

Storage

The application primarily uses:

Browser LocalStorage

It also contains support for an optional remote API:

Frontend
    │
    ▼
/api/db
    │
    ▼
Remote Database/API

If the remote API is unavailable, the application falls back to LocalStorage.

---

📁 Project Structure

deadlytics-main/
│
├── index.html
├── app.js
├── styles.css
├── manifest.json
├── sw.js
├── package.json
├── package-lock.json
├── file.jpe
│
├── assets/
│   ├── html5-qrcode.min.js
│   ├── qrcode.min.js
│   └── qrious.min.js
│
└── README.md

«"node_modules/" is generated by npm and should normally not be committed to GitHub.»

---

🚀 Getting Started

1. Clone the repository

git clone <your-repository-url>
cd deadlytics-main

2. Install dependencies

npm install

3. Run the application

Because this project is primarily a static frontend, it can be served using any static web server.

For example, with VS Code:

npx live-server

Or:

npx http-server .

Then open the URL shown by the server.

You can also deploy the project to static hosting platforms such as Vercel, Netlify, or GitHub Pages, provided the required API functionality is configured appropriately.

---

💾 Data Storage

Deadlytics maintains application data in the browser using LocalStorage.

The application uses storage keys for:

smartinfra_data
smartinfra_user

The stored database contains entities such as:

users
faculty
buildings
floors
rooms
items
schedules
requests
maintenanceLogs
activity
scanHistory

---

🌐 Remote Database

The frontend contains support for communicating with a remote API through:

/api/db

The API base can be configured through:

window.SMART_INFRA_API_BASE

When the remote API is unavailable, the application automatically falls back to browser LocalStorage.

This makes the application usable in both:

Standalone Mode
      │
      ▼
LocalStorage

Remote Mode
      │
      ▼
API
      │
      ▼
Database

---

📱 Progressive Web App

Deadlytics includes PWA configuration through:

manifest.json
sw.js

This allows the application to be configured for an installable, app-like experience on supported browsers.

---

🔐 Security Note

This project is intended as a prototype/academic/hackathon application.

The current frontend stores application/session data in browser storage and should not be considered production-grade authentication or authorization.

For production deployment, implement:

- Secure backend authentication
- Password hashing
- JWT/session management
- Server-side authorization
- HTTPS
- Database access control
- Input validation
- Rate limiting
- Secure API endpoints
- Environment variables for secrets
- Audit logging

Do not store production passwords directly in frontend JavaScript or LocalStorage.

---

🔮 Future Improvements

Potential production improvements include:

- [ ] Dedicated Node.js/Express backend
- [ ] MongoDB database integration
- [ ] Secure authentication
- [ ] JWT/session-based authorization
- [ ] Real-time inventory synchronization
- [ ] Advanced analytics
- [ ] Predictive maintenance
- [ ] Asset depreciation tracking
- [ ] Automated maintenance alerts
- [ ] Email/SMS notifications
- [ ] Mobile application
- [ ] IoT sensor integration
- [ ] Occupancy sensors
- [ ] AI-based infrastructure analytics
- [ ] Campus-wide multi-building support
- [ ] Advanced reporting and export
- [ ] Audit logs

---

🎯 Use Cases

Deadlytics can be used by educational institutions to manage:

Colleges & Universities

- Computer laboratories
- Classrooms
- Seminar halls
- Faculty offices
- Computer systems
- Projectors
- Printers
- Networking equipment
- Laboratory equipment

Administrative Departments

- Inventory tracking
- Asset verification
- Maintenance management
- Infrastructure auditing
- Request approval

Students & Faculty

- QR-based equipment identification
- Maintenance requests
- Room information
- Resource availability
- Schedule information

---

🏗️ System Architecture

                    DEADLYTICS
                        │
        ┌───────────────┴───────────────┐
        │                               │
    Frontend                         PWA Layer
        │                               │
  ┌─────┴─────┐                    manifest.json
  │           │                    sw.js
HTML       JavaScript
  │           │
  │        app.js
  │           │
  └─────┬─────┘
        │
   ┌────┴───────────────┐
   │                    │
LocalStorage         Remote API
   │                    │
   │                    ▼
   │                Database
   │
   ▼
Campus Data
   │
   ├── Users
   ├── Buildings
   ├── Floors
   ├── Rooms
   ├── Inventory
   ├── QR Assets
   ├── Schedules
   ├── Requests
   ├── Maintenance
   └── Activity Logs

---

📌 Project Status

Status: Functional prototype

The current version provides an integrated frontend experience for campus infrastructure and deadstock management with LocalStorage persistence, QR functionality, role-based workflows, scheduling, maintenance tracking, and optional remote API support.

---

👨‍💻 Development

When contributing to the project:

1. Create a new branch.
2. Make your changes.
3. Test the application locally.
4. Verify QR scanning/generation.
5. Verify role-based functionality.
6. Commit your changes.
7. Push the branch.
8. Create a pull request.

---

📄 License

Add the project's chosen license here before public distribution.

---

Deadlytics Smart Infrastructure

Smart infrastructure. Smarter inventory. Better campus operations.Deadlytics Smart Infrastructure

«A smart campus infrastructure and deadstock management platform for managing buildings, rooms, equipment, inventory, QR-based asset tracking, schedules, maintenance, and role-based workflows.»

📌 Overview

Deadlytics Smart Infrastructure is a web-based Smart Campus Management System designed to digitize and simplify the management of college infrastructure and physical assets.

The platform provides a centralized interface for managing:

- 🏢 Campus buildings and floors
- 🚪 Classrooms, laboratories, offices, and seminar halls
- 📦 Equipment and inventory
- 📱 QR-based asset identification and scanning
- 🛠️ Maintenance and repair requests
- 📅 Room and facility schedules
- 👥 HOD, Faculty, and Student accounts
- 📊 Campus infrastructure dashboards
- 🔄 Inventory/request approval workflows
- 💾 Local browser-based data storage
- 🌐 Optional remote database/API integration
- 📲 Progressive Web App (PWA) support

---

✨ Key Features

🏢 Smart Building Management

Visualize and manage campus infrastructure through a structured building hierarchy:

Campus
  │
  ├── Building
  │     ├── Floor 1
  │     │     ├── Classroom
  │     │     ├── Laboratory
  │     │     └── Office
  │     │
  │     ├── Floor 2
  │     │     └── ...
  │     │
  │     └── ...
  │
  └── Other Buildings

The system maintains information such as:

- Building/floor information
- Room types
- Room occupancy
- Room status
- Assigned faculty/staff
- Room condition
- Current and upcoming schedules

---

📦 Inventory Management

Deadlytics provides asset-level inventory management for campus equipment.

Each inventory item can contain:

- Item ID
- Product ID
- Serial number
- Room/location
- Quantity
- Individual unit condition
- Purchase date
- Usage count
- Maintenance history
- Current status
- QR payload

Supported asset conditions include:

Working
In Use
Maintenance
Damaged
Missing
Reserved
Mixed

---

📱 QR Inventory System

Assets can be associated with QR codes for quick identification and tracking.

The application supports:

- QR code generation
- QR code scanning
- Asset identification
- Serial number lookup
- Inventory lookup
- QR-based asset traceability

The project uses QR libraries including:

- "qrious"
- "qrcode"
- "html5-qrcode"

---

🛠️ Maintenance Management

The maintenance module allows infrastructure and equipment problems to be tracked.

Maintenance records can include:

- Issue title
- Asset/room
- Priority
- Status
- Technician
- Notes
- Creation time
- Maintenance history

Priority levels:

Low
Medium
High
Critical

Maintenance statuses:

Pending
In Progress
Completed
Escalated

---

📅 Smart Scheduling

The scheduling system manages activities associated with rooms.

Schedules contain information such as:

- Room
- Activity title
- Group/class
- Day
- Start time
- End time
- Activity type

The system can automatically determine whether a schedule is:

Scheduled
Soon
Ongoing
Ended

Room status can also be synchronized with active schedules.

---

👥 Role-Based Access

Deadlytics supports three primary user roles:

Role| Access
HOD / Admin| Full administrative access
Faculty / Staff| Assigned rooms and operational features
Student| Student-level access

Administrative functionality includes:

- User management
- Faculty management
- Inventory management
- Requests
- Approvals
- Campus infrastructure management

---

🔄 Request Management

Users can submit requests related to campus inventory and infrastructure.

Supported request types include:

- Add item
- Remove item
- Status update
- Quantity update

Requests can move through:

Pending
   │
   ├── Approved
   │
   └── Rejected

Approved requests are maintained separately for tracking.

---

📊 Dashboard

The dashboard provides an overview of campus operations.

It can display information related to:

- Inventory
- Rooms
- Building infrastructure
- Maintenance
- Requests
- Schedules
- Activity history
- Asset conditions

---

🔍 Global Search

The platform provides global search functionality for finding:

- Rooms
- Inventory items
- QR information
- Serial numbers
- Campus resources

---

🌙 UI & User Experience

The application includes:

- Responsive interface
- Dark/light theme support
- Dashboard-based navigation
- Toast notifications
- Modal dialogs
- Role-specific navigation
- Search functionality
- PWA support
- Mobile-friendly QR scanning

---

🧱 Technology Stack

Frontend

- HTML5
- CSS3
- JavaScript (Vanilla JS)

Libraries

- HTML5 QR Code
- QRious
- QRCode.js
- Tabler Icons
- Google Fonts — Inter

Storage

The application primarily uses:

Browser LocalStorage

It also contains support for an optional remote API:

Frontend
    │
    ▼
/api/db
    │
    ▼
Remote Database/API

If the remote API is unavailable, the application falls back to LocalStorage.

---

📁 Project Structure

deadlytics-main/
│
├── index.html
├── app.js
├── styles.css
├── manifest.json
├── sw.js
├── package.json
├── package-lock.json
├── file.jpe
│
├── assets/
│   ├── html5-qrcode.min.js
│   ├── qrcode.min.js
│   └── qrious.min.js
│
└── README.md

«"node_modules/" is generated by npm and should normally not be committed to GitHub.»

---

🚀 Getting Started

1. Clone the repository

git clone <your-repository-url>
cd deadlytics-main

2. Install dependencies

npm install

3. Run the application

Because this project is primarily a static frontend, it can be served using any static web server.

For example, with VS Code:

npx live-server

Or:

npx http-server .

Then open the URL shown by the server.

You can also deploy the project to static hosting platforms such as Vercel, Netlify, or GitHub Pages, provided the required API functionality is configured appropriately.

---

💾 Data Storage

Deadlytics maintains application data in the browser using LocalStorage.

The application uses storage keys for:

smartinfra_data
smartinfra_user

The stored database contains entities such as:

users
faculty
buildings
floors
rooms
items
schedules
requests
maintenanceLogs
activity
scanHistory

---

🌐 Remote Database

The frontend contains support for communicating with a remote API through:

/api/db

The API base can be configured through:

window.SMART_INFRA_API_BASE

When the remote API is unavailable, the application automatically falls back to browser LocalStorage.

This makes the application usable in both:

Standalone Mode
      │
      ▼
LocalStorage

Remote Mode
      │
      ▼
API
      │
      ▼
Database

---

📱 Progressive Web App

Deadlytics includes PWA configuration through:

manifest.json
sw.js

This allows the application to be configured for an installable, app-like experience on supported browsers.

---

🔐 Security Note

This project is intended as a prototype/academic/hackathon application.

The current frontend stores application/session data in browser storage and should not be considered production-grade authentication or authorization.

For production deployment, implement:

- Secure backend authentication
- Password hashing
- JWT/session management
- Server-side authorization
- HTTPS
- Database access control
- Input validation
- Rate limiting
- Secure API endpoints
- Environment variables for secrets
- Audit logging

Do not store production passwords directly in frontend JavaScript or LocalStorage.

---

🔮 Future Improvements

Potential production improvements include:

- [ ] Dedicated Node.js/Express backend
- [ ] MongoDB database integration
- [ ] Secure authentication
- [ ] JWT/session-based authorization
- [ ] Real-time inventory synchronization
- [ ] Advanced analytics
- [ ] Predictive maintenance
- [ ] Asset depreciation tracking
- [ ] Automated maintenance alerts
- [ ] Email/SMS notifications
- [ ] Mobile application
- [ ] IoT sensor integration
- [ ] Occupancy sensors
- [ ] AI-based infrastructure analytics
- [ ] Campus-wide multi-building support
- [ ] Advanced reporting and export
- [ ] Audit logs

---

🎯 Use Cases

Deadlytics can be used by educational institutions to manage:

Colleges & Universities

- Computer laboratories
- Classrooms
- Seminar halls
- Faculty offices
- Computer systems
- Projectors
- Printers
- Networking equipment
- Laboratory equipment

Administrative Departments

- Inventory tracking
- Asset verification
- Maintenance management
- Infrastructure auditing
- Request approval

Students & Faculty

- QR-based equipment identification
- Maintenance requests
- Room information
- Resource availability
- Schedule information

---

🏗️ System Architecture

                    DEADLYTICS
                        │
        ┌───────────────┴───────────────┐
        │                               │
    Frontend                         PWA Layer
        │                               │
  ┌─────┴─────┐                    manifest.json
  │           │                    sw.js
HTML       JavaScript
  │           │
  │        app.js
  │           │
  └─────┬─────┘
        │
   ┌────┴───────────────┐
   │                    │
LocalStorage         Remote API
   │                    │
   │                    ▼
   │                Database
   │
   ▼
Campus Data
   │
   ├── Users
   ├── Buildings
   ├── Floors
   ├── Rooms
   ├── Inventory
   ├── QR Assets
   ├── Schedules
   ├── Requests
   ├── Maintenance
   └── Activity Logs

---

📌 Project Status

Status: Functional prototype

The current version provides an integrated frontend experience for campus infrastructure and deadstock management with LocalStorage persistence, QR functionality, role-based workflows, scheduling, maintenance tracking, and optional remote API support.

---

👨‍💻 Development

When contributing to the project:

1. Create a new branch.
2. Make your changes.
3. Test the application locally.
4. Verify QR scanning/generation.
5. Verify role-based functionality.
6. Commit your changes.
7. Push the branch.
8. Create a pull request.

---

📄 License

Add the project's chosen license here before public distribution.

---

Deadlytics Smart Infrastructure

Smart infrastructure. Smarter inventory. Better campus operations.
