import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { erdToDdl } from '../../site/js/utils/erd-ddl.js';

// Golden DDL of one ERD: PostgreSQL (main) and SQLite (export), ru and en notes. Refresh with UPDATE_GOLDEN=1.
const DIR = new URL('./golden-ddl/', import.meta.url);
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
  'relationship Customer 1:N Order',
  'relationship Order 1:N Item',
  'relationship Item N:M Customer',
].join(String.fromCharCode(10));

for (const dialect of ['postgres', 'sqlite']) {
  for (const lang of ['ru', 'en']) {
    test(`golden DDL ${dialect} ${lang}`, () => {
      const { ok, ddl } = erdToDdl(SOURCE, lang, dialect);
      assert.equal(ok, true);
      const file = new URL(`shop.${dialect}.${lang}.golden.sql`, DIR);
      if (process.env.UPDATE_GOLDEN === '1') {
        mkdirSync(DIR, { recursive: true });
        writeFileSync(file, `${ddl}\n`);
      }
      assert.ok(existsSync(file), `${dialect}.${lang} golden file is missing: run UPDATE_GOLDEN=1`);
      assert.equal(`${ddl}\n`, readFileSync(file, 'utf8'));
    });
  }
}
