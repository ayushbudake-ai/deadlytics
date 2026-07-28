# Deadstock Management Platform

Deadstock management app for tracking excess, obsolete, and slow-moving inventory with QR codes, LocalStorage data, Electron desktop support, PWA files, role-based access, and maintenance tracking.

## Accounts

Create an account from the sign-in screen before using the app.

## Run

Set `MONGODB_URI` to a MongoDB Atlas or local MongoDB connection string so all devices share the same data.

```bash
npm start
```

For the web version, run:

```bash
npm run server
```

Then open `http://localhost:3742` or deploy the Node server and share that URL.
