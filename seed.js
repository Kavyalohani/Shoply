require('dotenv').config();const {Pool}=require('pg'),bcrypt=require('bcryptjs');const db=new Pool({connectionString:process.env.DATABASE_URL});
const CATS=['Sarees','Kurtis & Suits','Western Wear','Jewellery','Bags','Footwear','Beauty'],CODE=['SAR','KUR','WST','JWL','BAG','FTW','BTY'];
// [name, category number, price, discount price, stock, emoji]
const P=[['Banarasi Silk Saree',1,6499,4999,10,'🥻'],['Cotton Handloom Saree',1,2299,1799,18,'🥻'],['Georgette Party Saree',1,3199,null,12,'🥻'],['Chiffon Floral Saree',1,1899,1499,25,'🥻'],
['Embroidered Anarkali Kurti',2,1899,1499,20,'👗'],['Cotton Straight Kurta Set',2,1599,null,30,'👗'],['Chikankari Kurti',2,2199,1799,14,'👗'],['Palazzo Suit Set',2,2599,2099,9,'👗'],
['Floral Midi Dress',3,2799,2199,15,'👗'],['Satin Wrap Top',3,999,799,35,'👚'],['High-Waist Jeans',3,1899,1499,22,'👖'],['Pastel Blazer',3,3299,2699,8,'🧥'],['Knit Crop Cardigan',3,1499,null,16,'🧶'],
['Pearl Drop Earrings',4,1299,999,25,'💎'],['Rose Gold Bracelet',4,1799,1499,12,'📿'],['Kundan Choker Set',4,3499,2799,7,'📿'],['Heart Pendant Necklace',4,1599,null,30,'💖'],
['Pastel Tote Bag',5,1999,1599,20,'👜'],['Quilted Sling Bag',5,1799,1399,14,'👛'],['Mini Clutch',5,1299,null,18,'👝'],['Everyday Backpack',5,2199,1799,11,'🎒'],
['Strappy Heels',6,2999,2399,8,'👠'],['Block Heel Sandals',6,2499,null,12,'👡'],['Ballet Flats',6,1599,1199,20,'🥿'],['Kolhapuri Chappals',6,999,799,26,'👡'],
['Rose Lip Gloss Trio',7,899,699,45,'💄'],['Glow Face Serum',7,1199,899,22,'🧴'],['Blush Perfume 50ml',7,2499,1999,9,'🌸'],['Makeup Brush Set',7,1399,null,18,'🖌️']];
(async()=>{const h=p=>bcrypt.hashSync(p,10);
await db.query(`INSERT INTO users(name,email,password_hash,role) VALUES('Admin','admin@shop.com',$1,'admin'),('Demo Customer','customer@shop.com',$2,'customer') ON CONFLICT DO NOTHING`,[h('admin123'),h('customer123')]);
for(const c of CATS)await db.query('INSERT INTO categories(name) VALUES($1) ON CONFLICT DO NOTHING',[c]);
const A={br:['Shoply Studio','Aarya','Nyra','Mira & Co'],co:['Pink','Maroon','Black','Beige','Blue','Green','Red','Peach'],sz:['Free size','S,M,L,XL','S,M,L,XL','One size','One size','36,37,38,39,40','One size'],ma:[['Silk','Cotton'],['Cotton','Rayon'],['Polyester','Denim'],['Gold plated','Alloy'],['Faux leather','Canvas'],['Synthetic','Leather'],['Mineral','Herbal']],oc:['Casual','Festive','Party','Work','Wedding']};
const OFF=['30-60% OFF','40-70% OFF','30-50% OFF','Min. 40% OFF','30-80% OFF','30-70% OFF','Up to 25% OFF'];for(const [i,c] of CATS.entries())await db.query('UPDATE categories SET offer=$1 WHERE name=$2 AND offer=\'\'',[OFF[i],c]);
const SET=[['site_name','Shoply'],['tagline','Fashion & beauty, made for her'],['logo','/logo.png'],['announce','FREE DELIVERY OVER ₹999 · USE CODE WELCOME10'],['primary','#e0117a'],['dark','#4a0b4f'],['footer_about','A demo store for a technical assessment.'],['email','support@shoply.demo'],['phone','011-4000-0000'],['address','21 Connaught Place, New Delhi, India']];
for(const [k,v] of SET)await db.query('INSERT INTO settings(key,value) VALUES($1,$2) ON CONFLICT DO NOTHING',[k,v]);
const n={};for(const [i,p] of P.entries()){n[p[1]]=(n[p[1]]||0)+1;
await db.query('INSERT INTO products(sku,name,description,price,discount_price,stock,category_id,image,brand,colour,sizes,material,occasion) VALUES($1,$2,$3,$4,$5,$6,(SELECT id FROM categories WHERE name=$7),$8,$9,$10,$11,$12,$13) ON CONFLICT DO NOTHING',['SKU-'+CODE[p[1]-1]+'-'+(100+n[p[1]]),p[0],'Premium quality '+p[0].toLowerCase()+', carefully checked and backed by a 7-day return policy.',p[2],p[3],p[4],CATS[p[1]-1],p[5],A.br[i%4],A.co[i%8],A.sz[p[1]-1],A.ma[p[1]-1][i%2],A.oc[i%5]])}
await db.query("INSERT INTO coupons VALUES('WELCOME10','pct',10,0),('GLOW200','flat',200,1500),('FREESHIP','ship',0,0) ON CONFLICT DO NOTHING");
for(const [nm,rt,tx] of [['Banarasi Silk Saree',5,'Gorgeous silk, the zari work is beautiful!'],['Embroidered Anarkali Kurti',4,'Lovely fit and the embroidery is so pretty.'],['Floral Midi Dress',5,'Fits beautifully, the fabric is soft.']])
await db.query("INSERT INTO reviews(product_id,user_id,rating,text) SELECT p.id,u.id,$2,$3 FROM products p, users u WHERE p.name=$1 AND u.email='customer@shop.com' ON CONFLICT DO NOTHING",[nm,rt,tx]);
for(const [i,b] of [['END OF SEASON SALE','Western wear up to 30% off','Dresses, tops and more','Western Wear','linear-gradient(110deg,#5b2a6e,#b83b5e)'],['THE ETHNIC EDIT','Sarees and kurtis you will love','Festive favourites','Sarees','linear-gradient(110deg,#a63a5c,#e9805a)'],['ACCESSORISE','Jewellery, bags and footwear','Finish the look','Jewellery','linear-gradient(110deg,#33264f,#8a5fa8)']].entries())
await db.query("INSERT INTO banners(kicker,title,subtitle,category_id,color,position) SELECT $1,$2,$3,(SELECT id FROM categories WHERE name=$4),$5,$6 WHERE NOT EXISTS(SELECT 1 FROM banners WHERE title=$2)",[b[0],b[1],b[2],b[3],b[4],i+1]);
console.log('Seeded.');await db.end()})().catch(e=>{console.error(e);process.exit(1)});
