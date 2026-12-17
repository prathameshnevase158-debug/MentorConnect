# MentorConnect

A 1-to-1 mentor/student collaboration MVP built with Next.js, TypeScript, Tailwind CSS, Express, Socket.IO, Supabase Auth/Postgres, Monaco Editor and WebRTC.

## Features in this project
- Supabase-backed signup/login with mentor and student role metadata.
- Bearer-token protected Express APIs.
- Mentor/student profile directory API and profile table/trigger.
- Mentor-created sessions, participant-only session listing, start/end status APIs.
- Session room with Monaco editor, language selector, Socket.IO code and cursor sync.
- Session chat persisted in Supabase and broadcast through Socket.IO.
- One-to-one WebRTC audio/video signaling with camera/microphone browser permissions and in-call mic/camera toggles.
- Disconnect indication, socket reconnection support, and dashboard login guard/sign-out.

## Requirements
- Node.js 20+ (Node 22 recommended)
- A Supabase project
- Two registered accounts for end-to-end mentor/student testing (one mentor, one student)

## 1. Configure Supabase database
1. Open Supabase Dashboard -> SQL Editor.
2. Run the complete `backend/supabase/schema.sql` file.
3. This creates `profiles`, `sessions`, and `messages`, RLS policies, profile creation trigger, indexes and Realtime publication membership.
4. Existing Auth users are backfilled into `profiles` based on `user_metadata.role`.

## 2. Configure environment variables
Copy `backend/.env.example` to `backend/.env` and `frontend/.env.example` to `frontend/.env.local`.

Backend:
- `SUPABASE_URL`: Supabase project URL
- `SUPABASE_ANON_KEY`: Supabase publishable/anon key (never use a service-role/secret key)
- `FRONTEND_URL`: comma-separated local frontend origins

Frontend:
- `NEXT_PUBLIC_SUPABASE_URL`: same Supabase project URL
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`: publishable/anon key
- `NEXT_PUBLIC_API_URL`: `http://localhost:5000/api`
- `NEXT_PUBLIC_SOCKET_URL`: `http://localhost:5000`

Never commit `.env` or `.env.local`.

## 3. Install and run
Terminal 1:
```bash
cd backend
npm install
npm run dev
```

Terminal 2:
```bash
cd frontend
npm install
npm run dev
```

Open the URL printed by Next.js (usually http://localhost:3000; if busy, it may choose 3001). Add that origin to `FRONTEND_URL` in backend `.env`, then restart the backend.

## 4. Test the workflow
1. Register a Mentor account.
2. Register a Student account using a different email.
3. If Supabase email confirmation is enabled, confirm both emails before login.
4. Log in as the Mentor, open My Sessions, create a session and select the Student.
5. Copy the session UUID from the session card and share it with the Student.
6. Log in as the Student and use Join Session with the UUID.
7. Both participants open the session room. Test code changes, cursor sync, chat and video call from two separate browsers/devices.

## Video connectivity note
The included WebRTC implementation uses Google's public STUN server. Some NAT/firewall/mobile networks require a TURN relay. For reliable production connectivity, configure a TURN service and add its credentials to the `RTCPeerConnection` `iceServers` list in `frontend/src/app/collaboration/[sessionId]/page.tsx`. Do not commit TURN credentials. The UI includes microphone mute/unmute and camera on/off controls after a local call stream is started.

## Deployment
- Frontend: deploy the `frontend` folder to Vercel.
- Backend: deploy the `backend` folder to Render or Railway.
- Set the environment variables above in both providers.
- Update `FRONTEND_URL`, `NEXT_PUBLIC_API_URL`, and `NEXT_PUBLIC_SOCKET_URL` to deployed HTTPS URLs.
- Supabase Auth redirect URLs must include the deployed frontend origin.

## Validation performed for this delivery
- Backend JavaScript syntax checks passed after the final route changes.
- Dashboard profile fetching is connected to the profiles API; the prior build did not invoke the profile fetch, which left mentor/student selectors empty.
- Dashboard redirects unauthenticated visitors to `/login`; the PN avatar button signs out by clearing the app token/user and redirecting to login.
- Session status changes are restricted to the session mentor in the API and database RLS policy.
- Frontend TypeScript check (`tsc --noEmit`) passed.
- A full Next.js production build could not be completed in the offline build environment because Next.js attempted to download its platform-specific SWC binary. Run `npm run build` on the target machine after dependencies are installed.
- Real two-user browser tests, camera/microphone permission tests, and TURN-network tests must be run in the deployed/local environment.

## Important
This is an MVP codebase, not a claim of production certification. Run the SQL setup and configure your own Supabase project before using it. Review RLS and deployment settings before real user data is stored.
