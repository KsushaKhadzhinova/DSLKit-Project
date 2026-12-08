CREATE TABLE dwh.dim_date (
  date_key integer PRIMARY KEY,
  full_date date NOT NULL UNIQUE,
  year smallint NOT NULL,
  quarter smallint NOT NULL CHECK (quarter BETWEEN 1 AND 4),
  month smallint NOT NULL CHECK (month BETWEEN 1 AND 12),
  day smallint NOT NULL CHECK (day BETWEEN 1 AND 31),
  iso_week smallint NOT NULL CHECK (iso_week BETWEEN 1 AND 53),
  iso_day_of_week smallint NOT NULL CHECK (iso_day_of_week BETWEEN 1 AND 7),
  is_weekend boolean NOT NULL
);

CREATE TABLE dwh.dim_notation (
  notation_key smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  notation varchar(10) NOT NULL UNIQUE
);

CREATE TABLE dwh.dim_user_bucket (
  bucket_key smallint PRIMARY KEY,
  label varchar(20) NOT NULL UNIQUE,
  min_diagrams integer NOT NULL CHECK (min_diagrams >= 0),
  max_diagrams integer CHECK (max_diagrams IS NULL OR max_diagrams >= min_diagrams)
);

INSERT INTO dwh.dim_user_bucket (bucket_key, label, min_diagrams, max_diagrams) VALUES
  (1, '0 diagrams', 0, 0),
  (2, '1-2 diagrams', 1, 2),
  (3, '3-9 diagrams', 3, 9),
  (4, '10+ diagrams', 10, NULL);

CREATE TABLE dwh.fact_diagrams_daily (
  date_key integer NOT NULL REFERENCES dwh.dim_date (date_key),
  notation_key smallint NOT NULL REFERENCES dwh.dim_notation (notation_key),
  owner_bucket_key smallint NOT NULL REFERENCES dwh.dim_user_bucket (bucket_key),
  diagrams_created integer NOT NULL CHECK (diagrams_created > 0),
  loaded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (date_key, notation_key, owner_bucket_key)
);

CREATE TABLE dwh.fact_comments_daily (
  date_key integer NOT NULL REFERENCES dwh.dim_date (date_key),
  notation_key smallint NOT NULL REFERENCES dwh.dim_notation (notation_key),
  comments_created integer NOT NULL CHECK (comments_created > 0),
  loaded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (date_key, notation_key)
);

CREATE TABLE dwh.fact_registrations_daily (
  date_key integer NOT NULL REFERENCES dwh.dim_date (date_key),
  user_bucket_key smallint NOT NULL REFERENCES dwh.dim_user_bucket (bucket_key),
  users_registered integer NOT NULL CHECK (users_registered > 0),
  loaded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (date_key, user_bucket_key)
);

CREATE TABLE dwh.fact_requests_daily (
  date_key integer NOT NULL REFERENCES dwh.dim_date (date_key),
  status_class varchar(7) NOT NULL CHECK (status_class IN ('2xx', '3xx', '4xx', '5xx', 'unknown')),
  requests integer NOT NULL CHECK (requests > 0),
  loaded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (date_key, status_class)
);

CREATE TABLE dwh.etl_runs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  started_at timestamptz NOT NULL,
  finished_at timestamptz NOT NULL DEFAULT now(),
  status varchar(10) NOT NULL CHECK (status IN ('success', 'failed')),
  mode varchar(10) NOT NULL CHECK (mode IN ('full', 'window')),
  rows_loaded integer NOT NULL DEFAULT 0,
  error_code varchar(40)
);
