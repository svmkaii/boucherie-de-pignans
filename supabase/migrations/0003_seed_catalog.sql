-- ============================================================
-- NOQTA POS — Migration 0003
-- Seed catalogue réaliste : boucherie + épicerie du village
-- Idempotent : ne réinsère pas un produit déjà présent (par nom)
-- ============================================================

with cat as (
  select
    (select id from public.categories where name = 'Viandes')      as viandes,
    (select id from public.categories where name = 'Épices')       as epices,
    (select id from public.categories where name = 'Boissons')     as boissons,
    (select id from public.categories where name = 'Cosmétiques')  as cosmetiques
),
seed (name, price_ttc, vat_rate, cat_key, stock, unit, icon) as (
  values
    -- ================== BŒUF ==================
    ('Entrecôte de bœuf',          28.90, 5.5, 'viandes', 12,  'kg',    '🥩'),
    ('Faux-filet de bœuf',         26.50, 5.5, 'viandes', 10,  'kg',    '🥩'),
    ('Rumsteak',                   22.90, 5.5, 'viandes',  9,  'kg',    '🥩'),
    ('Bavette d''aloyau',          19.50, 5.5, 'viandes',  7,  'kg',    '🥩'),
    ('Onglet de bœuf',             21.00, 5.5, 'viandes',  5,  'kg',    '🥩'),
    ('Côte de bœuf',               32.00, 5.5, 'viandes',  8,  'kg',    '🍖'),
    ('Tournedos',                  39.90, 5.5, 'viandes',  4,  'kg',    '🥩'),
    ('Steak haché 5%',             14.90, 5.5, 'viandes', 15,  'kg',    '🥩'),
    ('Steak haché 15%',            11.50, 5.5, 'viandes', 18,  'kg',    '🥩'),
    ('Bourguignon de bœuf',        14.90, 5.5, 'viandes', 12,  'kg',    '🍖'),
    ('Pot-au-feu',                 12.50, 5.5, 'viandes', 10,  'kg',    '🍖'),
    ('Joue de bœuf',               16.90, 5.5, 'viandes',  6,  'kg',    '🍖'),

    -- ================== AGNEAU ==================
    ('Côtelettes d''agneau',       28.50, 5.5, 'viandes',  8,  'kg',    '🍖'),
    ('Gigot d''agneau',            22.90, 5.5, 'viandes',  6,  'kg',    '🍖'),
    ('Épaule d''agneau',           17.90, 5.5, 'viandes',  5,  'kg',    '🍖'),
    ('Souris d''agneau',           24.50, 5.5, 'viandes',  4,  'kg',    '🍖'),
    ('Brochettes d''agneau',       21.50, 5.5, 'viandes',  6,  'kg',    '🍖'),

    -- ================== VEAU ==================
    ('Côte de veau',               26.90, 5.5, 'viandes',  6,  'kg',    '🍖'),
    ('Escalope de veau',           32.50, 5.5, 'viandes',  5,  'kg',    '🍖'),
    ('Blanquette de veau',         16.90, 5.5, 'viandes',  8,  'kg',    '🍖'),
    ('Rôti de veau',               24.50, 5.5, 'viandes',  4,  'kg',    '🍖'),
    ('Osso buco',                  18.50, 5.5, 'viandes',  5,  'kg',    '🍖'),

    -- ================== PORC ==================
    ('Côte de porc',                9.90, 5.5, 'viandes', 14,  'kg',    '🍖'),
    ('Filet mignon de porc',       14.90, 5.5, 'viandes',  6,  'kg',    '🍖'),
    ('Échine de porc',              9.50, 5.5, 'viandes', 10,  'kg',    '🍖'),
    ('Rôti de porc',               11.90, 5.5, 'viandes',  7,  'kg',    '🍖'),
    ('Travers de porc',             8.90, 5.5, 'viandes',  9,  'kg',    '🍖'),
    ('Chipolatas',                 11.50, 5.5, 'viandes', 12,  'kg',    '🌭'),
    ('Merguez',                    12.90, 5.5, 'viandes', 14,  'kg',    '🌭'),
    ('Saucisses de Toulouse',      11.90, 5.5, 'viandes', 10,  'kg',    '🌭'),

    -- ================== CHARCUTERIE (à la pièce) ==================
    ('Saucisson sec 250g',          7.50, 5.5, 'viandes', 20,  'piece', '🥩'),
    ('Jambon blanc 4 tranches',     4.50, 5.5, 'viandes', 25,  'piece', '🥩'),
    ('Jambon de Parme 100g',        4.90, 5.5, 'viandes', 18,  'piece', '🥩'),
    ('Lardons fumés 200g',          3.50, 5.5, 'viandes', 30,  'piece', '🥓'),
    ('Pâté de campagne 200g',       4.20, 5.5, 'viandes', 22,  'piece', '🥩'),
    ('Rillettes du Mans 220g',      4.80, 5.5, 'viandes', 16,  'piece', '🥩'),

    -- ================== VOLAILLE ==================
    ('Poulet fermier entier',       9.90, 5.5, 'viandes',  8,  'kg',    '🍗'),
    ('Cuisses de poulet',           7.50, 5.5, 'viandes', 12,  'kg',    '🍗'),
    ('Filets de poulet',           12.90, 5.5, 'viandes',  9,  'kg',    '🍗'),
    ('Pilons de poulet',            5.90, 5.5, 'viandes', 10,  'kg',    '🍗'),
    ('Magret de canard',           22.50, 5.5, 'viandes',  6,  'kg',    '🍗'),
    ('Cuisse de canard confite',    8.90, 5.5, 'viandes', 14,  'piece', '🍗'),
    ('Lapin entier',               13.90, 5.5, 'viandes',  4,  'kg',    '🐰'),

    -- ================== ÉPICES ==================
    ('Sel de Camargue 1kg',         5.90, 5.5, 'epices',  20,  'piece', '🧂'),
    ('Poivre noir moulu 100g',      4.90, 5.5, 'epices',  18,  'piece', '🌶️'),
    ('Paprika doux 50g',            3.50, 5.5, 'epices',  15,  'piece', '🌶️'),
    ('Cumin moulu 50g',             3.90, 5.5, 'epices',  12,  'piece', '🌶️'),
    ('Curry doux 50g',              3.90, 5.5, 'epices',  14,  'piece', '🌶️'),
    ('Herbes de Provence 50g',      3.20, 5.5, 'epices',  25,  'piece', '🌿'),
    ('Thym de Provence 30g',        2.90, 5.5, 'epices',  20,  'piece', '🌿'),
    ('Laurier sauce 20g',           2.50, 5.5, 'epices',  18,  'piece', '🌿'),
    ('Piment d''Espelette AOP 40g', 8.90, 5.5, 'epices',  10,  'piece', '🌶️'),
    ('Ras el hanout 50g',           5.50, 5.5, 'epices',  12,  'piece', '🌶️'),
    ('Origan 30g',                  2.90, 5.5, 'epices',  16,  'piece', '🌿'),
    ('Romarin 30g',                 2.90, 5.5, 'epices',  14,  'piece', '🌿'),
    ('Ail en poudre 60g',           3.50, 5.5, 'epices',  18,  'piece', '🧄'),

    -- ================== BOISSONS NON ALCOOLISÉES (5.5%) ==================
    ('Eau Cristaline 1.5L',         0.55, 5.5, 'boissons', 60, 'piece', '💧'),
    ('Eau Évian 1.5L',              1.20, 5.5, 'boissons', 30, 'piece', '💧'),
    ('Perrier 1L',                  1.50, 5.5, 'boissons', 24, 'piece', '💧'),
    ('San Pellegrino 1L',           1.95, 5.5, 'boissons', 18, 'piece', '💧'),
    ('Coca-Cola 33cl',              1.30, 5.5, 'boissons', 48, 'piece', '🥤'),
    ('Coca-Cola 1.5L',              2.40, 5.5, 'boissons', 30, 'piece', '🥤'),
    ('Coca Zero 1.5L',              2.40, 5.5, 'boissons', 24, 'piece', '🥤'),
    ('Orangina 1.5L',               2.50, 5.5, 'boissons', 20, 'piece', '🥤'),
    ('Ice Tea pêche 1.5L',          2.20, 5.5, 'boissons', 20, 'piece', '🥤'),
    ('Schweppes Tonic 1L',          1.95, 5.5, 'boissons', 16, 'piece', '🥤'),
    ('Tropicana orange 1L',         3.50, 5.5, 'boissons', 14, 'piece', '🧃'),
    ('Jus de pomme bio 1L',         2.90, 5.5, 'boissons', 12, 'piece', '🧃'),
    ('Lait demi-écrémé 1L',         1.10, 5.5, 'boissons', 25, 'piece', '🥛'),
    ('Café moulu Carte Noire 250g', 4.90, 5.5, 'boissons', 18, 'piece', '☕'),

    -- ================== ALCOOLS (20%) ==================
    ('Côtes de Provence rouge 75cl',8.90, 20,  'boissons', 18, 'piece', '🍷'),
    ('Côtes de Provence rosé 75cl', 7.50, 20,  'boissons', 24, 'piece', '🍷'),
    ('Cassis blanc AOP 75cl',      12.50, 20,  'boissons', 10, 'piece', '🍷'),
    ('Heineken 33cl',               1.50, 20,  'boissons', 48, 'piece', '🍺'),
    ('1664 33cl',                   1.40, 20,  'boissons', 48, 'piece', '🍺'),
    ('Pastis 51 1L',               21.90, 20,  'boissons',  8, 'piece', '🍶'),

    -- ================== COSMÉTIQUES (20%) ==================
    ('Savon de Marseille 300g',     3.90, 20,  'cosmetiques', 20, 'piece', '🧼'),
    ('Savon olive Provence 100g',   2.50, 20,  'cosmetiques', 25, 'piece', '🧼'),
    ('Shampoing solide herbal 80g', 6.90, 20,  'cosmetiques', 12, 'piece', '🌿'),
    ('Crème mains Provence 50ml',   4.90, 20,  'cosmetiques', 18, 'piece', '🌸'),
    ('Eau de Cologne lavande 100ml',8.90, 20,  'cosmetiques', 10, 'piece', '🌸')
)
insert into public.products (name, price_ttc, vat_rate, category_id, stock, unit, icon)
select
  s.name,
  s.price_ttc::numeric(10,2),
  s.vat_rate::numeric(4,2),
  case s.cat_key
    when 'viandes'     then cat.viandes
    when 'epices'      then cat.epices
    when 'boissons'    then cat.boissons
    when 'cosmetiques' then cat.cosmetiques
  end,
  s.stock::numeric(10,3),
  s.unit::product_unit,
  s.icon
from seed cross join cat
where not exists (
  select 1 from public.products p where p.name = s.name
);
