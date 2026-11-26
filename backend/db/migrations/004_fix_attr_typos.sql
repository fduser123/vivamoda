-- ============================================================
-- 004 · Corrección de atributos de prenda
--
-- extract_attrs.py guardó un producto con garment_type = 'jjoya'. Es un
-- typo que el gold set de 200 consultas dejó visible: generaba consultas
-- imposibles ("jjoya dorado") y cuatro fallos de recuperación. Se corrige en
-- la base para que una instalación limpia y la base de desarrollo coincidan.
-- ============================================================

UPDATE product_ai_attrs
SET garment_type = 'joya'
WHERE lower(garment_type) = 'jjoya';
