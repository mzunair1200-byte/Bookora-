# Frontend

A React Native app (Expo, targets iOS/Android/Web from one codebase) that
consumes the Backend's REST API and streams chat with the AI tutor over
WebSocket.

## Tech stack

- **Expo** ^57 / **React Native** 0.86 / **React** 19
- **React Navigation** (native-stack) for screen routing
- **axios** for REST calls, native `WebSocket` for the chat stream
- **expo-secure-store** for token storage on iOS/Android, `localStorage` on web
- **expo-linear-gradient**, `@expo/vector-icons` for UI

## Project layout

```
Frontend/
├── App.js                     # Providers (Auth, Cart) + navigator + status bar
├── src/
│   ├── navigation/
│   │   └── AppNavigator.js      # Auth-gated stack: logged out vs logged in routes
│   ├── context/
│   │   ├── AuthContext.js        # user session, token persistence, login/logout
│   │   └── CartContext.js         # in-memory cart item count
│   ├── api/
│   │   ├── client.js              # axios instance, base URL, auth header injection
│   │   ├── auth.js                  # login/register/me calls
│   │   ├── books.js                  # catalog calls
│   │   └── orders.js                  # cart/checkout/history calls
│   ├── screens/
│   │   ├── LoginScreen.js / RegisterScreen.js
│   │   ├── HomeScreen.js               # book list, search, entry to cart/chat/admin
│   │   ├── BookDetailScreen.js
│   │   ├── CartScreen.js
│   │   ├── OrderHistoryScreen.js
│   │   ├── ChatScreen.js                # AI tutor chat (WebSocket)
│   │   └── AdminDashboardScreen.js       # admin-only landing screen
│   └── components/
│       ├── BookCard.js, Button.js, Input.js
└── Dockerfile / nginx.conf     # containerized static web build
```

## Navigation

`AppNavigator.js` reads `user` from `AuthContext` and renders one of two stacks
(no shared routes, header hidden throughout):

- **Logged out**: `Login`, `Register`.
- **Logged in**: `Home`, `BookDetail`, `Cart`, `OrderHistory`, `Chat`, and
  `AdminDashboard` (only added to the stack if `user.is_admin`).

## State management

There's no global store (Redux/Zustand) — two React Contexts cover it:

- **`AuthContext`** — holds `user`/`loading`; `login()` calls the API, stores
  the JWT (`SecureStore` on native, `localStorage` on web), then reloads the
  profile via `GET /auth/me`; `logout()` clears the stored token. On mount it
  tries to restore a session from the stored token.
- **`CartContext`** — holds a `cartCount` int and an `add()` helper that calls
  `POST /orders/cart` then increments the count. It does not hold cart
  contents/items, only a counter for the badge on `HomeScreen`.

## API layer (`src/api/`)

`client.js` builds one shared `axios` instance:

- Base URL is picked per platform: `http://127.0.0.1:8000` on web,
  `http://10.0.2.2:8000` on the Android emulator (the standard loopback alias
  to the host machine), and a fixed LAN IP for physical devices via a Windows
  mobile hotspot.
- `getWsUrl()` derives the WebSocket base by swapping `http(s)` for `ws(s)`.
- A request interceptor reads the stored token and sets
  `Authorization: Bearer <token>` on every request.

`auth.js` / `books.js` / `orders.js` are thin wrappers around
`/auth/*`, `/books/*`, `/orders/*` (see [Backend.md](./Backend.md#api-reference)
for exact contracts).

## AI tutor chat (`ChatScreen.js`)

Connects to `${getWsUrl()}/ws/chat` with the native `WebSocket` API (no token
is sent — see the backend gap noted below) and renders three kinds of
incoming messages from the agent, keyed by a `type` field:

- `connection_established` — capture `thread_id`, show a static greeting.
- `status` — a transient "thinking" bubble (e.g. "Searching academic textbook
  reference corpus..."); repeated status updates replace the last status
  bubble instead of stacking.
- `response` — the final structured tutor answer; the status bubble is popped
  and replaced with `educational_response`.

The socket is opened once on mount and closed on unmount; there is no
reconnect/backoff logic if the connection drops mid-session.

## Running locally

```bash
cd Frontend
npm install
npm run web       # or: npm run android / npm run ios
```

Before running on a device other than the web target, update the IP branches
in `src/api/client.js` (`getApiUrl`) to match your machine's actual address —
see [Known gaps](#known-gaps).

## Known gaps

- **Hardcoded backend addresses** in `src/api/client.js`: the Android-emulator
  and physical-device URLs (`10.0.2.2`, a specific `192.168.137.1` hotspot IP)
  are baked into source rather than coming from an Expo config/env variable,
  so switching networks or machines requires editing code.
- **`AdminDashboardScreen`** is a static shell: the "Total Users" (124) and
  "Total Books" (45) stats are hardcoded literals, not fetched from the
  backend, and the "Manage Books" action card has no `onPress` handler wired
  up yet.
- **`CartScreen`/checkout** flow does not display line items from the backend
  cart — `CartContext` only tracks a count, so the cart screen would need to
  fetch the pending order separately to show contents.
- The chat WebSocket does not send an auth token, matching the backend's
  currently-unauthenticated `/ws/chat` endpoint (see
  [Backend.md — known gaps](./Backend.md#known-gaps)).
