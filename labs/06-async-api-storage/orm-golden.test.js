import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { erdToOrm } from '../../site/js/utils/erd-orm.js';

// Golden Sequelize models and Prisma schema of one ERD (1:N, composite keys, M:N), ru and en notes. Refresh with UPDATE_GOLDEN=1.
const DIR = new URL('./golden-orm/', import.meta.url);
const SOURCE = [
  'diagram erd "Shop"',
  'entity Customer {',
  '  id int pk',
  '  email varchar(120) unique notnull',
  '  first_name string ak1',
  '  last_name string ak1',
  '}',
  'entity Order {',
  '  id bigint pk',
  '  customer_id int -> Customer',
  '  total numeric(10,2) notnull',
  '  paid bool',
  '}',
  'entity Item {',
  '  order_id bigint pk -> Order',
  '  line int pk',
  '  sku string',
  '}',
  'entity Product {',
  '  id int pk',
  '  title text notnull',
  '  added datetime',
  '}',
  'entity Tag {',
  '  id int pk',
  '  label varchar(30) unique',
  '}',
  'relationship Customer 1:N Order',
  'relationship Order 1:N Item',
  'relationship Item N:M Customer',
  'relationship Product N:M Tag',
].join(String.fromCharCode(10));

for (const [format, extension] of [
  ['sequelize', 'js'],
  ['prisma', 'prisma'],
]) {
  for (const lang of ['ru', 'en']) {
    test(`golden ORM ${format} ${lang}`, () => {
      const { ok, code } = erdToOrm(SOURCE, format, lang);
      assert.equal(ok, true);
      const file = new URL(`shop.${format}.${lang}.golden.${extension}.txt`, DIR);
      if (process.env.UPDATE_GOLDEN || !existsSync(file)) {
        mkdirSync(DIR, { recursive: true });
        writeFileSync(file, `${code}\n`);
      }
      assert.equal(`${code}\n`, readFileSync(file, 'utf8'));
    });
  }
}
