require('dotenv').config();
const express=require('express'),cors=require('cors'),jwt=require('jsonwebtoken'),bcrypt=require('bcryptjs'),{Pool}=require('pg'),path=require('path');
require('pg').types.setTypeParser(1700,parseFloat); // NUMERIC -> JS number
if(!process.env.JWT_SECRET||!process.env.DATABASE_URL){console.error('Set DATABASE_URL and JWT_SECRET in .env');process.exit(1)}
const db=new Pool({connectionString:process.env.DATABASE_URL}),app=express();
app.use(cors(),express.json({limit:'3mb'}),express.static(path.join(__dirname,'public')));
const STATUSES=['Placed','Confirmed','Processing','Shipped','Delivered','Cancelled'];
class HttpError extends Error{constructor(s,m){super(m);this.status=s}}
const bad=(m,s=400)=>{throw new HttpError(s,m)};
const wrap=f=>(q,r,n)=>f(q,r).catch(n);
const price=p=>Number(p.discount_price??p.price);
/* ---- auth middleware ---- */
const auth=(q,r,n)=>{try{q.user=jwt.verify((q.headers.authorization||'').replace('Bearer ',''),process.env.JWT_SECRET);n()}catch{n(new HttpError(401,'Please log in.'))}};
const admin=(q,r,n)=>q.user.role==='admin'?n():n(new HttpError(403,'Admins only.'));
const token=u=>jwt.sign({id:u.id,role:u.role},process.env.JWT_SECRET,{expiresIn:'7d'});
const need=(o,...k)=>k.forEach(x=>{if(o[x]===undefined||String(o[x]).trim()==='')bad(`"${x}" is required.`)});
/* ---- auth ---- */
app.post('/api/auth/register',wrap(async(q,r)=>{const b=q.body;need(b,'name','email','password');
if(!/^\S+@\S+\.\S+$/.test(b.email))bad('Invalid email.');if(b.password.length<6)bad('Password must be at least 6 characters.');
const x=await db.query('SELECT 1 FROM users WHERE email=$1',[b.email.toLowerCase()]);if(x.rowCount)bad('Email already registered.',409);
const u=(await db.query("INSERT INTO users(name,email,password_hash) VALUES($1,$2,$3) RETURNING id,name,email,role",[b.name.trim(),b.email.toLowerCase(),bcrypt.hashSync(b.password,10)])).rows[0];
r.status(201).json({token:token(u),user:u})}));
app.post('/api/auth/login',wrap(async(q,r)=>{need(q.body,'email','password');const u=(await db.query('SELECT * FROM users WHERE email=$1',[q.body.email.toLowerCase()])).rows[0];
if(!u||!bcrypt.compareSync(q.body.password,u.password_hash))bad('Email or password is incorrect.',401);
r.json({token:token(u),user:{id:u.id,name:u.name,email:u.email,role:u.role}})}));
app.get('/api/me',auth,wrap(async(q,r)=>r.json((await db.query('SELECT id,name,email,role,phone FROM users WHERE id=$1',[q.user.id])).rows[0])));
app.put('/api/me',auth,wrap(async(q,r)=>{need(q.body,'name');if(q.body.phone&&!/^\d{10}$/.test(q.body.phone))bad('Phone must be 10 digits.');
r.json((await db.query('UPDATE users SET name=$1,phone=$2 WHERE id=$3 RETURNING id,name,email,role,phone',[q.body.name.trim(),q.body.phone||null,q.user.id])).rows[0])}));
/* ---- addresses ---- */
const addrOk=b=>{need(b,'label','line1','city','zip');if(!/^\d{5,6}$/.test(b.zip))bad('PIN code must be 5-6 digits.')};
app.get('/api/addresses',auth,wrap(async(q,r)=>r.json((await db.query('SELECT * FROM addresses WHERE user_id=$1 ORDER BY id',[q.user.id])).rows)));
app.post('/api/addresses',auth,wrap(async(q,r)=>{addrOk(q.body);const b=q.body;r.status(201).json((await db.query('INSERT INTO addresses(user_id,label,line1,city,zip) VALUES($1,$2,$3,$4,$5) RETURNING *',[q.user.id,b.label,b.line1,b.city,b.zip])).rows[0])}));
app.put('/api/addresses/:id',auth,wrap(async(q,r)=>{addrOk(q.body);const b=q.body,x=await db.query('UPDATE addresses SET label=$1,line1=$2,city=$3,zip=$4 WHERE id=$5 AND user_id=$6 RETURNING *',[b.label,b.line1,b.city,b.zip,q.params.id,q.user.id]);if(!x.rowCount)bad('Address not found.',404);r.json(x.rows[0])}));
app.delete('/api/addresses/:id',auth,wrap(async(q,r)=>{await db.query('DELETE FROM addresses WHERE id=$1 AND user_id=$2',[q.params.id,q.user.id]);r.status(204).end()}));
/* ---- catalogue ---- */
const imgOk=x=>{x=String(x||'');if(x&&!/^(https?:\/\/|data:image\/)/.test(x))bad('Image must be a link or an uploaded picture.');if(x.length>800000)bad('That image is too large. Please choose a smaller one.');return x};
app.get('/api/categories',wrap(async(q,r)=>r.json((await db.query('SELECT * FROM categories ORDER BY name')).rows)));
app.get('/api/products',wrap(async(q,r)=>{const {q:s,category,min,max,sort,rating,disc,instock,brand,colour,size,material,occasion}=q.query,page=Math.max(1,+q.query.page||1),limit=Math.min(48,+q.query.limit||12),w=[],v=[];
const add=(c,x)=>{v.push(x);w.push(c.replace('?','$'+v.length))};
if(s){v.push('%'+s+'%');w.push(`(p.name ILIKE $${v.length} OR p.description ILIKE $${v.length} OR p.sku ILIKE $${v.length})`)}
if(category)add('p.category_id=?',+category);if(min)add('COALESCE(p.discount_price,p.price)>=?',+min);if(max)add('COALESCE(p.discount_price,p.price)<=?',+max);if(+rating)w.push(`COALESCE(r.avg,0)>=${+rating}`);if(+disc)w.push(`p.discount_price IS NOT NULL AND (1-p.discount_price/p.price)*100>=${+disc}`);if(instock)w.push('p.stock>0');
const L=x=>String(x).split(',').filter(Boolean);if(brand)add('p.brand=ANY(?)',L(brand));if(colour)add('p.colour=ANY(?)',L(colour));if(material)add('p.material=ANY(?)',L(material));if(occasion)add('p.occasion=ANY(?)',L(occasion));if(size)add("string_to_array(p.sizes,',') && ?::text[]",L(size));
const where=w.length?'WHERE '+w.join(' AND '):'',order=sort==='price_asc'?'COALESCE(p.discount_price,p.price) ASC':sort==='price_desc'?'COALESCE(p.discount_price,p.price) DESC':sort==='new'?'p.id DESC':sort==='rating'?'COALESCE(r.avg,0) DESC':'p.id';
const total=+(await db.query(`SELECT count(*) FROM products p LEFT JOIN (SELECT product_id,round(avg(rating),1) avg FROM reviews GROUP BY product_id) r ON r.product_id=p.id ${where}`,v)).rows[0].count;
const rows=(await db.query(`SELECT p.*,c.name AS category,COALESCE(r.avg,0) AS rating,COALESCE(r.n,0) AS rcount FROM products p JOIN categories c ON c.id=p.category_id LEFT JOIN (SELECT product_id,round(avg(rating),1) avg,count(*)::int n FROM reviews GROUP BY product_id) r ON r.product_id=p.id ${where} ORDER BY ${order} LIMIT ${limit} OFFSET ${(page-1)*limit}`,v)).rows;
r.json({items:rows,page,pages:Math.max(1,Math.ceil(total/limit)),total})}));
app.get('/api/products/:id',wrap(async(q,r)=>{const p=(await db.query('SELECT p.*,c.name AS category FROM products p JOIN categories c ON c.id=p.category_id WHERE p.id=$1',[q.params.id])).rows[0];if(!p)bad('Product not found.',404);
p.reviews=(await db.query('SELECT r.id,r.rating,r.text,r.created_at AS at,u.name FROM reviews r JOIN users u ON u.id=r.user_id WHERE r.product_id=$1 ORDER BY r.id DESC',[p.id])).rows;p.rcount=p.reviews.length;p.rating=p.rcount?Math.round(p.reviews.reduce((s,x)=>s+x.rating,0)/p.rcount*10)/10:0;
p.related=(await db.query('SELECT * FROM products WHERE category_id=$1 AND id<>$2 LIMIT 4',[p.category_id,p.id])).rows;r.json(p)}));
/* ---- cart (persisted per user) ---- */
const cartRows=u=>db.query('SELECT p.id AS product_id,p.name,p.sku,p.image,p.stock,COALESCE(p.discount_price,p.price) AS price,ci.qty FROM cart_items ci JOIN products p ON p.id=ci.product_id WHERE ci.user_id=$1 ORDER BY p.id',[u]).then(x=>x.rows);
const COUPON_Q='SELECT c.* FROM cart_coupons cc JOIN coupons c ON c.code=cc.code WHERE cc.user_id=$1';
// Single pricing function: used for the cart view and again inside the order transaction
function money(items,cp){const sub=items.reduce((s,i)=>s+Number(i.price)*i.qty,0),ok=cp&&sub>=cp.min_subtotal,disc=ok?(cp.type==='pct'?Math.round(sub*cp.value/100):cp.type==='flat'?cp.value:0):0,ship=!items.length||(ok&&cp.type==='ship')||sub-disc>=999?0:49;return{subtotal:sub,discount:disc,shipping:ship,coupon:ok?cp.code:null,total:sub-disc+ship}}
const cartOut=async u=>{const items=await cartRows(u),cp=(await db.query(COUPON_Q,[u])).rows[0];return{items,...money(items,cp)}};
app.get('/api/cart',auth,wrap(async(q,r)=>r.json(await cartOut(q.user.id))));
app.put('/api/cart/:pid',auth,wrap(async(q,r)=>{const qty=Math.floor(+q.body.qty);if(!(qty>=1))bad('Quantity must be at least 1.');
const p=(await db.query('SELECT stock FROM products WHERE id=$1',[q.params.pid])).rows[0];if(!p)bad('Product not found.',404);if(qty>p.stock)bad(`Only ${p.stock} in stock.`,409);
await db.query('INSERT INTO cart_items(user_id,product_id,qty) VALUES($1,$2,$3) ON CONFLICT(user_id,product_id) DO UPDATE SET qty=$3',[q.user.id,q.params.pid,qty]);r.json(await cartOut(q.user.id))}));
app.delete('/api/cart/:pid',auth,wrap(async(q,r)=>{await db.query('DELETE FROM cart_items WHERE user_id=$1 AND product_id=$2',[q.user.id,q.params.pid]);r.json(await cartOut(q.user.id))}));
/* ---- wishlist, coupon, reviews ---- */
const wl=async u=>(await db.query('SELECT p.*,c.name AS category FROM wishlist w JOIN products p ON p.id=w.product_id JOIN categories c ON c.id=p.category_id WHERE w.user_id=$1 ORDER BY w.added DESC',[u])).rows;
app.get('/api/wishlist',auth,wrap(async(q,r)=>r.json(await wl(q.user.id))));
app.post('/api/wishlist/:pid',auth,wrap(async(q,r)=>{await db.query('INSERT INTO wishlist(user_id,product_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[q.user.id,q.params.pid]);r.json(await wl(q.user.id))}));
app.delete('/api/wishlist/:pid',auth,wrap(async(q,r)=>{await db.query('DELETE FROM wishlist WHERE user_id=$1 AND product_id=$2',[q.user.id,q.params.pid]);r.json(await wl(q.user.id))}));
app.post('/api/coupon',auth,wrap(async(q,r)=>{const code=String(q.body.code||'').trim().toUpperCase(),cp=(await db.query('SELECT * FROM coupons WHERE code=$1',[code])).rows[0];if(!cp)bad('That coupon code is not valid.');
const sub=(await cartOut(q.user.id)).subtotal;if(sub<cp.min_subtotal)bad(`Add ₹${cp.min_subtotal-sub} more to use ${code}.`);
await db.query('INSERT INTO cart_coupons(user_id,code) VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET code=$2',[q.user.id,code]);r.json(await cartOut(q.user.id))}));
app.delete('/api/coupon',auth,wrap(async(q,r)=>{await db.query('DELETE FROM cart_coupons WHERE user_id=$1',[q.user.id]);r.json(await cartOut(q.user.id))}));
// Only customers with a delivered order for the product can review it, once per product
app.post('/api/reviews',auth,wrap(async(q,r)=>{const pid=+q.body.product_id,rt=Math.floor(+q.body.rating);if(!(rt>=1&&rt<=5))bad('Choose a rating from 1 to 5.');
const ok=await db.query("SELECT 1 FROM orders o JOIN order_items i ON i.order_id=o.id WHERE o.user_id=$1 AND o.status='Delivered' AND i.product_id=$2 LIMIT 1",[q.user.id,pid]);if(!ok.rowCount)bad('You can review a product once it is delivered.');
const d=await db.query('INSERT INTO reviews(product_id,user_id,rating,text) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',[pid,q.user.id,rt,String(q.body.text||'').trim().slice(0,300)]);if(!d.rowCount)bad('You have already reviewed this product.',409);r.status(201).json({ok:true})}));
/* ---- orders: all money/stock logic runs in one DB transaction ---- */
async function tx(f){const c=await db.connect();try{await c.query('BEGIN');const x=await f(c);await c.query('COMMIT');return x}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}}
app.post('/api/orders',auth,wrap(async(q,r)=>{const {addressId,paymentMethod,simulateFailure}=q.body;if(!['cod','online'].includes(paymentMethod))bad('Choose a payment method.');
const o=await tx(async c=>{const a=(await c.query('SELECT label,line1,city,zip FROM addresses WHERE id=$1 AND user_id=$2',[addressId,q.user.id])).rows[0];if(!a)bad('Select a valid delivery address.');
const items=(await c.query('SELECT p.id,p.name,p.sku,p.stock,COALESCE(p.discount_price,p.price) AS price,ci.qty FROM cart_items ci JOIN products p ON p.id=ci.product_id WHERE ci.user_id=$1 ORDER BY p.id FOR UPDATE OF p',[q.user.id])).rows;
if(!items.length)bad('Your cart is empty.');for(const i of items)if(i.stock<i.qty)bad(`Insufficient stock for ${i.name} (available: ${i.stock}).`,409);
if(paymentMethod==='online'&&simulateFailure)bad('Payment failed. No order was placed.',402);
const cp=(await c.query(COUPON_Q,[q.user.id])).rows[0],m=money(items,cp),no='ORD-'+Date.now().toString(36).toUpperCase()+Math.floor(Math.random()*90+10);
const ord=(await c.query('INSERT INTO orders(order_no,user_id,address,payment_method,payment_status,subtotal,discount,shipping,coupon,total) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *',[no,q.user.id,a,paymentMethod,paymentMethod==='cod'?'Pending (COD)':'Paid (simulated)',m.subtotal,m.discount,m.shipping,m.coupon,m.total])).rows[0];
for(const i of items){await c.query('INSERT INTO order_items(order_id,product_id,name,sku,price,qty) VALUES($1,$2,$3,$4,$5,$6)',[ord.id,i.id,i.name,i.sku,i.price,i.qty]);await c.query('UPDATE products SET stock=stock-$1 WHERE id=$2',[i.qty,i.id])}
await c.query('DELETE FROM cart_items WHERE user_id=$1',[q.user.id]);await c.query('DELETE FROM cart_coupons WHERE user_id=$1',[q.user.id]);await c.query("INSERT INTO order_history(order_id,status) VALUES($1,'Placed')",[ord.id]);return ord});
r.status(201).json(o)}));
const orderFull=async o=>{o.items=(await db.query('SELECT * FROM order_items WHERE order_id=$1 ORDER BY id',[o.id])).rows;o.history=(await db.query('SELECT status,at FROM order_history WHERE order_id=$1 ORDER BY id',[o.id])).rows;return o};
app.get('/api/orders',auth,wrap(async(q,r)=>r.json((await db.query('SELECT * FROM orders WHERE user_id=$1 ORDER BY id DESC',[q.user.id])).rows)));
app.get('/api/orders/:id',auth,wrap(async(q,r)=>{const o=(await db.query('SELECT * FROM orders WHERE id=$1 AND ($2 OR user_id=$3)',[q.params.id,q.user.role==='admin',q.user.id])).rows[0];if(!o)bad('Order not found.',404);r.json(await orderFull(o))}));
// Cancels once: row lock + stock_restored flag make repeat/concurrent cancels safe
const cancel=(id,uid)=>tx(async c=>{const o=(await c.query('SELECT * FROM orders WHERE id=$1 FOR UPDATE',[id])).rows[0];if(!o||(uid&&o.user_id!==uid))bad('Order not found.',404);
if(o.status==='Delivered'||o.status==='Cancelled')bad(`A ${o.status.toLowerCase()} order cannot be cancelled.`,409);if(uid&&!['Placed','Confirmed'].includes(o.status))bad('This order can no longer be cancelled.',409);
if(!o.stock_restored)await c.query('UPDATE products p SET stock=p.stock+oi.qty FROM order_items oi WHERE oi.order_id=$1 AND oi.product_id=p.id',[id]);
await c.query("UPDATE orders SET status='Cancelled',stock_restored=true WHERE id=$1",[id]);await c.query("INSERT INTO order_history(order_id,status) VALUES($1,'Cancelled')",[id])});
app.post('/api/orders/:id/cancel',auth,wrap(async(q,r)=>{await cancel(q.params.id,q.user.id);r.json({ok:true})}));
/* ---- admin ---- */
const A=[auth,admin];
app.get('/api/admin/stats',A,wrap(async(q,r)=>{const n=async s=>+(await db.query(s)).rows[0].n;r.json({products:await n('SELECT count(*) n FROM products'),customers:await n("SELECT count(*) n FROM users WHERE role='customer'"),orders:await n('SELECT count(*) n FROM orders'),
pending:await n("SELECT count(*) n FROM orders WHERE status IN('Placed','Confirmed','Processing')"),revenue:await n("SELECT COALESCE(sum(total),0) n FROM orders WHERE status<>'Cancelled'")})}));
const prodOk=b=>{need(b,'name','sku','price','category_id');if(!(+b.price>0))bad('Price must be greater than 0.');if(b.discount_price&&+b.discount_price>=+b.price)bad('Discount price must be below price.');if(!(Math.floor(+b.stock)>=0))bad('Stock cannot be negative.')};
const pv=b=>[b.sku,b.name,b.description||'',b.price,b.discount_price||null,Math.floor(+b.stock),b.image||'',b.category_id,b.brand||'',b.colour||'',b.sizes||'',b.material||'',b.occasion||''];
app.post('/api/admin/products',A,wrap(async(q,r)=>{prodOk(q.body);r.status(201).json((await db.query('INSERT INTO products(sku,name,description,price,discount_price,stock,image,category_id,brand,colour,sizes,material,occasion) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *',pv(q.body))).rows[0])}));
app.put('/api/admin/products/:id',A,wrap(async(q,r)=>{prodOk(q.body);const x=await db.query('UPDATE products SET sku=$1,name=$2,description=$3,price=$4,discount_price=$5,stock=$6,image=$7,category_id=$8,brand=$9,colour=$10,sizes=$11,material=$12,occasion=$13 WHERE id=$14 RETURNING *',[...pv(q.body),q.params.id]);if(!x.rowCount)bad('Product not found.',404);r.json(x.rows[0])}));
app.delete('/api/admin/products/:id',A,wrap(async(q,r)=>{await db.query('DELETE FROM products WHERE id=$1',[q.params.id]);r.status(204).end()}));
app.post('/api/admin/categories',A,wrap(async(q,r)=>{need(q.body,'name');r.status(201).json((await db.query('INSERT INTO categories(name,image,offer) VALUES($1,$2,$3) RETURNING *',[q.body.name.trim(),imgOk(q.body.image),String(q.body.offer||'').slice(0,40)])).rows[0])}));
app.put('/api/admin/categories/:id',A,wrap(async(q,r)=>{need(q.body,'name');r.json((await db.query('UPDATE categories SET name=$1,image=$2,offer=$3 WHERE id=$4 RETURNING *',[q.body.name.trim(),imgOk(q.body.image),String(q.body.offer||'').slice(0,40),q.params.id])).rows[0])}));
const BN='SELECT b.*,c.name AS category FROM banners b LEFT JOIN categories c ON c.id=b.category_id';
app.get('/api/banners',wrap(async(q,r)=>r.json((await db.query(BN+' WHERE b.active ORDER BY b.position,b.id')).rows)));
app.get('/api/admin/banners',A,wrap(async(q,r)=>r.json((await db.query(BN+' ORDER BY b.position,b.id')).rows)));
const bv=b=>{need(b,'title');return[b.kicker||'',b.title.trim(),b.subtitle||'',b.button_text||'Shop now',b.category_id||null,imgOk(b.image),b.color||'',+b.position||0,b.active!==false&&b.active!=='false']};
app.post('/api/admin/banners',A,wrap(async(q,r)=>r.status(201).json((await db.query('INSERT INTO banners(kicker,title,subtitle,button_text,category_id,image,color,position,active) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *',bv(q.body))).rows[0])));
app.put('/api/admin/banners/:id',A,wrap(async(q,r)=>{const x=await db.query('UPDATE banners SET kicker=$1,title=$2,subtitle=$3,button_text=$4,category_id=$5,image=$6,color=$7,position=$8,active=$9 WHERE id=$10 RETURNING *',[...bv(q.body),q.params.id]);if(!x.rowCount)bad('Banner not found.',404);r.json(x.rows[0])}));
app.delete('/api/admin/banners/:id',A,wrap(async(q,r)=>{await db.query('DELETE FROM banners WHERE id=$1',[q.params.id]);r.status(204).end()}));
app.delete('/api/admin/categories/:id',A,wrap(async(q,r)=>{await db.query('DELETE FROM categories WHERE id=$1',[q.params.id]);r.status(204).end()}));
app.get('/api/admin/orders',A,wrap(async(q,r)=>r.json((await db.query("SELECT o.*,u.name AS customer FROM orders o JOIN users u ON u.id=o.user_id WHERE ($1='' OR o.order_no ILIKE '%'||$1||'%' OR u.name ILIKE '%'||$1||'%') ORDER BY o.id DESC",[q.query.search||''])).rows)));
app.patch('/api/admin/orders/:id/status',A,wrap(async(q,r)=>{const s=q.body.status;if(!STATUSES.includes(s))bad('Invalid status.');if(s==='Cancelled'){await cancel(q.params.id,null);return r.json({ok:true})}
const x=await db.query("UPDATE orders SET status=$1 WHERE id=$2 AND status NOT IN('Delivered','Cancelled') RETURNING id",[s,q.params.id]);if(!x.rowCount)bad('Order not found or already finished.',409);
await db.query('INSERT INTO order_history(order_id,status) VALUES($1,$2)',[q.params.id,s]);r.json({ok:true})}));
app.get('/api/admin/customers',A,wrap(async(q,r)=>r.json((await db.query("SELECT u.id,u.name,u.email,u.phone,u.created_at,count(o.id)::int AS orders FROM users u LEFT JOIN orders o ON o.user_id=u.id WHERE u.role='customer' GROUP BY u.id ORDER BY u.id")).rows)));
app.get('/api/admin/customers/:id/orders',A,wrap(async(q,r)=>r.json((await db.query('SELECT * FROM orders WHERE user_id=$1 ORDER BY id DESC',[q.params.id])).rows)));
/* ---- errors: one consistent shape ---- */
app.get('/api/facets',wrap(async(q,r)=>{const d=async c=>(await db.query(`SELECT DISTINCT ${c} AS v FROM products WHERE ${c}<>'' ORDER BY 1`)).rows.map(x=>x.v);
r.json({brand:await d('brand'),colour:await d('colour'),material:await d('material'),occasion:await d('occasion'),size:(await db.query("SELECT DISTINCT unnest(string_to_array(sizes,',')) AS v FROM products WHERE sizes<>'' ORDER BY 1")).rows.map(x=>x.v)})}));
// Site settings (logo, name, colours, contact) are editable by the admin
const SKEYS=['site_name','tagline','logo','announce','primary','dark','footer_about','email','phone','address'];
app.get('/api/settings',wrap(async(q,r)=>{const o={};(await db.query('SELECT key,value FROM settings')).rows.forEach(x=>o[x.key]=x.value);r.json(o)}));
app.put('/api/admin/settings',A,wrap(async(q,r)=>{for(const k of SKEYS){if(q.body[k]===undefined)continue;let val=String(q.body[k]).slice(0,k==='logo'?800000:300);
if((k==='primary'||k==='dark')&&!/^#[0-9a-f]{6}$/i.test(val))bad('Colours must look like #e0117a.');if(k==='logo'&&val&&!val.startsWith('/'))val=imgOk(val);
await db.query('INSERT INTO settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=$2',[k,val])}r.json({ok:true})}));
app.use('/api',(q,r)=>r.status(404).json({error:{message:'Not found'}}));
app.use((e,q,r,n)=>{const m={'23505':'That value already exists.','23503':'It is still referenced by other data.','23514':'A value is out of range.'};
const s=e.status||(m[e.code]?409:500);if(s===500)console.error(e);r.status(s).json({error:{message:e.status?e.message:m[e.code]||'Something went wrong.'}})});
app.listen(process.env.PORT||3000,()=>console.log('API on port '+(process.env.PORT||3000)));
