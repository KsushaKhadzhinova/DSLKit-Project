PRAGMA foreign_keys = ON;

CREATE TABLE "Customer" (
  "id" INTEGER NOT NULL,
  "email" TEXT NOT NULL,
  "first_name" TEXT,
  "last_name" TEXT,
  PRIMARY KEY ("id"),
  UNIQUE ("email"),
  UNIQUE ("first_name", "last_name")
);

CREATE TABLE "Order" (
  "id" INTEGER NOT NULL,
  "customer_id" INTEGER,
  "total" NUMERIC NOT NULL,
  "paid" INTEGER,
  PRIMARY KEY ("id"),
  FOREIGN KEY ("customer_id") REFERENCES "Customer" ("id")
);

CREATE TABLE "Item" (
  "order_id" INTEGER NOT NULL,
  "line" INTEGER NOT NULL,
  "sku" TEXT,
  PRIMARY KEY ("order_id", "line"),
  FOREIGN KEY ("order_id") REFERENCES "Order" ("id")
);

CREATE INDEX "Order_customer_id_idx" ON "Order" ("customer_id");

-- relationship Item N:M with Customer needs a junction table, not created because it is not drawn
