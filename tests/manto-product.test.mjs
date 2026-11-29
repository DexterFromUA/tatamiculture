import test from 'node:test'
import assert from 'node:assert/strict'
import { parse } from 'node-html-parser'
import { parseMantoProduct } from '../supabase/functions/crm-import-manto/product.ts'

function parseProduct(descriptionMeta, descriptionBlock = '') {
  const html = `
    <meta property="og:title" content="MANTO fixture">
    <meta property="og:description" content="${descriptionMeta}">
    ${descriptionBlock}
    <script>
      var product_data = {"product_id":"3720","currency":"EUR","sizes":{"M":{"name":"M"}}};
      var trust_level = 0;
    </script>
  `
  return parseMantoProduct(html, '3720', 'https://www.mantoshop.eu/product-eng-3720-fixture.html', '2026-11-29T00:00:00Z', parse)
}

test('Manto import reads the visible description when quotes truncate the metadata', () => {
  const product = parseProduct('Supplier collaboration\n"2 in 1" shorts', `
    <div class="product_name__block --description mt-3">
      <ul>
        <li>Supplier collaboration</li>
        <li>"2 in 1" shorts</li>
        <li>Inside pocket &amp; drawstring</li>
        <li>92% polyester, 8% elastane</li>
      </ul>
    </div>
  `)
  assert.ok(product)
  assert.equal(product.description, 'Supplier collaboration\n"2 in 1" shorts\nInside pocket & drawstring')
  assert.equal(product.composition, '92% polyester, 8% elastane')
})

test('Manto import falls back to metadata when the visible description is unavailable', () => {
  const product = parseProduct('Short sleeve rashguard\nFlat seams\n84% polyester, 16% elastane')
  assert.ok(product)
  assert.equal(product.description, 'Short sleeve rashguard\nFlat seams')
  assert.equal(product.composition, '84% polyester, 16% elastane')
})
