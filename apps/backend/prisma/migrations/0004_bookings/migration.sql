CREATE TYPE "BookingStatus" AS ENUM ('CONFIRMED', 'CANCELLED');

CREATE TABLE bookings (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  event_id UUID NOT NULL REFERENCES events(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  ticket_count INTEGER NOT NULL CHECK (ticket_count > 0),
  unit_price_minor INTEGER NOT NULL CHECK (unit_price_minor >= 0),
  total_price_minor BIGINT NOT NULL CHECK (total_price_minor = unit_price_minor::bigint * ticket_count),
  status "BookingStatus" NOT NULL DEFAULT 'CONFIRMED',
  booked_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  cancelled_at TIMESTAMPTZ(3),
  CHECK ((status = 'CANCELLED') = (cancelled_at IS NOT NULL))
);
CREATE INDEX bookings_user_id_booked_at_id_idx ON bookings(user_id, booked_at DESC, id);
CREATE INDEX bookings_event_id_idx ON bookings(event_id);

CREATE TABLE idempotency_keys (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  key VARCHAR(128) NOT NULL,
  event_id UUID NOT NULL,
  ticket_count INTEGER NOT NULL CHECK (ticket_count > 0),
  response JSONB,
  PRIMARY KEY (user_id, key)
);
