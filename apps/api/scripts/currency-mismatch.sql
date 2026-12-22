-- Records priced or held in a currency other than their business's currency.
-- Report only: nothing is rewritten. Orders reject items listed here.
SELECT t.id AS tenant_id, t.default_currency, 'catalog_item' AS kind, i.id, i.sku AS label, i.currency
  FROM public.catalog_items i JOIN public.tenants t ON t.id = i.tenant_id
 WHERE i.currency IS DISTINCT FROM t.default_currency
UNION ALL
SELECT t.id, t.default_currency, 'customer', c.id, c.display_name, c.currency
  FROM public.customers c JOIN public.tenants t ON t.id = c.tenant_id
 WHERE c.currency IS DISTINCT FROM t.default_currency
 ORDER BY 1, 3, 5;
