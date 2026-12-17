DROP TABLE IF EXISTS settings, banners, reviews, wishlist, cart_coupons, coupons, order_history, order_items, orders, cart_items, addresses, products, categories, users CASCADE;
CREATE TABLE users(id SERIAL PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'customer' CHECK(role IN('customer','admin')), phone TEXT, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE categories(id SERIAL PRIMARY KEY, name TEXT UNIQUE NOT NULL, image TEXT DEFAULT '', offer TEXT DEFAULT '');
CREATE TABLE products(id SERIAL PRIMARY KEY, sku TEXT UNIQUE NOT NULL, name TEXT NOT NULL, description TEXT DEFAULT '',
  price NUMERIC(10,2) NOT NULL CHECK(price>0), discount_price NUMERIC(10,2) CHECK(discount_price IS NULL OR discount_price<price),
  stock INT NOT NULL DEFAULT 0 CHECK(stock>=0), image TEXT DEFAULT '', brand TEXT DEFAULT '', colour TEXT DEFAULT '', sizes TEXT DEFAULT '', material TEXT DEFAULT '', occasion TEXT DEFAULT '', category_id INT NOT NULL REFERENCES categories(id) ON DELETE RESTRICT, created_at TIMESTAMPTZ DEFAULT now());
CREATE INDEX ON products(category_id); CREATE INDEX ON products(name);
CREATE TABLE addresses(id SERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, label TEXT NOT NULL, line1 TEXT NOT NULL, city TEXT NOT NULL, zip TEXT NOT NULL);
CREATE TABLE cart_items(user_id INT REFERENCES users(id) ON DELETE CASCADE, product_id INT REFERENCES products(id) ON DELETE CASCADE, qty INT NOT NULL CHECK(qty>0), PRIMARY KEY(user_id,product_id));
CREATE TABLE orders(id SERIAL PRIMARY KEY, order_no TEXT UNIQUE NOT NULL, user_id INT NOT NULL REFERENCES users(id), address JSONB NOT NULL,
  payment_method TEXT NOT NULL CHECK(payment_method IN('cod','online')), payment_status TEXT NOT NULL, subtotal NUMERIC(12,2) NOT NULL DEFAULT 0, discount NUMERIC(12,2) NOT NULL DEFAULT 0, shipping NUMERIC(10,2) NOT NULL DEFAULT 0, coupon TEXT, total NUMERIC(12,2) NOT NULL,
  status TEXT NOT NULL DEFAULT 'Placed' CHECK(status IN('Placed','Confirmed','Processing','Shipped','Delivered','Cancelled')),
  stock_restored BOOLEAN NOT NULL DEFAULT false, created_at TIMESTAMPTZ DEFAULT now());
-- snapshot: name/sku/price copied at order time, product_id may become NULL if product is deleted
CREATE TABLE order_items(id SERIAL PRIMARY KEY, order_id INT NOT NULL REFERENCES orders(id) ON DELETE CASCADE, product_id INT REFERENCES products(id) ON DELETE SET NULL,
  name TEXT NOT NULL, sku TEXT NOT NULL, price NUMERIC(10,2) NOT NULL, qty INT NOT NULL CHECK(qty>0));
CREATE TABLE order_history(id SERIAL PRIMARY KEY, order_id INT NOT NULL REFERENCES orders(id) ON DELETE CASCADE, status TEXT NOT NULL, at TIMESTAMPTZ DEFAULT now());
CREATE TABLE coupons(code TEXT PRIMARY KEY, type TEXT NOT NULL CHECK(type IN('pct','flat','ship')), value NUMERIC(10,2) NOT NULL DEFAULT 0, min_subtotal NUMERIC(10,2) NOT NULL DEFAULT 0);
CREATE TABLE cart_coupons(user_id INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, code TEXT NOT NULL REFERENCES coupons(code) ON DELETE CASCADE);
CREATE TABLE wishlist(user_id INT REFERENCES users(id) ON DELETE CASCADE, product_id INT REFERENCES products(id) ON DELETE CASCADE, added TIMESTAMPTZ DEFAULT now(), PRIMARY KEY(user_id,product_id));
CREATE TABLE reviews(id SERIAL PRIMARY KEY, product_id INT NOT NULL REFERENCES products(id) ON DELETE CASCADE, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating INT NOT NULL CHECK(rating BETWEEN 1 AND 5), text TEXT DEFAULT '', created_at TIMESTAMPTZ DEFAULT now(), UNIQUE(product_id,user_id));
CREATE TABLE banners(id SERIAL PRIMARY KEY, kicker TEXT DEFAULT '', title TEXT NOT NULL, subtitle TEXT DEFAULT '', button_text TEXT DEFAULT 'Shop now',
  category_id INT REFERENCES categories(id) ON DELETE SET NULL, image TEXT DEFAULT '', color TEXT DEFAULT '', position INT DEFAULT 0, active BOOLEAN NOT NULL DEFAULT true);
CREATE TABLE settings(key TEXT PRIMARY KEY, value TEXT NOT NULL DEFAULT '');
