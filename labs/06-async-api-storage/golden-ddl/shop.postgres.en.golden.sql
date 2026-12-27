CREATE TABLE "Customer" (
  "id" integer NOT NULL,
  "email" varchar(120) NOT NULL,
  "first_name" text,
  "last_name" text,
  PRIMARY KEY ("id"),
  UNIQUE ("email"),
  UNIQUE ("first_name", "last_name")
);

CREATE TABLE "Order" (
  "id" bigint NOT NULL,
  "customer_id" integer,
  "total" numeric(10,2) NOT NULL,
  "paid" boolean,
  PRIMARY KEY ("id"),
  FOREIGN KEY ("customer_id") REFERENCES "Customer" ("id")
);

CREATE TABLE "Item" (
  "order_id" bigint NOT NULL,
  "line" integer NOT NULL,
  "sku" text,
  PRIMARY KEY ("order_id", "line"),
  FOREIGN KEY ("order_id") REFERENCES "Order" ("id")
);

CREATE INDEX "Order_customer_id_idx" ON "Order" ("customer_id");

-- relationship Item N:M with Customer needs a junction table, not created because it is not drawn
