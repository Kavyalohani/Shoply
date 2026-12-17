# Database ER Diagram

```mermaid
erDiagram
    CATEGORIES ||--o{ BANNERS : "opens"
    USERS ||--o{ ADDRESSES : has
    USERS ||--o{ CART_ITEMS : "keeps in cart"
    USERS ||--o| CART_COUPONS : "applies"
    USERS ||--o{ WISHLIST : saves
    USERS ||--o{ REVIEWS : writes
    USERS ||--o{ ORDERS : places
    CATEGORIES ||--o{ PRODUCTS : contains
    PRODUCTS ||--o{ CART_ITEMS : "added as"
    PRODUCTS ||--o{ WISHLIST : "saved as"
    PRODUCTS ||--o{ REVIEWS : receives
    PRODUCTS ||--o{ ORDER_ITEMS : "sold as (snapshot)"
    COUPONS ||--o{ CART_COUPONS : "used in"
    ORDERS ||--|{ ORDER_ITEMS : contains
    ORDERS ||--|{ ORDER_HISTORY : "status log"

    USERS { int id PK string name string email UK string password_hash string role string phone }
    CATEGORIES { int id PK string name UK string image string offer }
    PRODUCTS { int id PK string sku UK string name numeric price numeric discount_price int stock int category_id FK string image string brand string colour string sizes string material string occasion }
    ADDRESSES { int id PK int user_id FK string label string line1 string city string zip }
    CART_ITEMS { int user_id PK,FK int product_id PK,FK int qty }
    COUPONS { string code PK string type numeric value numeric min_subtotal }
    CART_COUPONS { int user_id PK,FK string code FK }
    WISHLIST { int user_id PK,FK int product_id PK,FK timestamp added }
    REVIEWS { int id PK int product_id FK int user_id FK int rating string text }
    ORDERS { int id PK string order_no UK int user_id FK json address string payment_method string payment_status numeric subtotal numeric discount numeric shipping string coupon numeric total string status boolean stock_restored }
    ORDER_ITEMS { int id PK int order_id FK int product_id FK string name string sku numeric price int qty }
    BANNERS { int id PK string kicker string title string subtitle string button_text int category_id FK string image int position boolean active }
    SETTINGS { string key PK string value }
    ORDER_HISTORY { int id PK int order_id FK string status timestamp at }
```

Notes:
- `SETTINGS` is a key-value table (site name, logo, colours, contact details) edited from the admin dashboard.
- `BANNERS` are the home page slides, editable by the admin.
- `ORDER_ITEMS` copies name, SKU and price at order time, so changing a product later never rewrites past orders. `product_id` becomes NULL if the product is deleted.
- `ORDERS.address` is a JSON snapshot of the delivery address.
- `ORDERS.stock_restored` guarantees stock is returned only once on cancellation.
- `REVIEWS` has a unique (product_id, user_id) pair: one review per customer per product.
