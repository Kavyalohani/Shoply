# Shoply – E-commerce Platform (API + database)

Node.js / Express / PostgreSQL. JWT auth with bcrypt-hashed passwords and role-based access (customer, admin).

## Setup
1. `npm install`
2. Create a PostgreSQL database, then copy `.env.example` to `.env` and fill in `DATABASE_URL` and `JWT_SECRET`.
3. `npm run db:init` (creates tables) then `npm run seed` (demo data)
4. `npm start` → http://localhost:3000 (static frontend is served from `public/`)

Demo logins: `customer@shop.com` / `customer123`, `admin@shop.com` / `admin123`

## Environment variables
`DATABASE_URL`, `JWT_SECRET`, `PORT` (optional, default 3000)

## Data model
users · categories · products · addresses · cart_items · orders · order_items · order_history
- `order_items` stores name, SKU and price as a snapshot, so later product edits never change past orders.
- `orders.address` is a JSON snapshot of the delivery address.
- CHECK constraints keep stock ≥ 0 and prices > 0.

## Key design decisions
- The server is the source of truth: prices and totals are read from the database at order time, never from the client.
- Order placement runs in one transaction. Product rows are locked (`FOR UPDATE`), stock is validated, then deducted, and the cart is cleared. Any failure rolls everything back.
- Cancellation locks the order row and uses a `stock_restored` flag, so stock is restored at most once, even with repeated or concurrent requests.
- Payment is simulated. Send `simulateFailure: true` with `paymentMethod: "online"` to get a 402 and no order.
- Errors always look like `{ "error": { "message": "..." } }`.

## API (all JSON; protected routes need `Authorization: Bearer <token>`)
| Method & path | Access | Purpose |
|---|---|---|
| POST /api/auth/register, /api/auth/login | public | Sign up / log in |
| GET, PUT /api/me | user | Profile |
| GET, POST /api/addresses · PUT, DELETE /api/addresses/:id | user | Addresses |
| GET /api/categories | public | Categories |
| GET /api/products?q&category&min&max&sort=price_asc\|price_desc&page&limit | public | Catalogue |
| GET /api/products/:id | public | Product + related |
| GET /api/cart · PUT, DELETE /api/cart/:productId | user | Persistent cart (PUT body `{qty}`) |
| POST /api/orders | user | Place order `{addressId, paymentMethod: cod\|online, simulateFailure?}` |
| GET /api/wishlist · POST, DELETE /api/wishlist/:productId | user | Wishlist |
| POST, DELETE /api/coupon | user | Apply / remove a coupon on the cart (`{code}`) |
| POST /api/reviews | user | Review a delivered product `{product_id, rating, text}` |
| GET /api/orders · GET /api/orders/:id · POST /api/orders/:id/cancel | user | Order history, detail, cancel |
| GET /api/admin/stats | admin | Dashboard numbers |
| POST /api/admin/products · PUT, DELETE /api/admin/products/:id | admin | Product management |
| POST /api/admin/categories · PUT, DELETE /api/admin/categories/:id | admin | Category management |
| GET /api/admin/orders?search= · PATCH /api/admin/orders/:id/status | admin | Order management |
| GET /api/admin/customers · GET /api/admin/customers/:id/orders | admin | Customers |

Status codes: 200/201/204 success, 400 validation, 401 not logged in, 402 payment failed, 403 not admin, 404 not found, 409 conflict (stock, duplicates).

## Pricing and business rules
- Coupons live in the `coupons` table: `WELCOME10` (10% off), `GLOW200` (₹200 off above ₹1500), `FREESHIP`.
- Delivery is ₹49 under ₹999 (after discount), free above. One `money()` function prices the cart and is re-run inside the order transaction, so the client can never set a price.
- Orders store subtotal, discount, shipping and coupon as a snapshot.
- Reviews need a Delivered order containing the product, and are limited to one per customer per product.
- `products.sort` accepts `price_asc`, `price_desc`, `new`, `rating`.

## Known limitations
No rate limiting, refresh tokens, image uploads or automated tests yet. Product images are URLs or emoji.
