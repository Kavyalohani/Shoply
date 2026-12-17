# Architecture, Decisions and Limitations

## Overview
- **Frontend:** a single-page storefront and admin area in plain HTML, CSS and JavaScript (`public/index.html`), served by the API. It uses hash routing and calls the REST API with `fetch`.
- **Backend:** Node.js with Express (`server.js`). JWT authentication, bcrypt password hashing, role-based middleware (`auth`, `admin`).
- **Database:** PostgreSQL (`schema.sql`, `seed.js`). See `ER_DIAGRAM.md`.
- Frontend, API and data are separate layers: the UI never computes prices or stock, it only displays what the API returns.

## Key technical decisions
1. **The server is the source of truth.** One `money()` function prices the cart (subtotal, coupon, delivery) and is run again inside the order transaction. Client values are ignored.
2. **Order placement is one transaction.** Cart products are locked with `SELECT ... FOR UPDATE`, stock is validated, then deducted, the order and items are written, and the cart is cleared. A failure (insufficient stock, simulated payment failure) rolls everything back, so stock is never deducted for an unplaced order.
3. **Cancellation is idempotent.** The order row is locked and `stock_restored` is checked and set in the same transaction, so stock returns at most once even with repeated or concurrent requests.
4. **Snapshots protect history.** Order items store name, SKU and price; the delivery address is stored as JSON.
5. **Database constraints back up the code:** stock >= 0, price > 0, discount below price, valid status values, unique SKU, email and order number.
6. **Consistent errors:** every failure returns `{ "error": { "message": "..." } }` with a suitable status code (400, 401, 402, 403, 404, 409).
7. **Reviews are gated:** only a customer with a Delivered order for that product can review it, once.

## Admin-editable content
Banners, category photos and offer text, product details and site settings (logo, name, tagline, colours, contact details) live in the database and are edited from the admin dashboard, so no code change is needed to update the storefront. Filters (brand, colour, size, fabric, occasion) are built from product attributes through `/api/facets` and applied on the server with parameterised SQL.

## Known limitations
- Online payment is simulated; there is no real gateway.
- JWT is kept in browser `localStorage`, which is simple but exposed to XSS. An httpOnly cookie would be safer for production.
- No rate limiting, refresh tokens, password reset or email verification.
- Product images are URLs or emoji; there is no file upload.
- No automated tests yet; testing was manual.
- Admin lists (orders, customers) are not paginated.
- Sizes are filterable and shown, but are not chosen per cart line.
- Images uploaded in the admin are stored in the database as compressed data URLs.

## Flows to be ready to explain
- Login and role check: `/api/auth/login` returns a JWT; `auth` verifies it, `admin` checks the role.
- Place order: `POST /api/orders` (transaction described above).
- Insufficient stock: returns 409 and nothing is saved.
- Failed payment simulation: returns 402 and nothing is saved.
- Cancel order: `POST /api/orders/:id/cancel` (customer) or admin status change to Cancelled.
