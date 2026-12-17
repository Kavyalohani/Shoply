# Shoply: Women's Fashion E-commerce Platform

A full-stack online store for women's fashion (sarees, kurtis, western wear, jewellery, bags, footwear, beauty) with a customer storefront and an admin dashboard.

**Live demo:** https://shoply-tvii.onrender.com
**Source code:** https://github.com/Kavyalohani/Shoply

> The demo runs on a free host, so the first load can take up to a minute while it wakes up.

## Demo logins
| Role | Email | Password |
|---|---|---|
| Customer | customer@shop.com | customer123 |
| Admin | admin@shop.com | admin123 |

## Features
**Customer**
- Register, log in, log out (JWT); profile and saved delivery addresses
- Catalogue with search, sorting (price, newest, top rated) and pagination
- Filters: category, price range, brand, colour, size, fabric, occasion, discount, customer rating, in-stock only, with removable filter chips
- Product page: images, price and discount, stock, quantity limit, delivery date and PIN code check, reviews, related products
- Cart saved per user, coupons, delivery charge rules, wishlist
- Checkout with Cash on Delivery or a simulated online payment; order history with status timeline; cancellation that restores stock once
- Reviews only after an order is Delivered (one per product)
- Delivery location chooser (PIN code or saved address)

**Admin** (Admin menu after logging in as admin)
- Overview: products, customers, orders, pending orders, revenue
- Products: add, edit, delete, with image upload, brand, colour, sizes, fabric and occasion
- Categories: name, photo and offer text
- Banners: title, subtitle, button, linked category, image, order, show or hide
- Site settings: logo, site name, tagline, announcement text, brand colours, contact details, footer text
- Orders: search, view details, update status (Placed, Confirmed, Processing, Shipped, Delivered, Cancelled)
- Customers and their order history

## Tech stack
Node.js, Express, PostgreSQL (`pg`), JWT, bcrypt. Frontend: plain HTML, CSS and JavaScript (`public/index.html`), served by the API. Hosted on Render.

## Setup (local)
1. Install Node.js (LTS) and PostgreSQL.
2. `npm install`
3. Create a database (for example `shoply`), then copy `.env.example` to `.env` and fill it in.
4. Create tables: `psql "postgres://USER:PASSWORD@localhost:5432/shoply" -f schema.sql`
5. Add demo data: `npm run seed`
6. `npm start`, then open http://localhost:3000

### Environment variables
| Name | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_SECRET` | Long random text used to sign login tokens |
| `PORT` | Optional, default 3000 |

## Documentation
- ER diagram: [docs/ER_DIAGRAM.md](docs/ER_DIAGRAM.md)
- Architecture, decisions and limitations: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- API reference: below

## Key design decisions
- **The server is the source of truth.** One `money()` function prices the cart (subtotal, coupon, delivery); the same function runs again inside the order transaction. Prices sent by the browser are ignored.
- **Order placement is one transaction.** Product rows are locked (`FOR UPDATE`), stock is checked, deducted, the order and items are written and the cart is cleared. Any failure rolls back everything.
- **Cancellation is safe to repeat.** The order row is locked and a `stock_restored` flag ensures stock returns only once.
- **Snapshots protect history.** Order items store name, SKU and price; the address is stored as JSON.
- **Database constraints back up the code:** stock >= 0, price > 0, valid status values, unique SKU, email and order number.
- **Consistent errors:** `{ "error": { "message": "..." } }` with status codes 400, 401, 402, 403, 404, 409.

## API
All JSON. Protected routes need `Authorization: Bearer <token>`.

| Method and path | Access | Purpose |
|---|---|---|
| POST /api/auth/register, /api/auth/login | public | Sign up, log in |
| GET, PUT /api/me | user | Profile |
| GET, POST /api/addresses; PUT, DELETE /api/addresses/:id | user | Addresses |
| GET /api/categories | public | Categories with image and offer text |
| GET /api/products | public | Catalogue. Query: `q, category, min, max, sort (price_asc, price_desc, new, rating), rating, disc, instock, brand, colour, size, material, occasion, page, limit` (multi-value filters are comma separated) |
| GET /api/products/:id | public | Product, reviews, related items |
| GET /api/facets | public | Values for the filter lists |
| GET /api/banners, GET /api/settings | public | Home banners, site settings |
| GET /api/cart; PUT, DELETE /api/cart/:productId | user | Cart |
| POST, DELETE /api/coupon | user | Apply or remove a coupon `{code}` |
| GET /api/wishlist; POST, DELETE /api/wishlist/:productId | user | Wishlist |
| POST /api/orders | user | Place order `{addressId, paymentMethod: cod or online, simulateFailure?}` |
| GET /api/orders, GET /api/orders/:id, POST /api/orders/:id/cancel | user | Order history, detail, cancel |
| POST /api/reviews | user | Review a delivered product |
| GET /api/admin/stats | admin | Dashboard numbers |
| POST /api/admin/products; PUT, DELETE /api/admin/products/:id | admin | Products |
| POST /api/admin/categories; PUT, DELETE /api/admin/categories/:id | admin | Categories |
| GET, POST /api/admin/banners; PUT, DELETE /api/admin/banners/:id | admin | Banners |
| PUT /api/admin/settings | admin | Site settings |
| GET /api/admin/orders; PATCH /api/admin/orders/:id/status | admin | Orders |
| GET /api/admin/customers; GET /api/admin/customers/:id/orders | admin | Customers |

Status codes: 200, 201, 204 success; 400 validation; 401 not logged in; 402 payment failed; 403 not admin; 404 not found; 409 conflict (stock, duplicates).

## Business rules
- Coupons: `WELCOME10` (10% off), `GLOW200` (200 off above 1500), `FREESHIP`.
- Delivery is 49 under 999 (after discount) and free above.
- Reviews need a Delivered order containing the product, once per customer per product.

## Known limitations
- Online payment is simulated; there is no real gateway.
- Sizes are shown and filterable but are not chosen at add-to-cart (one cart line per product).
- The delivery PIN check accepts any valid 6-digit PIN and shows a fixed 5-day estimate.
- JWT is stored in browser `localStorage`; an httpOnly cookie would be safer in production.
- No rate limiting, password reset, email verification or automated tests.
- Uploaded images are stored in the database as compressed data (suitable for a demo, not large catalogues).
